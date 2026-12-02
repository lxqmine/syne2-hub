// 这个文件夹就是"一个平台"：endpoints 说有哪些 API，auth 说怎么过认证。
// config 在 ../platform.json（工具名、鉴权方式、需要什么）。
// 抖音：热榜免签名走 HTTP；详情/评论/搜索要 a_bogus（页面算的），走 via:'browser'（见 browser.mjs）。
export { endpoints, base } from './endpoints.mjs';
export { prepare } from './auth.mjs';
export { via_browser } from './browser.mjs';
