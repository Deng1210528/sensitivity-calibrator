"use strict";

const opticKeys = Object.keys(Model.optics);
const opticMemory = new Map();
let opticDpi = 800, opticParent = null, lastOptic = null;
let opticPersonal = false;

function shelfKey(key) { return "vectorlab.optic.v1." + opticDpi + "." + (opticPersonal ? "personal." : "") + key; }
function shelfResults() {
  const found = {};
  for (const key of opticKeys) {
    const slot = shelfKey(key);
    let o = opticMemory.get(slot);
    if (storageOK) {
      try {
        const saved = JSON.parse(localStorage.getItem(slot));
        if (Model.validOptic(saved)) o = saved;
      } catch { /* Keep the usable in-memory sample. */ }
    }
    if (Model.validOptic(o)) found[key] = o;
  }
  return found;
}
function opticResults() {
  return opticParent ? Model.pubgProfile(freshestReport(), "tpp").optics || {} : shelfResults();
}
function corrections(localOnly = false) {
  if (opticParent && !localOnly) return Model.pubgProfile(freshestReport(),"tpp").corrections || {};
  const out = {};
  for (const key of ["vertical", ...opticKeys]) {
    const slot=shelfKey("recoil."+key);
    let c=opticMemory.get(slot);
    if (storageOK) try { const saved=JSON.parse(localStorage.getItem(slot)); if(Model.validCorrection(saved,key)) c=saved; } catch {}
    if (Model.validCorrection(c,key)) out[key]=c;
  }
  return out;
}
function saveCorrection(key,c) {
  const slot=shelfKey("recoil."+key);
  opticMemory.set(slot,c);
  if (storageOK) try { localStorage.setItem(slot,JSON.stringify(c)); } catch { storageUnavailable(); }
  if (opticParent) {
    const r=freshestReport(), p=Model.editPubgProfile(r,"tpp");
    p.corrections ??= {}; p.corrections[key]=c;
    if(p.tweaks) delete p.tweaks[key];
    save(r);
  }
}
const correctionName = key => key === "vertical" ? "垂直灵敏度倍率（全局）" : Model.optics[key].field;
const correctionValue = (key,n) => key === "vertical" ? n.toFixed(2)+"×" : String(n);
function correctionNote(c) {
  if (c.verdict==="restored") return "已用回校正前的游戏值。";
  if (c.verdict==="steady") return "至少两轮稳定，保留当前值。";
  if (c.verdict==="mixed") return "纵向结果不一致或以左右散开为主，保留当前值。";
  if (c.before===c.after) return "已到本工具调节边界，保留当前值。";
  return (c.verdict==="up" ? "至少两轮持续上飘。" : "至少两轮往下压过头。") + "请在游戏里填入试调值，用同样条件再做三轮。";
}
function correctionPanel(all) {
  return `<section class="recoil-panel"><div class="section-head"><h2>训练场压枪校正</h2><button class="secondary" data-calibrate-recoil>记录三轮表现</button></div>
    <p class="note">多支镜都上下失控时试调全局垂直倍率。只有一支镜不顺手时，只试调对应的开镜滑块。两种方式每次只改一项。</p>
    ${Object.entries(all).map(([key,c])=>`<div class="correction-line"><span><strong>${correctionName(key)}</strong>　${correctionValue(key,c.before)} → <b>${correctionValue(key,c.after)}</b><small>${Model.optics[c.lens].name} · ${correctionNote(c)}</small></span>${c.before!==c.after?`<button class="quiet" data-undo-correction="${key}">用回 ${correctionValue(key,c.before)}</button>`:""}</div>`).join("")}</section>`;
}
function currentField(key) {
  if (opticParent) return Model.menuRows("pubg",freshestReport(),"tpp").find(row=>row.key===key)?.value;
  return corrections()[key]?.after ?? opticResults()[key]?.value ?? (opticPersonal ? Model.personalPubg[key] : undefined);
}
function recoilForm() {
  const lens=lastOptic || "ads";
  openDialog("PUBG 训练场压枪校正",`<form id="recoil-form"><p>在游戏训练场保持同一武器、配件、姿势、距离和连发长度，用平时的下拉动作重复三轮。分别记录准星的纵向趋势。</p>
    <div class="recoil-inputs"><label>问题范围<select name="range"><option value="global">多支镜都有 · 调垂直倍率</option><option value="single">仅这一组 · 调开镜滑块</option></select></label>
    <label>本次使用的瞄具<select name="lens">${opticKeys.map(k=>`<option value="${k}" ${k===lens?"selected":""}>${Model.optics[k].name}</option>`).join("")}</select></label></div>
    <label class="scope-label"><span id="current-kind"></span><input required type="number" name="current" placeholder="输入游戏当前值"></label>
    <p class="field-note" id="recoil-explain"></p><div class="recoil-inputs">${[1,2,3].map(i=>`<label>第 ${i} 轮<select required name="observation"><option value="">请选择表现</option><option value="up">持续上飘</option><option value="down">下压过头</option><option value="steady">上下稳定</option><option value="lateral">左右散开／不一致</option></select></label>`).join("")}</div>
    <div class="dialog-actions"><button type="button" class="secondary" data-cancel-scope>返回</button><button class="primary">生成试调值</button></div></form>`);
  function sync() {
    const f=byId("recoil-form"), global=f.elements.range.value==="global";
    const key=global?"vertical":f.elements.lens.value, input=f.elements.current;
    input.min=global?0.5:1; input.max=global?2:100; input.step=global?0.01:1;
    const current = currentField(key);
    input.value=current == null ? "" : global ? current.toFixed(2) : current;
    input.placeholder=global?"例如 1.00":"例如 40";
    byId("current-kind").textContent="核对游戏当前的"+correctionName(key);
    byId("recoil-explain").textContent=global?"连续上飘试加 5%，下压过头试减 5%。这项影响所有瞄具的上下移动。":"仅调该游戏菜单项一格，水平和垂直都会改变。红点、全息及其他共用 ADS 的瞄具会一起变化。";
  }
  const f=byId("recoil-form");
  f.elements.range.onchange=sync; f.elements.lens.onchange=sync; sync();
}
function attachResults(results) {
  const r = freshestReport();
  if (!r || r.id !== opticParent || r.dpi !== opticDpi) return;
  const p = Model.editPubgProfile(r, "tpp");
  p.optics ??= {};
  for (const [key, value] of Object.entries(results)) {
    p.optics[key] = value;
    if (p.tweaks) delete p.tweaks[key];
  }
  save(r);
}
function openOptics() {
  const linked = page === "report";
  const r = linked ? reports.get(selectedReport) : null;
  const dpi = linked ? r.dpi : byId("dpi").valueAsNumber;
  if (!Number.isInteger(dpi) || dpi < 50 || dpi > 100000) {
    showError("dpi", "请先填写当前鼠标 DPI，或选择一个常用值。"); return;
  }
  opticDpi = dpi; opticParent = linked ? selectedReport : null; lastOptic = null;
  opticPersonal = linked ? dpi === 800 && !!Model.pubgProfile(r,"tpp").personal : usesPersonalSetup();
  showPage("optics");
}
function renderOptics() {
  const results = opticResults();
  const corrected = corrections();
  const count = opticKeys.filter(key => results[key]).length;
  const next = opticKeys.find(key => !results[key]);
  const just = lastOptic && results[lastOptic];
  const canImport = opticParent && (Object.keys(shelfResults()).some(k => !results[k]) || Object.keys(corrections(true)).some(k => !corrected[k]));
  const rows = opticKeys.map(key => {
    const spec = Model.optics[key], o = results[key], c=corrected[key];
    const value = c || o || opticPersonal ? currentField(key) : null;
    return `<tr><td><strong>${spec.name}</strong></td><td>${spec.field}</td><td class="scope-val">${value ?? '<small>未测</small>'}${c ? '<small class="block-note">训练场记录</small>' : ''}${o ? '<small class="block-note">'+Model.opticEvidence(o).label+'</small>' : opticPersonal ? '<small class="block-note">个人基准 · 未测</small>' : ''}</td>
      <td><button type="button" class="scope-test-btn" data-test-optic="${key}" aria-label="${o ? "重测" : "测试"}${spec.name}">${o ? "重测" : "单独测"} ${icon("smallright")}</button></td></tr>`;
  }).join("");
  byId("optics").innerHTML = `<div class="page-head"><div><div class="kicker">PUBG · 第三人称 TPP　/　${opticDpi} DPI</div><h1>开镜专项测试</h1>
    <p>任选一组开始。每轮比较三档，约 1–2 分钟。每组先测 3 轮；结果分散再补到 5 轮。</p></div>
    <button class="secondary" data-back-optics>${icon("arrowback")}${opticParent ? "返回个人报告" : "返回校准台"}</button></div>
    <section class="panel content-panel"><div class="section-head"><h2>游戏填写清单</h2><span class="scope-count">已测 ${count} / 7 组</span></div>
    ${opticPersonal ? '<p class="scope-result"><strong>我的 800 DPI 实战基准</strong><span>常规 56 · 垂直 1.50× · 肩射 52 · 红点、全息及各倍镜 50。单测时从当前值上下各试 2 格。</span></p>' : ""}
    <p class="note">设置 → 控制 → 鼠标灵敏度。先关闭「所有倍镜通用灵敏度」，再按下表填写。红点与全息共用 ADS 一项。</p>
    ${just ? `<div class="scope-result" role="status"><strong>${Model.optics[lastOptic].field}　${just.value}</strong><span>${Model.opticEvidence(just).label}。最近各轮的选中值：${Model.opticEvidence(just).votes.join(" / ")}。${corrected[lastOptic] ? "填写清单优先使用已有训练场记录。" : opticParent ? "已写入这份报告的 TPP 设置。" : ""}</span></div>` : ""}
    <table class="scope-table"><thead><tr><th>瞄具</th><th>游戏内设置</th><th>填写值</th><th>测试</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="scope-actions">${next ? `<button class="primary" data-test-optic="${next}">${count ? "测下一组" : "从红点 / 全息开始"} ${icon("right")}</button>` : ""}
    <button class="secondary" data-export-optics ${count || opticPersonal || Object.keys(corrected).length ? "" : "disabled"}>${icon("download")}下载填写清单</button>
    ${canImport ? '<button class="secondary" data-import-optics>补入本机同 DPI 已测项目</button>' : ""}</div>
    ${correctionPanel(corrected)}
    <section class="feedback-section"><h2>玩家验证</h2>
    <p class="note">同一支镜完成至少 3 轮后，可在游戏里对比常用值和本工具推荐值，生成一份自愿分享的反馈。</p>
    <div class="scope-actions"><button class="secondary" data-player-feedback ${opticKeys.some(k=>results[k] && Model.opticEvidence(results[k]).votes.length>=3)?"":"disabled"}>填写训练场反馈</button>
    <button class="quiet" data-feedback-summary>汇总收到的反馈文件</button></div></section>
    ${count ? `<details class="expand"><summary>分组测试记录</summary><div class="expand-inner">${opticKeys.filter(k=>results[k]).map(k => {
      const o = results[k];
      return `<h4 class="group-label">${Model.optics[k].name}　·　选中 ${o.value}</h4><p class="field-note">${dateLabel(o.time)} · ${modeName(o.input)} · 垂直 ${(o.vertical ?? 1).toFixed(2)}× · ${o.anchor ? "已输入游戏内行程" : "参考视野估算"}${o.poor ? " · 建议复测" : ""}</p>
      <p class="field-note">${Model.opticEvidence(o).label} · 最近各轮选中 ${Model.opticEvidence(o).votes.join(" / ")}。下方为最近一轮得分。</p><div class="band-grid">${o.scores.map(b=>`<div class="band ${b.slider === o.value ? "best" : ""}"><b>滑块 ${b.slider}</b><p>命中 ${percent(b.accuracy)} · 在靶 ${percent(b.tracking)}</p><p>综合 ${b.score.toFixed(1)} 分</p></div>`).join("")}</div>`;
    }).join("")}</div></details>` : ""}
    <details class="expand"><summary>开镜测试怎么算</summary><div class="expand-inner"><p class="note">每支镜分别模拟镜内视野，并改变鼠标转动增益。三档使用相同的目标和跟踪路径，顺序随机。首击命中率占 45%，命中速度占 20%，跟踪在靶时间占 35%。从个人报告进入时沿用其反应基线，直接进入时用点选总耗时比较。相差 4 分以内优先取接近起始手感的一档。</p>
    <p class="note">默认按 16:9 社区视野和对数滑块估算，红点组使用 70° 参考。可变倍镜默认取最大倍率。在同一武器、倍率和 DPI 下录入该镜实际转向角与行程，可以校正鼠标增益。</p>${sourceLinks("pubg")}</div></details></section>`;
}
function configureOptic(key) {
  const spec = Model.optics[key], previous = opticResults()[key];
  const seed = previous?.seed ?? currentField(key) ?? Model.clamp(Math.round(50 * Math.log10(914.4 / (opticDpi * 36 * 0.005))), 1, 100);
  const vertical = corrections().vertical?.after ?? previous?.vertical ?? currentField("vertical") ?? 1;
  openDialog("单测 · " + spec.name, `<form id="optic-config" data-key="${key}">
    <p>本组对应游戏内的「${spec.field}」。围绕起始值试用三档，每档点选 6 个目标，再跟踪 7 秒。</p>
    <p class="field-note">每轮算一个样本。沿用同一起点、垂直倍率、标定和输入模式可累计最近 5 轮；改动条件会从新一组样本开始。</p>
    <div class="recoil-inputs"><label class="scope-label">本组起始滑块值<input name="seed" type="number" min="1" max="100" step="1" value="${seed}" required></label>
    <label class="scope-label">当前游戏垂直倍率<input name="vertical" type="number" min="0.5" max="2" step="0.01" value="${vertical.toFixed(2)}" required></label></div>
    <details class="expand"><summary>用此瞄具的游戏内行程标定（选填）</summary><div class="expand-inner"><p class="note">把上面的起始值改为游戏里这支镜的当前值。保持开镜和固定变焦，按罗盘水平转过已知角度，填入鼠标行程。</p>
    <div class="inline-form"><label>转向角度<select name="degrees">${[15,30,45,90,180,360].map(n=>`<option value="${n}" ${n===(previous?.anchor?.degrees ?? 30)?"selected":""}>${n}°</option>`).join("")}</select></label>
    <label>鼠标行程（cm）<input type="number" name="travel" min="0.1" max="500" step="any" value="${previous?.anchor?.travel ?? ""}" placeholder="实测厘米数"></label></div></div></details>
    <div class="dialog-actions"><button type="button" class="secondary" data-cancel-scope>返回清单</button><button class="primary">开始测这一组</button></div></form>`);
}
function finishOptic(run, spec) {
  const s = Model.summarize(run);
  if (s.poor) {
    lastOptic = null; showPage("optics");
    openDialog("本轮需要重测", "<p>三档的点选命中率都低于 34%，或三档的跟踪在靶率都低于 12%。这轮未计入有效样本，已保存的结果仍可查看。</p>");
    return;
  }
  const next = { value:run.bands[s.best.index].slider, seed:spec.seed, time:Date.now(), input:run.input, rtBase:s.rt,
    anchor:spec.anchor, vertical:spec.vertical, tied:s.tied, poor:s.poor, scores:s.rows.map(row=>({
      slider:run.bands[row.index].slider, accuracy:row.accuracy, tracking:row.tracking, score:Model.round(row.score,2)
    })) };
  const result = Model.addOpticRound(opticResults()[spec.key],next);
  const slot = shelfKey(spec.key);
  opticMemory.set(slot,result);
  if (storageOK) {
    try { localStorage.setItem(slot,JSON.stringify(result)); } catch { storageUnavailable(); }
  }
  if (opticParent) attachResults({[spec.key]:result});
  lastOptic = spec.key; showPage("optics");
}
function exportOptics() {
  const results = opticResults();
  const corrected=corrections();
  const lines = ["PUBG · 第三人称开镜专项测试",opticDpi + " DPI","设置 → 控制 → 鼠标灵敏度","所有倍镜通用灵敏度　关闭",""];
  if (opticPersonal) lines.push("个人实战基准　常规 56 · 垂直 1.50× · 肩射 52 · 全部瞄具 50", "当前常规 "+currentField("general")+" · 垂直 "+currentField("vertical").toFixed(2)+"× · 肩射 "+currentField("aim"), "");
  for (const key of opticKeys) {
    const o = results[key], spec = Model.optics[key];
    const c=corrected[key];
    lines.push(spec.name + " → " + spec.field + "　" + (c ? currentField(key)+"（训练场记录，分镜测试"+(o?" "+o.value:"未完成")+"）" : o ? currentField(key) + "　（" + dateLabel(o.time) + "，" + modeName(o.input) + (o.anchor ? "，游戏内行程标定" : "，参考视野估算") + (o.poor ? "，建议复测" : "") + "）" : opticPersonal ? Model.personalPubg[key]+"（个人基准，未单测）" : "未测"));
    if (o) lines.push("　"+Model.opticEvidence(o).label+" · 各轮 "+Model.opticEvidence(o).votes.join(" / "));
  }
  for (const [key,c] of Object.entries(corrected)) lines.push(correctionName(key)+"　"+correctionValue(key,c.before)+" → "+correctionValue(key,c.after)+"　"+correctionNote(c));
  const url = URL.createObjectURL(new Blob(["\ufeff",lines.join("\r\n")],{type:"text/plain;charset=utf-8"}));
  const a = document.createElement("a"); a.href=url; a.download="PUBG-TPP-开镜填写清单-"+opticDpi+"DPI.txt";
  document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),2000);
}
document.addEventListener("click", e=>{
  const b=e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-open-optics")) openOptics();
  if (b.hasAttribute("data-open-recoil")) { openOptics(); if(page==="optics") recoilForm(); }
  if (b.hasAttribute("data-calibrate-recoil")) recoilForm();
  if (b.dataset.undoCorrection) {
    const key=b.dataset.undoCorrection, prev=corrections()[key];
    if(prev) { saveCorrection(key,{...prev,after:prev.before,verdict:"restored",time:Date.now()}); renderOptics(); }
  }
  if (b.dataset.testOptic && Object.hasOwn(Model.optics,b.dataset.testOptic)) configureOptic(b.dataset.testOptic);
  if (b.hasAttribute("data-cancel-scope")) closeDialog();
  if (b.hasAttribute("data-export-optics")) exportOptics();
  if (b.hasAttribute("data-back-optics")) {
    if (opticParent) { reportGame="pubg"; renderReport(); setPage("report"); }
    else showPage("setup");
  }
  if (b.hasAttribute("data-import-optics") && opticParent) {
    const existing=opticResults();
    const missing=Object.fromEntries(Object.entries(shelfResults()).filter(([k])=>!existing[k]));
    attachResults(missing);
    const already=corrections();
    for (const [key,c] of Object.entries(corrections(true))) if (!already[key]) saveCorrection(key,c);
    renderOptics(); toast("已补入同 DPI 的开镜与训练场记录");
  }
});
document.addEventListener("submit", e=>{
  if (e.target.id==="recoil-form") {
    e.preventDefault(); const f=e.target, lens=f.elements.lens.value;
    const key=f.elements.range.value==="global"?"vertical":lens;
    const observations=[...f.querySelectorAll('[name="observation"]')].map(el=>el.value);
    const c=Model.recoilTrial(key,lens,f.elements.current.valueAsNumber,observations);
    if(!Model.validCorrection(c,key)) return;
    saveCorrection(key,c); closeDialog(); renderOptics();
    byId("optics").querySelector(".recoil-panel").scrollIntoView({block:"center"});
    toast(correctionName(key)+"　"+correctionValue(key,c.after)); return;
  }
  if (e.target.id !== "optic-config") return;
  e.preventDefault();
  const f=e.target, seed=f.elements.seed.valueAsNumber;
  const anchor=f.elements.travel.value ? {travel:f.elements.travel.valueAsNumber, degrees:Number(f.elements.degrees.value)} : null;
  const spec={key:f.dataset.key,seed,anchor,vertical:f.elements.vertical.valueAsNumber,personal:opticPersonal};
  const rt=opticParent ? freshestReport().rt : [];
  closeDialog(); setPage("lab");
  lab.start(opticDpi,"pubg",Model.opticDistance(opticDpi,spec,seed),"tpp",spec,rt);
});
