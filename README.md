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
- `m` キー: マウス追従 ON/OFF（既定OFF。頭・目・体がマウス位置を向く。トラッキングと重なるので確認・デモ用）
- `p` キー: 物理演算 ON/OFF（重さの切り分け用）
- `g` キー: 顔トラッキング ON/OFF
- `a` キー: 手と顔を交互のフレームで検出（負荷を半分ずつに分ける）
- `f` キー: 検出の上限を 無制限 → 30 → 15 回/秒 と切り替え
- `l` キー: 性能ログ（1秒ごとのサマリ・警告の発生/解除・設定変更）をJSONで保存

## 顔トラッキング

MediaPipe Face Landmarker の表情係数（ARKit 互換の名前）と頭の向きを、Live2D の顔パラメータ
（`ParamAngleX/Y/Z`・目の開閉・視線・口・眉・目の笑顔）に変換する。入力は共通形式（`src/tracking/faceFrame.js`）に
そろえてあり、将来 ARKit（iPhone）を入力に足しても `faceMapper.js` はそのまま使える。
**符号・係数（`src/tracking/faceMapper.js` の `SIGN`/`HEAD_GAIN`/`RANGE`）は実機未確認の初期値。**

## 性能の検知

HUD に FPS・検出/更新/物理/描画発行の所要時間を出し、不調が3秒続くと `⚠` で原因と対策のヒントを表示する
（カメラ側が遅い／検出が重い／描画を押しのけている／物理演算が重い／引っかかり 等。判定は `src/perf/perfMonitor.js`）。
キー操作で設定を変えた記録もログに残るので、前後の数値を比べて効果を判断できる。

## 既知の制約

- `pixi-live2d-display`(0.5.0-beta、本リポジトリで最後に動作確認したバージョン)は
  Cubism Core 6.x系の内部構造変更に未対応。`src/live2d/modelLoader.js` 内で
  `drawables.renderOrders` の互換シムを当てている
- マスク(クリッピング)数が多いモデル向けに、レンダーテクスチャ数を3に拡張済み
  (デフォルトの上限36 → 96まで対応)
