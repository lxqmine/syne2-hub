// 东方财富快讯：无需鉴权，带 referer 即可（裸请求也能通，带上更稳）。
export async function prepare({ headers }) {
  headers.referer = 'https://kuaixun.eastmoney.com/';
  headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
  return { headers };
}
