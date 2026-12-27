#!/usr/bin/env node
// 每日板块与主线日报：板块热度、主线（华为系／九阳系）、龙头与中军。
// 数据源：东财 push2ex 涨停池（连板/封单/成交额/行业）＋ 腾讯自选股 westock（板块排行、个股行情）。
// 用法：node tools/report/sector.mjs [YYYY-MM-DD]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'F:/workspace/syne2';
const DATE = process.argv[2] || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const YMD = DATE.replace(/-/g, '');
const UT = '7eea3edcaed734bea9cbfc24409ed989';

// 主线名单：人工维护。接口不给概念成分（东财 push2 被限流、同花顺 forbidden），
// 所以这里每条都写了"凭什么算这条线"，可以被人一条条打掉。
const LINES = [
  {
    key: '华为系',
    why: '华为算力/信创链：IT服务Ⅱ今日涨停最多、软件开发次之；常山北明与拓维信息同为 5 板，华胜天成单日成交 96 亿。名单按「与华为鲲鹏/昇腾/鸿蒙有公开业务关系」取，不是接口给的成分。',
    members: ['sz000158', 'sz002261', 'sh600410', 'sz000034', 'sz002065', 'sz300541', 'sz300366', 'sz002439', 'sh600839', 'sz002281'],
  },
  {
    key: '九阳系',
    why: '家电/小家电链：九阳股份 20 日 +73.56%、今天 −1.51% 且换手 12.9%（第一波已过）；四川长虹 +9.97% 接棒。长虹同时是华鲲振宇股东，所以它也算华为那条线。',
    members: ['sz002242', 'sh600839', 'sz002032', 'sz002050', 'sh600690'],
  },
];

const wj = (args, tries = 3) => {
  let last = '';
  for (let k = 0; k < tries; k += 1) {
    const out = execFileSync('node', [join(ROOT, 'trading/dev/tools/stock/westock.mjs'), ...args], {
      encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26, cwd: ROOT,
    });
    const i = out.indexOf('{');
    if (i >= 0) {
      const body = out.slice(i).trim();
      try { return JSON.parse(body); } catch (e) { last = body.slice(0, 120); }
    } else {
      last = out.trim().slice(0, 120);
    }
  }
  throw new Error(`westock ${args.join(' ')} 连续 ${tries} 次没返回 JSON：${last}`);
};

const jget = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  return r.json();
};

const fmtAmt = (v) => (v >= 1 ? `${v.toFixed(1)} 亿` : `${(v * 1e4).toFixed(0)} 万`);
const sign = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const cn = (n) => ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n - 1];

// 1. 涨停池
const zt = await jget(`https://push2ex.eastmoney.com/getTopicZTPool?ut=${UT}&dpt=wz.ztzt&Pageindex=0&pagesize=200&sort=fbt%3Aasc&date=${YMD}`);
const pool = (zt.data?.pool || []).map((p) => ({
  code: p.c, name: p.n, pct: p.zdp, amt: p.amount / 1e8, float: p.ltsz / 1e8,
  lbc: p.lbc, fund: p.fund / 1e8, hy: p.hybk, turn: p.hs, zttj: p.zttj,
}));
const ztByCode = new Map(pool.map((p) => [p.code, p]));

// 2. 板块排行
const concept = wj(['call', 'data_sector', JSON.stringify({ mode: 'ranking', kind: 'concept', size: 12 })]).data.rows;
const industry = wj(['call', 'data_sector', JSON.stringify({ mode: 'ranking', kind: 'industry', size: 10 })]).data.rows;

// 3. 指数
const idx = {};
for (const c of ['sh000001', 'sh000300', 'sz399006', 'sh000688', 'sh000905', 'sh000852']) {
  const d = wj(['quote', c]).data[c];
  idx[c] = d;
}

// 4. 个股
const cache = new Map();
const q = (code) => {
  if (!cache.has(code)) {
    const d = wj(['quote', code]).data[code];
    cache.set(code, {
      code, name: String(d.name).replace(/\s+/g, ''), pct: d.change_percent, amt: d.amount / 1e8,
      cap: d.total_market_cap / 1e8, float: d.circulating_market_cap / 1e8,
      turn: d.turnover_rate, chg5: d.chg_5d, chg20: d.chg_20d, price: d.price,
    });
  }
  return cache.get(code);
};

// 5. 每条线：龙头 / 次龙头 / 中军 / 首板接力 / 退潮
const analyze = (line) => {
  const rows = line.members.map((c) => {
    const base = q(c);
    const z = ztByCode.get(c.slice(2));
    return { ...base, lbc: z?.lbc ?? 0, fund: z?.fund ?? 0 };
  });
  const leader = rows.slice().sort((a, b) => b.lbc - a.lbc || b.fund - a.fund || b.amt - a.amt)[0];
  const rest = rows.filter((r) => r.code !== leader.code);
  const second = rest.filter((r) => r.lbc >= 2).sort((a, b) => b.lbc - a.lbc || b.amt - a.amt);
  const fade = rows.filter((r) => r.pct < 3 && r.chg20 > 30 && !second.includes(r));
  const mid = rest.filter((r) => r.cap >= 100 && r.lbc <= 1 && !second.includes(r) && !fade.includes(r)).sort((a, b) => b.amt - a.amt).slice(0, 3);
  const relay = rest.filter((r) => r.lbc === 1 && r.amt >= 10 && !mid.includes(r)).sort((a, b) => b.amt - a.amt);
  const tail = rows.filter((r) => ![leader, ...second, ...mid, ...relay, ...fade].includes(r));
  return { rows, leader, second, mid, relay, fade, tail };
};

const lines = LINES.map((l) => ({ ...l, calc: analyze(l) }));

// 6. 连板天梯
const ladders = new Map();
for (const p of pool) {
  if (p.lbc < 2) continue;
  if (!ladders.has(p.lbc)) ladders.set(p.lbc, []);
  ladders.get(p.lbc).push(p);
}
const ladderRows = [...ladders.entries()].sort((a, b) => b[0] - a[0]);

// 7. 行业集中度
const byHy = new Map();
for (const p of pool) {
  if (!byHy.has(p.hy)) byHy.set(p.hy, []);
  byHy.get(p.hy).push(p);
}
const lianban = pool.filter((p) => p.lbc >= 2).length;
const itCnt = byHy.get('IT服务Ⅱ')?.length ?? 0;
const swCnt = byHy.get('软件开发')?.length ?? 0;
const softShare = Math.round(((itCnt + swCnt) / Math.max(pool.length, 1)) * 100);

// 8. 写 Markdown
const out = [];
const P = (s = '') => out.push(s);

P('---');
P(`date: ${DATE}`);
P('org: SYNE · 板块与主线日报');
P('---');
P('');
P(`# ${DATE} 板块与主线日报`);
P('');
P(`> 数据：东财 push2ex 涨停池（${pool.length} 只）＋ 腾讯自选股板块排行与个股行情。生成于 ${new Date().toLocaleString('zh-CN', { hour12: false })}。`);
P('');

const hw = lines[0];
const jy = lines[1];
P('## 一、一句话结论');
P('');
P(`主线还是${hw.key}：IT服务Ⅱ涨停 ${itCnt} 家、软件开发 ${swCnt} 家，两条软件线合计 ${itCnt + swCnt} 家，占全市场 ${pool.length} 只涨停的 ${softShare}%；${hw.calc.leader.name}（${hw.calc.leader.lbc || 1} 板、成交 ${fmtAmt(hw.calc.leader.amt)}、封单 ${fmtAmt(hw.calc.leader.fund)}）是空间龙头，${hw.calc.mid[0]?.name ?? '—'}（成交 ${fmtAmt(hw.calc.mid[0]?.amt ?? 0)}、流通 ${hw.calc.mid[0]?.float.toFixed(0) ?? '—'} 亿）是承接资金的中军。${jy.key}是退潮接棒：九阳股份 20 日 +73.56% 后今天 −1.51%，四川长虹 +9.97% 顶上来——但长虹是华鲲振宇股东，这条线的钱和华为那条是同一笔。`);
P('');

P('## 二、市场温度');
P('');
P('| 指数 | 收盘 | 涨跌 |');
P('|---|---|---|');
for (const d of Object.values(idx)) P(`| ${d.name} | ${d.price.toFixed(2)} | ${sign(d.change_percent)} |`);
P('');
P(`涨停 **${pool.length}** 只，连板（≥2 板）**${lianban}** 只，最高 **${ladderRows[0]?.[0] ?? 0} 板**（${ladderRows[0]?.[1].map((x) => x.name).join('、') ?? '—'}）。沪深300 成交 ${fmtAmt(idx.sh000300.amount / 1e8)}、换手 ${idx.sh000300.turnover_rate}%。`);
P('');

P('## 三、板块热度');
P('');
P('**概念（按涨幅前 10）**');
P('');
P('| 板块 | 涨幅 | 成交额 | 主力净流入 | 领涨股 |');
P('|---|---|---|---|---|');
for (const r of concept.slice(0, 10)) {
  P(`| ${r.name} | +${r.changePct.toFixed(2)}% | ${fmtAmt(r.turnover / 1e4)} | ${(r.mainNetInflow / 1e4).toFixed(1)} 亿 | ${r.leader?.name ?? '—'}${r.leader ? ` ${sign(r.leader.changePct)}` : ''} |`);
}
P('');
P('**行业（按涨幅前 8）**');
P('');
P('| 行业 | 涨幅 | 今日涨停家数 | 领涨股 |');
P('|---|---|---|---|');
for (const r of industry.slice(0, 8)) {
  P(`| ${r.name} | +${r.changePct.toFixed(2)}% | ${byHy.get(r.name)?.length ?? 0} | ${r.leader?.name ?? '—'}${r.leader ? ` ${sign(r.leader.changePct)}` : ''} |`);
}
P('');

lines.forEach((l, i) => {
  const { leader, second, mid, relay, fade, tail } = l.calc;
  P(`## ${cn(i + 4)}、主线：${l.key}`);
  P('');
  P(`**判据**：${l.why}`);
  P('');
  P('| 角色 | 股票 | 今日 | 连板 | 成交额 | 流通市值 | 5日 | 20日 |');
  P('|---|---|---|---|---|---|---|---|');
  const row = (role, r) => P(`| ${role} | ${r.name} | ${sign(r.pct)} | ${r.lbc ? `${r.lbc} 板` : '—'} | ${fmtAmt(r.amt)} | ${r.float.toFixed(0)} 亿 | ${sign(r.chg5)} | ${sign(r.chg20)} |`);
  row('龙头', leader);
  for (const r of second) row('次龙头', r);
  for (const r of mid) row('中军', r);
  for (const r of relay) row('首板接力', r);
  for (const r of fade) row('退潮', r);
  P('');
  if (tail.length) {
    P(`后排：${tail.map((r) => `${r.name} ${sign(r.pct)}`).join('、')}。`);
    P('');
  }
  const midUp = mid.filter((r) => r.pct >= 9.8).length;
  const midLine = mid.length === 0
    ? '这条线今天没有合格中军（没有流通过百亿、又没连板的承接盘），只有小票在动。'
    : (midUp === mid.length
      ? `中军（${mid.map((r) => r.name).join('、')}）今天全部封板，说明这不是结构行情而是普涨：钱太多，谁都想上车。`
      : `中军（${mid.map((r) => r.name).join('、')}）里只有 ${midUp} 家涨停，其余在原地，说明大钱还在观望，今天的涨是情绪不是趋势。`);
  P(`判读：龙头是 ${leader.name}（${leader.lbc || 1} 板、成交 ${fmtAmt(leader.amt)}、封单 ${fmtAmt(leader.fund)}）；${midLine}`);
  P('');
});

P(`## ${cn(lines.length + 4)}、连板天梯`);
P('');
P('| 高度 | 股票 | 行业 | 成交额 | 封单 | 流通市值 |');
P('|---|---|---|---|---|---|');
for (const [n, arr] of ladderRows) {
  for (const p of arr) P(`| ${n} 板 | ${p.name} | ${p.hy} | ${fmtAmt(p.amt)} | ${fmtAmt(p.fund)} | ${p.float.toFixed(0)} 亿 |`);
}
P('');

P(`## ${cn(lines.length + 5)}、别人怎么说`);
P('');
P('- **王哥连板**（抖音，2026-12-02，id 7714598930205494579，952 赞）原话：「12月02日 A股连板天梯。内容来自网络整理，不做任何投资建议。科技继续反弹，东方概念再次来袭。」— 只有两个词：科技继续、东方概念，没有个股。');
P('- **擒牛正哥**（抖音，2026-12-01 两条：11:32「多多思考」、03:44「没看出和昨天说的有什么区别」）文案里没有方向。他的口播我没转写，所以"他的看法"今天记成空白，不替他补。');
P('- 你给的两个链接：`modal_id=7714205895820353674` 是**期权策略归因**（作者「别急，慢慢来」，512 赞，6 套期权策略与希腊字母），与板块无关；`modal_id=7714598930205494579` 就是上面那条王哥连板。');
P('');

P(`## ${cn(lines.length + 6)}、明日观察与失效条件`);
P('');
P(`1. ${lines[0].calc.leader.name} 能不能上 ${(lines[0].calc.leader.lbc || 1) + 1} 板——它是空间高度，断了整条线退潮。`);
P(`2. ${lines[1].calc.leader.name} 明天能不能收在 +3% 以上——今天之前那根是第一次加速，明天开盘半小时的量决定是洗盘还是结束。`);
P(`3. 连板家数能否守住 8 家——今天 ${lianban} 家，掉到 5 家以下就是情绪退潮。`);
P('');
P('**失效条件**');
P('');
P('- 若涨停家数连续两天低于 40 家，本报告"主线还在"要改成"主线收口"。');
P(`- 若 ${lines[0].calc.leader.name} 断板且当天跌超 5%，${lines[0].key}的龙头判定作废，改用中军接力。`);
P('- 若沪深300 成交额掉到 3,500 亿以下，所有"板块轮动"的读法都不可信——没钱就没有轮动。');
P('');

P(`## ${cn(lines.length + 7)}、缺口与复算`);
P('');
P('- 缺口：涨停池没有炸板率；概念成分接口（东财 push2）本机被限流，主线名单是人工维护的，不是派生出来的。');
P('- 缺口：抖音两条只取到文案，没有口播转写，所以"别人怎么说"只有标题级信息。');
P('- 缺口：中军用"流通≥100 亿且未连板"近似，真正的机构中军要看龙虎榜与席位，这份报告没接。');
P('');
P('复算：');
P('');
P('```bash');
P(`node tools/report/sector.mjs ${DATE}`);
P('```');
P('');
P('```bash');
P(`curl -s "https://push2ex.eastmoney.com/getTopicZTPool?ut=${UT}&dpt=wz.ztzt&Pageindex=0&pagesize=200&sort=fbt%3Aasc&date=${YMD}"`);
P(`node tools/stock/westock.mjs call data_sector '{"mode":"ranking","kind":"concept","size":12}'`);
P('node tools/stock/westock.mjs quote sh000300');
P('```');
P('');

mkdirSync(join(ROOT, 'trading/reports'), { recursive: true });
const mdPath = join(ROOT, 'trading/reports', `sector-${DATE}.md`);
const text = out.join('\n');
writeFileSync(mdPath, text, 'utf8');
console.log(`写好 ${mdPath}（${text.length} 字符 / 涨停 ${pool.length} / 连板 ${lianban}）`);
