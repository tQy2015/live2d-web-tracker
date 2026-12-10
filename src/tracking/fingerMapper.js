// MediaPipe Hand Landmarker(21点) → Live2D指パラメータへの変換。
// Kalidokitは指をサポートしないため自作。
//
// 対象パラメータ(学生モデル春3修正.cdi3.jsonで確認済み、ParamGroup8=右手/ParamGroup10=左手):
//   Hand{Right,Left}Found, Hand{Right,Left}AngleX/Z, Hand{Right,Left}PositionX/Y/Z,
//   Hand{Right,Left}Finger_{1_Thumb,2_Index,3_Middle,4_Ring,5_Pinky}

// 21点のインデックス(MediaPipe Hand Landmark準拠)
const FINGERS = {
  1: [1, 2, 3, 4], // 親指: CMC,MCP,IP,TIP
  2: [5, 6, 7, 8], // 人差し指: MCP,PIP,DIP,TIP
  3: [9, 10, 11, 12],
  4: [13, 14, 15, 16],
  5: [17, 18, 19, 20],
};

function angleBetween(a, b, c) {
  // bを頂点とする a-b-c の角度(ラジアン)
  const v1 = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  const v2 = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
  const mag1 = Math.hypot(v1.x, v1.y, v1.z);
  const mag2 = Math.hypot(v2.x, v2.y, v2.z);
  if (mag1 === 0 || mag2 === 0) return Math.PI;
  const cos = Math.min(1, Math.max(-1, dot / (mag1 * mag2)));
  return Math.acos(cos);
}

// calibration/hand-calibration-halu-baseline.json(パー/グー/ピース/一本指の実測)から算出した
// 指ごとの「伸展時の平均関節角度(度)」「屈曲時の平均関節角度(度)」。
// 親指は他指と関節構造が異なり曲げ幅が小さいため、別の範囲になる。
const CURL_RANGE_DEG = {
  1: { straight: 169.5, curled: 138.0 }, // Thumb
  2: { straight: 174.5, curled: 103.7 }, // Index
  3: { straight: 174.0, curled: 90.5 }, // Middle
  4: { straight: 174.6, curled: 92.3 }, // Ring
  5: { straight: 174.1, curled: 98.6 }, // Pinky
};

// 0(まっすぐ伸びている) 〜 1(完全に曲がっている)
function fingerCurl(landmarks, fingerIdx) {
  const [a, b, c, d] = FINGERS[fingerIdx].map((i) => landmarks[i]);
  const angle1Deg = (angleBetween(a, b, c) * 180) / Math.PI; // 第1関節の曲がり
  const angle2Deg = (angleBetween(b, c, d) * 180) / Math.PI; // 第2関節の曲がり
  const avgDeg = (angle1Deg + angle2Deg) / 2;

  const { straight, curled } = CURL_RANGE_DEG[fingerIdx];
  const t = (straight - avgDeg) / (straight - curled);
  return Math.min(1, Math.max(0, t));
}

// --- スムージング ---------------------------------------------------------
// 検出のブレがそのままモデルの動きに出てガクつくのを抑えるため、0..1の正規化値に
// 指数移動平均(ローパス)をかける。時定数ベースなのでフレームレートに依存しない。
// 検出は描画より遅いことがあるが、描画フレームごとに目標値へ近づけるので間も補間される。
// tauMs を小さくすると追従が速く(ブレは残る)、大きくすると滑らか(遅れる)。
let SMOOTH_TAU_MS = 60;
export function setSmoothingTau(ms) {
  SMOOTH_TAU_MS = Math.max(0, ms);
}

const smoothState = new Map(); // パラメータID → 現在の平滑化済み値(0..1)
let lastTickMs = null;
let dtMs = 16;

// 全パラメータ共通のdtを1フレームに1回だけ更新する
function beginFrame() {
  const now = performance.now();
  dtMs = lastTickMs == null ? 16 : Math.min(100, now - lastTickMs); // 停止後の飛び過ぎ防止
  lastTickMs = now;
}

function smooth(id, target, wrap) {
  const prev = smoothState.get(id);
  if (prev === undefined || SMOOTH_TAU_MS === 0) {
    smoothState.set(id, target);
    return target;
  }
  const alpha = 1 - Math.exp(-dtMs / SMOOTH_TAU_MS);
  let diff = target - prev;
  if (wrap) diff -= Math.round(diff); // 0..1が輪になっている値は近い側の向きに回す
  let v = prev + diff * alpha;
  if (wrap) v -= Math.floor(v);
  smoothState.set(id, v);
  return v;
}

function clearSmoothing(prefix) {
  for (const key of smoothState.keys()) {
    if (key.startsWith(prefix)) smoothState.delete(key);
  }
}

function setParam(coreModel, id, value01, { invert = false, wrap = false, noSmooth = false } = {}) {
  const index = coreModel.getParameterIndex(id);
  if (index < 0) return; // モデルにこのパラメータが無ければ無視
  const min = coreModel.getParameterMinimumValue(index);
  const max = coreModel.getParameterMaximumValue(index);
  const raw = invert ? 1 - value01 : value01;
  const v = noSmooth ? raw : smooth(id, raw, wrap);
  coreModel.setParameterValueByIndex(index, min + (max - min) * v);
}

// side: "Right" | "Left"。landmarksはnullなら検出なし扱いでFound=0にする。
export function applyHandToModel(model, side, landmarks) {
  const coreModel = model.internalModel.coreModel;
  const prefix = `Hand${side}`;

  // Foundは0/1の切替なのでスムージングしない
  setParam(coreModel, `${prefix}Found`, landmarks ? 1 : 0, { noSmooth: true });
  if (!landmarks) {
    clearSmoothing(prefix); // 再検出時に古い位置から滑ってこないよう、状態を捨てて即座に追従させる
    return;
  }

  const wrist = landmarks[0];
  const middleMcp = landmarks[9];

  // 画面内の正規化座標(0..1)をそのままPosition系へ(キャリブレーションは後で調整)
  setParam(coreModel, `${prefix}PositionX`, wrist.x);
  setParam(coreModel, `${prefix}PositionY`, 1 - wrist.y, { invert: false });
  if (coreModel.getParameterIndex(`${prefix}PositionZ`) >= 0) {
    setParam(coreModel, `${prefix}PositionZ`, 1 - Math.min(1, Math.abs(wrist.z) * 5));
  }

  // 手首→中指MCPの傾きから簡易角度を算出
  const dx = middleMcp.x - wrist.x;
  const dy = middleMcp.y - wrist.y;
  const angle = Math.atan2(dy, dx); // -PI..PI
  setParam(coreModel, `${prefix}AngleX`, (angle + Math.PI) / (2 * Math.PI), { wrap: true });
  if (coreModel.getParameterIndex(`${prefix}AngleZ`) >= 0) {
    setParam(coreModel, `${prefix}AngleZ`, (angle + Math.PI) / (2 * Math.PI), { wrap: true });
  }

  const FINGER_NAMES = {
    1: "Thumb",
    2: "Index",
    3: "Middle",
    4: "Ring",
    5: "Pinky",
  };
  for (const [idx, name] of Object.entries(FINGER_NAMES)) {
    const curl = fingerCurl(landmarks, Number(idx));
    setParam(coreModel, `${prefix}Finger_${idx}_${name}`, curl);
  }
}

export function applyHandsToModel(model, hands) {
  beginFrame();
  applyHandToModel(model, "Right", hands.Right);
  applyHandToModel(model, "Left", hands.Left);
}
