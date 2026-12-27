#!/usr/bin/env node
// 把"转接口 + 样式 + 每日追踪产物"组装成一个干净仓库：F:/workspace/syne2/hub
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';

const ROOT = 'F:/workspace/syne2';
const HUB = join(ROOT, 'agent/hub');

const cp = (from, to) => { const src = resolve(ROOT, from); const dest = join(HUB, to); if (resolve(dest) === src) return; mkdirSync(dirname(dest), { recursive: true }); cpSync(src, dest, { recursive: true }); };

// src/ 转接口（不含 dist 里的 docs 与 vendor 之外的杂项）
cp('agent/plugins/dsh-social/lib', 'src/interface/lib');
cp('agent/plugins/dsh-social/clients', 'src/interface/clients');
cp('agent/tools/social/cover.mjs', 'src/interface/cover.mjs');
cp('agent/tools/social/probe.mjs', 'src/interface/probe.mjs');
cp('agent/tools/secrets/lib.mjs', 'src/interface/secrets.mjs');

// src/ 样式与渲染
cp('trading/dev/tools/report/gongwen/report.css', 'src/style/report.css');
cp('trading/dev/tools/report/gongwen/md.mjs', 'src/style/md.mjs');
cp('trading/dev/tools/report/gongwen/build.mjs', 'src/style/build.mjs');
cp('trading/dev/tools/report/sector.mjs', 'src/report/sector.mjs');
cp('agent/hub/bin/export-docs.mjs', 'bin/export-docs.mjs');
cp('agent/hub/bin/serve.mjs', 'bin/serve.mjs');

writeFileSync(join(HUB, '.gitignore'), ['node_modules/', '.tmp/', '*.log', '.secrets/', '.edge-*'].join('\n') + '\n');

writeFileSync(join(HUB, 'README.md'), `# syne2-hub

转接口 + 公文样式 + 每日追踪产物，一个仓。

## 目录

| 目录 | 放什么 |
|---|---|
| \`src/interface/\` | 社交平台只读接入（engine / loader / 11 家 clients / cover / probe / 金库） |
| \`src/style/\` | 公文与工作档样式（\`report.css\`）、Markdown 渲染（\`md.mjs\`）、构建（\`build.mjs\`） |
| \`src/report/\` | \`sector.mjs\`：每日板块与主线日报生成器 |
| \`bin/\` | \`export-docs.mjs\`（归档 → md+html）、\`serve.mjs\`（静态站） |
| \`public/\` | 产物：\`docs/\`（各博主归档 html）、\`trading/reports/\`（日报 html/pdf） |

## 用法

\`\`\`bash
node bin/export-docs.mjs          # 归档 md → md+html 到 public/docs
node src/report/sector.mjs        # 生成本地 reports/sector-YYYY-MM-DD.md
node bin/serve.mjs                # 起静态站（默认 8080）
\`\`\`

## 约定

- 一份归档两个文件：\`.原文.md\`（只加元信息，正文不改）与 \`.总结.md\`（六节）。
- 命名：\`daily-NNN-YYYY-MM-DD-<标题>\`；视频转写另加前缀 \`<platform>-<作者缩写>-YYYY-MM-DD-<vid>.txt\`。
- 样式只有一份：\`src/style/report.css\`；改样式不要改产物。

生成时间：${new Date().toISOString()}
`);

// git init + commit
const git = (args) => execFileSync('git', args, { cwd: HUB, encoding: 'utf8', stdio: 'pipe' });
if (!existsSync(join(HUB, '.git'))) git(['init', '-q', '-b', 'main']);
git(['add', '-A']);
try { git(['-c', 'user.name=syne', '-c', 'user.email=syne@local', 'commit', '-qm', 'hub: 转接口 + 样式 + 每日追踪产物']); } catch (e) { console.log('commit:', String(e.message).slice(0, 80)); }
const st = git(['status', '--porcelain']);
const log = git(['log', '--oneline', '-1']).trim();
console.log('repo:', HUB, '\nhead:', log, '\n未提交:', st ? st.split('\n').length : 0);
