// 覆盖表：从每个平台的 src/endpoints.mjs 派生，不手写。
// 依据 DESIGN_社交中间件_v2 §七：capabilities 是函子的像，手写的清单一定过期。
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findRoot } from '../../plugins/dsh-social/lib/root.mjs';

export async function cover(root) {
  const candidates = [join(root, 'agent/plugins/dsh-social/clients'), join(root, 'src/plugins/dsh-social/clients')];
  const dir = candidates.find((d) => existsSync(d)) || candidates[0];
  const platforms = [];
  let keys = [];
  try { keys = readdirSync(dir).sort(); } catch { return { error: `没有客户端目录：${dir}`, platforms: [], actions: {} }; }

  for (const key of keys) {
    const pj = join(dir, key, 'platform.json');
    const ep = join(dir, key, 'src', 'endpoints.mjs');
    const meta = existsSync(pj) ? JSON.parse(readFileSync(pj, 'utf8')) : {};
    if (!existsSync(ep)) {
      platforms.push({ platform: key, label: meta.label || key, actions: [], verified: [], loss: Array.isArray(meta.loss) ? meta.loss : null, error: 'no endpoints.mjs' });
      continue;
    }
    let eps = {};
    try {
      const mod = await import(pathToFileURL(ep).href);
      eps = mod.endpoints || {};
    } catch (e) {
      platforms.push({ platform: key, label: meta.label || key, actions: [], verified: [], error: String(e.message).slice(0, 120) });
      continue;
    }
    const actions = Object.keys(eps);
    const verified = actions.filter((a) => eps[a] && eps[a].v === 1);
    platforms.push({
      platform: key,
      label: meta.label || key,
      auth: meta.auth || '?',
      tool: meta.tool || null,
      actions, verified, count: actions.length, verifiedCount: verified.length,
      loss: Array.isArray(meta.loss) ? meta.loss : null,
    });
  }

  const union = [...new Set(platforms.flatMap((p) => p.actions))].sort();
  const actions = {};
  for (const a of union) {
    const have = platforms.filter((p) => p.actions.includes(a));
    const ver = platforms.filter((p) => p.verified.includes(a));
    actions[a] = {
      n: have.length, total: platforms.length,
      covered: have.map((p) => p.platform),
      verified: ver.map((p) => p.platform),
      missing: platforms.filter((p) => !p.actions.includes(a)).map((p) => p.platform),
    };
  }
  return { generatedAt: new Date().toISOString(), platforms, actions, actionCount: union.length };
}

// 人的一眼版：每个动作一行“覆盖 n/9 ✓已验证”
export function brief(coverResult) {
  const lines = [];
  for (const [a, v] of Object.entries(coverResult.actions || {})) {
    lines.push(`${a.padEnd(14)} ${String(v.n).padStart(2)}/${v.total}  验证 ${v.verified.length}  缺 ${v.missing.join(',') || '—'}`);
  }
  return lines.join('\n');
}

if (process.argv[1] && process.argv[1].endsWith('cover.mjs')) {
  const root = process.env.SOCIAL_ROOT || findRoot();
  const c = await cover(root);
  if (process.argv.includes('--json')) console.log(JSON.stringify(c, null, 2));
  else console.log(brief(c));
}
