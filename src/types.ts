export type Warning = {
  code: string;
  message: string;
};

export type RawListener = {
  port: number;
  address: string;
  pid: number | null;
  process: string | null;
  command: string | null;
  cwd: string | null;
};

export type Listener = {
  port: number;
  addresses: string[];
  pid: number | null;
  process: string | null;
  command: string | null;
  cwd: string | null;
  project: string;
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
