// パラメータ値のスムージング(手・顔で共有)。
// 検出のブレがそのままモデルの動きに出てガクつくのを抑えるため、値に指数移動平均(ローパス)をかける。
// 時定数ベースなのでフレームレートに依存しない。
// 検出は描画より遅いことがあるが、描画フレームごとに目標値へ近づけるので間も補間される。
// tauMs を小さくすると追従が速く(ブレは残る)、大きくすると滑らか(遅れる)。

let SMOOTH_TAU_MS = 60;
export function setSmoothingTau(ms) {
  SMOOTH_TAU_MS = Math.max(0, ms);
}

const smoothState = new Map(); // パラメータID → 現在の平滑化済み値
let lastTickMs = null;
let dtMs = 16;

// 全パラメータ共通のdtを1フレームに1回だけ更新する
export function beginFrame() {
  const now = performance.now();
  dtMs = lastTickMs == null ? 16 : Math.min(100, now - lastTickMs); // 停止後の飛び過ぎ防止
  lastTickMs = now;
}

// wrap=true: 値が0..1の輪になっている(角度)ので近い側の向きに回す
// tauMs: このパラメータだけ時定数を変えたいとき(省略で共通値)
export function smooth(id, target, { wrap = false, tauMs } = {}) {
  const tau = tauMs ?? SMOOTH_TAU_MS;
  const prev = smoothState.get(id);
  if (prev === undefined || tau === 0) {
    smoothState.set(id, target);
    return target;
  }
  const alpha = 1 - Math.exp(-dtMs / tau);
  let diff = target - prev;
  if (wrap) diff -= Math.round(diff);
  let v = prev + diff * alpha;
  if (wrap) v -= Math.floor(v);
  smoothState.set(id, v);
  return v;
}

// prefixで始まるIDの状態を捨てる(ロスト後の再検出で古い値から滑ってこないように)
export function clearSmoothing(prefix) {
  for (const key of smoothState.keys()) {
    if (key.startsWith(prefix)) smoothState.delete(key);
  }
}
