// 抖音：热榜无签名无 cookie；详情/评论/搜索卡 Argus 两级（uifid 头 → a_bogus 签名）。
// a_bogus 是浏览器算的，本机没有算法，所以直接抛 sign:，让调用方换 hot 或走浏览器层。
export const ENV = {
  device_platform: 'webapp', aid: 6383, channel: 'channel_pc_web', pc_client_type: 1,
  version_code: '190500', version_name: '19.5.0', cookie_enabled: 'true',
  screen_width: 1920, screen_height: 1080, browser_language: 'zh-CN',
  browser_platform: 'Win32', browser_name: 'Edge', browser_version: '141.0.0.0',
  browser_online: 'true', engine_name: 'Blink', engine_version: '141.0.0.0',
  os_name: 'Windows', os_version: '10', cpu_core_num: 16, device_memory: 8,
  platform: 'PC', downlink: 10, effective_type: '4g', round_trip_time: 50,
};

export async function prepare({ id, spec, params, headers, session, fail }) {
  if (spec.env === 'android') {
    headers['user-agent'] = 'com.ss.android.ugc.aweme/170400 (Linux; U; Android 12; zh_CN; Pixel; Build/SQ3A.220705.004)';
    return { params, headers };
  }
  Object.assign(params, ENV);
  headers.referer = 'https://www.douyin.com/';
  if (spec.sign === 2) {
    const jar = session.cookieHeader('douyin', /douyin/i);
    if (jar) headers.cookie = jar;
    fail('sign', `douyin.${id} 需要 a_bogus（浏览器算的），本机无算法；用 hot/hot_billboard，或走浏览器层`);
  }
  return { params, headers };
}
