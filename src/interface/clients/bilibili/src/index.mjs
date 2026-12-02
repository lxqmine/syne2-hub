// 这个文件夹就是"一个平台"：endpoints 说有哪些 API，auth 说怎么过认证。
// config 在 ../platform.json（工具名、鉴权方式、需要什么）。
export { endpoints, base } from './endpoints.mjs';
export { prepare } from './auth.mjs';
export { via_subtitle } from './subtitle.mjs';
