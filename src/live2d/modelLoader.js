// PIXI / PIXI.live2d はindex.htmlのグローバルスクリプトで読み込み済み(window.PIXI)。
const { PIXI } = window;

export async function createApp(canvas) {
  const app = new PIXI.Application({
    view: canvas,
    resizeTo: window,
    backgroundAlpha: 0,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  });
  return app;
}

export async function loadModel(app, modelUrl) {
  // autoFocus/autoHitTest=false: 既定ではマウスの位置に頭・目・体が追従(AngleX±30等を加算)し、
  // トラッキングとぶつかる(展示PCでマウスが触れると顔が勝手に動く)。トラッキングが唯一の入力にする。
  const model = await PIXI.live2d.Live2DModel.from(modelUrl, { autoFocus: false, autoHitTest: false });

  // マスク(クリッピング)数がデフォルト上限(36)を超えるモデル向けに
  // レンダーテクスチャ数を増やして再初期化する(例: このモデルは69マスク -> 3枚で上限96に拡張)。
  const renderer = model.internalModel.renderer;
  renderer.initialize(model.internalModel.coreModel, 3);

  // pixi-live2d-displayはCubism Core 4系の`drawables.renderOrders`を前提にしているが、
  // 学生が導入したCore 6.0.1(SDK 5-r.5)ではこの配列がトップレベルの`model.renderOrders`へ
  // 移動しているため、互換のため同じ参照を旧パスにも差し込む。
  const coreModelData = model.internalModel.coreModel.getModel();
  if (!coreModelData.drawables.renderOrders && coreModelData.renderOrders) {
    coreModelData.drawables.renderOrders = coreModelData.renderOrders;
  }

  app.stage.addChild(model);
  fitModel(app, model);
  window.addEventListener("resize", () => fitModel(app, model));
  return model;
}

function fitModel(app, model) {
  const scale = Math.min(
    (app.screen.width * 0.8) / model.width,
    (app.screen.height * 0.9) / model.height
  );
  model.baseScale = scale;
  model.scale.set(scale * (model.sizeMultiplier ?? 1));
  model.position.set(app.screen.width / 2, app.screen.height * 0.95);
  model.anchor.set(0.5, 1);
}
