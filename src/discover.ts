import { getAdapter } from './adapters/index.js';
import { inferDirFromCommand, projectLabel, stripExe } from './project.js';
import { stopHint } from './stopAdvice.js';
import type { DiscoverResult, Listener, RawListener, Warning } from './types.js';

export async function discover(): Promise<DiscoverResult> {
  const adapter = getAdapter();
  const raw = await adapter.listListeners();
  return mergeListeners(raw.listeners, raw.warnings);
}

export function mergeListeners(
  raw: RawListener[],
  warnings: Warning[] = [],
): DiscoverResult {
  const map = new Map<string, Listener>();

  for (const item of raw) {
    if (!Number.isInteger(item.port) || item.port < 1 || item.port > 65535) continue;
    const key = `${item.port}:${item.pid ?? 'unknown'}`;
    const existing = map.get(key);
    const address = normalizeAddress(item.address);
    if (existing) {
      if (address && !existing.addresses.includes(address)) {
        existing.addresses.push(address);
      }
      existing.process = existing.process ?? (item.process ? stripExe(item.process) : null);
      existing.command = existing.command ?? item.command;
      existing.cwd = existing.cwd ?? item.cwd;
      existing.service = existing.service ?? item.service;
      existing.project = projectLabel(existing);
      applyStopHint(existing);
      continue;
    }

    const listener: Listener = {
      port: item.port,
      addresses: address ? [address] : [],
      pid: item.pid,
      process: item.process ? stripExe(item.process) : null,
      command: item.command,
      cwd: item.cwd,
      project: '-',
      service: item.service,
      stop: 'risky',
      stopReason: '',
    };
    if (!listener.cwd) {
      const inferred = inferDirFromCommand(listener.command);
      if (inferred) listener.cwd = inferred;
    }
    listener.project = projectLabel(listener);
    applyStopHint(listener);
    map.set(key, listener);
  }

  const listeners = [...map.values()].sort((a, b) => {
    if (a.port !== b.port) return a.port - b.port;
    return (a.pid ?? 0) - (b.pid ?? 0);
  });

  return { listeners, warnings };
}

function applyStopHint(listener: Listener): void {
  const hint = stopHint(listener);
  listener.stop = hint.advice;
  listener.stopReason = hint.reason;
}

function normalizeAddress(address: string): string {
  if (!address || address === '*') return '0.0.0.0';
  if (address.startsWith('::ffff:')) return address.slice(7);
  return address;
}
