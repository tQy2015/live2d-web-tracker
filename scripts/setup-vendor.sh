#!/usr/bin/env bash
# vendor/ を組み立てる（vendor/ は git 管理外）。npm install 済みであること。
# Cubism Core は Dropbox の SDK（ライセンス同意済みの取得物）からコピーする。
set -e
cd "$(dirname "$0")/.."
SDK="${CUBISM_SDK_DIR:-$HOME/Dropbox/melon/live2d-web-tracker/sdk/CubismSdkForWeb-5-r.5}"
mkdir -p vendor/pixi vendor/pixi-live2d-display vendor/mediapipe-tasks-vision/models
cp node_modules/pixi.js/dist/pixi.min.js vendor/pixi/
cp node_modules/pixi-live2d-display/dist/cubism4.min.js vendor/pixi-live2d-display/
cp "$SDK/Core/live2dcubismcore.min.js" vendor/pixi-live2d-display/
cp node_modules/@mediapipe/tasks-vision/vision_bundle.mjs vendor/mediapipe-tasks-vision/
cp -r node_modules/@mediapipe/tasks-vision/wasm vendor/mediapipe-tasks-vision/
T=vendor/mediapipe-tasks-vision/models/hand_landmarker.task
[ -f "$T" ] || curl -sSfL -o "$T" https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
F=vendor/mediapipe-tasks-vision/models/face_landmarker.task
[ -f "$F" ] || curl -sSfL -o "$F" https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
echo "vendor/ 完了"
