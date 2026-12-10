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

// 0(まっすぐ伸びている) 〜 1(完全に曲がっている)
function fingerCurl(landmarks, fingerIdx) {
  const [a, b, c, d] = FINGERS[fingerIdx].map((i) => landmarks[i]);
  const angle = angleBetween(a, b, c); // 第1関節の曲がり
  const angle2 = angleBetween(b, c, d); // 第2関節の曲がり
  const straight = Math.PI; // 180度=伸びている
  const curl1 = 1 - Math.min(1, angle / straight);
  const curl2 = 1 - Math.min(1, angle2 / straight);
  return Math.min(1, Math.max(0, (curl1 + curl2) / 2));
}

function setParam(coreModel, id, value01, { invert = false } = {}) {
  const index = coreModel.getParameterIndex(id);
  if (index < 0) return; // モデルにこのパラメータが無ければ無視
  const min = coreModel.getParameterMinimumValue(index);
  const max = coreModel.getParameterMaximumValue(index);
  const v = invert ? 1 - value01 : value01;
  coreModel.setParameterValueByIndex(index, min + (max - min) * v);
}

// side: "Right" | "Left"。landmarksはnullなら検出なし扱いでFound=0にする。
export function applyHandToModel(model, side, landmarks) {
  const coreModel = model.internalModel.coreModel;
  const prefix = `Hand${side}`;

  setParam(coreModel, `${prefix}Found`, landmarks ? 1 : 0);
  if (!landmarks) return;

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
  setParam(coreModel, `${prefix}AngleX`, (angle + Math.PI) / (2 * Math.PI));
  if (coreModel.getParameterIndex(`${prefix}AngleZ`) >= 0) {
    setParam(coreModel, `${prefix}AngleZ`, (angle + Math.PI) / (2 * Math.PI));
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
  applyHandToModel(model, "Right", hands.Right);
  applyHandToModel(model, "Left", hands.Left);
}
