// 基準ポーズ(パー/グー/ピース/一本指)のランドマークを記録するための開発用モジュール。
// calibrate.html専用。本番(main.js)からは読み込まない。

const POSES = ["パー", "グー", "ピース", "一本指"];
const KEYS = ["1", "2", "3", "4"];

export function setupCalibrationCapture({ getLatestHands, onSample, onReset, onUndo }) {
  const samples = {}; // { "パー": [landmarks(21点)...], ... }
  POSES.forEach((p) => (samples[p] = []));
  let lastPose = null; // 直前に記録したポーズ(Backspaceでの取り消し用)

  window.addEventListener("keydown", (e) => {
    const idx = KEYS.indexOf(e.key);
    if (idx !== -1) {
      const pose = POSES[idx];
      const hands = getLatestHands();
      const landmarks = hands.Right || hands.Left;
      if (!landmarks) {
        onSample?.(pose, null, samples);
        return;
      }
      samples[pose].push(landmarks);
      lastPose = pose;
      onSample?.(pose, landmarks, samples);
      return;
    }

    if (e.key === "d") {
      downloadSamples(samples);
      return;
    }

    // r: 全ポーズのサンプルをリセット(失敗した撮影セッションをやり直す用)
    if (e.key === "r") {
      POSES.forEach((p) => (samples[p] = []));
      lastPose = null;
      onReset?.(samples);
      return;
    }

    // Backspace: 直前に記録した1件だけ取り消す(1サンプルの撮影ミス用)
    if (e.key === "Backspace") {
      if (lastPose && samples[lastPose].length > 0) {
        samples[lastPose].pop();
        onUndo?.(lastPose, samples);
        lastPose = null;
      }
    }
  });

  return samples;
}

function downloadSamples(samples) {
  const blob = new Blob([JSON.stringify(samples, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hand-calibration-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
