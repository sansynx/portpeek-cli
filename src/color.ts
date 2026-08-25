const enabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

export const ansi = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  inverse: '\x1b[7m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

export function paint(code: string, text: string): string {
  if (!enabled) return text;
  return `${code}${text}${ansi.reset}`;
}

export function bold(text: string): string {
  return paint(ansi.bold, text);
}

export function dim(text: string): string {
  return paint(ansi.dim, text);
}

export function cyan(text: string): string {
  return paint(ansi.cyan, text);
}

export function green(text: string): string {
  return paint(ansi.green, text);
}

export function yellow(text: string): string {
  return paint(ansi.yellow, text);
}

export function red(text: string): string {
  return paint(ansi.red, text);
}

export function gray(text: string): string {
  return paint(ansi.gray, text);
}

export function inverse(text: string): string {
  return paint(ansi.inverse, text);
}
