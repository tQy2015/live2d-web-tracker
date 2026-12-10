# live2d-web-tracker

コード本体のみ。計画・現在地・タスクの中心は `~/repo/melon-active/live2d-web-tracker/`
（`CLAUDE.md` / `STATE.md` / `TASK.md` / `docs/`）。まずそちらの `STATE.md` を読む。

## 動かす手順（新しいマシン・Mac など）

```bash
cd ~/repo/live2d-web-tracker && git pull
npm install
./scripts/setup-vendor.sh                 # vendor/ を組み立てる（初回のみ。git管理外）
ln -s ~/Dropbox/melon/live2d-web-tracker/models/halu models/halu   # モデル（初回のみ）
./scripts/serve.sh                        # localhost:8000 で配信（python3 → npx → php の順に試す）
```

- `setup-vendor.sh` は Cubism Core を `~/Dropbox/melon/live2d-web-tracker/sdk/CubismSdkForWeb-5-r.5/` から取る。
  場所が違うなら `CUBISM_SDK_DIR=/path/to/CubismSdkForWeb-5-r.5 ./scripts/setup-vendor.sh`。
  手・顔の検出モデル（`*.task`）は初回に Google の公開URLから自動ダウンロードされる（ネット必要）
- Mac で `python3` が無いときは Xcode command line tools を入れる（`xcode-select --install`）か、`npx` が使えれば自動で切り替わる
- **カメラは `localhost` か https でないと使えない**（`file://` や LAN の IP 直打ちは不可）。Chrome / Safari で `http://localhost:8000/` を開く
- ポート変更: `./scripts/serve.sh 8123`

## URL

| URL | 用途 |
|---|---|
| `http://localhost:8000/` | 本番画面（Live2D＋手・顔トラッキング・性能HUD） |
| `http://localhost:8000/calibrate.html` | **手の基準ポーズ撮影**（指の校正データ取得） |

### 手のサンプル取得（`calibrate.html`）

1. カメラに向かって片手でポーズを作り、キーを押して1サンプル記録: `1`=パー `2`=グー `3`=ピース `4`=一本指
2. 各ポーズ10〜20サンプル、角度を変えながら。`Backspace`=直前の1件を取り消し `r`=全リセット
3. `d` で JSON をダウンロード（`hand-calibration-<時刻>.json` が `~/Downloads` に落ちる）
4. 生データは `~/repo/melon-active/live2d-web-tracker/calibration/raw/` に置いてコミット
   （校正に使った要約は `calibration/hand-calibration-halu-baseline.json`。左手は未取得）

## 本番画面のキー

`1`/`2` サイズ ／ `p` 物理演算ON/OFF ／ `g` 顔ON/OFF ／ `a` 手と顔を交互に検出 ／
`f` 検出上限(無制限→30→15回/秒) ／ `m` マウス追従 ／ **`l` 性能ログをJSON保存**。
HUD に FPS・検出時間・警告と対策ヒントが出る。対策の候補は `~/repo/melon-active/live2d-web-tracker/docs/performance-notes.md`。

### モーションのキー再生

- モデルの `.model3.json` の `Motions` に登録されたものは、`q w e r t y u i o z x c v b n` が自動で割り当たる（HUD に一覧。`Idle` グループは自動再生用なので除外）。`Esc` で停止
- モデルに未登録のファイルを使うときは、`motion-keys.json`（例: `motion-keys.example.json`）で `{"w": {"file": "motions/smile.motion3.json"}}`（モデルフォルダ基準）と指定する
- 頭・目・口・視線・眉・手の曲線を含むモーションは、読み込み時に HUD と console で警告（再生中はトラッキングが効かないため。`docs/motion-mix.md`）

## 実機確認でやること（Mac・2026-12-10 時点で未確認の項目）

- 性能: HUD の数値を見て、警告が出るか確認。`p`/`a`/`f` を切り替えて前後を比較 → `l` でログを保存して持ち帰る
- 顔: 右を向いたらモデルも鏡のように動くか。逆なら `src/tracking/faceMapper.js` の `SIGN`、目・口の動きが小さい/大きいなら `RANGE`
- 体・髪の揺れ: `docs/body-hair-physics.md` のチェックリスト
- 結果は `docs/performance-notes.md` の実測表に追記
