// 变量与凭据的独立管理：一个金库（空间），每个条目带有效期与轮换（时间）。
// 读优先级：环境变量 > 金库 > 旧文件（迁移期）。金库只存值，审计只记“谁在什么时候读了哪个名字”，不记值。
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, chmodSync, appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';

export const DEFAULT_ROOT = process.env.SYNE_ROOT || 'F:/workspace/syne2';

// 金库跟着"那个包"走：包在哪，凭据就在哪，看得见就不会忘。
// 只有一处：包里没有就退回工作区根，绝不两边各存一份（两份=改了 A 忘了 B）。
export const PACK_DIR = 'agent/dist/social-middleware-2026-11-30';
export function vaultHome(root = DEFAULT_ROOT) {
  const inPack = join(root, PACK_DIR, '.secrets');
  const atRoot = join(root, '.secrets');
  if (existsSync(join(inPack, 'vault.json'))) return inPack;
  if (existsSync(join(atRoot, 'vault.json'))) return atRoot;
  return existsSync(join(root, PACK_DIR)) ? inPack : atRoot;
}
export const vaultPath = (root = DEFAULT_ROOT) => join(vaultHome(root), 'vault.json');
export const auditPath = (root = DEFAULT_ROOT) => join(vaultHome(root), 'audit.jsonl');

const nowIso = () => new Date().toISOString();
const envName = (name) => name.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

function ensureDir(p) { mkdirSync(dirname(p), { recursive: true }); }

export function loadVault(root = DEFAULT_ROOT) {
  const p = vaultPath(root);
  if (!existsSync(p)) return { version: 1, updatedAt: null, items: {} };
  try { return JSON.parse(readFileSync(p, 'utf8')); }
  catch (e) { throw new Error(`金库损坏：${p} — ${e.message}`); }   // 不静默重建，否则会把所有人的密钥抹掉
}

function saveVault(v, root = DEFAULT_ROOT) {
  const p = vaultPath(root);
  ensureDir(p);
  v.updatedAt = nowIso();
  const tmp = `${p}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 2), { mode: 0o600 });
  renameSync(tmp, p);                       // 原子替换：半写状态会让所有读取方拿到坏 JSON
  try { chmodSync(p, 0o600); } catch { /* Windows 上 chmod 尽力而为，文件在用户目录下 */ }
}

export function audit(root, entry) {
  try {
    ensureDir(auditPath(root));
    appendFileSync(auditPath(root), JSON.stringify({ ts: nowIso(), ...entry }) + '\n', 'utf8');
  } catch { /* 允许吞：审计失败不能阻断业务，且失败会在 check 的统计里体现为缺失 */ }
}

// space：namespace/name；time：ttlDays 与 rotateDays
export function setSecret(root, name, value, { kind = 'token', note = '', ttlDays = null, rotateDays = null, scope = 'local' } = {}) {
  const v = loadVault(root);
  const prev = v.items[name];
  v.items[name] = {
    value: String(value), kind, note, scope,
    createdAt: prev?.createdAt || nowIso(),
    updatedAt: nowIso(),
    ttlDays, rotateDays,
    expiresAt: ttlDays ? new Date(Date.now() + ttlDays * 864e5).toISOString() : null,
  };
  saveVault(v, root);
  audit(root, { op: 'set', name, kind });
  return { name, updatedAt: v.items[name].updatedAt, expiresAt: v.items[name].expiresAt };
}

export function getSecret(root, name, { silent = false } = {}) {
  const e = envName(name);
  if (process.env[e]) { if (!silent) audit(root, { op: 'get', name, from: 'env' }); return process.env[e]; }
  const v = loadVault(root);
  const item = v.items[name];
  if (!item) return null;
  if (!silent) audit(root, { op: 'get', name, from: 'vault' });
  return item.value;
}

export function removeSecret(root, name) {
  const v = loadVault(root);
  if (!v.items[name]) return false;
  delete v.items[name];
  saveVault(v, root);
  audit(root, { op: 'rm', name });
  return true;
}

export function mask(value) {
  if (!value) return '';
  const s = String(value);
  if (s.length <= 8) return '•'.repeat(s.length);
  return `${s.slice(0, 4)}…${s.slice(-4)}（${s.length}）`;
}

const days = (a, b) => Math.round((b - a) / 864e5);

// 时间维：是否过期、距轮换还有几天、多久没被用过（用过 = 审计里有记录）
export function check(root = DEFAULT_ROOT) {
  const v = loadVault(root);
  const audits = existsSync(auditPath(root))
    ? readFileSync(auditPath(root), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
    : [];
  const lastUse = {};
  for (const a of audits) if (a.op === 'get' && a.from === 'vault') lastUse[a.name] = a.ts;

  const rows = Object.entries(v.items).map(([name, it]) => {
    const created = Date.parse(it.createdAt);
    const updated = Date.parse(it.updatedAt);
    const exp = it.expiresAt ? Date.parse(it.expiresAt) : null;
    const lu = lastUse[name] ? Date.parse(lastUse[name]) : null;
    const rotateDue = it.rotateDays ? updated + it.rotateDays * 864e5 : null;
    return {
      name, kind: it.kind, scope: it.scope,
      ageDays: days(updated, Date.now()),
      expiresInDays: exp ? days(Date.now(), exp) : null,
      rotateInDays: rotateDue ? days(Date.now(), rotateDue) : null,
      unusedDays: lu ? days(lu, Date.now()) : null,
      expired: exp ? exp < Date.now() : false,
      rotateDue: rotateDue ? rotateDue < Date.now() : false,
      masked: mask(it.value),
    };
  });
  return {
    at: nowIso(),
    count: rows.length,
    expired: rows.filter((r) => r.expired).map((r) => r.name),
    rotateDue: rows.filter((r) => r.rotateDue).map((r) => r.name),
    neverUsed: rows.filter((r) => r.unusedDays === null).map((r) => r.name),
    rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function list(root = DEFAULT_ROOT) {
  const v = loadVault(root);
  return Object.entries(v.items).map(([name, it]) => ({
    name, kind: it.kind, scope: it.scope, note: it.note, masked: mask(it.value), updatedAt: it.updatedAt,
  })).sort((a, b) => a.name.localeCompare(b.name));
}
