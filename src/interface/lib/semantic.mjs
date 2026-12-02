// 跨平台同语义：占位。
// 为什么占位而不实现：这一层要求"同一个动作"有一个定义，而十个平台的方言里
// `hot` 只有 3/9 家、`hot_words` 2/9 家——名字都没统一，先做映射等于先编一套标准再让平台去符合它。
// 真要做，顺序是：先在 clients/*/platform.json 里给每条 endpoint 标 `semantic`（值取自 CANONICAL），
// 再看同一 semantic 下各家返回体的形状能不能被同一个函数读出来（形状不同构的，写 loss 记下来）。
// 判定"可以做"的判据：任一 semantic 至少有 3 家能标上，且 3 家的条目数都能被同一个 `countItems` 读出。
// @ts-check

/** 标准动作词汇。只收通用的五个，别扩张——每多一个词，就要多说服一家平台。 */
export const CANONICAL = ['hot', 'search', 'detail', 'list', 'comments'];

/** 占位实现的统一拒绝：报 block 而不是静默返回空数组，空的形状会被人当成"平台没数据"。 */
function pending(what, todo) {
  const e = new Error(`block: ${what} 未实现（占位）：${todo}`);
  e.layer = 'block';
  e.pending = true;
  throw e;
}

/** 读某平台某动作的标准语义；没标就是 null（不猜）。 */
export function semanticOf(platform, action, clients = []) {
  const c = clients.find((x) => x.key === platform);
  const spec = c && c.endpoints[action];
  const s = spec && spec.semantic;
  return typeof s === 'string' && CANONICAL.includes(s) ? s : null;
}

/** 把十个平台的方言对齐成标准动作表。未实现，接口先定下来。 */
export function align() {
  return pending('跨平台同语义', '先在 platform.json/endpoints.mjs 里标 semantic，再验形状同构（见本文件头注释）');
}

/** 同一 semantic 下不同平台返回体的形状是否同构。未实现。 */
export function shapes() {
  return pending('形状同构判定', '先有 semantic 标注，才有"同一动作"可比较');
}
