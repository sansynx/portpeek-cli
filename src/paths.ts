import os from 'node:os';
import path from 'node:path';

export function tildePath(input: string, home = os.homedir()): string {
  if (!input) return input;
  const normalized = normalizePath(input);
  const homeNorm = normalizePath(home);
  if (!homeNorm) return input;
  if (normalized === homeNorm) return '~';
  const prefix = homeNorm.endsWith('/') ? homeNorm : `${homeNorm}/`;
  if (normalized.startsWith(prefix)) {
    return `~/${normalized.slice(prefix.length)}`;
  }
  return input;
}

export function normalizePath(input: string): string {
  return input.replaceAll('\\', '/').replace(/\/+$/, '') || '/';
}

export function looksLikeSystemPath(input: string): boolean {
  const n = normalizePath(input).toLowerCase();
  return (
    n.includes('/windows/') ||
    n.includes('/program files') ||
    n.includes('/program files (x86)') ||
    n.includes('/system32') ||
    n.includes('/syswow64') ||
    n.startsWith('/usr/bin') ||
    n.startsWith('/usr/sbin') ||
    n.startsWith('/bin/') ||
    n.startsWith('/sbin/') ||
    n.startsWith('/opt/homebrew') ||
    n.startsWith('/usr/local/bin') ||
    n.includes('/node_modules/')
  );
}

export function dirnameOf(input: string): string {
  const normalized = input.replaceAll('\\', '/');
  const dir = path.posix.dirname(normalized);
  if (process.platform === 'win32' && /^[A-Za-z]:\//.test(normalized)) {
    return dir.replaceAll('/', '\\');
  }
  return dir;
}
