// westock 是 MCP（JSON-RPC + Bearer + refresh），客户端已在 tools/stock/westock.mjs 里跑通；
// 这里不重写凭据解密，交给那个 CLI。prepare 不用，走 index.mjs 的 invoke。
export async function prepare() { return {}; }
