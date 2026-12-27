#!/usr/bin/env node
// 把今天的归档与报告同步进 hub/，再推到服务器与 GitHub。
// 用法：node hub/bin/sync-hub.mjs [--no-push]
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'F:/workspace/syne2';
const HUB = join(ROOT, 'agent/hub');
const noPush = process.argv.includes('--no-push');

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: opts.cwd || ROOT, encoding: 'utf8', stdio: 'pipe' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  return (r.stdout || '').trim();
};

// 1) 归档 md → md + html（用 doc-archive.css 的阅读样式）
const exp = run(process.execPath, [join(HUB, 'bin/export-docs.mjs')]);
console.log(exp || '导出完成');

// 2) 报告产物：reports/*.html|pdf|md 里最新的，同步进 hub/public/reports
const repDir = join(ROOT, 'trading/reports');
mkdirSync(join(HUB, 'public/reports'), { recursive: true });
let copied = 0;
for (const f of readdirSync(repDir)) {
  if (!/\.(html|pdf|md)$/.test(f)) continue;
  if (!/^(sector-)?\d{4}-\d{2}-\d{2}\./.test(f)) continue;
  cpSync(join(repDir, f), join(HUB, 'public/reports', f));
  copied += 1;
}
console.log(`报告产物同步 ${copied} 个 → hub/public/reports`);

// 3) 推服务器（22 通即可，8080 由安全组决定）
let sshMsg = '跳过';
try {
  run('bash', ['-lc', `tar -C '${HUB}/public' -cf - . | ssh -o BatchMode=yes syne 'mkdir -p ~/syne-hub/public && tar -C ~/syne-hub/public -xf -'`]);
  const size = run('bash', ['-lc', `ssh -o BatchMode=yes syne 'du -sh ~/syne-hub/public'`]);
  sshMsg = `已同步 ${size}`;
} catch (e) {
  sshMsg = `同步失败：${e.message}`;
}
console.log(`服务器：${sshMsg}`);

// 3.5) 社交中间件代码也跟着同步；有变化才传并重启 syne-social
try {
  const soc = run(process.execPath, [join(ROOT, 'agent/tools/social/sync-server.mjs')]);
  console.log(`社交中间件：${(soc || '').split('\n').pop()}`);
} catch (e) {
  console.log(`社交中间件同步失败：${e.message}`);
}

// 4) 推 GitHub（SSH key 已配；没有变更就跳过 commit）
let gitMsg = '跳过';
if (!noPush) {
  try {
    const dirty = run('git', ['status', '--porcelain'], { cwd: HUB });
    if (dirty) {
      run('git', ['add', '-A'], { cwd: HUB });
      run('git', ['-c', 'user.name=syne', '-c', 'user.email=syne@local', 'commit', '-qm', `sync: ${new Date().toISOString().slice(0, 16)} 归档与报告同步`], { cwd: HUB });
    }
    const push = spawnSync('git', ['push', '-q', 'origin', 'main:hub'], { cwd: HUB, encoding: 'utf8' });
    gitMsg = push.status === 0 ? (dirty ? '已推 GitHub（有新提交）' : '已推 GitHub（无变更）') : `推送失败：${(push.stderr || '').split('\n')[0]}`;
  } catch (e) {
    gitMsg = `失败：${e.message}`;
  }
}
console.log(`GitHub：${gitMsg}`);
console.log(`hub 完成`);
