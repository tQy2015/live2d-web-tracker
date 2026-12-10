import { createApp, loadModel } from "./live2d/modelLoader.js";
import { setupScaleController } from "./live2d/scaleController.js";
import { createHandLandmarker, detectHands } from "./tracking/handLandmarker.js";
import { applyHandsToModel } from "./tracking/fingerMapper.js";

const MODEL_URL = "./models/halu/春3修正.model3.json";

const hud = document.getElementById("hud");
const video = document.getElementById("webcam");
const canvas = document.getElementById("canvas");

function setStatus(text) {
  hud.textContent = text;
}

async function startWebcam() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480 },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

async function main() {
  setStatus("カメラ初期化中...");
  await startWebcam();

  setStatus("Live2Dモデル読み込み中...");
  const app = await createApp(canvas);
  const model = await loadModel(app, MODEL_URL);
  setupScaleController(app, model);

  setStatus("ハンドトラッキング初期化中...");
  const handLandmarker = await createHandLandmarker();

  setStatus("トラッキング中 (1:通常サイズ 2:小サイズ)");

  function loop() {
    const now = performance.now();
    const hands = detectHands(handLandmarker, video, now);
    applyHandsToModel(model, hands);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  setStatus("エラー: " + err.message);
});
