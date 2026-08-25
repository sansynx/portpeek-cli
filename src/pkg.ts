import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type PackageMeta = {
  name: string;
  version: string;
  description: string;
  binName: string;
};

let cached: PackageMeta | null = null;

export function packageMeta(): PackageMeta {
  if (cached) return cached;
  const pkgPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    name: string;
    version: string;
    description?: string;
    bin?: Record<string, string>;
  };
  const binKeys = pkg.bin ? Object.keys(pkg.bin) : [];
  cached = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description ?? '',
    binName: binKeys[0] ?? pkg.name,
  };
  return cached;
}

export function helpText(bin = packageMeta().binName): string {
  return `${bin} - see what's listening on your ports

Usage:
  ${bin}                 Interactive table of listening ports
  ${bin} --json          Machine-readable JSON (default when not a TTY)
  ${bin} --stop PORT     Stop the process listening on PORT
  ${bin} --open PORT     Open http://localhost:PORT in a browser

Options:
  -j, --json     JSON output
  -a, --all      Include hidden system processes in the TUI
  -y, --yes      Don't confirm --stop
      --ascii    Avoid Unicode glyphs
  -h, --help     Show this help
  -v, --version  Show version

Keys (interactive):
  ↑↓ / j k    Navigate
  Enter       Details
  s           Stop (with confirmation)
  o           Open localhost
  c           Copy URL
  r           Refresh
  a           Toggle system processes
  q           Quit

Windows, macOS, and Linux. The right port commands are chosen for your OS.
`;
}
