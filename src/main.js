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
    video: { width: 640, height: 480, frameRate: { ideal: 60 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  const st = stream.getVideoTracks()[0].getSettings();
  console.log("camera settings", st);
  return st;
}

// 1秒ごとに平均値を出すカウンタ(FPS計測用)
function makeRate() {
  let n = 0, sumMs = 0, since = performance.now(), fps = 0, avgMs = 0;
  return {
    tick(durMs = 0) {
      n++; sumMs += durMs;
      const now = performance.now();
      if (now - since >= 1000) {
        fps = (n * 1000) / (now - since);
        avgMs = sumMs / n;
        n = 0; sumMs = 0; since = now;
      }
    },
    get fps() { return fps; },
    get avgMs() { return avgMs; },
  };
}

async function main() {
  setStatus("カメラ初期化中...");
  const camSettings = await startWebcam();

  setStatus("Live2Dモデル読み込み中...");
  const app = await createApp(canvas);
  const model = await loadModel(app, MODEL_URL);
  setupScaleController(app, model);

  setStatus("ハンドトラッキング初期化中...");
  const handLandmarker = await createHandLandmarker();

  const header = "トラッキング中 (1:通常サイズ 2:小サイズ)";
  setStatus(header);

  const renderRate = makeRate();
  const detectRate = makeRate();
  const cameraRate = makeRate();
  let lastHud = 0;

  // 実際にカメラの新しいフレームが届いた時だけ検出する(同一フレームの重複検出を避ける)。
  // requestVideoFrameCallback非対応環境では従来どおり毎ループ検出にフォールバック。
  const hasRVFC = "requestVideoFrameCallback" in video;
  let newFrame = !hasRVFC;
  let lastHands = { Left: null, Right: null };
  if (hasRVFC) {
    const onFrame = () => {
      newFrame = true;
      cameraRate.tick();
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }

  function loop() {
    const now = performance.now();
    if (newFrame) {
      if (hasRVFC) newFrame = false;
      const t0 = performance.now();
      lastHands = detectHands(handLandmarker, video, now);
      detectRate.tick(performance.now() - t0);
    }
    applyHandsToModel(model, lastHands);
    renderRate.tick();
    if (now - lastHud > 500) {
      lastHud = now;
      setStatus(
        header +
          `\nカメラ設定: ${camSettings.width}x${camSettings.height} @${camSettings.frameRate ?? "?"}fps` +
          `\nカメラ実フレーム: ${hasRVFC ? cameraRate.fps.toFixed(1) + " fps" : "計測不可"}` +
          `\n描画ループ: ${renderRate.fps.toFixed(1)} fps` +
          `\n検出: ${detectRate.fps.toFixed(1)} 回/秒 (平均 ${detectRate.avgMs.toFixed(1)} ms)`
      );
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  setStatus("エラー: " + err.message);
});
