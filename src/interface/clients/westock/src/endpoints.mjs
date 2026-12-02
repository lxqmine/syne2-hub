// westock 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 字段：method / host / path / params / json / form / rpc / sign / key / bearer / env / iqiyi / v（v:1 = 实测过）
// 清单里的 host 不写死在这里的话，引擎会用它自己的 base；写在这里是因为同一平台常常有多个 host。

export const base = "https://stockbuddy.qq.com/cgi/cgi-bin/openai/mcp/mcp";

export const endpoints = {
  initialize: {"method":"POST","host":"stockbuddy.qq.com","path":"/cgi/cgi-bin/openai/mcp/mcp","rpc":{"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"dsh-social","version":"1.0.0"}}},"v":1},
  tools_list: {"method":"POST","host":"stockbuddy.qq.com","path":"/cgi/cgi-bin/openai/mcp/mcp","rpc":{"method":"tools/list","params":{}},"v":1},
  tools_call: {"method":"POST","host":"stockbuddy.qq.com","path":"/cgi/cgi-bin/openai/mcp/mcp","rpc":{"method":"tools/call","params":{"name":"data_quote","arguments":{"code":"sh000300"}}},"v":1},
};
