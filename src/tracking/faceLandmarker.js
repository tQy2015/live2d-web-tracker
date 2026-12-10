import {
  FaceLandmarker,
  FilesetResolver,
} from "../../vendor/mediapipe-tasks-vision/vision_bundle.mjs";
import { headFromMatrix } from "./faceFrame.js";

const WASM_DIR = new URL("../../vendor/mediapipe-tasks-vision/wasm", import.meta.url).href;
const MODEL_URL = new URL(
  "../../vendor/mediapipe-tasks-vision/models/face_landmarker.task",
  import.meta.url
).href;

export async function createFaceLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}

// 戻り値: FaceFrame | null (src/tracking/faceFrame.js)
export function detectFace(faceLandmarker, video, timestampMs) {
  const result = faceLandmarker.detectForVideo(video, timestampMs);
  const shapes = result.faceBlendshapes?.[0]?.categories;
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  if (!shapes || !matrix) return null;
  const blendshapes = {};
  for (const c of shapes) blendshapes[c.categoryName] = c.score;
  return { blendshapes, head: headFromMatrix(matrix) };
}
