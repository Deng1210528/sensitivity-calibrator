"use strict";

const Model = (() => {
  const games = {
    pubg: { short: "PUBG", name: "PUBG 绝地求生", sub: "BATTLEGROUNDS", base: 36, icon: "terrain",
      path: "设置 → 控制 → 鼠标灵敏度" },
    fortnite: { short: "堡垒之夜", name: "堡垒之夜", sub: "FORTNITE", base: 30, icon: "build",
      path: "设置 → 鼠标和键盘 → 鼠标灵敏度" },
    cs2: { short: "CS2", name: "反恐精英 2", sub: "COUNTER-STRIKE 2", base: 42, icon: "chevron",
      path: "设置 → 键盘／鼠标 → 鼠标" }
  };
  const views = {
    tpp: { name:"第三人称 TPP", short:"TPP", fov:80, yaw:0.005 * 80 / 90 },
    fpp: { name:"第一人称 FPP", short:"FPP", fov:90, yaw:0.005 }
  };
  // Reports created before the view selector used the FPP 90° reference.
  const pubgView = report => report?.pubgView === "tpp" ? "tpp" : "fpp";
  function pubgProfile(report, view = pubgView(report)) {
    if (report?.pubgProfiles?.[view]) return report.pubgProfiles[view];
    if (view === "fpp") return { anchor: report?.pubgAnchor, tweaks: report?.tweaks?.pubg };
    return {};
  }
  function editPubgProfile(report, view = pubgView(report)) {
    const existing = pubgProfile(report, view);
    report.pubgProfiles ??= {};
    report.pubgProfiles[view] ??= { ...existing, tweaks: { ...existing.tweaks } };
    return report.pubgProfiles[view];
  }
  function pubgDistance(dpi, slider, view, anchor) {
    if (anchor) return anchor.cm * 10 ** ((anchor.slider - slider) / 50);
    return 360 * 2.54 / (dpi * views[view].yaw * 10 ** (slider / 50));
  }
  const optics = {
    ads:{name:"红点 / 全息", field:"开镜灵敏度（ADS）", fov:70},
    scope2:{name:"2 倍镜", field:"2 倍镜灵敏度", fov:40},
    scope3:{name:"3 倍镜", field:"3 倍镜灵敏度", fov:80/3},
    scope4:{name:"4 倍镜", field:"4 倍镜灵敏度", fov:19},
    scope6:{name:"6 倍镜", field:"6 倍镜灵敏度", fov:80/6},
    scope8:{name:"8 倍镜", field:"8 倍镜灵敏度", fov:10},
    scope15:{name:"15 倍镜", field:"15 倍镜灵敏度", fov:80/12}
  };
  // Values supplied by the player, used only for their 800 DPI TPP preset.
  const personalPubg = Object.freeze({
    general:56, vertical:1.5, aim:52, ads:50,
    scope2:50, scope3:50, scope4:50, scope6:50, scope8:50, scope15:50
  });
  function opticDistance(dpi, spec, slider) {
    if (spec.anchor) return spec.anchor.travel * 360 / spec.anchor.degrees * 10 ** ((spec.seed - slider) / 50);
    const yaw = 0.005 * optics[spec.key].fov / 90;
    return 914.4 / (dpi * yaw * 10 ** (slider / 50));
  }
  function opticCandidates(dpi, spec) {
    const step = spec.personal ? 2 : 5;
    const offsets = spec.seed <= step ? [2*step,step,0] : spec.seed > 100-step ? [0,-step,-2*step] : [step,0,-step];
    return offsets.map(offset => {
      const slider = spec.seed + offset;
      return { slider, cm:opticDistance(dpi, spec, slider), shots:[], track:null };
    });
  }
  function validOptic(o) {
    const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
    const slider = n => Number.isInteger(n) && n >= 1 && n <= 100;
    return o && slider(o.value) && slider(o.seed) && Number.isSafeInteger(o.time) && o.time > 0 && o.time < 8.64e15
      && (o.vertical === undefined || (Number.isFinite(o.vertical) && o.vertical >= 0.5 && o.vertical <= 2))
      && ["raw","ruler","estimate"].includes(o.input) && typeof o.tied === "boolean" && typeof o.poor === "boolean"
      && (!o.anchor || (Number.isFinite(o.anchor.travel) && o.anchor.travel > 0 && o.anchor.travel <= 500 && [15,30,45,90,180,360].includes(o.anchor.degrees)))
      && Array.isArray(o.scores) && o.scores.length === 3 && o.scores.some(b => b.slider === o.value)
      && (o.votes === undefined || (Array.isArray(o.votes) && o.votes.length >= 1 && o.votes.length <= 5
        && o.votes.every(v => o.scores.some(b => b.slider === v))))
      && o.scores.every(b => slider(b.slider) && unit(b.accuracy) && unit(b.tracking) && Number.isFinite(b.score) && b.score >= 0 && b.score <= 100.001);
  }
  function opticEvidence(o) {
    const votes = o.votes ?? (o.poor ? [] : [o.value]);
    const counts = new Map();
    for (const value of votes) counts.set(value, (counts.get(value) || 0) + 1);
    const leaders = [...counts].sort((a,b) => b[1]-a[1] || Math.abs(a[0]-o.seed)-Math.abs(b[0]-o.seed));
    const [leader, matches] = leaders[0] ?? [o.seed,0];
    const stable = votes.length >= 3 && matches > votes.length / 2;
    const value = matches > votes.length / 2 ? leader : o.seed;
    const label = stable ? `${matches}/${votes.length} 轮选中 ${value}` : votes.length < 3
      ? `初测 ${votes.length}/3 轮` : votes.length < 5 ? `${votes.length}/5 轮 · 结果分散` : "5 轮仍分散 · 保留起始值";
    return {votes, value, stable, label};
  }
  function addOpticRound(previous, next) {
    const same = previous && !previous.poor && previous.seed === next.seed && previous.input === next.input
      && (previous.vertical ?? 1) === next.vertical && previous.anchor?.travel === next.anchor?.travel
      && previous.anchor?.degrees === next.anchor?.degrees && previous.rtBase === next.rtBase
      && previous.scores.every(b => next.scores.some(c => c.slider === b.slider));
    const votes = same ? opticEvidence(previous).votes : [];
    const result = {...next, votes:[...votes,next.value].slice(-5)};
    return {...result, value:opticEvidence(result).value};
  }
  function validCorrection(c, key) {
    if (!c || (key !== "vertical" && !Object.hasOwn(optics,key)) || !Object.hasOwn(optics,c.lens)) return false;
    const valid = key === "vertical" ? n => Number.isFinite(n) && n >= 0.5 && n <= 2 : n => Number.isInteger(n) && n >= 1 && n <= 100;
    return valid(c.before) && valid(c.after) && ["up","down","steady","mixed","restored"].includes(c.verdict)
      && Number.isSafeInteger(c.time) && c.time > 0 && c.time < 8.64e15;
  }
  function recoilTrial(key, lens, before, observations) {
    const count = kind => observations.filter(v => v === kind).length;
    const verdict = ["up","down","steady"].find(kind => count(kind) >= 2) || "mixed";
    const sign = verdict === "up" ? 1 : verdict === "down" ? -1 : 0;
    const after = key === "vertical" ? round(clamp(before * (1 + 0.05 * sign), 0.5, 2),2) : clamp(before + sign,1,100);
    return {lens, before, after, verdict, time:Date.now()};
  }
  const sources = {
    research: [["IEEE CoG · 第一人称点选中的速度与精度", "https://ieee-cog.org/2022/assets/papers/paper_64.pdf"]],
    pubg: [
      ["KRAFTON · 8 倍与 15 倍镜输入更新", "https://pubg.com/en/news/7083"],
      ["社区资料 · 各瞄具镜内视野参考", "https://www.reddit.com/r/PUBATTLEGROUNDS/comments/srgj8q/"],
      ["PUBG Wiki · 15 倍镜视野", "https://pubg.wiki.gg/wiki/15x_PM_II_Scope"],
      ["DOR · PC 鼠标设置与各倍镜滑块", "https://clip.dor.gg/en/blog/pubg-sensitivity-range"],
      ["Sens Converter · FPP 90° 社区换算模型", "https://sensconverterpro.com/mouse-sensitivity-converter/pubg/"],
      ["Sens Converter · TPP 80° 常规转身模型", "https://sens-converter.com/pubg-sens-converter/"],
      ["KRAFTON · Win94 与 VSS 的瞄具切换", "https://www.pubg.com/en-asia/news/1356"],
      ["KRAFTON · 4 倍热成像镜", "https://pubg.com/en/news/4553"],
      ["PUBGIntel · 训练场垂直倍率复核", "https://www.pubgintel.com/tips/the-best-pubg-sensitivity-guide"]
    ],
    fortnite: [
      ["Epic Games · PC 鼠标设置", "https://store.epicgames.com/news/fortnite-on-pc-best-settings-for-competitive-play-in-2026"],
      ["Epic Games · 不同模式的设置入口", "https://www.epicgames.com/help/c-1/a10326284"],
      ["Dot Esports · 第一人称模式的鼠标倍率", "https://www.dotesports.com/fortnite/news/how-to-convert-your-cs2-sensitivity-to-fortnite-ballistic"],
      ["esports.gg · 建造与编辑倍率", "https://esports.gg/news/fortnite/how-to-change-fortnite-building-and-editing-sensitivity-on-mouse-and-keyboard/"],
      ["GamesRadar+ · 武器改装台与镜片", "https://www.gamesradar.com/fortnite-weapon-mod-bench/"],
      ["Dexerto · 热成像镜与配件清单", "https://www.dexerto.com/fortnite/how-fortnite-weapon-mods-work-attachments-explained-2412527/"],
      ["Epic Games · 镜内与越肩视角切换", "https://www.epicgames.com/help/c-34254770/c-33726977/a21409995"],
      ["RankOn · 百分比与转身距离的社区换算", "https://bestrankon.com/blog/fortnite-sensitivity-guide/"]
    ],
    cs2: [
      ["CS2 Docs · 游戏变量与默认转向系数", "https://cs2.poggu.me/dumped-data/convar-list/"],
      ["CS2 鼠标设置 · 菜单范围与开镜倍率", "https://counterstrikego.com/guides/cs2-mouse-settings/"]
    ]
  };
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const round = (v, n = 0) => Number(v.toFixed(n));
  function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  // Every gain is tested against the same displacement and angular target sizes.
  const targets = [
    { x: 15, y: -3, r: 2.5 }, { x: -19, y: 4, r: 2.5 }, { x: 12, y: 7, r: 1.6 },
    { x: -9, y: -6, r: 1.6 }, { x: 19, y: -4, r: 2.5 }, { x: -13, y: 6, r: 1.6 }
  ];
  function candidates(base) {
    return [1 / 1.25, 1, 1.25].map(ratio => ({
      cm: round(base * ratio, 1), shots: [], track: null
    }));
  }
  function summarize(run) {
    const rt = median(run.rt);
    const rows = run.bands.map((band, index) => {
      const hits = band.shots.filter(s => s.hit);
      const small = band.shots.filter((_, i) => targets[i].r < 2);
      const precision = small.reduce((sum, s) => sum + (s.clicked ? 1 / (1 + s.error) : 0), 0) / small.length;
      const accuracy = hits.length / band.shots.length;
      const moving = hits.length ? Math.max(100, median(hits.map(s => s.ms)) - rt) : Infinity;
      const tracking = clamp(band.track.on / band.track.total, 0, 1);
      return { index, cm: band.cm, moving, accuracy, tracking, precision };
    });
    const fastest = Math.min(...rows.map(row => row.moving));
    for (const row of rows) {
      const speed = Number.isFinite(row.moving) ? fastest / row.moving : 0;
      row.score = 100 * (0.45 * row.accuracy + 0.20 * speed * row.accuracy + 0.35 * row.tracking);
    }
    const ranked = [...rows].sort((a, b) => b.score - a.score);
    const tied = rows.filter(row => ranked[0].score - row.score <= 4);
    const best = [...tied].sort((a, b) => Math.abs(a.cm - run.base) - Math.abs(b.cm - run.base))[0];
    const fine = [...rows].sort((a, b) => b.precision - a.precision)[0];
    const fineGain = fine.precision - best.precision > 0.08 ? clamp(best.cm / fine.cm, 0.8, 1.15) : 1;
    const poor = rows.every(r => r.accuracy < 0.34) || rows.every(r => r.tracking < 0.12);
    return { rt, rows, best, fineGain, tied: tied.length > 1, poor };
  }
  const pubgScopes = [
    [2, "2 倍瞄准镜", 0.55], [3, "3 倍瞄准镜", 0.65], [4, "4 倍瞄准镜、4 倍热成像镜", 0.76],
    [6, "6 倍可变瞄准镜", 0.85], [8, "8 倍可变瞄准镜", 0.95], [15, "15 倍可变瞄准镜", 1]
  ];
  // Each numeric row is an actual menu field. Attachment names are aliases.
  function definitions(game, report, view) {
    const stats = report ? summarize(report) : null;
    const cm = stats?.best.cm ?? 36;
    const dpi = report?.dpi ?? 800;
    const fine = stats?.fineGain ?? 1;
    const degPerCount = 360 * 2.54 / (dpi * cm);
    const { anchor, aimAnchor } = pubgProfile(report, view);
    const base90 = 50 * Math.log10(degPerCount / views.fpp.yaw);
    const s = anchor ? anchor.slider + 50 * Math.log10(anchor.cm / cm) : 50 * Math.log10(degPerCount / views[view].yaw);
    // The TPP hip-fire camera factor does not apply inside an optic.
    const opticRef = view === "tpp" ? base90 : s;
    const fineOffset = weight => 50 * Math.log10(1 + weight * (fine - 1));
    const scoped = weight => opticRef + fineOffset(weight);
    const shoulder = (aimAnchor ? aimAnchor.slider + 50 * Math.log10(aimAnchor.cm / cm) : s) + fineOffset(0.25);
    const row = (key, group, name, en, use, raw, min, max, step, unit, basis) =>
      ({ key, group, name, en, use, raw, min, max, step, unit, basis });
    const p = (key, group, name, en, use, raw, basis) => row(key, group, name, en, use, raw, 1, 100, 1, "", basis);
    const pct = (key, group, name, en, use, raw, min, max, step, basis) => row(key, group, name, en, use, raw, min, max, step, "%", basis);
    if (game === "pubg") return [
      p("general", "视角与瞄准", "常规灵敏度", "General Sensitivity", view === "tpp" ? "第三人称未开镜时的水平环视与转身。" : "第一人称未开镜时的视角与转身。", s, anchor ? "实测换算" : "距离换算"),
      row("vertical", "视角与瞄准", "垂直灵敏度倍率", "Vertical Sensitivity Multiplier", "上下视角的倍率，先用等比起点。", 1, 0.5, 2, 0.01, "×", "中性起点"),
      p("vehicle", "视角与瞄准", "载具驾驶灵敏度", "Vehicle Driver Sensitivity", "驾驶时移动视角，起步值沿用常规档。", s, "联动起点"),
      p("aim", "视角与瞄准", "瞄准灵敏度（肩射）", "Aim Sensitivity", "按住瞄准键进入越肩瞄准时使用。", shoulder, aimAnchor ? "肩射实测换算" : "建议起点"),
      p("ads", "视角与瞄准", "开镜灵敏度（ADS）", "ADS Sensitivity", "机瞄、红点、全息和切入使用的侧瞄具。", scoped(0.45), "建议起点"),
      { key: "universal", group: "瞄准镜", name: "所有倍镜通用灵敏度", en: "Universal Sensitivity for All Scopes", use: "要逐镜填写下列数值，请关闭此开关。", literal: "关闭", basis: "分镜设置" },
      ...pubgScopes.map(([zoom, use, w]) => p("scope" + zoom, "瞄准镜", zoom + " 倍镜灵敏度", zoom + "x Scope Sensitivity", use + "。", scoped(w), "建议起点"))
    ];
    if (game === "fortnite") return [
      pct("x", "视角与瞄准", "X 轴灵敏度", "X-Axis Sensitivity", "左右转身。按游戏显示的百分数填写。", degPerCount / 0.005555, 0.1, 100, 0.1, "距离换算"),
      pct("y", "视角与瞄准", "Y 轴灵敏度", "Y-Axis Sensitivity", "上下视角，初始与 X 轴等比。", degPerCount / 0.005555, 0.1, 100, 0.1, "等比起点"),
      pct("ads", "视角与瞄准", "瞄准灵敏度", "Targeting Sensitivity", "普通右键瞄准、第三人称越肩视角。", 50 * (1 + 0.5 * (fine - 1)), 0.1, 100, 0.1, "建议起点"),
      pct("scope", "视角与瞄准", "瞄准镜灵敏度", "Scope Sensitivity", "进入镜内视野的武器共用此项，配件对照见下方。", 45 * fine, 0.1, 100, 0.1, "建议起点"),
      pct("build", "模式倍率", "建造灵敏度", "Building Sensitivity", "建造模式中生效，零建造可以略过。", 100, 1, 1000, 1, "中性起点"),
      pct("edit", "模式倍率", "编辑灵敏度", "Editing Sensitivity", "编辑建筑时生效。", 100, 1, 1000, 1, "中性起点"),
      pct("first", "模式倍率", "第一人称模式倍率", "First Person Mode", "仅在所选模式显示此项时填写。", 100, 1, 200, 1, "中性起点")
    ];
    return [
      row("general", "鼠标与开镜", "鼠标灵敏度", "sensitivity", "所有武器未开镜时的水平转身，按默认 m_yaw 0.022 换算。", degPerCount / 0.022, 0.1, 8, 0.01, "", "距离换算"),
      row("zoom", "鼠标与开镜", "开镜灵敏度倍率", "zoom_sensitivity_ratio", "AWP、SSG 08、自动狙与有镜步枪共用。", fine, 0.01, 3, 0.01, "×", "建议起点")
    ];
  }
  const attachments = {
    pubg: [
      ["机瞄、红点、全息、侧瞄具", "ads", "切到该瞄具后，使用开镜灵敏度。"],
      ...pubgScopes.map(([zoom, use]) => [use, "scope" + zoom, zoom >= 6 ? "先用标称倍率校对，再在常用变焦位置复测。" : "使用对应倍率的独立滑块。"]),
      ["Win94、VSS、P90 的内置镜", null, "内置镜没有同名滑块。可记下原值，暂时改变一个候选滑块，用相同鼠标行程比较游戏内转向，确认后恢复原值。"],
      ["枪口 · 补偿器、制退器、消焰器、消音器", null, "枪口配件沿用正在使用的瞄具或视角。"],
      ["霰弹枪枪口 · 收束器、鸭嘴枪口", null, "切到机瞄时使用 ADS 数值。"],
      ["握把 · 垂直、直角、半截、轻型、拇指握把", null, "同一瞄具更换握把，沿用该瞄具的鼠标设置。"],
      ["导轨 · 激光瞄准器", null, "腰射时使用常规值，进入肩射或开镜后使用相应视角值。"],
      ["枪托 · 战术枪托、重型枪托、托腮板、子弹袋", null, "枪托槽的附件与当前瞄具组合使用，沿用其视角设置。"],
      ["弹匣 · 快速、扩容、快速扩容弹匣", null, "弹匣类型没有独立的鼠标灵敏度。"]
    ],
    fortnite: [
      ["无镜武器、越肩瞄准", "ads", "普通右键瞄准。可切换视角的武器请按实际瞄准状态选择。"],
      ["红眼瞄具 · 1.15×", "scope", "Red Eye Sight，进入镜内时共用瞄准镜设置。"],
      ["全息瞄具 · 1.3×", "scope", "Holo-13，进入镜内时共用瞄准镜设置。"],
      ["P2X 瞄具 · 2×", "scope", "P2X Optic，与其他镜片共用。"],
      ["热成像瞄具 · 2.1×", "scope", "Thermal Optic，与其他镜片共用。"],
      ["狙击瞄具 · 4×", "scope", "Sniper Scope，与其他镜片共用。"],
      ["枪口 · 制退器、消音器", null, "沿用普通瞄准或镜内视角所用的倍率。"],
      ["下挂 · 垂直握把、倾斜握把、速度握把", null, "握把属于装备改装，鼠标设置取决于当前瞄准状态。"],
      ["下挂 · 激光", null, "腰射沿用 X／Y 轴，开镜后沿用相应的瞄准倍率。"],
      ["弹匣 · 弹鼓、快速弹匣", null, "装卸弹匣不需要调整视角灵敏度。"]
    ],
    cs2: [
      ["未开镜武器", "general", "手枪、步枪、冲锋枪等共用基础值。"],
      ["AWP、SSG 08", "zoom", "一段与二段变焦共用同一开镜倍率，游戏再按视野缩放。"],
      ["SCAR-20、G3SG1", "zoom", "自动狙击步枪共用开镜倍率。"],
      ["AUG、SG 553", "zoom", "步枪自带瞄具共用开镜倍率。"],
      ["可拆消音器", null, "装卸消音器沿用当前视角设置。"]
    ]
  };
  function menuRows(game, report, view = pubgView(report)) {
    const changes = game === "pubg" ? pubgProfile(report, view).tweaks : report?.tweaks?.[game];
    return definitions(game, report, view).map(r => {
      if (r.literal) return { ...r, value: r.literal, display: r.literal };
      const preset = game === "pubg" && view === "tpp" && report?.dpi === 800 && report.pubgProfiles?.tpp?.personal;
      if (preset && Object.hasOwn(personalPubg, r.key) && r.key !== "general" && !(r.key === "aim" && report.pubgProfiles.tpp.aimAnchor)) {
        r = { ...r, raw:personalPubg[r.key], basis:"个人实战基准" };
        if (r.key === "vertical") r.use = "采用个人实战倍率，影响上下视角。";
      }
      const measured = game === "pubg" && view === "tpp" && report?.pubgProfiles?.tpp?.optics?.[r.key];
      if (measured && validOptic(measured)) r = { ...r, raw:measured.value, basis:"分镜测试 · "+opticEvidence(measured).label };
      else if (game === "pubg" && view === "tpp" && Object.hasOwn(optics, r.key)) r = { ...r, basis:preset ? "个人基准 · 未单测" : "未单测 · 起点" };
      const correction = game === "pubg" && view === "tpp" && report?.pubgProfiles?.tpp?.corrections?.[r.key];
      if (validCorrection(correction,r.key)) r = {...r, raw:correction.after, basis:correction.verdict === "steady" ? "训练场已确认" : correction.verdict === "restored" ? "已用回原值" : "训练场试填"};
      const delta = changes?.[r.key] || 0;
      const base = clamp(round(r.raw / r.step) * r.step, r.min, r.max);
      const value = round(clamp(base + delta, r.min, r.max), 3);
      const decimals = r.step === 0.01 ? 2 : r.step === 0.1 ? 1 : 0;
      return { ...r, value, base: round(base, 3), limited: r.raw < r.min || r.raw > r.max,
        display: value.toFixed(decimals) + r.unit, adjusted: Math.abs(value - base) > 0.0001 };
    });
  }
  function nextAdjustment(row, direction) {
    const step = row.step === 1 && row.unit === "" ? 1 : Math.max(row.step, Math.round(row.value * 0.05 / row.step) * row.step);
    return round(clamp(row.value + direction * step, row.min, row.max) - row.base, 3);
  }
  function isReport(r) {
    const finite = Number.isFinite;
    const validAnchor = a => !a || (Number.isInteger(a.slider) && a.slider >= 1 && a.slider <= 100
      && finite(a.cm) && a.cm >= 1 && a.cm <= 500);
    const validChanges = v => v && typeof v === "object" && Object.values(v).every(finite);
    return r?.schema === 1 && typeof r.id === "string" && finite(r.time) && Math.abs(r.time) < 8.64e15 && Object.hasOwn(games, r.game)
      && Number.isInteger(r.dpi) && r.dpi >= 50 && r.dpi <= 100000 && finite(r.base) && r.base > 0
      && Number.isSafeInteger(r.early) && r.early >= 0 && Number.isSafeInteger(r.late) && r.late >= 0
      && Array.isArray(r.rt) && r.rt.length === 5 && r.rt.every(n => finite(n) && n >= 80 && n <= 2000)
      && ["raw", "ruler", "estimate"].includes(r.input)
      && validAnchor(r.pubgAnchor) && (r.pubgView === undefined || Object.hasOwn(views, r.pubgView))
      && (r.testPubgView == null || Object.hasOwn(views, r.testPubgView))
      && (!r.pubgProfiles || (typeof r.pubgProfiles === "object" && Object.entries(r.pubgProfiles).every(([view, profile]) =>
        Object.hasOwn(views, view) && profile && typeof profile === "object" && validAnchor(profile.anchor)
        && validAnchor(profile.aimAnchor) && (!profile.tweaks || validChanges(profile.tweaks))
        && (!profile.optics || (typeof profile.optics === "object" && Object.entries(profile.optics).every(([k,o]) => Object.hasOwn(optics,k) && validOptic(o))))
        && (!profile.corrections || (typeof profile.corrections === "object" && Object.entries(profile.corrections).every(([k,c])=>validCorrection(c,k)))))))
      && (!r.tweaks || (typeof r.tweaks === "object" && Object.entries(r.tweaks).every(([game, values]) =>
        Object.hasOwn(games, game) && validChanges(values))))
      && Array.isArray(r.bands) && r.bands.length === 3 && r.bands.every(b => b && finite(b.cm) && b.cm > 0
        && b.track && finite(b.track.total) && b.track.total > 0 && finite(b.track.on) && b.track.on >= 0 && b.track.on <= b.track.total
        && Array.isArray(b.shots) && b.shots.length === targets.length
        && b.shots.every(s => s && finite(s.ms) && finite(s.error) && typeof s.clicked === "boolean" && typeof s.hit === "boolean"));
  }
  return { games, views, optics, personalPubg, opticDistance, opticCandidates, validOptic, opticEvidence, addOpticRound, validCorrection, recoilTrial, pubgView, pubgProfile, editPubgProfile, pubgDistance, sources, targets, candidates, clamp, round, median, summarize, attachments, menuRows, nextAdjustment, isReport };
})();
