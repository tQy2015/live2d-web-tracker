import { createHandLandmarker, detectHands } from "./tracking/handLandmarker.js";
import { setupCalibrationCapture } from "./tracking/calibrationCapture.js";

const video = document.getElementById("webcam");
const status = document.getElementById("status");
const counts = document.getElementById("counts");

let latestHands = { Left: null, Right: null };

function renderCounts(samples) {
  const rows = Object.entries(samples)
    .map(([pose, arr]) => `<tr><td>${pose}</td><td>${arr.length}</td></tr>`)
    .join("");
  counts.innerHTML = `<table><tr><th>ポーズ</th><th>サンプル数</th></tr>${rows}</table>`;
}

async function main() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480 },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();

  status.textContent = "Hand Landmarker初期化中...";
  const handLandmarker = await createHandLandmarker();
  status.textContent = "撮影可能(1/2/3/4でサンプル記録、dでダウンロード)";

  const samples = setupCalibrationCapture({
    getLatestHands: () => latestHands,
    onSample: (pose, landmarks) => {
      status.textContent = landmarks
        ? `「${pose}」を記録しました`
        : `手が検出されていません(「${pose}」は未記録)`;
      renderCounts(samples);
    },
    onReset: () => {
      status.textContent = "全ポーズのサンプルをリセットしました";
      renderCounts(samples);
    },
    onUndo: (pose) => {
      status.textContent = `「${pose}」の直前の1件を取り消しました`;
      renderCounts(samples);
    },
  });
  renderCounts(samples);

  function loop() {
    const now = performance.now();
    latestHands = detectHands(handLandmarker, video, now);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  status.textContent = "エラー: " + err.message;
});
