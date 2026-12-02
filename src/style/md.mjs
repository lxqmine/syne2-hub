import { readFileSync } from 'node:fs';

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

const isTable = (l) => /^\s*\|.*\|\s*$/.test(l);
const isFence = (l) => /^\s*```/.test(l);

function splitRow(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());
}

function isNumCell(s) {
  return /^[−\-+]?[\d,]+(\.\d+)?\s*(%|亿|万|点|倍|元)?$/.test(s.replace(/\*\*/g, ''));
}

function renderTable(rows) {
  const head = splitRow(rows[0]);
  const body = rows.slice(2).map(splitRow);
  const numCols = head.map((_, i) => body.length > 0 && body.every((r) => isNumCell(r[i] || '—')));
  const th = head.map((c, i) => `<th${numCols[i] ? ' class="num"' : ''}>${inline(c)}</th>`).join('');
  const trs = body
    .map((r) => {
      const tds = head
        .map((_, i) => {
          const v = r[i] === undefined ? '' : r[i];
          return `<td${numCols[i] ? ' class="num"' : ''}>${inline(v)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('\n');
  return `<table class="md"><thead><tr>${th}</tr></thead><tbody>\n${trs}\n</tbody></table>`;
}

/**
 * Markdown → HTML 块。只支持正式报告需要的六样：
 * 标题（#/##/###）、段落、有序/无序列表、管道表格、围栏代码、引用。
 */
export function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (isFence(line)) {
      const lang = line.trim().replace(/^```/, '').trim();
      const buf = [];
      i += 1;
      while (i < lines.length && !isFence(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1;
      out.push(
        `<div class="codeblock">${lang ? `<span class="codelang">${esc(lang)}</span>` : ''}<pre><code>${esc(buf.join('\n'))}</code></pre></div>`,
      );
      continue;
    }

    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const text = inline(h[2].trim());
      if (level === 1) {
        i += 1;
        continue; // 一级标题由模板的标题块渲染
      }
      out.push(`<h${level}>${text}</h${level}>`);
      i += 1;
      continue;
    }

    if (isTable(line)) {
      const rows = [];
      while (i < lines.length && isTable(lines[i])) {
        rows.push(lines[i]);
        i += 1;
      }
      if (rows.length >= 2) out.push(renderTable(rows));
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote><p>${inline(buf.join(' '))}</p></blockquote>`);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      out.push(`<ul>\n${buf.map((t) => `<li>${inline(t)}</li>`).join('\n')}\n</ul>`);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      out.push(`<ol>\n${buf.map((t) => `<li>${inline(t)}</li>`).join('\n')}\n</ol>`);
      continue;
    }

    const buf = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isTable(lines[i]) &&
      !isFence(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i])
    ) {
      buf.push(lines[i].trim());
      i += 1;
    }
    if (buf.length) out.push(`<p>${inline(buf.join(''))}</p>`);
  }

  return out.join('\n');
}

/** 读 frontmatter：--- 之间的 key: value。 */
export function parseDoc(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

export function readDoc(path) {
  return parseDoc(readFileSync(path, 'utf8'));
}

/** 汉字日期：2026-12-02 → 二〇二六年十二月二日 */
export function hanDate(iso) {
  const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const num = (n, isDay) => {
    if (isDay) {
      if (n <= 10) return n === 10 ? '十' : digits[n];
      if (n < 20) return '十' + digits[n - 10];
      const t = Math.floor(n / 10);
      const r = n % 10;
      return digits[t] + '十' + (r ? digits[r] : '');
    }
    if (n === 10) return '十';
    if (n < 10) return digits[n];
    const t = Math.floor(n / 10);
    const r = n % 10;
    return (t === 1 ? '' : digits[t]) + '十' + (r ? digits[r] : '');
  };
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(iso);
  const [, y, mo, d] = m;
  return `${y.split('').map((c) => digits[Number(c)]).join('')}年${num(Number(mo))}月${num(Number(d), true)}日`;
}
