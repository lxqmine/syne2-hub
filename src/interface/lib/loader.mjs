// 客户端加载器：扫 clients/<平台>/platform.json + src/index.mjs。
// 加一个平台 = 加一个文件夹，不用改这里，也不用改引擎。
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { validateClient } from './validate.mjs';

// 默认找本插件自己的 clients/ 目录（不是工作区根的 clients/）
export async function loadClients(root, dirOverride) {
  const dir = dirOverride || fileURLToPath(new URL('../clients/', import.meta.url));
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const base = join(dir, name);
    const metaFile = join(base, 'platform.json');
    const entry = join(base, 'src', 'index.mjs');
    if (!existsSync(metaFile) || !existsSync(entry)) continue;
    const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
    const mod = await import(pathToFileURL(entry).href);
    const client = mod.default || mod;
    if (!client.endpoints) continue;
    out.push({
      ...client,
      ...meta,
      key: meta.key || name,
      endpoints: client.endpoints,
      prepare: client.prepare || null,
    });
  }
  // 加载期就把打错的端点顶回去（缺 loss、v 不是 0/1、动作名不规范、endpointCount 对不上）
  const problems = out.flatMap((c) => validateClient(c, c, c.key).errs.map((e) => `[${c.key}] ${e}`));
  if (problems.length) {
    const NL = String.fromCharCode(10);
    const text = `客户端校验失败（${problems.length} 处）：` + NL + '  - ' + problems.join(NL + '  - ');
    const err = new Error(text);
    err.layer = 'input';
    throw err;
  }
  return out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
}
