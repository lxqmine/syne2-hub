/* 渲染：data.js -> 书页式正文。只做三件事：段落、书表线表格、有序时间轴。 */
(() => {
  const D = window.__DATA__ || {};
  const $ = (id) => document.getElementById(id);

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // --- 行内强调：**粗体** 与 `代码`，其余原样 ---
  const inline = (s) => esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

  // --- 管道表格 -> 书表线表格 ---
  const isTable = (lines) => lines.length >= 2 && /^\s*\|/.test(lines[0]) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[1]);

  const renderTable = (lines) => {
    const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const head = cells(lines[0]);
    const numIdx = head.map((_, i) => i).filter((i) => lines.slice(2).every((l) => {
      const c = cells(l)[i] ?? '';
      return c === '—' || c === '-' || /^[-+\d.,%％\s亿万千百倍年月日]+$/.test(c);
    }));
    const th = head.map((h, i) => `<th${numIdx.includes(i) ? ' class="num"' : ''}>${inline(h)}</th>`).join('');
    const body = lines.slice(2).map((l) => {
      const cs = cells(l);
      return `<tr>${cs.map((c, i) => `<td${numIdx.includes(i) ? ' class="num"' : ''}>${inline(c)}</td>`).join('')}</tr>`;
    }).join('');
    return `<table class="md"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
  };

  const bodyOf = (lines) => {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i += 1; continue; }
      // --- 代码围栏：\\u0060\\u0060\\u0060 起止，原样保留缩进与换行（正文里的复算命令走这里） ---
      if (/^\s*\u0060\u0060\u0060/.test(line)) {
        const fence = line.trim().slice(3).trim();
        const buf = [];
        i += 1;
        while (i < lines.length && !/^\s*\u0060\u0060\u0060/.test(lines[i])) { buf.push(lines[i]); i += 1; }
        i += 1;
        const cls = fence ? ` class="lang-${esc(fence.toLowerCase())}"` : '';
        out.push(`<div class="codeblock">${fence ? `<span class="codelang">${esc(fence)}</span>` : ''}<pre${cls}><code>${esc(buf.join('\n'))}</code></pre></div>`);
        continue;
      }
      if (/^\s*\|/.test(line)) {
        const block = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { block.push(lines[i]); i += 1; }
        if (isTable(block)) out.push(renderTable(block));
        else out.push(`<p>${block.map(inline).join('<br>')}</p>`);
        continue;
      }
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`);
          i += 1;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }
      if (/^\s*\d+[.、]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.、]\s+/.test(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*\d+[.、]\s+/, ''))}</li>`);
          i += 1;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }
      if (/^>\s?/.test(line)) {
        out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`);
        i += 1;
        continue;
      }
      out.push(`<p>${inline(line)}</p>`);
      i += 1;
    }
    return out.join('\n');
  };

  // --- 抬头 ---
  const R = D.report || {};
  const date = R.date || '';
  const HAN = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const hanNum = (n) => (n <= 10 ? (n === 10 ? '十' : HAN[n]) : n < 20 ? '十' + HAN[n - 10] : HAN[Math.floor(n / 10)] + '十' + (n % 10 ? HAN[n % 10] : ''));
  const hanDate = (iso) => { const m = /^(d{4})-(d{2})-(d{2})$/.exec(iso || ''); if (!m) return ''; return m[1].split('').map((c) => HAN[+c]).join('') + '年' + hanNum(+m[2]) + '月' + hanNum(+m[3]) + '日'; };
  if (date) {
    const [y, mo, d] = date.split('-');
    const issue = R.issue || 1;
    $('title').textContent = `${y} 年 ${Number(mo)} 月 ${Number(d)} 日　每日机理报告`;
    $('byline').textContent = `（总第 ${issue} 期・内部研判）`;
    if ($('docno-left')) $('docno-left').textContent = `SYNE〔${y}〕总第 ${issue} 期`;
    if ($('docno-right')) $('docno-right').textContent = `数据截至 ${date} 收盘`;
    if ($('sign-date')) $('sign-date').textContent = hanDate(date);
  }

  // --- 摘要 ---
  const first = (R.sections || [])[0];
  const absText = first ? (first.lines || []).filter((l) => l.trim() && !/^\s*\|/.test(l)).slice(0, 3).join(' ') : '';
  $('abs-body').textContent = absText.replace(/\*\*/g, '');
  $('kpis').innerHTML = (R.kpis || []).map((k) => `<li><span class="k">${esc(k.k)}</span><span class="v">${esc(k.v)}</span></li>`).join('');

  // --- 正文 ---
  const paneReport = $('pane-report');
  paneReport.innerHTML = (R.sections || []).map((s) => `<h2>${inline(s.head)}</h2>\n${bodyOf(s.lines || [])}`).join('\n');

  // --- 时间轴 ---
  const T = D.transcript || {};
  const rows = T.rows || [];
  $('pane-timeline').innerHTML = rows.length
    ? `<div class="timeline"><p class="meta">来源 ${esc(T.file || '')}　·　${rows.length} 段　·　每段 20 秒，时间顶格</p>` +
      rows.map((r) => `<div class="tl-item"><time>${esc(r.t)}</time><p>${inline(r.text)}</p></div>`).join('') + '</div>'
    : '<p>没有可用的时间轴文本（先跑一次转写，产物放 .tmp/v2t/）。</p>';

  // --- 小红书热度 ---
  const X = D.xhs || {};
  const xr = X.rows || [];
  $('pane-xhs').innerHTML = xr.length
    ? `<p class="meta" style="font-size:.8rem;color:var(--ink-faint)">关键词：${esc((X.keywords || []).join(' / '))}　·　${xr.length} 条</p>` +
      xr.map((r) => `<div class="hot-item"><p class="h">${esc(r.title || '(无标题)')}</p>
<p class="m">${esc(r.author || '')}${r.likes ? ` · <span class="likes">${esc(String(r.likes))}</span> 赞` : ''}${r.keyword ? ` · ${esc(r.keyword)}` : ''}</p></div>`).join('')
    : `<p>小红书热度暂时为空。${esc((X.note || '关卡窗口被风控挡住（安全验证）时，这里会留空而不是编造。'))}</p>`;

  // --- 页脚 ---
  $('gen').textContent = `本页数据取自 reports/${date}.md（一字未改）与 data.js；生成时间 ${D.generatedAt || '—'}。`;

  // --- 切页 ---
  const tabs = document.querySelectorAll('#tabs button');
  const panes = { report: $('pane-report'), timeline: $('pane-timeline'), xhs: $('pane-xhs') };
  tabs.forEach((b) => b.addEventListener('click', () => {
    tabs.forEach((x) => x.classList.toggle('on', x === b));
    Object.entries(panes).forEach(([k, el]) => el.classList.toggle('on', k === b.dataset.tab));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
})();
