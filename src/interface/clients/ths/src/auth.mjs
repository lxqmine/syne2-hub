// 同花顺热榜：无需鉴权，但要 referer 与浏览器 UA（裸 UA 会被指到 wap 页）。
export async function prepare({ headers }) {
  headers.referer = 'https://www.10jqka.com.cn/';
  headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
  return { headers };
}
