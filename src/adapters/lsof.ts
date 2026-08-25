import { run, runSoft } from '../exec.js';
import type { AdapterResult, RawListener } from '../types.js';
import { parseLsofCwd, parseLsofFields, parsePsArgs } from './parse.js';

export async function listViaLsof(): Promise<AdapterResult> {
  const warnings: AdapterResult['warnings'] = [];
  let listed;
  try {
    listed = await run('lsof', ['-nP', '+c', '0', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn'], {
      timeoutMs: 6000,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        listeners: [],
        warnings: [
          {
            code: 'LSOF_MISSING',
            message: 'portpeek needs lsof to list ports on this OS. Install lsof and try again.',
          },
        ],
      };
    }
    return {
      listeners: [],
      warnings: [{ code: 'LSOF_FAILED', message }],
    };
  }

  if (listed.code !== 0 && !listed.stdout.trim()) {
    const perm = /permission denied|not permitted|operation not permitted/i.test(listed.stderr);
    return {
      listeners: [],
      warnings: [
        {
          code: perm ? 'PERMISSION_DENIED' : 'LSOF_FAILED',
          message: perm
            ? 'Permission denied while listing ports. Some processes may be hidden.'
            : listed.stderr.trim() || 'lsof failed.',
        },
      ],
    };
  }

  if (/permission denied|not permitted/i.test(listed.stderr)) {
    warnings.push({
      code: 'PERMISSION_DENIED',
      message: 'Some process names are hidden without elevated permissions.',
    });
  }

  const sockets = parseLsofFields(listed.stdout);
  const pids = [...new Set(sockets.map((s) => s.pid).filter((p): p is number => p !== null))];
  const cwdMap = await loadCwds(pids);
  const cmdMap = await loadCommands(pids);

  const listeners: RawListener[] = sockets.map((s) => ({
    port: s.port,
    address: s.address,
    pid: s.pid,
    process: s.process,
    command: s.pid !== null ? (cmdMap.get(s.pid) ?? s.process) : s.process,
    cwd: s.pid !== null ? (cwdMap.get(s.pid) ?? null) : null,
    service: null,
  }));

  return { listeners, warnings };
}

async function loadCwds(pids: number[]): Promise<Map<number, string>> {
  if (pids.length === 0) return new Map();
  const result = await runSoft('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn'], {
    timeoutMs: 4000,
  });
  if (!result?.stdout) return new Map();
  return parseLsofCwd(result.stdout);
}

async function loadCommands(pids: number[]): Promise<Map<number, string>> {
  if (pids.length === 0) return new Map();
  const result = await runSoft('ps', ['-o', 'pid=', '-o', 'args=', '-p', pids.join(',')], {
    timeoutMs: 3000,
  });
  if (!result?.stdout) return new Map();
  return parsePsArgs(result.stdout);
}
