// 找根：向上走到含 plugins/dsh-social/clients 的目录。
// 打包成 src/ 布局后，根会是 src/；如果同时存在 package.json，优先用包根。
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function findRoot(start = import.meta.dirname) {
  let d = start;
  let marker = null;
  let pkg = null;
  for (let i = 0; i < 8; i++) {
    if (!marker && existsSync(join(d, 'plugins', 'dsh-social', 'clients'))) marker = d;
    if (!pkg && existsSync(join(d, 'package.json'))) pkg = d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  const picked = process.env.SOCIAL_ROOT || (marker && pkg && marker.startsWith(pkg) ? pkg : marker || start);
  return picked.split(String.fromCharCode(92)).join('/');
}

export const ROOT = findRoot();
