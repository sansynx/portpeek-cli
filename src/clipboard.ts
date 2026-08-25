import { spawn } from 'node:child_process';
import { runSoft } from './exec.js';

export async function copyText(text: string): Promise<boolean> {
  try {
    if (process.platform === 'darwin') {
      return writeTo('pbcopy', [], text);
    }
    if (process.platform === 'win32') {
      return writeTo('clip', [], text);
    }
    if (await writeToSoft('wl-copy', [], text)) return true;
    if (await writeToSoft('xclip', ['-selection', 'clipboard'], text)) return true;
    if (await writeToSoft('xsel', ['--clipboard', '--input'], text)) return true;
    return false;
  } catch {
    return false;
  }
}

function writeTo(command: string, args: string[], text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
    child.stdin.end(text);
  });
}

async function writeToSoft(command: string, args: string[], text: string): Promise<boolean> {
  const exists = await runSoft(command, ['-version'], { timeoutMs: 500 });
  // Some clipboard tools don't support -version; still try to write.
  void exists;
  return writeTo(command, args, text);
}
