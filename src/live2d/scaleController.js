// サイズ切り替え: 同一モデルの描画スケールをキーで変える(モデル変形ではなく表示上の大小のみ)。
const PRESETS = {
  normal: 1.0,
  small: 0.6,
};

export function setupScaleController(app, model, { normalKey = "1", smallKey = "2" } = {}) {
  model.sizeMultiplier = PRESETS.normal;

  function applyPreset(name) {
    model.sizeMultiplier = PRESETS[name];
    model.scale.set(model.baseScale * model.sizeMultiplier);
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === normalKey) applyPreset("normal");
    if (e.key === smallKey) applyPreset("small");
  });
}
