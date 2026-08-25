import { displayProcessName } from './project.js';
import type { DiscoverResult, Listener } from './types.js';

export function toJson(result: DiscoverResult): string {
  return `${JSON.stringify(
    {
      ok: true,
      listeners: result.listeners.map((listener) => serializeListener(listener)),
      warnings: result.warnings,
    },
    null,
    2,
  )}\n`;
}

export function toJsonError(code: string, message: string, extra?: Record<string, unknown>): string {
  return `${JSON.stringify({ ok: false, error: { code, message, ...extra } }, null, 2)}\n`;
}

export function serializeListener(listener: Listener) {
  return {
    port: listener.port,
    addresses: listener.addresses,
    pid: listener.pid,
    process: listener.process,
    command: listener.command,
    cwd: listener.cwd,
    project: listener.project,
    service: listener.service,
    stop: listener.stop,
    stopReason: listener.stopReason,
  };
}

export function truncate(text: string, width: number): string {
  if (width <= 0) return '';
  if (text.length <= width) return text;
  if (width === 1) return '…';
  return `${text.slice(0, width - 1)}…`;
}

export function pad(text: string, width: number, align: 'left' | 'right' = 'left'): string {
  const clipped = truncate(text, width);
  const padSize = Math.max(0, width - visibleLength(clipped));
  const padding = ' '.repeat(padSize);
  return align === 'right' ? padding + clipped : clipped + padding;
}

export function visibleLength(text: string): number {
  return text.replace(/\x1b\[[0-9;]*m/g, '').length;
}

export function processColumn(listener: Listener, unicode: boolean): string {
  const mark = unicode ? '●' : '*';
  return `${mark} ${displayProcessName(listener.process)}`;
}
