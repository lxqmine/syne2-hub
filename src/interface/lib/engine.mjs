// 引擎：只做四件事——拼 URL、请平台补认证、发请求、按层判错。
// 平台差异全部在 clients/<平台>/src/auth.mjs 里，引擎不认识"哪家是 B 站"。

// @ts-check
import { appendFileSync } from 'node:fs';
import { getSecret } from '../../../tools/secrets/lib.mjs';
import { join } from 'node:path';
import { UA } from './session.mjs';

const fail = (layer, msg, opts) => { const e = new Error(`${layer}: ${msg}`); e.layer = layer; if (opts && opts.retryable) e.retryable = true; if (opts && opts.status) e.status = opts.status; throw e; };
const safeJson = (t) => { try { return JSON.parse(t); } catch { return t; } };
// 截断：字符串直接切；对象序列化后再切，并留下标记，免得调用方以为拿到的是全量。
// 之前只对字符串生效，而九家平台的响应都解析成对象了 —— 那条"超 4000 字截断"是假的。
// 截断是要的（记录不存整页），但只留 preview 会连带截掉"这份响应里有几个条目"——
// 探活就会把"有 20 条"报成 0 条，看起来像平台空了。所以截断时把数组长度一并留下。
function arrayLens(data, limit = 5) {
  const out = [];
  const walk = (v, path, depth) => {
    if (depth > 4 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      if (v.length) out.push({ path: path || '(root)', len: v.length });
      return;
    }
    for (const [k, x] of Object.entries(v)) walk(x, path ? path + '.' + k : k, depth + 1);
  };
  walk(data, '', 0);
  return out.sort((a, b) => b.len - a.len).slice(0, limit);
}

function capBody(data, limit = 4000) {
  if (typeof data === 'string') return data.length > limit ? `${data.slice(0, limit)}…（截断）` : data;
  if (!data || typeof data !== 'object') return data;
  const s = JSON.stringify(data);
  if (!s || s.length <= limit) return data;
  return { __truncated: true, originalChars: s.length, arrays: arrayLens(data), preview: s.slice(0, limit) };
}


export function qs(params = {}) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.append(k, String(v));
  return u.toString();
}

const HEADERS_OF_INTEREST = [
  'content-type', 'bili-status-code', 'x-tt-trace-id', 'x-ratelimit-limit-1', 'x-ratelimit-remaining-1',
  'x-bili-trace-id', 'x-bili-metadata-ip-region', 'x-cache-webcdn', 'www-authenticate', 'x-ms-token', 'x-trace-id',
];

export function makeEngine({ root, session, clients, config = {}, fetchImpl = fetch }) {
  const byKey = new Map(clients.map((c) => [c.key, c]));

  // ---- 三个策略：限流、冷却、重试 ----
  // 都是本地状态，不新增服务、不新增依赖。默认值保守到"不会误伤正常调用"。
  const RL = { perMin: 30, burst: 5, ...(config.rate || {}) };
  const CD = { blocked: 5 * 60000, limited: 30000, upstream: 5 * 60000, offline: 10000, ...(config.cooldown || {}) };
  const RT = { max: 1, backoffMs: 300, ...(config.retry || {}) };
  const buckets = new Map();   // platform -> {tokens, at}
  const cooling = new Map();   // platform -> 到什么时候为止

  // 令牌桶：40 次/分不是平台给的，是我们自己给自己划的线。
  // 超了立刻报 budget 并给出等多久，不要打到平台侧去换 429——429 会连带冷却，代价更大。
  function takeToken(key) {
    if (RL.perMin === 0) return;
    const now = Date.now();
    const b = buckets.get(key) || { tokens: RL.burst, at: now };
    b.tokens = Math.min(RL.burst, b.tokens + ((now - b.at) / 60000) * RL.perMin);
    b.at = now;
    if (b.tokens < 1) {
      buckets.set(key, b);
      const waitMs = Math.ceil(((1 - b.tokens) * 60000) / RL.perMin);
      fail('budget', `${key} 触发本地限流（${RL.perMin}/min，桶 ${RL.burst}）：${waitMs}ms 后再来`);
    }
    b.tokens -= 1;
    buckets.set(key, b);
  }

  const cool = (key, ms) => cooling.set(key, Date.now() + ms);

  function checkCooldown(key) {
    const until = cooling.get(key);
    if (!until) return;
    const left = until - Date.now();
    if (left <= 0) { cooling.delete(key); return; }
    fail('block', `${key} 冷却中（还剩 ${Math.ceil(left / 1000)}s）：上一轮被挡/被限流，别连着打`);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const idempotent = (method, spec) => method === 'GET' || spec.idempotent === true;

  // 重试只碰两件事：上游故障（5xx）与超时。403/412/429 一律不重试——
  // 它们的正确动作是补凭据、换指纹、退避，不是再来一次。
  async function withPolicy(key, method, spec, once) {
    const maxAttempts = 1 + Math.max(0, RT.max);
    for (let attempt = 1; ; attempt++) {
      takeToken(key);
      if (attempt === 1) checkCooldown(key); // 重试不查冷却：5xx 的冷却要是挡住自己的重试，等于没重试
      try {
        return await once();
      } catch (e) {
        const layer = e && e.layer;
        if (layer === 'block' && /冷却/.test(e.message || '')) throw e;
        const retryable = (layer === 'upstream' || e.retryable === true) && idempotent(method, spec);
        if (retryable && attempt < maxAttempts) { await sleep(RT.backoffMs * attempt); continue; }
        if (e && (layer === 'upstream' || e.retryable)) cool(key, CD.upstream); // 冷却只在最后一次失败后落下
        throw e;
      }
    }
  }

  async function call(key, id, opts = {}) {
    const client = byKey.get(key);
    if (!client) fail('api', `未知平台 ${key}；已装：${[...byKey.keys()].join(', ')}（加平台=建 clients/${key}/ 目录）`);
    const spec = client.endpoints[id];
    if (!spec) fail('api', `未知 endpoint ${key}.${id}；可用：${Object.keys(client.endpoints).join(', ')}（改 clients/${key}/src/endpoints.mjs）`);
    // 有些平台整条协议不是 HTTP（westock 是 MCP，走 CLI）——交给客户端自己
    if (typeof client.invoke === 'function') return client.invoke({ id, spec, opts, config, fail, root, session, getSecret });
    // 单条端点也可以声明走别的通道：via:'html' = 取页面自己解析（小红书 SSR），via:'browser' = 开浏览器让页面自签（抖音详情）
    // 为什么放在这里：签名算法在页面里，引擎不该知道它；客户端知道，所以由客户端提供 via_<通道> 函数
    if (spec.via && typeof client[`via_${spec.via}`] === 'function') {
      return client[`via_${spec.via}`]({ id, spec, opts, config, fail, root, session, getSecret });
    }
    // 结构缺项要在这里挡住：少了 host/path 会拼出 https://undefined/x —— 那是最难查的一类错
    if (!spec.host || typeof spec.host !== 'string') fail('input', `${key}.${id} 缺 host（改 clients/${key}/src/endpoints.mjs）`);
    if (!spec.path || spec.path[0] !== '/') fail('input', `${key}.${id} 的 path 必须以 / 开头，现在 ${JSON.stringify(spec.path)}`);

    const method = (opts.method || spec.method || 'GET').toUpperCase();
    let params = { ...(spec.params || {}), ...(opts.params || {}) };
    const headers = { 'user-agent': UA };
    let body;
    let form = spec.form ? { ...spec.form } : null;
    let json = spec.json ? { ...spec.json } : null;
    if (opts.form) form = { ...(form || {}), ...opts.form };
    if (opts.body) json = { ...(json || {}), ...opts.body };
    let path = spec.path;

    // 凭据：endpoint 只声明"要哪一个"，取值顺序 金库 > 环境变量。
    // 这样加一个带 token 的平台 = endpoints 里写一行 secret + 往金库放一条，不改引擎、不改客户端。
    if (spec.secret) {
      const fromVault = getSecret(root, spec.secret, { silent: true });
      const envName = spec.secret.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
      const value = fromVault || process.env[envName];
      if (!value) fail('auth', `缺凭据 ${spec.secret}（金库或 ${envName}），先 node tools/secrets/cli.mjs set ${spec.secret} <值>`);
      if (spec.secretIn === 'query') params[spec.secretParam || 'token'] = value;
      else headers[(spec.secretHeader || 'authorization').toLowerCase()] = `${spec.secretPrefix ?? 'Bearer '}${value}`;
    }

    // 平台自己往里加东西（cookie / 签名 / 公共 query / 令牌）
    if (typeof client.prepare === 'function') {
      const out = await client.prepare({
        id, spec, opts, params, headers, json, form,
        session, config, fetchImpl, fail,
      });
      if (out) {
        if (out.params) params = out.params;
        if (out.json) json = out.json;
        if (out.form) form = out.form;
        if (out.path) path = out.path;
        Object.assign(headers, out.headers || {});
      }
    }

    if (opts.path) for (const [k, v] of Object.entries(opts.path)) path = path.replace(`:${k}`, encodeURIComponent(v));
    if (/:/.test(path)) fail('api', `路径参数没给全：${path}`);

    if (json) { body = JSON.stringify(json); headers['content-type'] = 'application/json'; }
    else if (form) { body = qs(form); headers['content-type'] = 'application/x-www-form-urlencoded'; }

    const query = qs(params);
    const url = `https://${spec.host}${path}${query ? `?${query}` : ''}`;

    const timeoutMs = opts.timeoutMs || config.timeoutMs || 15000;
    async function once() {
      let res; let text;
      try {
        res = await fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
        text = await res.text();
      } catch (e) {
        if (e.name === 'TimeoutError' || e.name === 'AbortError') {
          fail('budget', `超时（${timeoutMs}ms）：平台没在窗口里回，按可重试处理`, { retryable: true });
        }
        fail('block', `请求没到（${e.name}：${e.message}）`);
      }

      const picked = {};
      for (const h of HEADERS_OF_INTEREST) { const v = res.headers.get(h); if (v) picked[h] = v; }
      const bytes = Buffer.byteLength(text, 'utf8');

      // 状态码只说明 HTTP 成没成；业务成没成看信封
      if (res.status === 412) { cool(key, CD.blocked); fail('block', `412（WAF，body ${bytes}B）：签名/指纹/频率，冷却 ${Math.round(CD.blocked / 1000)}s`, { status: 412 }); }
      if (res.status === 432) fail('auth', `432 anti-bot（body ${bytes}B）`, { status: 432 });
      if (res.status === 401) fail('auth', `401 ${text.slice(0, 120)}`, { status: 401 });
      if (res.status === 403) {
        const risk = /uifid|风控|风险|-352|v_voucher/i.test(text);
        fail(risk ? 'sign' : 'auth', `403${risk ? '（风控/签名）' : ''}（body ${bytes}B）：${text.slice(0, 100)}`, { status: 403 });
      }
      if (res.status === 429) {
        const left = res.headers.get('x-ratelimit-remaining-1');
        cool(key, CD.limited);
        fail('budget', `429 限流（body ${bytes}B${left ? `，剩余 ${left}` : ''}）：退避后再来，别硬打；冷却 ${Math.round(CD.limited / 1000)}s`, { status: 429 });
      }
      if (res.status >= 500) fail('upstream', `${res.status} 上游故障（body ${bytes}B）：平台侧问题，先冷却再试`, { status: res.status });
      return { res, text, picked, bytes };
    }

    const { res, text, picked, bytes } = await withPolicy(key, method, spec, once);

    const data = safeJson(text);
    const appCode = (() => {
      if (data && typeof data === 'object') {
        for (const k of ['code', 'ret', 'errno', 'error_code']) if (k in data) return data[k];
        if (data.ok !== undefined) return data.ok === true || data.ok === 1 ? 0 : 1;
        if (data.data && typeof data.data === 'object' && 'errorCode' in data.data) return data.data.errorCode;
      }
      return null;
    })();

    // 成功码不是处处都 0：东财快讯回的是字符串 "1"，掘金回 0，微博干脆没有 code。
    // 端点可以写 `okCodes: ["1"]` 覆盖默认判据；不写就还是"0 或 true 才算成"。
    const okSet = Array.isArray(spec.okCodes) ? spec.okCodes.map((c) => String(c)) : null;
    const okApp = appCode === null
      ? true
      : okSet
        ? okSet.includes(String(appCode))
        : appCode === 0 || appCode === true;

    return {
      ok: okApp,
      appCode, platform: key, endpoint: id, method, url, status: res.status, bytes,
      headers: picked,
      body: capBody(data, opts.maxChars || spec.maxChars || 4000),
    };
  }

  // 遥测：唯一落盘点。所有调用（工具、检查面、维护者探活）都从这里过，
  // 所以记录不会出现"两条通道各写一半"。只记成败与耗时，不记参数、不记响应体。
  // 同一次调用只许落一行。评审时在账里翻出 25 组"同毫秒同耗时"的重复行，
  // 说明有第二个写入方（或同一次调用被记了两遍）；这里按指纹挡一道，
  // 挡掉的是重复，不是调用——调用本身的次数以 ms 不同为准。
  const written = new Set();
  function recordCall(row) {
    if (config.telemetry === false) return; // 测试与压测不许污染生产记录
    try {
      const line = { ts: new Date().toISOString(), source: 'engine', empty: null, ...row };
      // SOCIAL_RECORD 让测试/压测把记录写到别处，别污染生产账（这条是被 794 行假平台教出来的）
      const fp = line.ts + line.platform + line.action + line.ms;
      if (written.has(fp)) return;
      written.add(fp);
      if (written.size > 5000) written.clear();
      const file = process.env.SOCIAL_RECORD || join(root, '.social', 'calls.jsonl');
      appendFileSync(file, JSON.stringify(line) + String.fromCharCode(10), 'utf8');
    } catch {
      // 允许吞：记录失败不该让调用本身失败；缺行会在维护者简报里表现为"次数对不上"
    }
  }

  async function tracedCall(key, id, opts = {}) {
    const t0 = Date.now();
    try {
      const r = await call(key, id, opts);
      recordCall({ platform: key, action: id, ok: r.ok !== false, layer: null, ms: Date.now() - t0 });
      return r;
    } catch (e) {
      recordCall({ platform: key, action: id, ok: false, layer: e.layer || 'runtime', ms: Date.now() - t0 });
      throw e;
    }
  }

  return { call: tracedCall, clients: byKey };
}
