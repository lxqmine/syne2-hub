import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { mdToHtml, parseDoc, hanDate } from './md.mjs';

const HERE = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const CSS = readFileSync(join(HERE, 'report.css'), 'utf8');

/** 渲染成单文件 HTML：CSS 内联，双击可看，打印即成文。 */
export function renderHtml({ meta, body }, opts = {}) {
  const profile = opts.profile || 'gw';
  const date = meta.date || '';
  const h1 = (body.match(/^#\s+(.+)$/m) || [])[1];
  const title = meta.title || (h1 ? h1.trim() : (profile === 'work' || profile === 'ih' ? `${date}　每日机理报告` : `${hanDate(date)}　每日机理报告`));
  const org = meta.org || 'SYNE · 每日机理报告';
  const issue = meta.issue || '';
  const byline = meta.byline || (issue ? `（${issue}・内部研判）` : '');
  const docnoLeft = meta.docno || (issue ? `SYNE〔${(date || '').slice(0, 4)}〕${issue}` : '');
  const docnoRight = meta.asof ? `数据截至 ${meta.asof} 收盘` : '';
  const signOrg = meta.sign || 'SYNE 每日机理报告编辑组';
  const signDate = meta.date ? hanDate(meta.date) : '';
  const abstract = meta.abstract || '';
  const kpi = (meta.kpi || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  const kpiHtml = kpi.length
    ? `<ul class="kpi">${kpi
        .map((item) => {
          const [k, v] = item.split('=');
          return `<li>${v ? `<span>${k.trim()}</span><strong>${v.trim()}</strong>` : `<strong>${k.trim()}</strong>`}</li>`;
        })
        .join('')}</ul>`
    : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
${CSS}
</style>
</head>
<body${(() => { const c = [opts.loose ? 'loose' : '', opts.profile === 'work' ? 'work' : '', opts.profile === 'ih' ? 'ih ih-gap' : ''].filter(Boolean).join(' '); return c ? ` class="${c}"` : ''; })()}>
<div class="page">
  <header class="masthead">
    <div class="organ">${org}</div>
    <div class="docno"><span>${docnoLeft}</span><span>${docnoRight}</span></div>
    <h1 class="doctitle">${title}</h1>
    ${byline ? `<p class="byline">${byline}</p>` : ''}
  </header>

  ${
    abstract
      ? `<section class="abstract">
    <p class="label">内容提要</p>
    <div class="abs-body"><p>${abstract}</p></div>
    ${kpiHtml}
  </section>`
      : kpiHtml
        ? `<section class="abstract">${kpiHtml}</section>`
        : ''
  }

  <main>
  <article>
${mdToHtml(body)}
  </article>
  </main>

  <div class="signoff">
    <span>${signOrg}</span>
    <span class="sign-date">${signDate}</span>
  </div>

  <footer class="colophon">
    <p>本页由 tools/report/gongwen 生成；正文一字未改，只做排版。</p>
  </footer>
</div>
</body>
</html>
`;
}

/** 找 Edge / Chrome 可执行文件。 */
function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean);
  for (const p of candidates) if (existsSync(p)) return p;
  return null;
}

/** HTML → PDF（Edge 无头打印）。返回 {ok,path,bytes}。 */
export function printPdf(htmlPath, pdfPath, { timeoutMs = 90000 } = {}) {
  const browser = findBrowser();
  if (!browser) return { ok: false, error: '找不到 Edge/Chrome；用 EDGE_PATH 指定' };
  mkdirSync(dirname(resolve(pdfPath)), { recursive: true });
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-crash-reporter',
    '--disable-breakpad',
    '--no-first-run',
    '--no-pdf-header-footer',
    '--print-to-pdf-no-header',
    `--print-to-pdf=${resolve(pdfPath)}`,
    '--virtual-time-budget=4000',
    `--user-data-dir=${resolve(dirname(pdfPath), '.edge-print')}`,
    `file:///${resolve(htmlPath).replace(/\\/g, '/')}`,
  ];
  const r = spawnSync(browser, args, { timeout: timeoutMs, encoding: 'utf8' });
  if (!existsSync(pdfPath)) {
    return { ok: false, error: (r.stderr || r.error?.message || '未生成 PDF').slice(0, 300) };
  }
  const bytes = statSync(pdfPath).size;
  if (bytes < 8000) return { ok: false, error: `PDF 只有 ${bytes} 字节，像是空页` };
  return { ok: true, path: pdfPath, bytes };
}

function deriveDate(mdPath) {
  const m = basename(mdPath).match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

export function buildOne(mdPath, outDir, { pdf = false, loose = false, profile = 'gw' } = {}) {
  const text = readFileSync(mdPath, 'utf8');
  const doc = parseDoc(text);
  if (!doc.meta.date) {
    const d = deriveDate(mdPath);
    if (d) doc.meta.date = d;
  }
  const html = renderHtml(doc, { loose, profile });
  mkdirSync(outDir, { recursive: true });
  const stem = basename(mdPath, '.md');
  const htmlPath = join(outDir, `${stem}.html`);
  writeFileSync(htmlPath, html);
  const result = { html: htmlPath, bytes: statSync(htmlPath).size };
  if (pdf) {
    const pdfPath = join(outDir, `${stem}.pdf`);
    result.pdf = printPdf(htmlPath, pdfPath);
  }
  return result;
}
