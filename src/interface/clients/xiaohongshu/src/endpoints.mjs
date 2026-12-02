// xiaohongshu 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 字段：method / host / path / params / json / form / rpc / sign / key / bearer / env / iqiyi / v（v:1 = 实测过）
// 清单里的 host 不写死在这里的话，引擎会用它自己的 base；写在这里是因为同一平台常常有多个 host。

export const base = "https://edith.xiaohongshu.com";

export const endpoints = {
  feed: {"method":"GET","host":"www.xiaohongshu.com","path":"/explore","via":"html","v":1},
  // 搜索结果的 HTML 里 feeds 是空的（结果由客户端拉 /api/sns/web/v1/search/notes，要 x-s），
  // 所以这条走浏览器层：关卡窗口里让页面自己签名，我们只收响应。
  search_page: {"method":"GET","host":"www.xiaohongshu.com","path":"/search_result","via":"browser","params":{"keyword":"","source":"web_explore_feed"},"v":1,"maxChars":200000},
  search_notes: {"method":"POST","host":"edith.xiaohongshu.com","path":"/api/sns/web/v1/search/notes","json":{"keyword":"","page":1,"page_size":20,"sort":"general","note_type":0},"v":0},
  selfinfo: {"method":"GET","host":"edith.xiaohongshu.com","path":"/api/sns/web/v1/user/selfinfo","v":0},
  note_detail: {"method":"GET","host":"www.xiaohongshu.com","path":"/explore/","v":0},
  comment: {"method":"POST","host":"edith.xiaohongshu.com","path":"/api/sns/web/v1/comment/post","json":{"note_id":"","content":""},"v":0},
  like: {"method":"POST","host":"edith.xiaohongshu.com","path":"/api/sns/web/v1/note/like","json":{"note_oid":""},"v":0},
};
