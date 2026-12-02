// @ts-check
// 声明式的平台描述 schema：字段、类型、约束都写在这里，校验器只认 schema。
// 目的只有一个——加字段时改 schema，不改校验逻辑（少打补丁）。
export const PLATFORM_SCHEMA = {
  type: 'object',
  required: ['key', 'label', 'auth', 'loss'],
  fields: {
    key: { type: 'string', pattern: /^[a-z][a-z0-9_]*$/, note: '必须等于目录名；工具名/记录/覆盖表都靠它' },
    label: { type: 'string', minLen: 1, maxLen: 40 },
    // 鉴权常常是组合，例如 cookie+wbi、none+argsign、visitor+cookie；用“小写词 + 加号”表达
    auth: { type: 'string', pattern: /^[a-z][a-z0-9-]*(?:[+][a-z][a-z0-9-]*)*$/, note: '组合用 + 连接，如 cookie+wbi' },
    loss: { type: 'array', of: 'string', minLen: 3, maxLen: 8, note: '这个函子丢了什么，至少 3 条' },
    endpointCount: { type: 'number', int: true, min: 0, optional: true, note: '写了就要等于真实条数' },
    homepage: { type: 'string', optional: true },
    note: { type: 'string', maxLen: 200, optional: true },
    actions: { type: 'object', optional: true, note: '已废弃：能力只从 src/endpoints.mjs 派生' },
  },
};

export const ENDPOINT_SCHEMA = {
  type: 'object',
  required: ['host', 'path'],
  fields: {
    host: { type: 'string', minLen: 3 },
    path: { type: 'string', minLen: 1 },
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'], optional: true },
    v: { type: 'number', enum: [0, 1], note: '0=未验 1=实测' },
    secret: { type: 'string', pattern: /^[a-z][a-z0-9-]*\/[A-Za-z0-9._/-]+$/, optional: true, note: '命名空间/名字' },
    note: { type: 'string', maxLen: 200, optional: true },
    params: { type: 'object', optional: true },
    headers: { type: 'object', optional: true },
  },
};

export const SECRET_NS = ['social', 'wx', 'mini', 'push', 'x', 'youtube', 'weibo', 'bilibili', 'douyin', 'iqiyi', 'tencent', 'westock', 'xiaohongshu', 'juejin'];

/** 通用：按 schema 校验一个对象，返回错误文案数组（不带前缀）。 */
export function checkShape(value, schema, at = '') {
  const errs = [];
  const p = (k) => (at ? `${at}.${k}` : k);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errs.push(`${at || '值'}: 应为对象`);
    return errs;
  }
  for (const k of schema.required || []) {
    if (!(k in value) || value[k] === undefined || value[k] === null) errs.push(`${at || ''} 缺 ${k}${schema.fields[k]?.note ? `（${schema.fields[k].note}）` : ''}`);
  }
  for (const [k, rule] of Object.entries(schema.fields || {})) {
    const v = value[k];
    if (v === undefined || v === null) {
      if (!rule.optional) errs.push(`${p(k)} 缺（必需）`);
      continue;
    }
    const t = rule.type || 'string';
    if (t === 'string' && typeof v !== 'string') { errs.push(`${p(k)} 应为字符串`); continue; }
    if (t === 'number' && typeof v !== 'number') { errs.push(`${p(k)} 应为数字`); continue; }
    if (t === 'array' && !Array.isArray(v)) { errs.push(`${p(k)} 应为数组`); continue; }
    if (t === 'object' && (typeof v !== 'object' || Array.isArray(v))) { errs.push(`${p(k)} 应为对象`); continue; }
    if (rule.pattern && typeof v === 'string' && !rule.pattern.test(v)) errs.push(`${p(k)} 格式不对：${v}${rule.note ? `（${rule.note}）` : ''}`);
    if (rule.enum && !rule.enum.includes(v)) errs.push(`${p(k)}=${v} 不在允许值 ${rule.enum.join('|')} 里`);
    if (rule.minLen && typeof v === 'string' && v.length < rule.minLen) errs.push(`${p(k)} 太短（<${rule.minLen}）`);
    if (rule.maxLen && typeof v === 'string' && v.length > rule.maxLen) errs.push(`${p(k)} 太长（>${rule.maxLen}）`);
    if (rule.minLen && Array.isArray(v) && v.length < rule.minLen) errs.push(`${p(k)} 至少 ${rule.minLen} 条`);
    if (rule.maxLen && Array.isArray(v) && v.length > rule.maxLen) errs.push(`${p(k)} 最多 ${rule.maxLen} 条`);
    if (rule.int && typeof v === 'number' && !Number.isInteger(v)) errs.push(`${p(k)} 应为整数`);
    if (rule.min !== undefined && typeof v === 'number' && v < rule.min) errs.push(`${p(k)} 小于 ${rule.min}`);
    if (rule.of === 'string' && Array.isArray(v) && v.some((x) => typeof x !== 'string')) errs.push(`${p(k)} 里每项都应是字符串`);
  }
  return errs;
}
