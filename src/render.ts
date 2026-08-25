import { asciiBanner } from './banner.js';
import { bold, dim, gray, green, inverse, red, yellow } from './color.js';
import { pad, truncate, visibleLength } from './format.js';
import { displayProcessName, localhostUrl } from './project.js';
import type { Listener } from './types.js';
import type { StopAdvice } from './stopAdvice.js';

export type Glyphs = {
  dot: string;
  line: string;
  stop: string;
  open: string;
  pointer: string;
};

export const unicodeGlyphs: Glyphs = {
  dot: '●',
  line: '─',
  stop: '⏹',
  open: '↗',
  pointer: '→',
};

export const asciiGlyphs: Glyphs = {
  dot: '*',
  line: '-',
  stop: 'x',
  open: '>',
  pointer: '>',
};

export function glyphsFor(ascii: boolean): Glyphs {
  return ascii ? asciiGlyphs : unicodeGlyphs;
}

export function supportsUnicode(): boolean {
  if (process.env.PORTPEEK_ASCII === '1') return false;
  if (process.platform !== 'win32') return true;
  return Boolean(
    process.env.WT_SESSION ||
      process.env.TERM_PROGRAM ||
      process.env.TERMINAL_EMULATOR ||
      process.env.ConEmuANSI ||
      process.env.TERM === 'xterm-256color',
  );
}

const DETAIL_ACTIONS = ['Stop process', 'Open in browser', 'Copy URL', 'Copy port', 'Back'] as const;
export type DetailAction = (typeof DETAIL_ACTIONS)[number];
export { DETAIL_ACTIONS };

export function renderList(opts: {
  listeners: Listener[];
  selected: number;
  width: number;
  height: number;
  glyphs: Glyphs;
  hidden: number;
  toast: string | null;
  warning: string | null;
}): string {
  const width = Math.max(40, opts.width);
  const cols = columnWidths(width);
  const header = [
    pad('PORT', cols.port, 'right'),
    pad('PROCESS', cols.process),
    pad('PID', cols.pid, 'right'),
    pad('STOP', cols.stop),
  ].join('   ');
  const rule = opts.glyphs.line.repeat(Math.min(width, visibleLength(header) + 2));
  const banner = asciiBanner(width, opts.height);

  const lines: string[] = ['', ...banner.map((line) => bold(line)), ` ${dim("see what's on your ports")}`, ''];
  lines.push(` ${dim(header)}`, ` ${gray(rule)}`);

  if (opts.listeners.length === 0) {
    lines.push('', ` ${dim('No listening TCP ports found.')}`);
  } else {
    const used = lines.length + 3;
    const bodyHeight = Math.max(1, opts.height - used);
    const { start, end } = windowRange(opts.listeners.length, opts.selected, bodyHeight);
    for (let i = start; i < end; i += 1) {
      lines.push(renderRow(opts.listeners[i], i === opts.selected, cols, opts.glyphs, width));
    }
  }

  if (opts.warning) {
    lines.push('', ` ${yellow(opts.warning)}`);
  }
  if (opts.hidden > 0) {
    lines.push(
      '',
      ` ${dim(`${opts.hidden} system ${opts.hidden === 1 ? 'port' : 'ports'} hidden  ·  a show`)}`,
    );
  }
  if (opts.toast) {
    lines.push('', ` ${green(opts.toast)}`);
  }

  while (lines.length < Math.max(0, opts.height - 3)) lines.push('');
  lines.push(
    ` ${dim(`${opts.glyphs.line === '-' ? 'up/down' : '↑↓'} Navigate   Enter Details   s Stop   o Open   q Quit`)}`,
  );
  return lines.join('\n');
}

export function renderDetails(opts: {
  listener: Listener;
  action: number;
  width: number;
  glyphs: Glyphs;
  toast: string | null;
}): string {
  const listener = opts.listener;
  const rule = opts.glyphs.line.repeat(Math.min(opts.width, 36));
  const rows: Array<[string, string]> = [
    ['Process', displayProcessName(listener.process)],
    ['PID', listener.pid === null ? '-' : String(listener.pid)],
    ['Command', listener.command || '-'],
    ['Directory', listener.cwd || listener.project || '-'],
    ['Address', listener.addresses.join(', ') || '-'],
    ['URL', localhostUrl(listener.port)],
    ['Stop', `${listener.stop}  ${listener.stopReason}`],
  ];

  const lines = [
    '',
    ` ${dim('PORT')} ${listener.port}`,
    ` ${gray(rule)}`,
    '',
  ];
  const labelWidth = 11;
  for (const [label, value] of rows) {
    lines.push(` ${dim(pad(label, labelWidth))} ${truncate(value, Math.max(8, opts.width - labelWidth - 4))}`);
  }
  lines.push('');
  for (let i = 0; i < DETAIL_ACTIONS.length; i += 1) {
    const pointer = i === opts.action ? opts.glyphs.pointer : ' ';
    const label = DETAIL_ACTIONS[i];
    const row = ` ${pointer} ${label}`;
    lines.push(i === opts.action ? inverse(pad(row, Math.min(opts.width, 28))) : dim(row));
  }
  if (opts.toast) {
    lines.push('', ` ${green(opts.toast)}`);
  }
  lines.push('', ` ${dim('Enter select   Esc back   q quit')}`);
  return lines.join('\n');
}

export function renderConfirm(opts: {
  listener: Listener;
  yes: boolean;
  width: number;
  glyphs: Glyphs;
}): string {
  const listener = opts.listener;
  const name = displayProcessName(listener.process);
  const pid = listener.pid ?? '-';
  const rule = opts.glyphs.line.repeat(Math.min(opts.width, 36));
  const lines = [
    '',
    ` Stop ${name} (pid ${pid}) on port ${listener.port}?`,
    ` ${gray(rule)}`,
    '',
    ` ${dim('Sends a graceful stop first, then force-kills if needed.')}`,
    ...(listener.stop === 'risky'
      ? [` ${yellow(truncate(`Risky: ${listener.stopReason}`, Math.max(20, opts.width - 2)))}`]
      : []),
    ...(process.platform === 'win32'
      ? [` ${dim('Windows services need an elevated terminal.')}`]
      : []),
    ...(process.platform === 'linux'
      ? [` ${dim('Systemd services may need sudo.')}`]
      : []),
    '',
    optionRow('Yes, stop it', opts.yes, opts.glyphs),
    optionRow('No, go back', !opts.yes, opts.glyphs),
    '',
    ` ${dim('Enter confirm   Esc cancel')}`,
  ];
  return lines.join('\n');
}

function optionRow(label: string, selected: boolean, glyphs: Glyphs): string {
  const pointer = selected ? glyphs.pointer : ' ';
  const row = ` ${pointer} ${label}`;
  return selected ? inverse(pad(row, 22)) : ` ${row}`;
}

function columnWidths(width: number): {
  port: number;
  process: number;
  pid: number;
  stop: number;
} {
  const port = 5;
  const pid = 7;
  const stop = 6;
  const process = Math.min(28, Math.max(12, width - port - pid - stop - 16));
  return { port, process, pid, stop };
}

function stopColor(advice: StopAdvice, text: string): string {
  if (advice === 'ok') return green(text);
  if (advice === 'no') return red(text);
  return yellow(text);
}

function renderRow(
  listener: Listener,
  selected: boolean,
  cols: { port: number; process: number; pid: number; stop: number },
  glyphs: Glyphs,
  width: number,
): string {
  const proc = `${glyphs.dot} ${displayProcessName(listener.process)}`;
  const stop = pad(listener.stop, cols.stop);
  const row = [
    pad(String(listener.port), cols.port, 'right'),
    pad(proc, cols.process),
    pad(listener.pid === null ? '-' : String(listener.pid), cols.pid, 'right'),
    selected ? stop : stopColor(listener.stop, stop),
  ].join('   ');
  const text = ` ${row}`;
  const clipped = visibleLength(text) > width ? text.slice(0, Math.max(0, width)) : text;
  return selected ? inverse(clipped.padEnd(width)) : clipped;
}

function windowRange(length: number, selected: number, height: number): { start: number; end: number } {
  if (length <= height) return { start: 0, end: length };
  const start = Math.min(Math.max(0, selected - Math.floor(height / 2)), length - height);
  return { start, end: start + height };
}
