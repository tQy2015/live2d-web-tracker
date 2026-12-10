# TASK.md — live2d-web-tracker

## 指トラッキングの精度改善(最優先)

- [x] 基本の手の形(パー・グー・ピース・一本指)を`calibrate.html`で撮影し記録
      (`calibration/hand-calibration-halu-baseline.json`)
- [x] 実測データから指ごとの伸展/屈曲時の平均角度を算出し、`fingerCurl()`をその範囲で
      正規化するよう修正。検証スクリプトで全ポーズ期待通りのcurl値を確認済み
- [ ] 左手での同様の校正・検証(現状は右手データのみ)
- [ ] 実機(リアルタイム)での見た目の確認——数値上は正しくても、Live2Dモデル側の
      パラメータ反映が自然に見えるかは未確認
- [ ] 親指は可動域が狭く中間的な値になりやすい(今回の実測でも0.6前後で頭打ち)。
      必要であれば親指だけ別の指標(例: 人差し指との距離)を検討

## パフォーマンス

- [ ] カメラ画像取得のFPSを上げる(現状の実測値を計測してから対策を決める。
      `video`要素の`getUserMedia`制約で`frameRate`を明示指定する案、
      MediaPipeの`VIDEO`モードの処理負荷を見ながら調整)
- [ ] モーション(パラメータ値の変化)に補完(スムージング)を入れる
      (フレーム間の値をそのまま反映すると、検出のブレがモデルの動きにそのまま出てガクつく。
      ローパスフィルタ or 線形補間での平滑化を検討)

## 既知の未着手事項(過去の会話から持ち越し)

- [ ] 顔・頭のトラッキング(MediaPipe Face Landmarker + Kalidokit FaceSolver)の実装
      (`ParamAngleX/Y/Z`・`ParamEyeLOpen/ROpen`・`ParamMouthOpenY`はモデル側に存在確認済み)
- [ ] モーションファイル(`.motion3.json`)が未受領。表情差分をモーション再生するための
      アセット待ち(学生側でCubism Editorでの作成が必要)
- [ ] `EyeBlink`/`LipSync`のパラメータIDが`model3.json`のGroupsで未割当
