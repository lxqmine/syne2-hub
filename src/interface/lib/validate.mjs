// @ts-check
/// <reference path="./types.d.ts" />
// 加载期校验：宁可起不来，也别带着打错的端点跑。
// 规则住在 schema.mjs，这里只做"跨字段"的检查（key 与目录名、endpointCount 与真实条数）。
import { PLATFORM_SCHEMA, ENDPOINT_SCHEMA, SECRET_NS, checkShape } from './schema.mjs';

const METHOD_DEFAULT = 'GET';

export function validateClient(meta, client, dirName) {
  const errs = [];
  const key = meta?.key || dirName;

  // 1) 描述文件按 schema 查（字段在不在、类型、枚举、长度）
  errs.push(...checkShape(meta, PLATFORM_SCHEMA, ''));

  // 2) 跨字段：key 必须等于目录名，否则工具名/记录/覆盖表会各说各话
  if (key !== dirName) errs.push(`key(${key}) 与目录名(${dirName}) 不一致——工具名、记录、覆盖表都用 key，必须同名`);

  // 3) 动作表：每条按 ENDPOINT_SCHEMA 查，再查动作名与 secret 命名空间
  const eps = client && client.endpoints;
  if (!eps || typeof eps !== 'object' || !Object.keys(eps).length) {
    errs.push('src/index.mjs 没有导出 endpoints');
    return { key, errs };
  }
  for (const [id, spec] of Object.entries(eps)) {
    const at = `${key}.${id}`;
    if (!/^[a-z][a-z0-9_]*$/.test(id)) errs.push(`${at}: 动作名只许小写字母/数字/下划线（记录与覆盖表靠它对齐）`);
    if (!spec || typeof spec !== 'object') { errs.push(`${at}: 不是对象`); continue; }
    errs.push(...checkShape({ method: METHOD_DEFAULT, ...spec }, ENDPOINT_SCHEMA, at));
    const ns = spec.secret ? String(spec.secret).split('/')[0] : null;
    if (ns && !SECRET_NS.includes(ns)) errs.push(`${at}: secret 命名空间未知 ${ns}（金库只有 ${SECRET_NS.join('/')} 这些）`);
  }

  // 4) 声明条数必须等于真实条数（两边只能有一个真值）
  const declared = meta?.endpointCount;
  const actual = Object.keys(eps).length;
  if (typeof declared === 'number' && declared !== actual) errs.push(`endpointCount=${declared} 但实际 ${actual} 条——两边只能有一个真值`);

  return { key, errs };
}

export function assertClients(list) {
  const all = [];
  for (const c of list) {
    const { errs } = validateClient(c, c, c.key);
    if (errs.length) all.push(...errs.map((e) => `[${c.key}] ${e}`));
  }
  if (all.length) {
    const sep = String.fromCharCode(10) + "  - ";
    const e = new Error(`客户端校验失败（${all.length} 处）：` + sep + all.join(sep));
    e.layer = "input";
    throw e;
  }
}
