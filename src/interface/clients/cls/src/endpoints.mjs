// 财联社：电报/滚动资讯。接口要签名：sign = md5(sha1(按 key 排序的 query))，
// 签名在 prepare 里算，调用方只给业务参数。v:1 = 实测 errno 0（2026-11-30）。
// 注意：/nodeapi/updateTelegraphList 已 404，别照旧文档拼。
export const base = 'https://www.cls.cn';

export const endpoints = {
  roll: {
    method: 'GET',
    host: 'www.cls.cn',
    path: '/v1/roll/get_roll_list',
    params: { app: 'CailianpressWeb', category: '', last_time: '', os: 'web', rn: 20, sv: '7.7.5' },
    v: 1,
    maxChars: 60000,
  },
};
