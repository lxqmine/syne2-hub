// westock 是 MCP 服务端，协议层（JSON-RPC + Bearer + refresh + 凭据解密）在 tools/stock/westock.mjs 里。
// 这里把三个 MCP 动作映射成 CLI 调用，不重复实现一份凭据逻辑。
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export { endpoints, base } from './endpoints.mjs';

function run(root, args, timeoutMs) {
  return execFileSync('node', [join(root, 'tools', 'stock', 'westock.mjs'), ...args], {
    encoding: 'utf8', timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024,
  });
}

export async function invoke({ id, opts, config, root }) {
  const rpc = { ...(opts.rpc || {}) };
  const timeout = config.timeoutMs || 60000;
  if (id === 'tools_call' || rpc.method === 'tools/call') {
    const name = rpc.params?.name || 'data_quote';
    const args = rpc.params?.arguments || {};
    const out = run(root, ['call', name, JSON.stringify(args)], timeout);
    let body; try { body = JSON.parse(out); } catch { body = out; }
    return { ok: true, appCode: 0, platform: 'westock', endpoint: id, method: 'CLI', url: `westock.mjs call ${name}`, status: 0, bytes: out.length, headers: {}, body };
  }
  const out = run(root, ['list'], timeout);
  return {
    ok: true, appCode: 0, platform: 'westock', endpoint: id, method: 'CLI', url: 'westock.mjs list',
    status: 0, bytes: out.length, headers: {},
    body: { lines: out.trim().split('\n').length, sample: out.slice(0, 1500) },
  };
}
