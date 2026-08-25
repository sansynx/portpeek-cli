export type Warning = {
  code: string;
  message: string;
};

export type StopAdvice = 'ok' | 'risky' | 'no';

export type RawListener = {
  port: number;
  address: string;
  pid: number | null;
  process: string | null;
  command: string | null;
  cwd: string | null;
  service: string | null;
};

export type Listener = {
  port: number;
  addresses: string[];
  pid: number | null;
  process: string | null;
  command: string | null;
  cwd: string | null;
  project: string;
  service: string | null;
  stop: StopAdvice;
  stopReason: string;
};

export type DiscoverResult = {
  listeners: Listener[];
  warnings: Warning[];
};

export type AdapterResult = {
  listeners: RawListener[];
  warnings: Warning[];
};

export type PortAdapter = {
  listListeners(): Promise<AdapterResult>;
};
