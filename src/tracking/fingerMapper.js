// MediaPipe Hand Landmarker(21点) → Live2D指パラメータへの変換。
// Kalidokitは指をサポートしないため自作。
//
import { smooth, clearSmoothing } from "./smoothing.js";
export { setSmoothingTau } from "./smoothing.js";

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

function setParam(coreModel, id, value01, { invert = false, wrap = false, noSmooth = false } = {}) {
  const index = coreModel.getParameterIndex(id);
  if (index < 0) return; // モデルにこのパラメータが無ければ無視
  const min = coreModel.getParameterMinimumValue(index);
  const max = coreModel.getParameterMaximumValue(index);
  const raw = invert ? 1 - value01 : value01;
  const v = noSmooth ? raw : smooth(id, raw, { wrap });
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

  // 手首はカメラ画面の端まで動くことは稀で、実際に動く範囲は画面中央寄りの一部だけ。
  // 0..1(画面全体)をそのまま渡すと、少し動いただけで0か1に張り付き「途中が無い」ように見える。
  // 実際に使われる範囲(POSITION_RANGE)だけを0..1に引き伸ばして使う。
  const PX = { min: 0.25, max: 0.75 };
  const PY = { min: 0.15, max: 0.75 };
  const normalize = (v, { min, max }) => Math.min(1, Math.max(0, (v - min) / (max - min)));

  setParam(coreModel, `${prefix}PositionX`, normalize(wrist.x, PX));
  setParam(coreModel, `${prefix}PositionY`, normalize(1 - wrist.y, { min: 1 - PY.max, max: 1 - PY.min }));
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
    // このモデルの指パラメータはmin=曲げている/max=伸びている(想定と逆)なのでinvert
    setParam(coreModel, `${prefix}Finger_${idx}_${name}`, curl, { invert: true });
  }
}

// 左手は校正データが無く、右手用の校正値を誤って反応させてしまうため無効化する。
// (右手のデータで左手も動いてしまう不具合の修正。左手の校正を取得したら再度有効化する)
export function applyHandsToModel(model, hands) {
  applyHandToModel(model, "Right", hands.Right);
}
