// FaceFrame(src/tracking/faceFrame.js) → Live2D顔パラメータ。入力元(MediaPipe/ARKit)に依存しない。
//
// 対象パラメータ(春3修正.cdi3.jsonで存在確認済み):
//   ParamAngleX/Y/Z, ParamEyeLOpen/ROpen, ParamEyeBallX/Y, ParamMouthOpenY, ParamMouthForm,
//   ParamBrowLY/RY, ParamEyeLSmile/RSmile
// モデルに無いパラメータは無視する。
//
// ★符号・係数は実機未確認の初期値。Mac実機で「右を向く→モデルも(鏡のように)動くか」を見て、
//   下のSIGN/GAINを調整する。

import { smooth, clearSmoothing } from "./smoothing.js";

// 鏡のように動かす(ユーザーが右を向く→画面上のモデルも画面右を向く)のが既定。
export const SIGN = { yaw: 1, pitch: 1, roll: 1, eyeX: 1, eyeY: 1 };

// 頭の角度(度) → ParamAngleX/Y/Z。モデルの最大値(通常±30)へ収まるようゲインで調整。
const HEAD_GAIN = { yaw: 1.0, pitch: 1.0, roll: 1.0 };

// ブレンドシェイプのスコアは端まで届かないことが多い。この値で割って0..1へ伸ばす。
const RANGE = {
  blink: 0.6, // eyeBlink: 0.6くらいで「閉じた」とみなす
  jawOpen: 0.5, // jawOpen: 0.5で口全開
  smile: 0.6,
  brow: 0.5,
  eyeLook: 0.6,
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const get = (b, k) => b[k] ?? 0;

// 値(モデルのパラメータ単位)を設定。範囲外はモデルの最小・最大に丸める。
function setRaw(core, id, value, tauMs) {
  const i = core.getParameterIndex(id);
  if (i < 0) return;
  const lo = core.getParameterMinimumValue(i);
  const hi = core.getParameterMaximumValue(i);
  core.setParameterValueByIndex(i, clamp(smooth(id, value, { tauMs }), lo, hi));
}

// 0..1 → モデルのmin..max
function setNorm(core, id, v01, tauMs) {
  const i = core.getParameterIndex(id);
  if (i < 0) return;
  const lo = core.getParameterMinimumValue(i);
  const hi = core.getParameterMaximumValue(i);
  core.setParameterValueByIndex(i, lo + (hi - lo) * clamp01(smooth(id, v01, { tauMs })));
}

export function applyFaceToModel(model, face) {
  const core = model.internalModel.coreModel;
  if (!face) {
    clearSmoothing("Param"); // 手は"Hand"始まりなので影響しない
    return;
  }
  const b = face.blendshapes;
  const h = face.head;

  // 頭の向き
  setRaw(core, "ParamAngleX", SIGN.yaw * HEAD_GAIN.yaw * h.yaw);
  setRaw(core, "ParamAngleY", SIGN.pitch * HEAD_GAIN.pitch * h.pitch);
  setRaw(core, "ParamAngleZ", SIGN.roll * HEAD_GAIN.roll * h.roll);

  // 目の開閉(まばたきは速いので時定数を短く)。ARKitの Left は被写体本人の左目。
  const BLINK_TAU = 25;
  setNorm(core, "ParamEyeLOpen", 1 - clamp01(get(b, "eyeBlinkLeft") / RANGE.blink), BLINK_TAU);
  setNorm(core, "ParamEyeROpen", 1 - clamp01(get(b, "eyeBlinkRight") / RANGE.blink), BLINK_TAU);

  // 視線: 被写体から見て 外側(Out)/内側(In)。+X=被写体の右。
  const eyeX =
    (get(b, "eyeLookOutRight") - get(b, "eyeLookInRight") + get(b, "eyeLookInLeft") - get(b, "eyeLookOutLeft")) / 2;
  const eyeY =
    (get(b, "eyeLookUpLeft") + get(b, "eyeLookUpRight") - get(b, "eyeLookDownLeft") - get(b, "eyeLookDownRight")) / 2;
  setNorm(core, "ParamEyeBallX", 0.5 + (SIGN.eyeX * eyeX) / RANGE.eyeLook / 2);
  setNorm(core, "ParamEyeBallY", 0.5 + (SIGN.eyeY * eyeY) / RANGE.eyeLook / 2);

  // 口
  setNorm(core, "ParamMouthOpenY", get(b, "jawOpen") / RANGE.jawOpen, 40);
  const smile = (get(b, "mouthSmileLeft") + get(b, "mouthSmileRight")) / 2;
  const frown = (get(b, "mouthFrownLeft") + get(b, "mouthFrownRight")) / 2;
  setNorm(core, "ParamMouthForm", 0.5 + (smile - frown) / RANGE.smile / 2);

  // 眉(上げ=1側)。上下の左右はARKit準拠で本人の左右。
  const browL = get(b, "browOuterUpLeft") - get(b, "browDownLeft");
  const browR = get(b, "browOuterUpRight") - get(b, "browDownRight");
  setNorm(core, "ParamBrowLY", 0.5 + browL / RANGE.brow / 2);
  setNorm(core, "ParamBrowRY", 0.5 + browR / RANGE.brow / 2);

  // 目の笑顔(頬を上げる)
  setNorm(core, "ParamEyeLSmile", get(b, "cheekSquintLeft") / RANGE.smile);
  setNorm(core, "ParamEyeRSmile", get(b, "cheekSquintRight") / RANGE.smile);
}
