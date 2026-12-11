import {
  HandLandmarker,
  FilesetResolver,
} from "../../vendor/mediapipe-tasks-vision/vision_bundle.mjs";

const WASM_DIR = new URL("../../vendor/mediapipe-tasks-vision/wasm", import.meta.url).href;
const MODEL_URL = new URL(
  "../../vendor/mediapipe-tasks-vision/models/hand_landmarker.task",
  import.meta.url
).href;

export async function createHandLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL },
    runningMode: "VIDEO",
    numHands: 2, // 検出は2手のまま(片手だけだと稀に右手でなく左手を拾ってしまうため)。
    // マッピング側(fingerMapper.jsのapplyHandsToModel)で右手だけに絞っている。
  });
}

// video: HTMLVideoElement。戻り値: { Left: landmarks|null, Right: landmarks|null }
// MediaPipeの"Left/Right"はカメラ映像上のラベル(非ミラー時は被写体視点と左右反転)。
export function detectHands(handLandmarker, video, timestampMs) {
  const result = handLandmarker.detectForVideo(video, timestampMs);
  const out = { Left: null, Right: null };
  result.landmarks.forEach((landmarks, i) => {
    const handedness = result.handednesses[i]?.[0]?.categoryName; // "Left" | "Right"
    if (handedness === "Left" || handedness === "Right") {
      out[handedness] = landmarks;
    }
  });
  return out;
}
