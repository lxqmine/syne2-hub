#!/usr/bin/env node
// 把 knowledge/社交平台输入 下的归档（md）导出成 md + html 到 hub/public/docs/
// 命名保持原样（daily-NNN-YYYY-MM-DD-名字.原文.md），只加一层 html。
// 用法：node hub/bin/export-docs.mjs [--only 2026-12]
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { mdToHtml } from '../../tools/report/gongwen/md.mjs';

const ROOT = 'F:/workspace/syne2';
const SRC = join(ROOT, 'knowledge/社交平台输入');
const OUT = join(ROOT, 'hub/public/docs');
const CSS = readFileSync(join(ROOT, 'tools/report/gongwen/report.css'), 'utf8');

const only = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1] || '';

const walk = (dir, acc = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
};

const page = (title, body) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>${CSS}
body { background:#fff; margin:0; }
article.doc { max-width: 860px; margin: 0 auto; padding: 28px 20px 60px; }
article.doc h1 { font-size: 20px; }
article.doc .meta { color:#666; font-size: 12px; margin-bottom: 16px; }
</style></head>
<body class="work"><article class="doc">${body}</article></body></html>`;

let n = 0;
for (const file of walk(SRC)) {
  if (!file.endsWith('.md')) continue;
  const rel = relative(SRC, file).split('\\').join('/');
  if (only && !rel.includes(only) && !file.includes(only)) continue;
  const destDir = join(OUT, rel, '..');
  mkdirSync(destDir, { recursive: true });
  cpSync(file, join(OUT, rel));
  const md = readFileSync(file, 'utf8');
  const title = (md.match(/^#\s+(.+)$/m) || [, rel])[1];
  const html = page(title, mdToHtml(md));
  writeFileSync(join(OUT, rel.replace(/\.md$/, '.html')), html, 'utf8');
  n += 1;
}
console.log(`导出 ${n} 份（md + html）→ ${OUT}`);
