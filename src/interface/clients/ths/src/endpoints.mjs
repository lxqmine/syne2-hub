// 同花顺：热榜走 dq.10jqka.com.cn 的公开 JSON，v:1 = 实测 200（2026-11-30）。
export const base = 'https://dq.10jqka.com.cn';

export const endpoints = {
  hot: {
    method: 'GET',
    host: 'dq.10jqka.com.cn',
    path: '/fuyao/hot_list_data/out/hot_list/v1/stock',
    params: { stock_type: 'a', type: 'hour', list_type: 'normal' },
    maxChars: 60000,
    v: 1,
  },
};
