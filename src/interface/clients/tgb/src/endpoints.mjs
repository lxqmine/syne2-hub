// 淘股吧（tgb.cn）：题材/热点板块榜走 /ticai/getTiCaiList，公开 JSON，v:1 = 实测 200（2026-11-30）。
// 该站已从 taoguba.com.cn 迁到 tgb.cn，老域名的 /api/* 全部 404，别再照旧文档拼。
export const base = 'https://www.tgb.cn';

export const endpoints = {
  hot: {
    method: 'GET',
    host: 'www.tgb.cn',
    path: '/ticai/getTiCaiList',
    v: 1,
    maxChars: 200000,
  },
};
