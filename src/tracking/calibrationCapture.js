// 基準ポーズ(パー/グー/ピース/一本指)のランドマークを記録するための開発用モジュール。
// calibrate.html専用。本番(main.js)からは読み込まない。

const POSES = ["パー", "グー", "ピース", "一本指"];
const KEYS = ["1", "2", "3", "4"];

export function setupCalibrationCapture({ getLatestHands, onSample }) {
  const samples = {}; // { "パー": [landmarks(21点)...], ... }
  POSES.forEach((p) => (samples[p] = []));

  window.addEventListener("keydown", (e) => {
    const idx = KEYS.indexOf(e.key);
    if (idx === -1) return;
    const pose = POSES[idx];
    const hands = getLatestHands();
    const landmarks = hands.Right || hands.Left;
    if (!landmarks) {
      onSample?.(pose, null, samples);
      return;
    }
    samples[pose].push(landmarks);
    onSample?.(pose, landmarks, samples);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "d") downloadSamples(samples);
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
