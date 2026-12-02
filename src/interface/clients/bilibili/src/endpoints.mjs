// bilibili 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 字段：method / host / path / params / json / form / rpc / sign / key / bearer / env / iqiyi / v（v:1 = 实测过）
// 清单里的 host 不写死在这里的话，引擎会用它自己的 base；写在这里是因为同一平台常常有多个 host。

export const base = "https://api.bilibili.com";

export const endpoints = {
  hot: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/popular","params":{"pn":1,"ps":20,"maxChars":60000},"v":1},
  ranking: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/ranking/v2","params":{"rid":0,"type":"all"},"v":1},
  search: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/wbi/search/type","params":{"search_type":"video","keyword":"","page":1},"sign":1,"v":1},
  view: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/view","params":{"bvid":""},"maxChars":200000,"v":1},
  nav: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/nav","maxChars":20000,"v":1},
  subtitle: {"method":"GET","host":"api.bilibili.com","path":"/x/player/wbi/v2","params":{"bvid":""},"via":"subtitle","v":1,"note":"链式：view → player/wbi/v2 → aisubtitle，回 lines 与 text（充电稿也能取，前提是 cookie 里有充电凭据）"},
  reply: {"method":"GET","host":"api.bilibili.com","path":"/x/v2/reply","params":{"oid":"","type":1,"sort":2,"pn":1,"ps":20},"v":1,"note":"oid 必须是 aid（view 返回的 data.aid），给 bvid 会 -400"},
  subtitle_meta: {"method":"GET","host":"api.bilibili.com","path":"/x/player/wbi/v2","params":{"bvid":"","cid":""},"maxChars":20000,"v":1,"note":"cid 必给（view 的 data.pages[0].cid），空 cid 会 -400"},
  playurl: {"method":"GET","host":"api.bilibili.com","path":"/x/player/wbi/playurl","params":{"bvid":"","cid":"","fnval":4048},"sign":1,"v":0},
  space_info: {"method":"GET","host":"api.bilibili.com","path":"/x/space/wbi/acc/info","params":{"mid":""},"sign":1,"v":0,"note":"卡 buvid_fp，匿名必失败"},
  fav_list: {"method":"GET","host":"api.bilibili.com","path":"/x/v3/fav/folder/created/list-all","params":{"up_mid":""},"v":0},
  history: {"method":"GET","host":"api.bilibili.com","path":"/x/web-interface/history/cursor","params":{"ps":20},"v":0},
  like: {"method":"POST","host":"api.bilibili.com","path":"/x/web-interface/archive/like","body":{"bvid":"","like":1},"v":0},
  coin: {"method":"POST","host":"api.bilibili.com","path":"/x/web-interface/coin/add","body":{"bvid":"","multiply":1},"v":0},
  triple: {"method":"POST","host":"api.bilibili.com","path":"/x/web-interface/archive/like/triple","body":{"bvid":""},"v":0},
  relation: {"method":"POST","host":"api.bilibili.com","path":"/x/relation/modify","body":{"fid":"","act":1},"v":0},
  unfollow: {"method":"POST","host":"api.bilibili.com","path":"/x/relation/modify","body":{"fid":"","act":2},"v":0},
};
