// 这个文件夹就是"一个平台"：endpoints 说有哪些 API，auth 说怎么过认证。
// config 在 ../platform.json（工具名、鉴权方式、需要什么）。
// 小红书：/api/sns/web/* 要 x-s 前端签名，本机不算它；但首页 HTML 是服务端渲染的，
// 数据直接在 __INITIAL_STATE__ 里——所以 feed 走 via:'html'（见 html.mjs），签名那套不用碰。
export { endpoints, base } from './endpoints.mjs';
export { prepare } from './auth.mjs';
export { via_html } from './html.mjs';
export { via_browser } from './browser.mjs';
