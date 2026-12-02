// 万用表：对每个平台真打一发，量通不通、多快、有没有料。
// 只读、不改平台数据；每次测量写一行到 .social/calls.jsonl（不含正文、不含 token）。
import { existsSync, appendFileSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadClients } from '../../plugins/dsh-social/lib/loader.mjs';
import { makeSession } from '../../plugins/dsh-social/lib/session.mjs';
import { makeEngine } from '../../plugins/dsh-social/lib/engine.mjs';
import { findRoot } from '../../plugins/dsh-social/lib/root.mjs';

const ROOT = findRoot();
const CALLS = join(ROOT, '.social', 'calls.jsonl');

// 各平台的读动作方言不同，先按"最像热榜/列表"的名字挑，挑不到再退回第一个已验证的 GET。
const READ_PREFERENCE = ['hot', 'popular', 'feed', 'categories', 'ranking', 'trending', 'home', 'list', 'search', 'quote', 'fast', 'news'];
const isWrite = (id) => /(create|destroy|like|coin|triple|follow|unfollow|modify|reply|comment_create|send|post)/.test(id);

export function pickAction(actions, verified) {
  const pool = (verified && verified.length ? verified : actions).filter((a) => !isWrite(a));
  for (const p of READ_PREFERENCE) if (pool.includes(p)) return p;
  return pool[0] || null;
}

// 数“有没有料”：递归找最长的数组，并记下它在哪（这样“空”是可核的，不是猜的）。
// 依据 REQ v2 R14：空不等于没有，必须能说出“我查的是哪条路径”。
export function findArray(body, depth = 0, path = '') {
  if (body == null || depth > 3) return null;
  if (Array.isArray(body)) return { n: body.length, path: path || '(根)' };
  if (typeof body !== 'object') return null;
  let best = null;
  for (const [k, v] of Object.entries(body)) {
    const r = findArray(v, depth + 1, path ? `${path}.${k}` : k);
    if (r && (!best || r.n > best.n)) best = r;
  }
  return best;
}

export function countItems(body) {
  if (body && typeof body === 'object' && typeof body.lines === 'number') return { items: body.lines, where: 'lines' };
  // 被截断的响应只剩 preview，直接找数组会数出 0 —— 用引擎留下的数组长度。
  if (body && typeof body === 'object' && body.__truncated && Array.isArray(body.arrays) && body.arrays.length) {
    const top = body.arrays[0];
    return { items: top.len, where: `${top.path}（截断体，按引擎记录的长度）` };
  }
  const hit = findArray(body);
  return hit ? { items: hit.n, where: hit.path } : { items: 0, where: '(无数组)' };
}

export async function makeProbe(root = ROOT) {
  const clients = await loadClients(root);
  const session = makeSession({ dir: join(root, '.social') });
  const engine = makeEngine({ root, session, clients });
  const byKey = new Map(clients.map((c) => [c.key, c]));
  return { root, engine, byKey };
}

export async function probeOne(ctx, platform, action, timeoutMs = 12000, callOpts = {}) {
  const t0 = Date.now();
  const client = ctx.byKey.get(platform);
  if (!client) return { platform, action, ok: false, layer: 'api', ms: 0, items: 0, empty: true, error: '未知平台' };
  const act = action || pickAction(Object.keys(client.endpoints || {}), null);
  if (!act) return { platform, action: null, ok: false, layer: 'api', ms: 0, items: 0, empty: true, error: '没有可用动作' };
  try {
    const timer = new Promise((_, rej) => setTimeout(() => { const e = new Error('timeout'); e.layer = 'budget'; rej(e); }, timeoutMs));
    const r = await Promise.race([ctx.engine.call(platform, act, callOpts), timer]);
    // 单对象接口（例如雪球 quote）本来就没有长数组：这时候“空”是假的，要说“单对象”。
    // 端点用 `single: true` 声明；条目数记 1，料在哪写明。
    const spec = (client.endpoints || {})[act] || {};
    if (spec.single) {
      return { platform, action: act, ok: r.ok !== false, status: r.status, ms: Date.now() - t0, items: 1, where: '单对象（single）', empty: false, layer: r.ok === false ? 'api' : null, appCode: r.appCode ?? null };
    }
    const { items, where } = countItems(r.body);
    return { platform, action: act, ok: r.ok !== false, status: r.status, ms: Date.now() - t0, items, where, empty: items === 0, layer: r.ok === false ? 'api' : null, appCode: r.appCode ?? null };
  } catch (e) {
    return { platform, action: act, ok: false, status: null, ms: Date.now() - t0, items: 0, empty: true, layer: e.layer || 'runtime', error: String(e.message).slice(0, 160) };
  }
}

export function record(root, row) {
  try {
    mkdirSync(join(root, '.social'), { recursive: true });
    const line = { ts: new Date().toISOString(), ...row };
    delete line.error;                    // 记录不存错误正文（可能有响应体片段）
  // 记录由引擎统一写（engine.recordCall）；探活只负责测量，不再自己 append。
  } catch {
    // 允许吞：这是测量工具，落盘失败不该让“测到的东西”消失；失败本身会在 stdout 里可见（记录条数对不上）
  }
}

export function readCalls(root = ROOT, days = 7) {
  if (!existsSync(CALLS)) return [];
  const since = Date.now() - days * 864e5;
  const out = [];
  for (const line of readFileSync(CALLS, 'utf8').split(String.fromCharCode(10))) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (Date.parse(r.ts) >= since) out.push(r);
    } catch {
      // 允许吞：记录只增，坏行通常是被截断的最后一行，不该让整份历史都读不出来
    }
  }
  return out;
}

export function summarize(rows) {
  const okRows = rows.filter((r) => r.ok);
  const byLayer = {};
  for (const r of rows) { const k = r.layer || 'ok'; byLayer[k] = (byLayer[k] || 0) + 1; }
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  const q = (p) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : 0);
  return { n: rows.length, ok: okRows.length, rate: rows.length ? +(okRows.length / rows.length).toFixed(3) : 0, p50: q(0.5), p95: q(0.95), byLayer };
}

export function table(rows) {
  const head = '平台'.padEnd(16) + '动作'.padEnd(12) + '结果'.padEnd(8) + 'ms'.padStart(6) + '  条目  料在哪/层';
  const body = rows.map((r) => [
    String(r.platform).padEnd(16),
    String(r.action || '-').padEnd(12),
    (r.ok ? (r.empty ? '空' : '通') : '不通').padEnd(8),
    String(r.ms).padStart(6),
    String(r.items).padStart(4),
    r.ok ? `  ${r.where || ''}` : `  ${r.layer}`,
  ].join(''));
  return [head, ...body].join('\n');
}

export async function probeAll(root = ROOT, { timeoutMs = 12000, action = null, only = null, doRecord = true, callOpts = {} } = {}) {
  const ctx = await makeProbe(root);
  const platforms = only ? [only] : [...ctx.byKey.keys()];
  const rows = [];
  for (const p of platforms) {
    const row = await probeOne(ctx, p, action, timeoutMs, callOpts);
    rows.push(row);
    if (doRecord) record(root, { platform: row.platform, action: row.action, ok: row.ok, empty: row.empty, items: row.items, ms: row.ms, layer: row.layer });
  }
  return { at: new Date().toISOString(), rows, summary: summarize(rows) };
}

if (process.argv[1] && process.argv[1].endsWith('probe.mjs')) {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  // 带参数的端点是常态（搜索要 keyword、详情要 id）：`--params '{"keyword":"腾讯"}'`
  let callOpts = {};
  const rawParams = get('--params', null);
  if (rawParams) {
    try {
      callOpts = { params: JSON.parse(rawParams) };
    } catch {
      console.error(`--params 不是合法 JSON：${rawParams}`);
      process.exit(2);
    }
  }
  const out = await probeAll(ROOT, {
    timeoutMs: Number(get('--timeout', 12000)),
    action: get('--action', null),
    only: get('--platform', null),
    doRecord: !argv.includes('--no-record'),
    callOpts,
  });
  if (argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
  else { console.log(table(out.rows)); console.log(JSON.stringify(out.summary)); }
}
