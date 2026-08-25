export type Args =
  | { cmd: 'help' }
  | { cmd: 'version' }
  | { cmd: 'list'; json: boolean; all: boolean; ascii: boolean }
  | { cmd: 'stop'; port: number; yes: boolean; json: boolean }
  | { cmd: 'open'; port: number };

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export function parseArgs(argv: string[]): Args {
  let json = false;
  let all = false;
  let ascii = false;
  let yes = false;
  let stop: number | null = null;
  let open: number | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') return { cmd: 'help' };
    if (arg === '-v' || arg === '--version') return { cmd: 'version' };
    if (arg === '--json' || arg === '-j') {
      json = true;
      continue;
    }
    if (arg === '--all' || arg === '-a') {
      all = true;
      continue;
    }
    if (arg === '--ascii') {
      ascii = true;
      continue;
    }
    if (arg === '--yes' || arg === '-y') {
      yes = true;
      continue;
    }
    if (arg === '--stop') {
      stop = readPort(argv[i + 1], '--stop');
      i += 1;
      continue;
    }
    if (arg === '--open') {
      open = readPort(argv[i + 1], '--open');
      i += 1;
      continue;
    }
    throw new UsageError(`Unknown argument: ${arg}`);
  }

  if (stop !== null && open !== null) {
    throw new UsageError('Use either --stop or --open, not both.');
  }
  if (stop !== null) return { cmd: 'stop', port: stop, yes, json };
  if (open !== null) return { cmd: 'open', port: open };
  return { cmd: 'list', json, all, ascii };
}

function readPort(value: string | undefined, flag: string): number {
  if (value === undefined || value.startsWith('-')) {
    throw new UsageError(`${flag} needs a port number.`);
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new UsageError(`Invalid port: ${value}`);
  }
  return port;
}
