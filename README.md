# live2d-web-tracker

Live2Dモデルを使い、ブラウザ上でカメラによる上半身(顔・指)トラッキングを再現するプロジェクト。
学内PCへのインストールが不要・完全スタンドアロン動作(初回配布後はオフラインで動作)を目標にしている。

## セットアップ

1. Live2D公式サイトからCubism SDK for Webをダウンロードし、ライセンスに同意して取得した
   `Core/live2dcubismcore.min.js` を `vendor/pixi-live2d-display/` に配置する
   (詳細は `vendor/pixi-live2d-display/README.md`)
2. `npm install` → `./scripts/setup-vendor.sh`（vendor/ を自動で組み立てる。1.のCoreは `CUBISM_SDK_DIR` か既定のDropbox SDKから取る）
3. Live2Dモデル一式を `models/<モデル名>/` に配置(または該当パスへシンボリックリンク)
4. `src/main.js` の `MODEL_URL` を対象モデルの `.model3.json` パスに合わせる
5. `./scripts/serve.sh` でローカルサーバ起動 → `http://localhost:8000` をChrome/Safariで開く

## 操作

- `1` キー: 通常サイズ
- `2` キー: 小サイズ

## 既知の制約

- `pixi-live2d-display`(0.5.0-beta、本リポジトリで最後に動作確認したバージョン)は
  Cubism Core 6.x系の内部構造変更に未対応。`src/live2d/modelLoader.js` 内で
  `drawables.renderOrders` の互換シムを当てている
- マスク(クリッピング)数が多いモデル向けに、レンダーテクスチャ数を3に拡張済み
  (デフォルトの上限36 → 96まで対応)
