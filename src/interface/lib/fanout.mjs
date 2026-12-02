// 并发编排：占位。
// 为什么占位而不实现：并发不难写，难在"取消了之后平台那边有没有停下来"。
// 现在的引擎只有单次 AbortSignal.timeout，没有跨调用的取消传播，也没有
// 令牌桶的全局配额（桶是每平台一个）。此时做 fanout，一次超时要么拖住整批，
// 要么放着一批请求在平台侧继续跑——两种都比串行慢得更贵。
// 真要做，先补三件：全局配额（不是每平台）、取消传播（一个 AbortController 传到底）、
// 部分失败的结果形状（哪些成功、哪些没到、哪些不确定）。
// 判定"可以做"的判据：串行 10 家 vs 并发 10 家的 p95 差距 > 2 倍，且 64 并发下失败率不上升。
// @ts-check

function pending(what, todo) {
  const e = new Error(`block: ${what} 未实现（占位）：${todo}`);
  e.layer = 'block';
  e.pending = true;
  throw e;
}

/**
 * 一次读多家。接口先定下来，实现在上面三件补齐之后。
 * @param {{call: Function}} engine
 * @param {Array<{platform: string, action: string, opts?: object}>} jobs
 * @param {{concurrency?: number, timeoutMs?: number}} [opts]
 */
export function readMany(engine, jobs, opts = {}) {
  void engine; void jobs; void opts;
  return pending('并发编排', '先补全局配额、取消传播、部分失败形状（见本文件头注释）');
}

/** 并发度上限的推算式（积：$T=\\max_k t_k$）。占位，只留公式位置。 */
export function plan() {
  return pending('并发度推算', '等 readMany 有了实测 p95 再算，现在算出来是编的');
}
