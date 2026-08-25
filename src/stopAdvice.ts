import os from 'node:os';
import { looksLikeSystemPath, normalizePath } from './paths.js';
import { stripExe } from './project.js';

export type StopAdvice = 'ok' | 'risky' | 'no';

export type StopHint = {
  advice: StopAdvice;
  reason: string;
};

const NEVER_PROCESS = new Set([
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

const OK_PROCESS = new Set([
  'node',
  'bun',
  'deno',
  'python',
  'python3',
  'pythonw',
  'ruby',
  'php',
  'perl',
  'vite',
  'next-server',
  'next',
  'webpack',
  'webpack-dev-server',
  'esbuild',
  'wrangler',
  'nodemon',
  'tsx',
  'ts-node',
  'http-server',
  'live-server',
  'astro',
  'nuxt',
  'remix',
]);

const RISKY_PROCESS = new Set([
  'sshd',
  'sshd-session',
  'ssh',
  'cupsd',
  'cups',
  'syslogd',
  'syslog-ng',
  'rsyslogd',
  'cron',
  'crond',
  'dbus-daemon',
  'dbus-broker',
  'networkmanager',
  'systemd-resolved',
  'systemd-timesyncd',
  'systemd-logind',
  'systemd-networkd',
  'avahi-daemon',
  'ntpd',
  'chronyd',
  'rpcbind',
  'mdnsd',
  'mdnsresponder',
  'named',
  'unbound',
  'dnsmasq',
  'gdm',
  'gdm3',
  'sddm',
  'lightdm',
  'dockerd',
  'containerd',
  'spoolsv',
  'searchindexer',
  'searchhost',
  'msmpeng',
  'securityhealthservice',
  'dllhost',
  'wmiprvse',
  'runtimebroker',
  'explorer',
  'dwm',
  'fontdrvhost',
  'dashost',
  'audiodg',
  'cfprefsd',
  'coreaudiod',
  'opendirectoryd',
  'configd',
  'securityd',
  'syspolicyd',
  'runningboardd',
  'logd',
  'notifyd',
  'distnoted',
  'powerd',
  'airportd',
  'bluetoothd',
  'usereventagent',
  'postgres',
  'postgres.exe',
  'mysqld',
  'mariadbd',
  'redis-server',
  'mongod',
  'cloudflared',
]);

export function stopHint(input: {
  pid: number | null;
  port: number;
  process: string | null;
  command: string | null;
  cwd: string | null;
  service: string | null;
  selfPid?: number;
  home?: string;
}): StopHint {
  const selfPid = input.selfPid ?? process.pid;
  const name = stripExe((input.process ?? '').toLowerCase());
  const service = (input.service ?? '').trim();
  const services = service
    ? service
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    : [];

  if (input.pid === selfPid) {
    return { advice: 'no', reason: 'Refusing to stop the portpeek process.' };
  }
  if (input.pid === 1) {
    return { advice: 'no', reason: 'PID 1 is the OS init process. Stopping it can crash the machine.' };
  }
  if (input.pid === 0 || input.pid === 4) {
    return { advice: 'no', reason: 'This is a Windows kernel process. Do not stop it.' };
  }
  if (NEVER_PROCESS.has(name)) {
    return { advice: 'no', reason: `${displayName(input.process)} is a critical OS process. Stopping it can crash the session.` };
  }
  if (services.length > 1 || /^svchost$/i.test(name)) {
    return {
      advice: 'no',
      reason: 'This port belongs to a shared Windows service host. Stopping it would take down other system services.',
    };
  }
  if (OK_PROCESS.has(name)) {
    return { advice: 'ok', reason: 'Looks like a development process. Safe to stop if you started it.' };
  }
  if (RISKY_PROCESS.has(name) || RISKY_PROCESS.has(stripExe(name))) {
    return {
      advice: 'risky',
      reason: `${displayName(input.process)} is often a system or shared service. Stopping it can break other software.`,
    };
  }
  if (services.length === 1) {
    return {
      advice: 'risky',
      reason: `This is the OS service ${services[0]}. Stopping it can break other software.`,
    };
  }
  if (looksLikeSystemPath(input.command ?? '') || looksLikeSystemPath(input.cwd ?? '')) {
    return {
      advice: 'risky',
      reason: 'This process lives in a system location. Stopping it can take down OS features.',
    };
  }
  if (isUserDir(input.cwd, input.home)) {
    return { advice: 'ok', reason: 'This looks like a user project process. Safe to stop if you started it.' };
  }
  return {
    advice: 'risky',
    reason: 'Not sure this is a development process. Only stop it if you know what it is.',
  };
}

function displayName(processName: string | null): string {
  return stripExe(processName ?? 'This process') || 'This process';
}

function isUserDir(dir: string | null, home = os.homedir()): boolean {
  if (!dir) return false;
  const n = normalizePath(dir).toLowerCase();
  const homeNorm = normalizePath(home).toLowerCase();
  if (homeNorm && (n === homeNorm || n.startsWith(`${homeNorm}/`))) return true;
  if (n.startsWith('/users/') || n.startsWith('/home/')) return true;
  if (/^[a-z]:\/users\//.test(n)) return true;
  return false;
}
