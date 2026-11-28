export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export const METHODS: Method[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export interface KV {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface RequestSpec {
  id: string;
  name: string;
  method: Method;
  url: string;
  headers: KV[];
  body: string;
  bearer: string;
}

export interface ResponseData {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  headers: [string, string][];
  body: string;
  isJson: boolean;
  mock: boolean;
}

export interface HistoryItem {
  id: string;
  at: number;
  method: Method;
  url: string;
  status: number;
  ms: number;
  spec: RequestSpec;
}

export type Env = Record<string, string>;
