#!/usr/bin/env node
import readline from 'node:readline/promises';
import { parseArgs, UsageError } from './args.js';
import { discover } from './discover.js';
import { toJson, toJsonError } from './format.js';
import { openUrl } from './open.js';
import { helpText, packageMeta } from './pkg.js';
import { displayProcessName, localhostUrl } from './project.js';
import { stopGuard, stopProcess } from './stop.js';
import { runTui } from './tui.js';
import type { Listener } from './types.js';

function useJson(flag: boolean): boolean {
  return flag || !process.stdout.isTTY;
}

function writeError(json: boolean, code: string, message: string, extra?: Record<string, unknown>): void {
  if (json) process.stdout.write(toJsonError(code, message, extra));
  else process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(question);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

async function handleStop(port: number, yes: boolean, json: boolean): Promise<void> {
  const result = await discover();
  const matches = result.listeners.filter((listener) => listener.port === port);
  if (matches.length === 0) {
    writeError(json, 'NOT_FOUND', `Nothing listening on port ${port}.`);
    return;
  }

  const unique: Listener[] = [];
  const seen = new Set<number | null>();
  for (const match of matches) {
    if (seen.has(match.pid)) continue;
    seen.add(match.pid);
    unique.push(match);
  }

  for (const listener of unique) {
    if (listener.stop === 'no') {
      writeError(json, 'REFUSED', listener.stopReason, { port, pid: listener.pid, stop: listener.stop });
      return;
    }
    const blocked = stopGuard(listener.pid);
    if (blocked) {
      writeError(json, 'REFUSED', blocked, { port, pid: listener.pid });
      return;
    }
  }

  if (!yes) {
    const summary = unique
      .map((l) => `${displayProcessName(l.process)} (pid ${l.pid ?? '-'})`)
      .join(', ');
    const risky = unique.find((l) => l.stop === 'risky');
    const question = risky
      ? `Risky: ${risky.stopReason}\nStop ${summary} on port ${port} anyway? [y/N] `
      : `Stop ${summary} on port ${port}? [y/N] `;
    const ok = await confirm(question);
    if (!ok) {
      writeError(json, 'ABORTED', 'Stop cancelled. Pass --yes to skip this prompt.');
      return;
    }
  }

  const stopped = [];
  for (const listener of unique) {
    const outcome = await stopProcess(listener.pid!);
    if (!outcome.ok) {
      writeError(json, 'STOP_FAILED', outcome.error ?? 'Failed to stop process.', {
        port,
        pid: listener.pid,
      });
      return;
    }
    stopped.push({
      port,
      pid: listener.pid,
      process: listener.process,
      method: outcome.method,
    });
  }

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: true, stopped }, null, 2)}\n`);
    return;
  }
  for (const item of stopped) {
    process.stderr.write(`Stopped ${item.process ?? 'process'} (${item.pid}) on port ${port}.\n`);
  }
}

async function main(): Promise<void> {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof UsageError) {
      writeError(useJson(process.argv.includes('--json')), 'USAGE', err.message);
      return;
    }
    throw err;
  }

  if (args.cmd === 'help') {
    process.stdout.write(helpText());
    return;
  }
  if (args.cmd === 'version') {
    process.stdout.write(`${packageMeta().version}\n`);
    return;
  }
  if (args.cmd === 'open') {
    openUrl(localhostUrl(args.port));
    return;
  }
  if (args.cmd === 'stop') {
    await handleStop(args.port, args.yes, useJson(args.json));
    return;
  }

  if (useJson(args.json)) {
    const result = await discover();
    process.stdout.write(toJson(result));
    return;
  }

  await runTui({ all: args.all, ascii: args.ascii });
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  const json = process.argv.includes('--json') || !process.stdout.isTTY;
  writeError(json, 'UNEXPECTED', message);
  process.exit(1);
});
