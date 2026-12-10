import { createApp, loadModel } from "./live2d/modelLoader.js";
import { setupScaleController } from "./live2d/scaleController.js";
import { createHandLandmarker, detectHands } from "./tracking/handLandmarker.js";
import { createFaceLandmarker, detectFace } from "./tracking/faceLandmarker.js";
import { applyFaceToModel } from "./tracking/faceMapper.js";
import { createFaceMixer } from "./tracking/faceMix.js";
import { applyHandsToModel } from "./tracking/fingerMapper.js";
import { beginFrame as beginSmoothingFrame } from "./tracking/smoothing.js";
import { setupMotionKeys } from "./live2d/motionKeys.js";
import { createPerfMonitor } from "./perf/perfMonitor.js";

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

async function main() {
  setStatus("カメラ初期化中...");
  const camSettings = await startWebcam();

  setStatus("Live2Dモデル読み込み中...");
  const app = await createApp(canvas);
  const model = await loadModel(app, MODEL_URL);
  setupScaleController(app, model);

  setStatus("ハンドトラッキング初期化中...");
  const handLandmarker = await createHandLandmarker();

  setStatus("顔トラッキング初期化中...");
  let faceLandmarker = null;
  try {
    faceLandmarker = await createFaceLandmarker();
  } catch (err) {
    console.error("顔トラッキングの初期化に失敗(手のみで続行):", err);
  }

  const header = "トラッキング中 (1:通常サイズ 2:小サイズ)";
  setStatus(header);

  // --- 性能の検知・ログ ---------------------------------------------------
  // キー: m=マウス追従(モーションのキーは motionKeys.js) p=物理演算ON/OFF  f=検出上限(無制限→30→15回/秒)  l=ログをJSONで保存
  const config = { physics: true, mouse: false, face: !!faceLandmarker, alternate: false, detectCap: 0, camera: `${camSettings.width}x${camSettings.height}` };
  const mon = createPerfMonitor({
    getConfig: () => config,
    getHeapMB: () => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null),
    onEvent: (ev) => {
      if (ev.type === "raise") console.warn(`[perf] ${ev.code}: ${ev.msg}\n  → ${ev.hint}`);
      else if (ev.type === "clear") console.info(`[perf] 解除: ${ev.code}`);
      else console.info(`[perf] ${ev.msg}`, ev.config);
    },
  });

  // 区間の所要時間を計測するためのラップ(元の動作は変えない)
  function timed(obj, method, name) {
    const orig = obj[method].bind(obj);
    obj[method] = (...args) => {
      const t = performance.now();
      const r = orig(...args);
      mon.mark(name, performance.now() - t);
      return r;
    };
  }
  timed(model.internalModel, "update", "update");
  const physics = model.internalModel.physics;
  if (physics) timed(physics, "evaluate", "physics");
  timed(app.renderer, "render", "render");

  // ライブラリ既定の「呼吸」はParamAngleX/Y/Zにも周期的な揺れ(最大約±7°)を足す(加算)。
  // 顔を追跡している間は頭の向きに偽の揺れが混ざるので、頭まわりの呼吸の重みを (1 - 顔の重み) にする。
  // 重みは連続的に変わるので、顔の検出が途切れても揺れが突然出入りしない。ParamBreath(胸)は常に全開。
  const breath = model.internalModel.breath;
  const breathParams = (breath ? [...breath.getParameters()] : []).map((p) => ({
    p,
    base: p.weight,
    head: p.parameterId !== model.internalModel.idParamBreath,
  }));
  function setHeadBreathWeight(faceWeight) {
    for (const b of breathParams) b.p.weight = b.head ? b.base * (1 - faceWeight) : b.base;
  }
  const faceMixer = createFaceMixer();

  // 物理演算の出力はloadParametersで元に戻るため、外から読むと値が見えない。
  // 物理演算の直後(beforeModelUpdate)で値を採取して、体・髪が実際に動いているかをHUDで確認できるようにする。
  const probe = { AngleX: 0, BodyAngleX: 0, Bangs: 0 };
  model.internalModel.on("beforeModelUpdate", () => {
    const core = model.internalModel.coreModel;
    probe.AngleX = core.getParameterValueById("ParamAngleX");
    probe.BodyAngleX = core.getParameterValueById("ParamBodyAngleX");
    probe.Bangs = core.getParameterValueById("Param"); // 前髪横揺れの出力
  });

  const motionKeys = await setupMotionKeys(model, { note: (t) => mon.note(t) });

  window.addEventListener("keydown", (e) => {
    if (e.key === "p") {
      config.physics = !config.physics;
      model.internalModel.physics = config.physics ? physics : null;
      mon.note(`物理演算 ${config.physics ? "ON" : "OFF"}`);
    } else if (e.key === "f") {
      config.detectCap = { 0: 30, 30: 15, 15: 0 }[config.detectCap];
      mon.note(`検出上限 ${config.detectCap || "無制限"}${config.detectCap ? "回/秒" : ""}`);
    } else if (e.key === "m") {
      // マウス追従(頭・目・体がマウス位置を向く)。既定OFF。ONはデモ・確認用。
      config.mouse = !config.mouse;
      model.automator.autoFocus = config.mouse;
      if (!config.mouse) model.internalModel.focusController.focus(0, 0, true); // 向きを正面に戻す
      mon.note(`マウス追従 ${config.mouse ? "ON" : "OFF"}`);
    } else if (e.key === "g" && faceLandmarker) {
      config.face = !config.face;
      mon.note(`顔トラッキング ${config.face ? "ON" : "OFF"}`);
    } else if (e.key === "a") {
      config.alternate = !config.alternate;
      mon.note(`手と顔の交互検出 ${config.alternate ? "ON" : "OFF"}`);
    } else if (e.key === "l") {
      mon.download();
    }
  });

  let lastHud = 0;
  let lastDetectAt = 0;

  // 実際にカメラの新しいフレームが届いた時だけ検出する(同一フレームの重複検出を避ける)。
  // requestVideoFrameCallback非対応環境では従来どおり毎ループ検出にフォールバック。
  const hasRVFC = "requestVideoFrameCallback" in video;
  let newFrame = !hasRVFC;
  let lastHands = { Left: null, Right: null };
  let lastFace = null;
  let detectNo = 0;
  if (hasRVFC) {
    const onFrame = () => {
      newFrame = true;
      mon.mark("camera", 0);
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }

  const fmt = (x) => x.toFixed(1);

  function loop() {
    const now = performance.now();
    mon.frame(now);
    beginSmoothingFrame(); // スムージングのdtは1フレームに1回だけ更新(手・顔で共有)
    const capped = config.detectCap && now - lastDetectAt < 1000 / config.detectCap;
    if (newFrame && !capped) {
      if (hasRVFC) newFrame = false;
      lastDetectAt = now;
      detectNo++;
      // 交互モード: 手と顔を別々のカメラフレームで検出して1フレームあたりの負荷を下げる
      const useFace = config.face && faceLandmarker;
      const doHand = !useFace || !config.alternate || detectNo % 2 === 0;
      const doFace = useFace && (!config.alternate || detectNo % 2 === 1);
      if (doHand) {
        const t0 = performance.now();
        lastHands = detectHands(handLandmarker, video, now);
        mon.mark("detect", performance.now() - t0);
      }
      if (doFace) {
        const t1 = performance.now();
        lastFace = detectFace(faceLandmarker, video, now);
        mon.mark("face", performance.now() - t1);
      }
    }
    applyHandsToModel(model, lastHands);
    if (faceLandmarker) {
      // 顔の有無は重みで連続的に扱う。OFF時・見失い時も無表情の正面へ戻して書き続ける(固まらない)
      const mixed = faceMixer.update(lastFace, now, config.face);
      applyFaceToModel(model, mixed.frame);
      setHeadBreathWeight(mixed.weight);
    }
    if (now - lastHud > 500 && mon.latest) {
      lastHud = now;
      const m = mon.latest;
      const lines = [
        header,
        `カメラ設定: ${camSettings.width}x${camSettings.height} @${camSettings.frameRate ?? "?"}fps  実フレーム: ${hasRVFC ? fmt(m.camera.perSec) + "fps" : "計測不可"}`,
        `描画: ${fmt(m.renderFps)}fps  最大フレーム ${m.frameMaxMs.toFixed(0)}ms  引っかかり ${m.jank}`,
        `手検出: ${fmt(m.detect.perSec)}回/秒 平均${fmt(m.detect.avgMs)}ms  顔検出: ${fmt(m.face.perSec)}回/秒 平均${fmt(m.face.avgMs)}ms\n更新${fmt(m.update.avgMs)}ms(物理${fmt(m.physics.avgMs)}ms)  描画発行${fmt(m.render.avgMs)}ms`,
        `[p]物理:${config.physics ? "ON" : "OFF"}  [m]マウス追従:${config.mouse ? "ON" : "OFF"}  [g]顔:${config.face ? "ON" : "OFF"}  [a]交互:${config.alternate ? "ON" : "OFF"}  [f]検出上限:${config.detectCap || "無制限"}  [l]ログ保存` +
          (m.heapMB != null ? `  heap ${m.heapMB}MB` : ""),
      ];
      lines.push(
        `動き確認(物理後): 頭X ${fmt(probe.AngleX)}  体X ${fmt(probe.BodyAngleX)}  前髪 ${fmt(probe.Bangs)}  ` +
          `(物理OFFだと体X・前髪は0のまま)`
      );
      lines.push(
        motionKeys.bindings.length
          ? "モーション: " +
              motionKeys.bindings.map((b) => `[${b.key}]${b.label}${b.conflicts?.length ? "⚠" : ""}`).join(" ") +
              `  [Esc]停止` +
              (motionKeys.playing ? `  再生中: ${motionKeys.playing}` : "")
          : "モーション: 未登録(model3.jsonのMotions か motion-keys.json に登録)"
      );
      const clash = motionKeys.bindings.filter((b) => b.conflicts?.length);
      for (const b of clash) lines.push(`⚠ モーション「${b.label}」に ${b.conflicts.join(",")} の曲線あり → 再生中はトラッキングが効かない`);
      for (const f of mon.findings) lines.push(`⚠ ${f.msg}\n   → ${f.hint}`);
      setStatus(lines.join("\n"));
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  setStatus("エラー: " + err.message);
});
