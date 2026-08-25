export function asciiBanner(width: number, height: number): string[] {
  if (height < 22 || width < 48) {
    return [' portpeek'];
  }

  return [
    '  ____            _                  _    ',
    ' |  _ \\ ___  _ __| |_ _ __   ___  ___| | __',
    ' | |_) / _ \\| \'__| __| \'_ \\ / _ \\/ _ \\ |/ /',
    ' |  __/ (_) | |  | |_| |_) |  __/  __/   < ',
    ' |_|   \\___/|_|   \\__| .__/ \\___|\\___|_|\\_\\',
    '                     |_|                   ',
  ];
}
