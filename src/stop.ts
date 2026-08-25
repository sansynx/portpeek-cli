import { readFile } from 'node:fs/promises';
import { parseSystemdCgroup, parseTasklistCsv, parseTasklistSvcCsv } from './adapters/parse.js';
import { run, runSoft } from './exec.js';

export type StopResult = {
  ok: boolean;
  pid: number;
  method?: 'term' | 'kill';
  error?: string;
};

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EPERM') return true;
    return false;
  }
}

export function stopGuard(pid: number | null): string | null {
  if (pid === null) return 'No process is attached to this port.';
  if (!Number.isInteger(pid) || pid <= 0) return 'Invalid PID.';
  if (pid === process.pid) return 'Refusing to stop the portpeek process.';
  if (process.platform === 'win32' && pid === 4) {
    return 'Refusing to stop a Windows system process.';
  }
  if (process.platform !== 'win32' && pid === 1) return 'Refusing to stop PID 1.';
  return null;
}

export async function stopProcess(pid: number): Promise<StopResult> {
  const blocked = stopGuard(pid);
  if (blocked) return { ok: false, pid, error: blocked };

  if (!(await pidExists(pid))) return { ok: true, pid, method: 'term' };

  try {
    if (process.platform === 'win32') return await stopWindows(pid);
    return await stopUnix(pid);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EPERM') {
      return {
        ok: false,
        pid,
        error: 'Permission denied. Try again with sudo or from an elevated terminal.',
      };
    }
    if (code === 'ESRCH') return { ok: true, pid, method: 'term' };
    return {
      ok: false,
      pid,
      error: err instanceof Error ? err.message : 'Failed to stop process.',
    };
  }
}

async function stopWindows(pid: number): Promise<StopResult> {
  const info = await windowsServiceInfo(pid);
  if (info && isSharedServiceHost(info)) {
    return {
      ok: false,
      pid,
      error: 'This port belongs to a shared Windows service host. Stopping it would take down other system services.',
    };
  }

  const serviceName = info?.services.length === 1 ? info.services[0] : null;
  if (serviceName) {
    const serviceStop = await run('sc.exe', ['stop', serviceName], { timeoutMs: 8000 });
    if (isAccessDenied(serviceStop)) {
      return { ok: false, pid, error: serviceDeniedMessage(serviceName) };
    }
    if (await waitUntilGone(pid, 8000)) return { ok: true, pid, method: 'term' };
  }

  const graceful = await run('taskkill', ['/PID', String(pid)], { timeoutMs: 4000 });
  if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'term' };
  const forced = await run('taskkill', ['/T', '/F', '/PID', String(pid)], { timeoutMs: 4000 });
  if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'kill' };

  if (serviceName && (isAccessDenied(graceful) || isAccessDenied(forced))) {
    return { ok: false, pid, error: serviceDeniedMessage(serviceName) };
  }
  if (isAccessDenied(graceful) || isAccessDenied(forced)) {
    return {
      ok: false,
      pid,
      error: 'Permission denied. Try again from an elevated terminal.',
    };
  }
  return { ok: false, pid, error: 'Process is still running.' };
}

async function stopUnix(pid: number): Promise<StopResult> {
  process.kill(pid, 'SIGTERM');
  if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'term' };

  if (process.platform === 'linux') {
    const unit = await linuxUnit(pid);
    if (unit && !unit.startsWith('user@')) {
      const sys = await runSoft('systemctl', ['stop', unit], { timeoutMs: 8000 });
      if (await waitUntilGone(pid, 5000)) return { ok: true, pid, method: 'term' };
      await runSoft('systemctl', ['--user', 'stop', unit], { timeoutMs: 5000 });
      if (await waitUntilGone(pid, 3000)) return { ok: true, pid, method: 'term' };
      if (isSystemctlDenied(sys)) {
        return {
          ok: false,
          pid,
          error: `This is the systemd service ${unit}. Stopping it needs sudo, or run: sudo systemctl stop ${unit}`,
        };
      }
    }
  }

  process.kill(pid, 'SIGKILL');
  if (await waitUntilGone(pid, 800)) return { ok: true, pid, method: 'kill' };
  return { ok: false, pid, error: 'Process is still running.' };
}

async function linuxUnit(pid: number): Promise<string | null> {
  try {
    return parseSystemdCgroup(await readFile(`/proc/${pid}/cgroup`, 'utf8'));
  } catch {
    return null;
  }
}

function isSystemctlDenied(result: { code: number | null; stdout: string; stderr: string } | null): boolean {
  if (!result) return false;
  const text = `${result.stdout}\n${result.stderr}`;
  return /access denied|permission denied|authentication required|interactive authentication/i.test(
    text,
  );
}

function serviceDeniedMessage(serviceName: string): string {
  return `This is the Windows service ${serviceName} running as SYSTEM. Open an elevated terminal and try again, or run: sc stop ${serviceName}`;
}

function isSharedServiceHost(info: { image: string; services: string[] }): boolean {
  if (/^svchost\.exe$/i.test(info.image)) return true;
  return info.services.length > 1;
}

function isAccessDenied(result: { code: number | null; stdout: string; stderr: string }): boolean {
  if (result.code === 5) return true;
  const text = `${result.stdout}\n${result.stderr}`;
  return /access is denied/i.test(text);
}

async function windowsServiceInfo(
  pid: number,
): Promise<{ image: string; services: string[] } | null> {
  const result = await runSoft(
    'tasklist',
    ['/SVC', '/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
    { timeoutMs: 4000 },
  );
  if (!result?.stdout.trim()) return null;
  const row = parseTasklistSvcCsv(result.stdout).find((item) => item.pid === pid);
  return row ? { image: row.image, services: row.services } : null;
}

async function pidExists(pid: number): Promise<boolean> {
  if (process.platform !== 'win32') return isAlive(pid);
  const result = await runSoft('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
    timeoutMs: 3000,
  });
  if (result?.stdout) {
    const text = `${result.stdout}\n${result.stderr}`;
    if (/No tasks are running/i.test(text)) return false;
    if (parseTasklistCsv(result.stdout).has(pid)) return true;
  }
  return isAlive(pid);
}

async function waitUntilGone(pid: number, ms: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (!(await pidExists(pid))) return true;
    await sleep(100);
  }
  return !(await pidExists(pid));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
