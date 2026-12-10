// 顔トラッキングの「共通の入力形式」(FaceFrame)。
// 入力元(MediaPipe / 将来のARKit)が違っても、この形にそろえればfaceMapper.jsを共有できる。
//
//   FaceFrame = {
//     blendshapes: { [ARKit名]: 0..1 },   // 例: eyeBlinkLeft, jawOpen, mouthSmileLeft ...
//     head: { yaw, pitch, roll },          // 度。被写体視点: yaw=右を向くと+、pitch=上を向くと+、roll=右に傾けると+
//   }
//   検出なしは null。
//
// ARKitのblendshape名(52種)はMediaPipe Face Landmarkerの出力名と同じ体系。
// 左右(Left/Right)は被写体本人の左右(ARKit準拠)。

// 4x4行列(MediaPipeのfacialTransformationMatrix。column-major・スケール含む) → yaw/pitch/roll(度)
// 符号と軸の割り当ては実機で要確認(faceMapper.jsのSIGNで反転できる)。
export function headFromMatrix(data) {
  // 列ベクトルを正規化してスケールを除く。m[r][c] = data[c*4 + r]
  const col = (c) => {
    const x = data[c * 4], y = data[c * 4 + 1], z = data[c * 4 + 2];
    const n = Math.hypot(x, y, z) || 1;
    return [x / n, y / n, z / n];
  };
  const [c0, c1, c2] = [col(0), col(1), col(2)];
  const m = (r, c) => [c0, c1, c2][c][r];
  // three.js 'XYZ' オイラー角(Rx*Ry*Rz)
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  const y = Math.asin(clamp(m(0, 2)));
  let x, z;
  if (Math.abs(m(0, 2)) < 0.9999999) {
    x = Math.atan2(-m(1, 2), m(2, 2));
    z = Math.atan2(-m(0, 1), m(0, 0));
  } else {
    x = Math.atan2(m(2, 1), m(1, 1));
    z = 0;
  }
  const deg = (r) => (r * 180) / Math.PI;
  return { yaw: deg(y), pitch: deg(x), roll: deg(z) };
}
