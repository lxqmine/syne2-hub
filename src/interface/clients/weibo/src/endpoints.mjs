// weibo 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 字段：method / host / path / params / json / form / rpc / sign / key / bearer / env / iqiyi / v（v:1 = 实测过）
// 清单里的 host 不写死在这里的话，引擎会用它自己的 base；写在这里是因为同一平台常常有多个 host。

export const base = "https://weibo.com";

export const endpoints = {
  hot: {"method":"GET","host":"weibo.com","path":"/ajax/side/hotSearch","v":1,"maxChars":40000},
  hot_band: {"method":"GET","host":"weibo.com","path":"/ajax/statuses/hot_band","v":1},
  hottimeline: {"method":"GET","host":"weibo.com","path":"/ajax/feed/hottimeline","params":{"since_id":0,"refresh":0,"group_id":102803,"containerid":"102803","max_id":0,"count":10},"v":0,"note":"2026-12-01 实测 400/403：这条 ajax 已废，用 hot（data.realtime 52 条）"},
  item: {"method":"GET","host":"weibo.com","path":"/ajax/statuses/show","params":{"id":"","isGetLongText":"true"},"v":1},
  mymblog: {"method":"GET","host":"weibo.com","path":"/ajax/statuses/mymblog","params":{"uid":"","page":1,"feature":0},"v":1,"maxChars":80000},
  container: {"method":"GET","host":"m.weibo.cn","path":"/api/container/getIndex","params":{"containerid":"102803","page":1},"v":1},
  search_page: {"method":"GET","host":"s.weibo.com","path":"/weibo","params":{"q":"","typeall":1,"suball":1},"v":1,"note":"无登录 302 SSO"},
  search_json: {"method":"GET","host":"s.weibo.com","path":"/ajax/search/json","params":{"q":"","page":1},"v":1},
  update: {"method":"POST","host":"weibo.com","path":"/ajax/statuses/update","form":{"content":""},"v":0,"note":"需真登录 + XSRF"},
  destroy: {"method":"POST","host":"weibo.com","path":"/ajax/statuses/destroy","form":{"id":""},"v":0},
  comment_create: {"method":"POST","host":"weibo.com","path":"/ajax/comments/create","form":{"id":"","comment":""},"v":0},
  comment_list: {"method":"GET","host":"weibo.com","path":"/ajax/statuses/buildComments","params":{"id":"","is_reload":1,"flow":0,"is_show_bulletin":2},"v":0},
  visitor_gen: {"method":"POST","host":"passport.weibo.com","path":"/visitor/genvisitor","form":{"cb":"gen_callback","fp":"{}"},"v":1},
  visitor_inc: {"method":"GET","host":"passport.weibo.com","path":"/visitor/visitor","params":{"a":"incarnate","t":"","w":2,"c":"095","gc":"","cb":"cross_domain","from":"weibo"},"v":1},
  api_show: {"method":"GET","host":"api.weibo.cn","path":"/2/statuses/show","params":{"id":""},"v":1},
  api_comments: {"method":"GET","host":"api.weibo.cn","path":"/2/comments/show","params":{"id":""},"v":1},
};
