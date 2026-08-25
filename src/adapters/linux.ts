import { readdir, readFile, readlink } from 'node:fs/promises';
import { runSoft } from '../exec.js';
import type { AdapterResult, PortAdapter, RawListener, Warning } from '../types.js';
import { listViaLsof } from './lsof.js';
import { parseProcNet, parseSs, parseSystemdCgroup } from './parse.js';

export const linuxAdapter: PortAdapter = {
  async listListeners(): Promise<AdapterResult> {
    try {
      return await listFromProc();
    } catch {
      const fromSs = await listFromSs();
      if (fromSs.listeners.length > 0 || fromSs.warnings.length > 0) return fromSs;
      return listViaLsof();
    }
  },
};

async function listFromProc(): Promise<AdapterResult> {
  const warnings: Warning[] = [];
  const tcp = await readFile('/proc/net/tcp', 'utf8');
  let tcp6 = '';
  try {
    tcp6 = await readFile('/proc/net/tcp6', 'utf8');
  } catch {
    // IPv6 may be disabled.
  }

  const sockets = [
    ...parseProcNet(tcp, 4),
    ...(tcp6 ? parseProcNet(tcp6, 6) : []),
  ];
  const inodes = new Map<string, Array<{ port: number; address: string }>>();
  for (const sock of sockets) {
    const list = inodes.get(sock.inode) ?? [];
    list.push({ port: sock.port, address: sock.address });
    inodes.set(sock.inode, list);
  }

  const pidByInode = new Map<string, number>();
  let denied = 0;
  const procEntries = await readdir('/proc', { withFileTypes: true });
  const pids = procEntries
    .filter((e) => e.isDirectory() && /^\d+$/.test(e.name))
    .map((e) => Number(e.name));

  await mapPool(pids, 32, async (pid) => {
    try {
      const fds = await readdir(`/proc/${pid}/fd`);
      await Promise.all(
        fds.map(async (fd) => {
          try {
            const target = await readlink(`/proc/${pid}/fd/${fd}`);
            const match = /^socket:\[(\d+)\]$/.exec(target);
            if (match) pidByInode.set(match[1], pid);
          } catch {
            // ignore individual fd errors
          }
        }),
      );
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EACCES' || code === 'EPERM') denied += 1;
    }
  });

  if (denied > 0) {
    warnings.push({
      code: 'PERMISSION_DENIED',
      message: 'Some processes are hidden without elevated permissions.',
    });
  }

  const usedPids = [...new Set(pidByInode.values())];
  const meta = await loadProcMeta(usedPids);
  const listeners: RawListener[] = [];

  for (const sock of sockets) {
    const pid = pidByInode.get(sock.inode) ?? null;
    const info = pid !== null ? meta.get(pid) : undefined;
    listeners.push({
      port: sock.port,
      address: sock.address,
      pid,
      process: info?.process ?? null,
      command: info?.command ?? null,
      cwd: info?.cwd ?? null,
      service: info?.service ?? null,
    });
  }

  return { listeners, warnings };
}

async function loadProcMeta(
  pids: number[],
): Promise<
  Map<number, { process: string | null; command: string | null; cwd: string | null; service: string | null }>
> {
  const out = new Map<
    number,
    { process: string | null; command: string | null; cwd: string | null; service: string | null }
  >();
  await mapPool(pids, 16, async (pid) => {
    let processName: string | null = null;
    let command: string | null = null;
    let cwd: string | null = null;
    let service: string | null = null;
    try {
      processName = (await readFile(`/proc/${pid}/comm`, 'utf8')).trim() || null;
    } catch {
      processName = null;
    }
    try {
      command =
        (await readFile(`/proc/${pid}/cmdline`, 'utf8')).replaceAll('\0', ' ').trim() ||
        processName;
    } catch {
      command = processName;
    }
    try {
      cwd = await readlink(`/proc/${pid}/cwd`);
    } catch {
      cwd = null;
    }
    try {
      service = parseSystemdCgroup(await readFile(`/proc/${pid}/cgroup`, 'utf8'));
    } catch {
      service = null;
    }
    out.set(pid, { process: processName, command, cwd, service });
  });
  return out;
}

async function listFromSs(): Promise<AdapterResult> {
  const result = await runSoft('ss', ['-lntpH'], { timeoutMs: 4000 });
  if (!result?.stdout.trim()) {
    const fallback = await runSoft('ss', ['-lntp'], { timeoutMs: 4000 });
    if (!fallback?.stdout.trim()) {
      return { listeners: [], warnings: [] };
    }
    return socketsToResult(parseSs(fallback.stdout), /permission|denied/i.test(fallback.stderr));
  }
  return socketsToResult(parseSs(result.stdout), /permission|denied/i.test(result.stderr));
}

function socketsToResult(
  sockets: ReturnType<typeof parseSs>,
  permissionWarning: boolean,
): AdapterResult {
  const warnings: Warning[] = [];
  if (permissionWarning) {
    warnings.push({
      code: 'PERMISSION_DENIED',
      message: 'Some process names are hidden without elevated permissions.',
    });
  }
  const listeners: RawListener[] = sockets.map((s) => ({
    port: s.port,
    address: s.address,
    pid: s.pid,
    process: s.process,
    command: s.process,
    cwd: null,
    service: null,
  }));
  return { listeners, warnings };
}

async function mapPool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const current = i;
      i += 1;
      await fn(items[current]);
    }
  });
  await Promise.all(workers);
}
