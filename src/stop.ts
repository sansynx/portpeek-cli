import { run } from './exec.js';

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

  if (!isAlive(pid)) return { ok: true, pid, method: 'term' };

  try {
    if (process.platform === 'win32') {
      await run('taskkill', ['/PID', String(pid)], { timeoutMs: 4000 });
      if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'term' };
      await run('taskkill', ['/F', '/PID', String(pid)], { timeoutMs: 4000 });
      if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'kill' };
      return { ok: false, pid, error: 'Process is still running.' };
    }

    process.kill(pid, 'SIGTERM');
    if (await waitUntilGone(pid, 1500)) return { ok: true, pid, method: 'term' };
    process.kill(pid, 'SIGKILL');
    if (await waitUntilGone(pid, 800)) return { ok: true, pid, method: 'kill' };
    return { ok: false, pid, error: 'Process is still running.' };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EPERM') {
      return {
        ok: false,
        pid,
        error: 'Permission denied. Try again from an elevated terminal.',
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

async function waitUntilGone(pid: number, ms: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (!isAlive(pid)) return true;
    await sleep(100);
  }
  return !isAlive(pid);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
