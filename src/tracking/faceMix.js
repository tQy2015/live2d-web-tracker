// 顔の「いる/いない」を滑らかに扱うミキサー(純粋関数・Nodeで試験可)。
//
// 問題: 検出は一瞬途切れる(瞬間的な見失い・横向き・手で隠れる等)。途切れるたびに
//   - 頭が固まる(最後の値のまま)/アイドルの揺れが突然混ざる/復帰時に値がパッと飛ぶ
// が起きていた。
// 方針: 顔の有無を「重み w(0..1)」として連続量で扱う。
//   見失ったらholdMsだけ最後の姿勢を保持 → その後 w を0へゆっくり下げ、無表情の正面(NEUTRAL)へ戻す。
//   見つかったら w を1へ速く上げる。モデルに出す値は NEUTRAL と最後の顔を w で混ぜたもの。
//   アイドル呼吸の重みは (1 - w) に比例させる(顔があれば消え、無ければ戻る。切替でなく連続)。

export const NEUTRAL = { blendshapes: {}, head: { yaw: 0, pitch: 0, roll: 0 } };

export function mixFace(a, b, w) {
  const blendshapes = {};
  const keys = new Set([...Object.keys(a.blendshapes), ...Object.keys(b.blendshapes)]);
  for (const k of keys) {
    const x = a.blendshapes[k] ?? 0;
    const y = b.blendshapes[k] ?? 0;
    blendshapes[k] = x + (y - x) * w;
  }
  const lerp = (x, y) => x + (y - x) * w;
  return {
    blendshapes,
    head: {
      yaw: lerp(a.head.yaw, b.head.yaw),
      pitch: lerp(a.head.pitch, b.head.pitch),
      roll: lerp(a.head.roll, b.head.roll),
    },
  };
}

export function createFaceMixer({ holdMs = 400, upTauMs = 120, downTauMs = 500 } = {}) {
  let held = null; // 最後に検出できた顔
  let lastSeen = -Infinity;
  let w = 0;
  let lastT = null;

  // face: 今回の検出結果(FaceFrame|null。検出しなかったフレームは前回値を渡してよい)
  // enabled: ユーザーが顔トラッキングを切っているか
  // 戻り値: { frame: モデルに出すFaceFrame, weight: 顔の重み }
  function update(face, nowMs, enabled = true) {
    const dt = lastT == null ? 16 : Math.min(100, nowMs - lastT);
    lastT = nowMs;
    if (face) {
      held = face;
      lastSeen = nowMs;
    }
    const present = enabled && held && nowMs - lastSeen <= holdMs;
    const target = present ? 1 : 0;
    const tau = target > w ? upTauMs : downTauMs;
    w += (target - w) * (1 - Math.exp(-dt / tau));
    if (Math.abs(target - w) < 0.002) w = target;
    return { frame: held ? mixFace(NEUTRAL, held, w) : NEUTRAL, weight: w };
  }
  return { update };
}
