// 性能の検知とログ。DOM・ブラウザAPIに依存するのは download と heap 取得だけで、
// 集計と判定(analyze)は純粋関数なのでNodeでも試験できる。
//
// 使い方:
//   const mon = createPerfMonitor({ getConfig, onEvent });
//   mon.mark("detect", ms)   // 区間の所要時間を記録(detect/update/physics/render/camera など)
//   mon.frame(now)           // 描画ループの1周ごとに呼ぶ
//   mon.latest / mon.findings / mon.download()

const WINDOW_MS = 1000;
const MAX_LOG = 900; // 約15分ぶんの1秒サマリ

export const THRESHOLDS = {
  renderFpsLow: 40, // これ未満が続くと「描画が遅い」
  detectAvgMsHigh: 16, // 検出1回の平均がこれを超えると「検出が重い」
  detectBusyRatio: 0.4, // 検出が1秒のうち占める割合
  physicsAvgMsHigh: 4,
  updateAvgMsHigh: 6, // internalModel.update 全体(物理演算を含む)
  renderAvgMsHigh: 8, // CPU側の描画発行時間
  jankMs: 100, // 1フレームがこれを超えたら「引っかかり」
  jankPerWindow: 2,
  cameraFpsLow: 20,
  sustainWindows: 3, // 何秒連続で検知したら警告するか
  clearWindows: 3, // 何秒連続で正常なら解除するか
};

function newAcc() {
  return { n: 0, sum: 0, max: 0 };
}

export function createPerfMonitor({ getConfig = () => ({}), onEvent = () => {}, now = () => performance.now(), getHeapMB } = {}) {
  let acc = {};
  let frames = 0;
  let frameSum = 0;
  let frameMax = 0;
  let jank = 0;
  let lastFrame = null;
  let windowStart = now();
  const t0 = windowStart;
  const log = []; // サマリ
  const events = []; // 警告の発生・解除、設定変更
  const streak = {}; // code → { on: 連続検知数, off: 連続正常数 }
  const active = new Map(); // code → finding
  let latest = null;

  function mark(name, ms) {
    const a = (acc[name] ??= newAcc());
    a.n++;
    a.sum += ms;
    if (ms > a.max) a.max = ms;
  }

  function frame(t = now()) {
    if (lastFrame != null) {
      const d = t - lastFrame;
      frames++;
      frameSum += d;
      if (d > frameMax) frameMax = d;
      if (d > THRESHOLDS.jankMs) jank++;
    }
    lastFrame = t;
    if (t - windowStart >= WINDOW_MS) closeWindow(t);
  }

  function closeWindow(t) {
    const sec = (t - windowStart) / 1000;
    const stat = (name) => {
      const a = acc[name];
      return a
        ? { perSec: a.n / sec, avgMs: a.sum / a.n, maxMs: a.max, busy: a.sum / (sec * 1000) }
        : { perSec: 0, avgMs: 0, maxMs: 0, busy: 0 };
    };
    const summary = {
      t: Math.round(t - t0),
      renderFps: frames / sec,
      frameAvgMs: frames ? frameSum / frames : 0,
      frameMaxMs: frameMax,
      jank,
      detect: stat("detect"),
      face: stat("face"),
      camera: stat("camera"),
      update: stat("update"),
      physics: stat("physics"),
      render: stat("render"),
      heapMB: getHeapMB?.() ?? null,
      config: { ...getConfig() },
    };
    acc = {};
    frames = 0;
    frameSum = 0;
    frameMax = 0;
    jank = 0;
    windowStart = t;

    latest = summary;
    log.push(summary);
    if (log.length > MAX_LOG) log.shift();
    updateFindings(summary);
    return summary;
  }

  function updateFindings(summary) {
    const hit = new Map(analyze(summary).map((f) => [f.code, f]));
    const codes = new Set([...hit.keys(), ...active.keys()]);
    for (const code of codes) {
      const s = (streak[code] ??= { on: 0, off: 0 });
      if (hit.has(code)) {
        s.on++;
        s.off = 0;
        if (s.on >= THRESHOLDS.sustainWindows) {
          const had = active.has(code);
          active.set(code, hit.get(code));
          if (!had) emit({ type: "raise", code, msg: hit.get(code).msg, hint: hit.get(code).hint, at: summary.t });
        }
      } else {
        s.off++;
        s.on = 0;
        if (active.has(code) && s.off >= THRESHOLDS.clearWindows) {
          active.delete(code);
          emit({ type: "clear", code, at: summary.t });
        }
      }
    }
  }

  function emit(ev) {
    events.push(ev);
    onEvent(ev);
  }

  // 設定変更(物理演算ON/OFFなど)を記録する。後でログを見て効果を比較できる。
  function note(text) {
    emit({ type: "note", msg: text, at: Math.round(now() - t0), config: { ...getConfig() } });
  }

  function download() {
    const blob = new Blob([JSON.stringify({ thresholds: THRESHOLDS, events, log }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `perf-log-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return {
    mark,
    frame,
    note,
    download,
    get latest() {
      return latest;
    },
    get findings() {
      return [...active.values()];
    },
    get log() {
      return log;
    },
    get events() {
      return events;
    },
  };
}

// 1秒サマリ → 今この瞬間の問題点のリスト(連続判定は呼び出し側)。
// 原因の切り分けと、試す対策のヒントを付ける。
export function analyze(s) {
  const T = THRESHOLDS;
  const out = [];
  const perFrame = (x) => (s.renderFps > 0 ? (x.busy * 1000) / s.renderFps : 0); // 1フレームあたりの占有ms

  if (s.camera.perSec > 0 && s.camera.perSec < T.cameraFpsLow) {
    out.push({
      code: "CAMERA_SLOW",
      msg: `カメラ実フレームが ${s.camera.perSec.toFixed(0)}fps しかない`,
      hint: "処理ではなくカメラ側が遅い。暗い場所の自動露出で落ちることが多い。照明を上げる／別のカメラで確認",
    });
  }
  if (s.detect.avgMs > T.detectAvgMsHigh) {
    out.push({
      code: "DETECT_HEAVY",
      msg: `手検出が1回 ${s.detect.avgMs.toFixed(1)}ms(最大${s.detect.maxMs.toFixed(0)}ms)`,
      hint: "検出上限を30/15回/秒に(キー f)／カメラ解像度を下げる／delegate:GPUを試す",
    });
  }
  const detectBusy = s.detect.busy + (s.face?.busy ?? 0); // 手+顔
  if (detectBusy > T.detectBusyRatio) {
    out.push({
      code: "DETECT_BLOCKING",
      msg: `検出(手+顔)が時間の ${(detectBusy * 100).toFixed(0)}% を占有し描画を押しのけている`,
      hint: "手と顔を交互のフレームで検出(キー a)／検出上限を下げる(キー f)／顔を切る(キー g)／Web Workerへ逃がす",
    });
  }
  if ((s.face?.avgMs ?? 0) > T.detectAvgMsHigh) {
    out.push({
      code: "FACE_HEAVY",
      msg: `顔検出が1回 ${s.face.avgMs.toFixed(1)}ms(最大${s.face.maxMs.toFixed(0)}ms)`,
      hint: "交互検出(キー a)／検出上限(キー f)／顔を切って比較(キー g)",
    });
  }
  if (s.physics.avgMs > T.physicsAvgMsHigh) {
    out.push({
      code: "PHYSICS_HEAVY",
      msg: `物理演算が1回 ${s.physics.avgMs.toFixed(1)}ms`,
      hint: "物理演算を切って比較(キー p)。目まわりの揺れ設定を減らしたモデルを検討",
    });
  }
  if (s.update.avgMs > T.updateAvgMsHigh && s.physics.avgMs <= T.physicsAvgMsHigh) {
    out.push({
      code: "UPDATE_HEAVY",
      msg: `モデル更新が1回 ${s.update.avgMs.toFixed(1)}ms(物理演算以外)`,
      hint: "モデルのパラメータ数・パーツ数が多い。モデル側の軽量化(学生に依頼)",
    });
  }
  if (s.render.avgMs > T.renderAvgMsHigh) {
    out.push({
      code: "RENDER_HEAVY",
      msg: `描画発行が1回 ${s.render.avgMs.toFixed(1)}ms`,
      hint: "ウィンドウを小さく(キー 2)／devicePixelRatioを下げる／マスク数の少ないモデル",
    });
  }
  if (s.jank >= T.jankPerWindow) {
    out.push({
      code: "JANK",
      msg: `${T.jankMs}ms超の引っかかりが1秒に${s.jank}回(最大${s.frameMaxMs?.toFixed?.(0) ?? s.frameMaxMs}ms)`,
      hint: "GCか他タブ/他処理との取り合い。ヒープ(heapMB)の増減とブラウザの他タブを確認",
    });
  }
  if (s.renderFps > 0 && s.renderFps < T.renderFpsLow) {
    // 総合: 何が一番フレームを食っているか
    const parts = [
      ["手検出", perFrame(s.detect)],
      ["顔検出", perFrame(s.face ?? { busy: 0 })],
      ["モデル更新(物理含む)", perFrame(s.update)],
      ["描画発行", perFrame(s.render)],
    ].sort((a, b) => b[1] - a[1]);
    out.push({
      code: "LOW_FPS",
      msg: `描画が ${s.renderFps.toFixed(0)}fps(最大の占有: ${parts[0][0]} ${parts[0][1].toFixed(1)}ms/フレーム)`,
      hint: "上の個別の警告を参照。計測外(GPU側)の重さの可能性もある",
    });
  }
  return out;
}
