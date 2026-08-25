import { dirnameOf, looksLikeSystemPath, tildePath } from './paths.js';
import type { RawListener } from './types.js';

const SYSTEM_PROCESS_NAMES = new Set([
  'system',
  'registry',
  'idle',
  'smss',
  'csrss',
  'wininit',
  'winlogon',
  'services',
  'lsass',
  'svchost',
  'lsm',
  'memory compression',
  'secure system',
  'launchd',
  'kernel_task',
  'windowserver',
  'loginwindow',
  'systemd',
  'init',
  'kthreadd',
]);

const SCRIPT_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|jar|exe)$/i;

export function stripExe(name: string): string {
  return name.replace(/\.exe$/i, '');
}

export function displayProcessName(name: string | null): string {
  if (!name) return 'unknown';
  return stripExe(name);
}

export function inferDirFromCommand(command: string | null): string | null {
  if (!command) return null;
  const quoted = [...command.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const rest = command.replace(/"[^"]+"/g, ' ');
  const tokens = rest.split(/\s+/).map((t) => t.replace(/^['"]|['"]$/g, ''));
  const files: string[] = [];
  const paths: string[] = [];

  for (const candidate of [...quoted, ...tokens]) {
    if (!candidate) continue;
    const isAbs =
      /^[A-Za-z]:[\\/]/.test(candidate) ||
      candidate.startsWith('/') ||
      candidate.startsWith('~/');
    if (!isAbs || looksLikeSystemPath(candidate)) continue;
    if (SCRIPT_EXT.test(candidate)) files.push(candidate);
    else if (candidate.includes('/') || candidate.includes('\\')) paths.push(candidate);
  }

  const chosen = files[0] ?? paths[0];
  if (!chosen) return null;
  const dir = SCRIPT_EXT.test(chosen) ? dirnameOf(chosen) : chosen;
  if (/^[A-Za-z]:[\\/]?$/.test(dir) || dir === '/' || dir === '.') return null;
  return dir;
}

export function projectLabel(listener: Pick<RawListener, 'cwd' | 'command' | 'process'>): string {
  if (listener.cwd) return tildePath(listener.cwd);
  const fromCommand = inferDirFromCommand(listener.command);
  if (fromCommand) return tildePath(fromCommand);
  return '-';
}

export function isSystemListener(listener: {
  pid: number | null;
  process: string | null;
  stop?: string;
}): boolean {
  if (listener.stop === 'no') return true;
  if (listener.pid === 0 || listener.pid === 4) return true;
  const name = (listener.process ?? '').toLowerCase();
  if (!name) return false;
  return SYSTEM_PROCESS_NAMES.has(name) || SYSTEM_PROCESS_NAMES.has(stripExe(name));
}

export function localhostUrl(port: number): string {
  return `http://localhost:${port}`;
}
