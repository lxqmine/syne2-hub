#!/usr/bin/env node
// 把 knowledge/社交平台输入 下的归档（md）导出成 md + html 到 hub/public/docs/
// 命名保持原样（daily-NNN-YYYY-MM-DD-名字.原文.md），另生成同名 .html。
// 用法：node hub/bin/export-docs.mjs [--only 2026-12]
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const ROOT = resolve(HERE, '../../..');
const SRC = join(ROOT, 'agent/knowledge/社交平台输入');
const OUT = join(ROOT, 'agent/hub/public/docs');

const mdToHtml = (md) => execFileSync(join(ROOT, '.venv/Scripts/python.exe'), [join(ROOT, 'trading/dev/tools/report/gongwen/md.py')], { input: md, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const CSS = readFileSync(join(ROOT, 'trading/dev/tools/report/gongwen/report.css'), 'utf8');
const DOC_CSS = readFileSync(join(ROOT, 'agent/hub/style/doc-archive.css'), 'utf8');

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
${DOC_CSS}
body { background:#fff; margin:0; }
</style></head>
<body class="work"><article class="doc">${body}</article></body></html>`;

let n = 0;
for (const file of walk(SRC)) {
  if (!file.endsWith('.md')) continue;
  const rel = relative(SRC, file).split('\\').join('/');
  if (only && !rel.includes(only)) continue;
  const md = readFileSync(file, 'utf8');
  const title = (md.match(/^#\s+(.+)$/m) || [, rel])[1];
  const dest = join(OUT, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, md, 'utf8');
  writeFileSync(dest.replace(/\.md$/, '.html'), page(title, mdToHtml(md)), 'utf8');
  n += 1;
}
console.log(`导出 ${n} 份（md + html）→ ${OUT}`);
