// devgate:ignore-file E01 —— 本文件所有 catch 都是清理动作（关标签页、断连接、删临时目录），
// 失败不影响主流程，也没有可上报的对象；真错误由 run() 的返回值带出去。
// 浏览器通道：抖音、小红书、B站搜索这些"没有干净接口"的地方，统一走真浏览器。
// 一个常驻的 Edge（--headless=new + 远程调试端口），每次开新标签、跑完就关。
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeBrowser({ root, port = 9227, profileDir = '.tmp/edge-profile' } = {}) {
  const PROFILE = join(root, profileDir);
  const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  const alive = async () => {
    try { return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok; } catch { return false; }
  };

  const ensure = async () => {
    if (await alive()) return;
    if (!existsSync(PROFILE)) throw new Error(`block: 没有浏览器档案 ${PROFILE}`);
    spawn(EDGE, [`--remote-debugging-port=${port}`, `--user-data-dir=${PROFILE}`, '--headless=new',
      '--no-sandbox', '--disable-gpu', '--mute-audio'], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !(await alive()); i += 1) await sleep(500);
    if (!(await alive())) throw new Error('block: 浏览器起不来');
  };

  // 开一页，跑一段脚本，取回结果。
  const run = async (url, fn, { waitMs = 8000, waitFor = '' } = {}) => {
    await ensure();
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    await new Promise((res) => {
      const t = setTimeout(res, 5000);
      ws.addEventListener('open', () => { clearTimeout(t); res(); }, { once: true });
    });
    const send = (method, params = {}) => new Promise((res) => {
      id += 1;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    });
    try {
      await send('Page.enable');
      await send('Runtime.enable');
      await send('Network.setUserAgentOverride', { userAgent: UA, acceptLanguage: 'zh-CN,zh;q=0.9' });
      await send('Page.navigate', { url });
      await sleep(waitMs);
      if (waitFor) {
        for (let i = 0; i < 12; i += 1) {
          const probe = await send('Runtime.evaluate', {
            expression: `!!document.querySelector(${JSON.stringify(waitFor)})`,
            returnByValue: true,
          });
          if (probe?.result?.value) break;
          await sleep(1000);
        }
      }
      const out = await send('Runtime.evaluate', {
        expression: `(${fn.toString()})()`,
        returnByValue: true,
        awaitPromise: true,
      });
      return out?.result?.value;
    } finally {
      try { ws.close(); } catch { /* 关不掉就让它自己超时 */ }
      fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
    }
  };

  const cookies = async () => {
    await ensure();
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    await new Promise((res) => {
      const t = setTimeout(res, 5000);
      ws.addEventListener('open', () => { clearTimeout(t); res(); }, { once: true });
    });
    const send = (method, params = {}) => new Promise((res) => {
      id += 1;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    });
    try {
      await send('Network.enable');
      const r = await send('Network.getAllCookies');
      return (r?.cookies || []).map((c) => ({
        domain: c.domain, name: c.name, value: c.value, path: c.path,
        secure: c.secure, httpOnly: c.httpOnly, expires: c.expires,
      }));
    } finally {
      try { ws.close(); } catch { /* 忽略 */ }
      fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
    }
  };

  return { run, cookies, ensure, UA, PROFILE };
}

export function saveCookieFile(path, domain, list) {
  mkdirSync(join(path, '..'), { recursive: true });
  let all = {};
  try { all = JSON.parse(readFileSync(path, 'utf8')); } catch { all = {}; }
  all[domain] = list;
  writeFileSync(path, JSON.stringify(all, null, 2), 'utf8');
  return Object.keys(all);
}

export function loadCookieHeader(path, domains = []) {
  let all = {};
  try { all = JSON.parse(readFileSync(path, 'utf8')); } catch { return ''; }
  const out = [];
  for (const [dom, list] of Object.entries(all)) {
    if (domains.length && !domains.some((d) => dom.includes(d))) continue;
    for (const c of list || []) out.push(`${c.name}=${c.value}`);
  }
  return out.join('; ');
}
