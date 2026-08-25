export type ParsedSocket = {
  port: number;
  address: string;
  pid: number | null;
  process: string | null;
};

export function parseLsofFields(text: string): ParsedSocket[] {
  const out: ParsedSocket[] = [];
  let pid: number | null = null;
  let processName: string | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine) continue;
    const key = rawLine[0];
    const value = rawLine.slice(1);
    if (key === 'p') {
      pid = Number(value);
      processName = null;
      continue;
    }
    if (key === 'c') {
      processName = value || null;
      continue;
    }
    if (key === 'n') {
      const parsed = parseHostPort(value.replace(/\s+\(.*\)$/, ''));
      if (!parsed) continue;
      out.push({
        port: parsed.port,
        address: parsed.address,
        pid: Number.isInteger(pid) ? pid : null,
        process: processName,
      });
    }
  }
  return out;
}

export function parseLsofCwd(text: string): Map<number, string> {
  const cwds = new Map<number, string>();
  let pid: number | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine) continue;
    if (rawLine.startsWith('p')) {
      pid = Number(rawLine.slice(1));
      continue;
    }
    if (rawLine.startsWith('n') && pid !== null) {
      const dir = rawLine.slice(1);
      if (dir && dir !== '/') cwds.set(pid, dir);
    }
  }
  return cwds;
}

export function parsePsArgs(text: string): Map<number, string> {
  const commands = new Map<number, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    commands.set(Number(match[1]), match[2].trim());
  }
  return commands;
}

export function parseSs(text: string): ParsedSocket[] {
  const out: ParsedSocket[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Netid') || line.startsWith('State')) continue;
    if (!/\bLISTEN(ING)?\b/.test(line) && !line.startsWith('LISTEN')) continue;

    const users = /users:\(\("([^"]+)",pid=(\d+)/.exec(line);
    const local = extractSsLocal(line);
    if (!local) continue;
    out.push({
      port: local.port,
      address: local.address,
      pid: users ? Number(users[2]) : null,
      process: users ? users[1] : null,
    });
  }
  return out;
}

function extractSsLocal(line: string): { address: string; port: number } | null {
  const withoutUsers = line.replace(/\s+users:.*$/, '');
  const parts = withoutUsers.trim().split(/\s+/);
  for (const token of parts) {
    const parsed = parseHostPort(token);
    if (parsed) return parsed;
  }
  return null;
}

export function parseNetstat(text: string): ParsedSocket[] {
  const out: ParsedSocket[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !/^TCP\b/i.test(line)) continue;
    if (!/LISTENING/i.test(line)) continue;
    const match = /^TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)/i.exec(line);
    if (!match) continue;
    const parsed = parseHostPort(match[1]);
    if (!parsed) continue;
    out.push({
      port: parsed.port,
      address: parsed.address,
      pid: Number(match[2]),
      process: null,
    });
  }
  return out;
}

export function parseTasklistCsv(text: string): Map<number, string> {
  const names = new Map<number, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.toLowerCase().startsWith('"image name"')) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 2) continue;
    const pid = Number(cols[1]);
    if (!Number.isInteger(pid)) continue;
    names.set(pid, cols[0]);
  }
  return names;
}

export type TasklistServiceRow = {
  image: string;
  pid: number;
  services: string[];
};

export function parseTasklistSvcCsv(text: string): TasklistServiceRow[] {
  const rows: TasklistServiceRow[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.toLowerCase().startsWith('"image name"')) continue;
    if (/^INFO:/i.test(line) || /No tasks are running/i.test(line)) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 3) continue;
    const pid = Number(cols[1]);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const svc = cols[2]?.trim() ?? '';
    const services =
      !svc || svc === 'N/A' ? [] : svc.split(',').map((name) => name.trim()).filter(Boolean);
    rows.push({ image: cols[0], pid, services });
  }
  return rows;
}

export function parseSystemdCgroup(text: string): string | null {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const unified = /^0::(.*)$/.exec(line);
    const path = unified ? unified[1] : line.replace(/^\d+:[^:]*:/, '');
    const system = /\/system\.slice\/([^/]+)/.exec(path);
    if (system) return system[1];
  }
  return null;
}

export function parseWmicProcess(text: string): Map<
  number,
  { name: string | null; command: string | null; executablePath: string | null }
> {
  const out = new Map<
    number,
    { name: string | null; command: string | null; executablePath: string | null }
  >();
  const rows = parseCsvTable(text);
  for (const row of rows) {
    const pid = Number(row.ProcessId ?? row.PID ?? '');
    if (!Number.isInteger(pid) || pid <= 0) continue;
    out.set(pid, {
      name: emptyToNull(row.Name ?? row.Caption),
      command: emptyToNull(row.CommandLine),
      executablePath: emptyToNull(row.ExecutablePath),
    });
  }
  return out;
}

export function parseCimJson(text: string): Map<
  number,
  { name: string | null; command: string | null; executablePath: string | null }
> {
  const out = new Map<
    number,
    { name: string | null; command: string | null; executablePath: string | null }
  >();
  const trimmed = text.trim();
  if (!trimmed) return out;
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return out;
  }
  const rows = Array.isArray(data) ? data : [data];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const pid = Number(rec.ProcessId);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    out.set(pid, {
      name: emptyToNull(typeof rec.Name === 'string' ? rec.Name : null),
      command: emptyToNull(typeof rec.CommandLine === 'string' ? rec.CommandLine : null),
      executablePath: emptyToNull(
        typeof rec.ExecutablePath === 'string' ? rec.ExecutablePath : null,
      ),
    });
  }
  return out;
}

export function parseProcNet(text: string, ipVersion: 4 | 6): Array<{
  port: number;
  address: string;
  inode: string;
}> {
  const out: Array<{ port: number; address: string; inode: string }> = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('sl')) continue;
    const cols = line.split(/\s+/);
    // local_address, rem_address, st, ... inode at index 9
    if (cols.length < 10) continue;
    const st = cols[3];
    if (st.toLowerCase() !== '0a') continue;
    const [addrHex, portHex] = cols[1].split(':');
    if (!addrHex || !portHex) continue;
    const port = parseInt(portHex, 16);
    if (!Number.isInteger(port) || port <= 0) continue;
    const address = ipVersion === 4 ? parseHexIpv4(addrHex) : parseHexIpv6(addrHex);
    out.push({ port, address, inode: cols[9] });
  }
  return out;
}

export function parseHostPort(value: string): { address: string; port: number } | null {
  const cleaned = value.trim();
  if (!cleaned) return null;
  const idx = cleaned.lastIndexOf(':');
  if (idx <= 0) return null;
  let address = cleaned.slice(0, idx);
  const port = Number(cleaned.slice(idx + 1));
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (address.startsWith('[') && address.endsWith(']')) {
    address = address.slice(1, -1);
  }
  if (address === '*') address = '0.0.0.0';
  return { address, port };
}

export function parseHexIpv4(hex: string): string {
  const bytes = hex.match(/../g);
  if (!bytes || bytes.length !== 4) return '0.0.0.0';
  return bytes
    .reverse()
    .map((b) => String(parseInt(b, 16)))
    .join('.');
}

export function parseHexIpv6(hex: string): string {
  if (hex.length !== 32) return '::';
  const groups: string[] = [];
  for (let word = 0; word < 4; word += 1) {
    const slice = hex.slice(word * 8, word * 8 + 8);
    const bytes = slice.match(/../g);
    if (!bytes) continue;
    bytes.reverse();
    groups.push(bytes[0] + bytes[1], bytes[2] + bytes[3]);
  }
  const hextets = groups.map((g) => g.toLowerCase().replace(/^0+/, '') || '0');
  const mapped = mappedIpv4(hextets);
  if (mapped) return mapped;
  return compressIpv6(hextets);
}

function mappedIpv4(hextets: string[]): string | null {
  // ::ffff:a.b.c.d after word-endian parse may look like 0:0:0:0:0:ffff:x:y
  if (hextets.length !== 8) return null;
  const prefix = hextets.slice(0, 5).every((h) => h === '0');
  if (!prefix || hextets[5] !== 'ffff') return null;
  const hi = parseInt(hextets[6], 16);
  const lo = parseInt(hextets[7], 16);
  if (Number.isNaN(hi) || Number.isNaN(lo)) return null;
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function compressIpv6(hextets: string[]): string {
  let bestStart = -1;
  let bestLen = 0;
  let start = -1;
  let len = 0;
  for (let i = 0; i <= hextets.length; i += 1) {
    if (i < hextets.length && hextets[i] === '0') {
      if (start === -1) start = i;
      len += 1;
    } else {
      if (len > bestLen) {
        bestStart = start;
        bestLen = len;
      }
      start = -1;
      len = 0;
    }
  }
  if (bestLen < 2) return hextets.join(':');
  const head = hextets.slice(0, bestStart).join(':');
  const tail = hextets.slice(bestStart + bestLen).join(':');
  return `${head}::${tail}`;
}

export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseCsvTable(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  let headerIndex = 0;
  while (headerIndex < lines.length && !lines[headerIndex].includes(',')) {
    headerIndex += 1;
  }
  const header = parseCsvLine(lines[headerIndex] ?? '').map((h) => h.replace(/^\uFEFF/, ''));
  const rows: Array<Record<string, string>> = [];
  for (const line of lines.slice(headerIndex + 1)) {
    const cols = parseCsvLine(line);
    const row: Record<string, string> = {};
    for (let i = 0; i < header.length; i += 1) {
      row[header[i]] = cols[i] ?? '';
    }
    rows.push(row);
  }
  return rows;
}

function emptyToNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'NULL' || trimmed === '(null)') return null;
  return trimmed;
}
