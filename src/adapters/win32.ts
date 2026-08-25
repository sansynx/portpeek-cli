import { run, runSoft } from '../exec.js';
import type { AdapterResult, PortAdapter, RawListener, Warning } from '../types.js';
import { parseCimJson, parseNetstat, parseTasklistCsv, parseTasklistSvcCsv } from './parse.js';

const ENRICH = /^(node|bun|deno|pythonw?|ruby|php|java|perl|pwsh|powershell)/i;

export const win32Adapter: PortAdapter = {
  async listListeners(): Promise<AdapterResult> {
    const warnings: Warning[] = [];
    let netstat;
    try {
      netstat = await run('netstat', ['-ano'], { timeoutMs: 6000 });
    } catch (err) {
      return {
        listeners: [],
        warnings: [
          {
            code: 'NETSTAT_FAILED',
            message: err instanceof Error ? err.message : 'netstat failed.',
          },
        ],
      };
    }

    const sockets = parseNetstat(netstat.stdout);
    const names = await loadTasklist();
    const services = await loadServices();
    const enrichPids = [
      ...new Set(
        sockets
          .map((s) => s.pid)
          .filter((pid): pid is number => pid !== null && pid > 0)
          .filter((pid) => shouldEnrich(names.get(pid))),
      ),
    ];
    const details = await loadCim(enrichPids);

    const listeners: RawListener[] = sockets.map((s) => {
      const info = s.pid !== null ? details.get(s.pid) : undefined;
      const processName = info?.name ?? (s.pid !== null ? names.get(s.pid) ?? null : null);
      const svc = s.pid !== null ? services.get(s.pid) ?? [] : [];
      return {
        port: s.port,
        address: s.address,
        pid: s.pid,
        process: processName,
        command: info?.command ?? processName,
        cwd: null,
        service: svc.length > 0 ? svc.join(',') : null,
      };
    });

    return { listeners, warnings };
  },
};

function shouldEnrich(name: string | undefined): boolean {
  if (!name) return false;
  return ENRICH.test(name.replace(/\.exe$/i, ''));
}

async function loadTasklist(): Promise<Map<number, string>> {
  const result = await runSoft('tasklist', ['/FO', 'CSV', '/NH'], { timeoutMs: 5000 });
  if (!result?.stdout) return new Map();
  return parseTasklistCsv(result.stdout);
}

async function loadServices(): Promise<Map<number, string[]>> {
  const result = await runSoft('tasklist', ['/SVC', '/FO', 'CSV', '/NH'], { timeoutMs: 5000 });
  if (!result?.stdout) return new Map();
  const map = new Map<number, string[]>();
  for (const row of parseTasklistSvcCsv(result.stdout)) {
    map.set(row.pid, row.services);
  }
  return map;
}

async function loadCim(
  pids: number[],
): Promise<Map<number, { name: string | null; command: string | null; executablePath: string | null }>> {
  if (pids.length === 0) return new Map();
  const chunks: number[][] = [];
  for (let i = 0; i < pids.length; i += 25) chunks.push(pids.slice(i, i + 25));
  const merged = new Map<
    number,
    { name: string | null; command: string | null; executablePath: string | null }
  >();

  for (const chunk of chunks) {
    const filter = chunk.map((pid) => `ProcessId=${pid}`).join(' OR ');
    const script = `Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object ProcessId,Name,CommandLine,ExecutablePath | ConvertTo-Json -Compress`;
    const result = await runSoft(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeoutMs: 4000 },
    );
    if (!result?.stdout.trim()) continue;
    for (const [pid, info] of parseCimJson(result.stdout)) {
      merged.set(pid, info);
    }
  }
  return merged;
}
