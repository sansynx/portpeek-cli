import { copyText } from './clipboard.js';
import { discover } from './discover.js';
import { openUrl } from './open.js';
import { isSystemListener, localhostUrl } from './project.js';
import {
  DETAIL_ACTIONS,
  glyphsFor,
  renderConfirm,
  renderDetails,
  renderList,
  supportsUnicode,
} from './render.js';
import { runSnakeLoader } from './snake.js';
import { stopGuard, stopProcess } from './stop.js';
import type { DiscoverResult, Listener } from './types.js';

type Screen = 'list' | 'details' | 'confirm';

export async function runTui(options: { all: boolean; ascii: boolean }): Promise<void> {
  const stdin = process.stdin;
  const stdout = process.stdout;
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('Interactive mode needs a TTY. Use --json instead.');
  }

  let showAll = options.all;
  const ascii = options.ascii || !supportsUnicode();
  const glyphs = glyphsFor(ascii);
  let result: DiscoverResult = { listeners: [], warnings: [] };
  let visible: Listener[] = [];
  let selected = 0;
  let action = 0;
  let confirmYes = true;
  let screen: Screen = 'list';
  let toast: string | null = null;
  let busy = false;
  let booted = false;

  const restore = setupTerminal();

  async function reload(keepPort?: number): Promise<void> {
    result = await discover();
    visible = visibleListeners(result.listeners, showAll);
    if (keepPort !== undefined) {
      const idx = visible.findIndex((l) => l.port === keepPort);
      selected = idx >= 0 ? idx : Math.min(selected, Math.max(0, visible.length - 1));
    } else {
      selected = Math.min(selected, Math.max(0, visible.length - 1));
    }
  }

  function current(): Listener | undefined {
    return visible[selected];
  }

  function paint(): void {
    if (!booted) return;
    const width = stdout.columns ?? 80;
    const height = stdout.rows ?? 24;
    const hidden =
      !showAll && visible.length > 0 && visible.every((listener) => !isSystemListener(listener))
        ? result.listeners.length - visible.length
        : 0;
    const warning = result.warnings[0]?.message ?? null;
    let frame = '';
    if (screen === 'details' && current()) {
      frame = renderDetails({
        listener: current()!,
        action,
        width,
        glyphs,
        toast,
      });
    } else if (screen === 'confirm' && current()) {
      frame = renderConfirm({
        listener: current()!,
        yes: confirmYes,
        width,
        glyphs,
      });
    } else {
      screen = 'list';
      frame = renderList({
        listeners: visible,
        selected,
        width,
        height,
        glyphs,
        hidden,
        toast,
        warning,
      });
    }
    stdout.write(`\x1b[H\x1b[J${frame}`);
  }

  function move(delta: number): void {
    if (visible.length === 0) return;
    selected = (selected + delta + visible.length) % visible.length;
  }

  async function doOpen(listener: Listener): Promise<void> {
    openUrl(localhostUrl(listener.port));
    toast = `Opened ${localhostUrl(listener.port)}`;
  }

  async function doCopy(text: string, label: string): Promise<void> {
    const ok = await copyText(text);
    toast = ok ? `Copied ${label}` : `Clipboard unavailable: ${text}`;
  }

  async function doStop(listener: Listener): Promise<void> {
    if (listener.stop === 'no') {
      toast = listener.stopReason;
      screen = 'details';
      return;
    }
    const blocked = stopGuard(listener.pid);
    if (blocked) {
      toast = blocked;
      screen = 'list';
      return;
    }
    busy = true;
    toast = 'Stopping…';
    paint();
    const stopped = await stopProcess(listener.pid!);
    busy = false;
    if (stopped.ok) {
      toast = `Stopped ${listener.process ?? 'process'} (${listener.pid}) on port ${listener.port}`;
      screen = 'list';
      await reload();
    } else {
      toast = stopped.error ?? 'Could not stop process.';
      screen = 'details';
    }
  }

  async function onKey(key: string): Promise<void> {
    if (!booted && key !== '\x03' && key !== 'q' && key !== 'Q') return;
    if (busy) return;
    if (key === '\x03' || key === 'q' || key === 'Q') {
      cleanup();
      return;
    }
    if (key === '\x1b' && screen !== 'list') {
      screen = 'list';
      toast = null;
      paint();
      return;
    }

    if (screen === 'confirm') {
      if (key === 'y' || key === 'Y') confirmYes = true;
      else if (key === 'n' || key === 'N') confirmYes = false;
      else if (key === '\x1b[A' || key === 'k') confirmYes = true;
      else if (key === '\x1b[B' || key === 'j') confirmYes = false;
      else if (key === '\r' || key === '\n') {
        if (confirmYes && current()) await doStop(current()!);
        else screen = 'details';
      }
      paint();
      return;
    }

    if (screen === 'details') {
      const listener = current();
      if (!listener) {
        screen = 'list';
        paint();
        return;
      }
      if (key === '\x1b[A' || key === 'k') {
        action = (action + DETAIL_ACTIONS.length - 1) % DETAIL_ACTIONS.length;
      } else if (key === '\x1b[B' || key === 'j') {
        action = (action + 1) % DETAIL_ACTIONS.length;
      } else if (key === '\r' || key === '\n') {
        const chosen = DETAIL_ACTIONS[action];
        if (chosen === 'Back') screen = 'list';
        else if (chosen === 'Open in browser') await doOpen(listener);
        else if (chosen === 'Copy URL') await doCopy(localhostUrl(listener.port), 'URL');
        else if (chosen === 'Copy port') await doCopy(String(listener.port), 'port');
        else if (chosen === 'Stop process') {
          if (listener.stop === 'no') {
            toast = listener.stopReason;
          } else {
            screen = 'confirm';
            confirmYes = listener.stop === 'ok';
          }
        }
      } else if (key === 's') {
        if (listener.stop === 'no') {
          toast = listener.stopReason;
        } else {
          screen = 'confirm';
          confirmYes = listener.stop === 'ok';
        }
      } else if (key === 'o') await doOpen(listener);
      else if (key === 'c') await doCopy(localhostUrl(listener.port), 'URL');
      paint();
      return;
    }

    if (key === '\x1b[A' || key === 'k') move(-1);
    else if (key === '\x1b[B' || key === 'j') move(1);
    else if (key === '\r' || key === '\n') {
      if (current()) {
        screen = 'details';
        action = 0;
        toast = null;
      }
    } else if (key === 's') {
      if (current()) {
        if (current()!.stop === 'no') {
          toast = current()!.stopReason;
        } else {
          screen = 'confirm';
          confirmYes = current()!.stop === 'ok';
        }
      }
    } else if (key === 'o') {
      if (current()) await doOpen(current()!);
    } else if (key === 'c') {
      if (current()) await doCopy(localhostUrl(current()!.port), 'URL');
    } else if (key === 'r') {
      toast = 'Refreshed';
      await reload(current()?.port);
    } else if (key === 'a') {
      showAll = !showAll;
      const port = current()?.port;
      visible = visibleListeners(result.listeners, showAll);
      selected = Math.max(
        0,
        port === undefined ? 0 : visible.findIndex((l) => l.port === port),
      );
      if (selected === -1) selected = 0;
      toast = showAll ? 'Showing all processes' : 'Hiding system processes';
    }
    paint();
  }

  function cleanup(): void {
    stdin.off('data', handleData);
    stdout.off('resize', paint);
    restore();
    process.exit(0);
  }

  let pending = '';
  let escapeTimer: ReturnType<typeof setTimeout> | null = null;

  function drainKeys(): void {
    while (pending) {
      const [key, rest] = takeKey(pending);
      if (!key) break;
      pending = rest;
      void onKey(key);
    }
  }

  function handleData(chunk: Buffer | string): void {
    pending += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    if (escapeTimer) {
      clearTimeout(escapeTimer);
      escapeTimer = null;
    }
    drainKeys();
    if (pending === '\x1b') {
      escapeTimer = setTimeout(() => {
        pending = '';
        escapeTimer = null;
        void onKey('\x1b');
      }, 25);
    }
  }

  stdin.on('data', handleData);
  stdout.on('resize', paint);

  try {
    const loading = reload();
    await runSnakeLoader(loading, stdout, ascii);
    booted = true;
    paint();
  } catch (err) {
    restore();
    throw err;
  }
}

export function visibleListeners(listeners: Listener[], showAll: boolean): Listener[] {
  if (showAll) return listeners;
  const filtered = listeners.filter((l) => !isSystemListener(l));
  return filtered.length > 0 ? filtered : listeners;
}

function setupTerminal(): () => void {
  const stdin = process.stdin;
  const stdout = process.stdout;
  stdin.setRawMode(true);
  stdin.resume();
  stdout.write('\x1b[?1049h\x1b[?25l');
  let restored = false;
  const restore = (): void => {
    if (restored) return;
    restored = true;
    stdout.write('\x1b[?25h\x1b[?1049l\x1b[0m');
    if (stdin.isTTY) stdin.setRawMode(false);
    stdin.pause();
  };
  process.on('exit', restore);
  process.on('SIGINT', () => {
    restore();
    process.exit(1);
  });
  return restore;
}

function takeKey(input: string): [string | null, string] {
  if (!input) return [null, input];
  if (input.startsWith('\x1b[')) {
    const end = input.slice(2).search(/[A-Za-z~]/);
    if (end === -1) return [null, input];
    return [input.slice(0, end + 3), input.slice(end + 3)];
  }
  if (input.startsWith('\x1b') && input.length === 1) return [null, input];
  if (input.startsWith('\x1bO')) {
    if (input.length < 3) return [null, input];
    return [input.slice(0, 3), input.slice(3)];
  }
  return [input[0], input.slice(1)];
}
