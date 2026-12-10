// モーション(.motion3.json)をキーで再生する。
//
// 登録の方法(どちらか/併用):
//   A. モデルの .model3.json の FileReferences.Motions に登録されたもの → 自動でキーを割り当てる
//   B. ./motion-keys.json で明示(モデルに未登録のファイルも可。ファイルはモデルフォルダ基準の相対パス)
//        { "bindings": { "q": { "group": "Greeting", "index": 0 },
//                        "w": { "file": "motions/smile.motion3.json" } } }
//   B があれば A の自動割り当ては行わない。
// 再生は FORCE 優先度(再生中でも割り込む)。Esc で停止。
//
// 注意: モーションは値を「上書き」する。曲線にトラッキング対象(頭の向き・目の開閉・口・視線・眉・手)が
//   含まれると、再生中はトラッキングが効かなくなる。読み込み時に検出して警告する(docs/motion-mix.md)。

// 本番画面で使用済みのキー: 1 2 p g a f m l(と Esc)。残りの文字キーを自動割り当てに使う。
export const FREE_KEYS = "qwertyuiozxcvbn".split("");
export const RESERVED_KEYS = new Set(["1", "2", "p", "g", "a", "f", "m", "l", "Escape"]);
const IDLE_GROUP = "Idle"; // ライブラリが自動再生するアイドル用グループ(キー割り当ての対象外)
const FILE_GROUP = "KeyFiles"; // motion-keys.json の file 指定を差し込むグループ名

// トラッキングが書き込むパラメータ(これらの曲線がモーションにあると衝突する)
const TRACKED_IDS = new Set([
  "ParamAngleX", "ParamAngleY", "ParamAngleZ",
  "ParamEyeLOpen", "ParamEyeROpen", "ParamEyeBallX", "ParamEyeBallY",
  "ParamMouthOpenY", "ParamMouthForm",
  "ParamBrowLY", "ParamBrowRY", "ParamEyeLSmile", "ParamEyeRSmile",
]);
const isTracked = (id) => TRACKED_IDS.has(id) || id.startsWith("Hand");

// motion3.json の中身 → 衝突するパラメータIDの一覧
export function findTrackingConflicts(motionJson) {
  const ids = (motionJson?.Curves ?? []).filter((c) => c.Target === "Parameter").map((c) => c.Id);
  return [...new Set(ids.filter(isTracked))];
}

const baseName = (path) => path.replace(/^.*\//, "").replace(/\.motion3\.json$/, "");

// definitions: { group: [{File,...}] } → [{key, group, index, label}]
export function autoBindings(definitions, keys = FREE_KEYS) {
  const out = [];
  let k = 0;
  for (const [group, defs] of Object.entries(definitions ?? {})) {
    if (group === IDLE_GROUP) continue;
    defs.forEach((d, index) => {
      if (k < keys.length) out.push({ key: keys[k++], group, index, label: baseName(d.File ?? `${group}[${index}]`) });
    });
  }
  return out;
}

async function loadConfig(url) {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function setupMotionKeys(model, { note = () => {}, configUrl = "./motion-keys.json" } = {}) {
  const mm = model.internalModel.motionManager;
  const settings = model.internalModel.settings;
  const cfg = await loadConfig(configUrl);

  let bindings = [];
  if (cfg?.bindings) {
    for (const [key, b] of Object.entries(cfg.bindings)) {
      if (RESERVED_KEYS.has(key)) {
        console.warn(`[motion] キー "${key}" は他の機能で使用中のため無視`);
        continue;
      }
      if (b.file) {
        // モデル未登録のファイルを差し込む(モデルフォルダ基準)
        mm.definitions[FILE_GROUP] ??= [];
        mm.motionGroups[FILE_GROUP] ??= [];
        mm.definitions[FILE_GROUP].push({ File: b.file });
        bindings.push({ key, group: FILE_GROUP, index: mm.definitions[FILE_GROUP].length - 1, label: baseName(b.file) });
      } else if (b.group != null && b.index != null) {
        bindings.push({ key, group: b.group, index: b.index, label: baseName(mm.definitions[b.group]?.[b.index]?.File ?? `${b.group}[${b.index}]`) });
      }
    }
  } else {
    bindings = autoBindings(mm.definitions);
  }

  // 読み込み時に、トラッキングと衝突する曲線がないか調べる(失敗しても再生には影響しない)
  await Promise.all(
    bindings.map(async (b) => {
      try {
        const file = mm.definitions[b.group]?.[b.index]?.File;
        if (!file) return;
        const json = await (await fetch(settings.resolveURL(file))).json();
        b.conflicts = findTrackingConflicts(json);
        if (b.conflicts.length) {
          console.warn(`[motion] "${b.label}"(キー ${b.key}) はトラッキング対象を含む: ${b.conflicts.join(", ")} → 再生中はトラッキングが効かない`);
        }
      } catch (e) {
        console.warn(`[motion] "${b.label}" の内容を確認できません`, e);
      }
    })
  );

  const byKey = new Map(bindings.map((b) => [b.key, b]));
  let playing = null;
  mm.on("motionStart", (group, index) => {
    playing = bindings.find((b) => b.group === group && b.index === index)?.label ?? `${group}[${index}]`;
  });
  mm.on("motionFinish", () => {
    playing = null;
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      mm.stopAllMotions();
      playing = null;
      note("モーション停止");
      return;
    }
    const b = byKey.get(e.key);
    if (!b) return;
    note(`モーション再生: ${b.label}`);
    model.motion(b.group, b.index, 3 /* FORCE */);
  });

  return {
    bindings,
    get playing() {
      return playing;
    },
  };
}
