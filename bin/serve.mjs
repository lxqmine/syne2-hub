#!/usr/bin/env node
// syne-hub 静态站点（public/ 挂到 8080）+ 健康记录 API（数据在 HEALTH_DIR，默认 /srv/health）。
import { createServer } from 'node:http';
import { readFile, stat, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve(process.env.HUB_ROOT || '/home/ubuntu/syne-hub/public');
const PORT = Number(process.env.HUB_PORT || 8080);
const HEALTH_DIR = process.env.HEALTH_DIR || '/srv/health';
const HEALTH_DATA = join(HEALTH_DIR, 'data');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SECTIONS = new Set(['weights', 'meals', 'events', 'tags']);
const METRICS = new Set(['weight_kg', 'sleep_h', 'water_ml', 'steps', 'mood', 'energy']);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

const sendJson = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
};

const readBody = (req, limit = 1 << 20) =>
  new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch (e) { reject(new Error('invalid json')); }
    });
    req.on('error', reject);
  });

const dayPath = (date) => join(HEALTH_DATA, `${date}.json`);
const emptyDay = (date) => ({
  date,
  metrics: { weight_kg: null, sleep_h: null, water_ml: null, steps: null, mood: null, energy: null },
  weights: [], meals: [], events: [], tags: [], note: '', updated_at: null,
});
const readDay = async (date) => {
  try { return { ...emptyDay(date), ...JSON.parse(await readFile(dayPath(date), 'utf8')) }; }
  catch { return emptyDay(date); }
};
const writeDay = async (rec) => {
  if (!DATE_RE.test(rec.date)) throw new Error('bad date');
  await mkdir(HEALTH_DATA, { recursive: true });
  rec.updated_at = new Date().toISOString();
  const tmp = dayPath(rec.date) + '.tmp';
  await writeFile(tmp, JSON.stringify(rec, null, 2));
  await rename(tmp, dayPath(rec.date));
};

async function handleHealth(req, res, pathname, query) {
  if (pathname === '/health/api/index' && req.method === 'GET') {
    let files = [];
    try { files = await readdir(HEALTH_DATA); } catch { /* 目录还没建 */ }
    const days = [];
    for (const f of files) {
      const m = f.match(/^(\d{4}-\d{2}-\d{2})\.json$/);
      if (!m) continue;
      const rec = await readDay(m[1]);
      days.push({
        date: rec.date,
        weight_kg: rec.metrics?.weight_kg ?? null,
        sleep_h: rec.metrics?.sleep_h ?? null,
        meals: rec.meals?.length ?? 0,
        events: rec.events?.length ?? 0,
        updated_at: rec.updated_at,
      });
    }
    days.sort((a, b) => (a.date < b.date ? 1 : -1));
    return sendJson(res, 200, { days });
  }

  if (pathname === '/health/api/day' && req.method === 'GET') {
    const date = query.get('date') || '';
    if (!DATE_RE.test(date)) return sendJson(res, 400, { error: 'date=YYYY-MM-DD required' });
    return sendJson(res, 200, await readDay(date));
  }

  if (pathname === '/health/api/append' && req.method === 'POST') {
    const b = await readBody(req);
    if (!DATE_RE.test(b.date || '')) return sendJson(res, 400, { error: 'bad date' });
    if (!SECTIONS.has(b.section)) return sendJson(res, 400, { error: 'section must be weights|meals|events|tags' });
    const item = b.item && typeof b.item === 'object' ? b.item : null;
    if (!item) return sendJson(res, 400, { error: 'item required' });
    const rec = await readDay(b.date);
    rec[b.section] = Array.isArray(rec[b.section]) ? rec[b.section] : [];
    rec[b.section].push(item);
    if (b.section === 'weights' && item.kg != null) rec.metrics.weight_kg = Number(item.kg);
    await writeDay(rec);
    return sendJson(res, 200, rec);
  }

  if (pathname === '/health/api/set' && req.method === 'POST') {
    const b = await readBody(req);
    if (!DATE_RE.test(b.date || '')) return sendJson(res, 400, { error: 'bad date' });
    const rec = await readDay(b.date);
    if (b.key === 'note') {
      rec.note = String(b.value ?? '');
    } else if (METRICS.has(b.key)) {
      const v = b.value === '' || b.value == null ? null : Number(b.value);
      if (v != null && Number.isNaN(v)) return sendJson(res, 400, { error: 'numeric value required' });
      rec.metrics[b.key] = v;
      if (b.key === 'weight_kg' && v != null) {
        rec.weights.push({ time: b.time || new Date().toTimeString().slice(0, 5), kg: v });
      }
    } else {
      return sendJson(res, 400, { error: 'unknown key' });
    }
    await writeDay(rec);
    return sendJson(res, 200, rec);
  }

  if (pathname === '/health/api/delete' && req.method === 'POST') {
    const b = await readBody(req);
    if (!DATE_RE.test(b.date || '')) return sendJson(res, 400, { error: 'bad date' });
    if (!SECTIONS.has(b.section)) return sendJson(res, 400, { error: 'bad section' });
    const rec = await readDay(b.date);
    const arr = Array.isArray(rec[b.section]) ? rec[b.section] : [];
    if (typeof b.index === 'number' && b.index >= 0 && b.index < arr.length) arr.splice(b.index, 1);
    rec[b.section] = arr;
    await writeDay(rec);
    return sendJson(res, 200, rec);
  }

  if (pathname === '/health/api/save' && req.method === 'POST') {
    const b = await readBody(req);
    if (!DATE_RE.test(b.date || '')) return sendJson(res, 400, { error: 'bad date' });
    const old = await readDay(b.date);
    const rec = { ...old, ...b, date: b.date };
    if (b.metrics && typeof b.metrics === 'object') rec.metrics = { ...old.metrics, ...b.metrics };
    await writeDay(rec);
    return sendJson(res, 200, rec);
  }

  return sendJson(res, 404, { error: 'unknown health api' });
}

const server = createServer(async (req, res) => {
  try {
    const rawUrl = req.url || '/';
    const pathname = decodeURIComponent(rawUrl.split('?')[0]);
    const query = new URLSearchParams(rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '');

    if (pathname.startsWith('/health/api/')) {
      return await handleHealth(req, res, pathname, query);
    }
    if (pathname === '/health' || pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, root: ROOT, ts: new Date().toISOString() }));
    }

    let p = resolve(ROOT, '.' + pathname);
    if (p !== ROOT && !p.startsWith(ROOT + (ROOT.includes('\\') ? '\\' : '/'))) { res.writeHead(403); res.end('forbidden'); return; }
    const s = await stat(p).catch(() => null);
    if (s?.isDirectory()) p = join(p, 'index.html');
    const buf = await readFile(p);
    res.writeHead(200, {
      'content-type': TYPES[extname(p)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(buf);
  } catch (e) {
    if (req.url && req.url.startsWith('/health/api/')) {
      return sendJson(res, 500, { error: String(e.message || e) });
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`syne-hub serving ${ROOT} on :${PORT} (health: ${HEALTH_DATA})`);
});
