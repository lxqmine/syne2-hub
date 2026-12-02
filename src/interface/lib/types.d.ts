// 社交中间件的类型说明（只用于编辑器与可选的 tsc，不影响运行）。
// 用 JSDoc 在这些模块里引用，例如：/** @type {import("./types").Adapter} */

export type Layer = "auth" | "sign" | "api" | "input" | "upstream" | "budget" | "runtime";

export interface EndpointSpec {
  host: string;
  path: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  v?: 0 | 1;
  secret?: string;
  params?: Record<string, unknown>;
  headers?: Record<string, string>;
  note?: string;
}

export interface PlatformMeta {
  key: string;
  label: string;
  auth: string;
  loss: string[];
  endpointCount?: number;
  homepage?: string;
  note?: string;
}

export interface Adapter extends PlatformMeta {
  endpoints: Record<string, EndpointSpec>;
  sign?: (params: Record<string, unknown>, ctx: unknown) => Record<string, unknown>;
  auth?: (req: unknown, ctx: unknown) => unknown;
}

export interface CallResult {
  ok: boolean;
  platform: string;
  action: string;
  status?: number;
  ms: number;
  empty?: boolean | null;
  items?: number;
  where?: string;
  body?: unknown;
  layer?: Layer;
  message?: string;
}
