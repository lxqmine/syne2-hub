// douyin 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 字段：method / host / path / params / json / form / rpc / sign / key / bearer / env / iqiyi / v（v:1 = 实测过）
// 清单里的 host 不写死在这里的话，引擎会用它自己的 base；写在这里是因为同一平台常常有多个 host。

export const base = "https://www.douyin.com";

export const endpoints = {
  hot: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/hot/search/list/","env":1,"v":1,"maxChars":80000},
  hot_billboard: {"method":"GET","host":"www.iesdouyin.com","path":"/web/api/v2/hotsearch/billboard/word/","v":1},
  hot_mobile: {"method":"GET","host":"aweme.snssdk.com","path":"/aweme/v1/hot/search/list/","env":"android","v":1},
  detail: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/aweme/detail/","params":{"aweme_id":""},"env":1,"via":"browser","v":1},
  comments: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/comment/list/","params":{"aweme_id":"","cursor":0,"count":20},"env":1,"via":"browser","v":1},
  search_item: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/search/item/","params":{"keyword":"","offset":0,"count":10,"search_channel":"aweme_video_web"},"env":1,"via":"browser","v":1},
  search_general: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/general/search/single/","params":{"keyword":"","search_channel":"aweme_general","offset":0,"count":10},"env":1,"via":"browser","v":1},
  hot_videos: {"method":"GET","host":"www.douyin.com","path":"/aweme/v1/web/hot/search/video/list/","params":{"sentence_id":""},"env":1,"sign":2,"v":1},
  iteminfo: {"method":"GET","host":"www.iesdouyin.com","path":"/web/api/v2/aweme/iteminfo/","params":{"item_ids":""},"v":1},
  share: {"method":"GET","host":"www.iesdouyin.com","path":"/share/video/","v":1},
  mobile_detail: {"method":"GET","host":"aweme.snssdk.com","path":"/aweme/v1/aweme/detail/","params":{"aweme_id":"","aid":1128},"v":0},
};
