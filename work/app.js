"use strict";

const byId = id => document.getElementById(id);
const STORE_PREFIX = "vectorlab.report.v1.";
const reports = new Map();
let page = "setup", libraryGame = "pubg", reportGame = "pubg", selectedReport = null;
let setupView = "tpp", libraryView = "tpp";
let personalSelected = false;
function usesPersonalSetup() {
  return personalSelected && setupGame() === "pubg" && setupView === "tpp" && byId("dpi").valueAsNumber === 800;
}
let storageOK = true, toastTimer = 0;

function icon(name) {
  return `<svg class="icon" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}
function initIcons() {
  document.querySelectorAll("i[data-icon]").forEach(node => { node.outerHTML = icon(node.dataset.icon); });
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function toast(message) {
  const el = byId("toast");
  clearTimeout(toastTimer);
  el.textContent = message; el.hidden = false;
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}
function storageUnavailable() {
  storageOK = false;
  byId("storage-note").innerHTML = icon("lock") + "本次记录仅在当前页面，可下载保存";
}
function refreshHistory() {
  if (!storageOK) return;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(STORE_PREFIX)) continue;
      try {
        const r = JSON.parse(localStorage.getItem(key));
        if (Model.isReport(r) && key === STORE_PREFIX + r.id) reports.set(r.id, r);
      } catch { /* An unreadable entry does not prevent opening other reports. */ }
    }
  } catch { storageUnavailable(); }
}
function save(r) {
  reports.set(r.id, r);
  if (storageOK) {
    try { localStorage.setItem(STORE_PREFIX + r.id, JSON.stringify(r)); }
    catch { storageUnavailable(); toast("浏览器未保存记录，可下载完整报告。"); }
  }
}
function freshestReport() {
  const current = reports.get(selectedReport);
  if (!storageOK || !current) return current;
  try {
    const latest = JSON.parse(localStorage.getItem(STORE_PREFIX + selectedReport));
    if (Model.isReport(latest) && latest.id === selectedReport) return latest;
  } catch { /* Continue with the in-memory report. */ }
  return current;
}
const dateLabel = time => new Intl.DateTimeFormat("zh-CN", { year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hour12:false }).format(time);
const percent = value => Math.round(value * 100) + "%";
const modeName = mode => ({ raw:"原始鼠标输入", ruler:"窗口输入 · 已用尺标定", estimate:"窗口输入 · 距离估算" })[mode];
function testedGame(r) {
  if (r.game !== "pubg") return Model.games[r.game].name;
  return "PUBG · " + (r.testPubgView ? Model.views[r.testPubgView].name : "旧版 90° 测试");
}
function sourceLinks(group) {
  return '<div class="source-links">' + Model.sources[group].map(([name, url]) =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`).join("") + "</div>";
}
function openDialog(title, content) {
  byId("modal-title").textContent = title;
  byId("modal-body").innerHTML = content;
  const modal = byId("modal");
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function closeDialog() { if (byId("modal").open) byId("modal").close(); }
function showGuide(section) {
  if (lab.active) {
    if (lab.isTimed()) lab.pause("正在查看使用指南。");
    else if (lab.phase === "capture") { lab.captureTicket++; lab.phase = "intro"; lab.unlock(); lab.card("鼠标捕捉已暂停", "关闭指南后可继续本轮。", [["继续测试", () => lab.capture()]], "mouse"); }
  }
  if (section === "dpi") {
    openDialog("在哪里查看鼠标 DPI", `<p>DPI 有时标为 CPI，表示鼠标每移动一英寸报告多少个计数。请填写你玩游戏时正在使用的那一档。</p>
      <ol><li>打开鼠标品牌的驱动软件，如 Logitech G HUB、Razer Synapse，或查看鼠标板载配置。</li>
      <li>在“灵敏度”或“性能”中找到当前启用的 DPI 档位。如果游戏会自动切换配置，查看对应游戏的档位。</li>
      <li>回到校准台输入该数值，测试与游戏内复核时保持同一档。</li></ol>
      <p class="note">Windows 的指针速度是另一个设置。浏览器无法自动读取鼠标硬件的 DPI。</p>`);
    return;
  }
  const method = `<h3>怎样得到基础灵敏度</h3>
    <p>先录下 5 次有效反应，取中位数。反应耗时包括显示、输入与浏览器延迟。提前点击、短于 80 ms 或超过 2 秒的样本会重测。</p>
    <p>三档依次取起始转身距离的 0.8、1、1.25 倍，然后打乱出场顺序。每档试点 1 次，再对同样的 6 个目标各点一次。跟踪按相反档序进行，每档先预热 1 秒，再记录 7 秒。</p>
    <p>综合分中，首击命中率占 45%，有效点选速度占 20%，跟踪在靶时间占 35%。速度使用命中点选用时中位数减去反应中位数，最低取 100 ms，再相对本次最快档折算，并按命中率加权。与第一名相差 4 分以内时，取最接近起始手感的档位。</p>
    <p>首次测试的中心档为 PUBG 36、堡垒之夜 30、CS2 42 cm/360°。这些是工具选定的搜索起点，可用已有实测距离替换。分数只用于比较本次三档。</p>
    <h3>物理距离与浏览器输入</h3>
    <p>cm/360° 表示游戏内水平转一整圈需要移动鼠标的厘米数。数值越大，转向越慢。PUBG 第三人称测试采用约 80° 的水平视野参考，第一人称与其他测试使用 90°。原始输入按 DPI 换算。窗口模式可用尺标定位移，系统加速和移动速度仍可能影响结果。</p>
    <h3>游戏换算与倍镜起点</h3>
    <p>令 D = 360 × 2.54 ÷（DPI × cm/360°）。CS2 基础值为 D ÷ 0.022，堡垒之夜第三人称 X 轴百分数约为 D ÷ 0.005555。PUBG 常规值约为 50 × log₁₀(D ÷ k)。在 16:9 参考画面下，TPP 的社区估算 k 约为 0.004444，FPP 90° 为 0.005。可用相同视角、画幅和 DPI 的训练场实测覆盖估算。</p>
    <p>第三人称报告有两支调节杆，分别对应未开镜转身与越肩瞄准。输入某一状态的游戏滑块和实测转身距离，可独立校正该状态。TPP 的视角修正只用于外部视角，进入瞄具后的起点另算。两套视角方案分别保存，在游戏内按常用视角填写一套。</p>
    <p>工具比较每档 3 个小目标的归一化落点误差。小目标表现明显更好时，用两档转身距离之比生成 0.8 至 1.15 的精细瞄准修正。PUBG 各镜在常规滑块附近逐级应用该修正，镜内视野缩放由游戏处理。堡垒之夜瞄准与瞄准镜分别从 50% 和 45% 起步，CS2 开镜从 1.00× 起步。建造、编辑与垂直倍率先取中性值。</p>
    <p>倍镜值是游戏内复核的起点。到训练场装上常用瞄具，固定 DPI 与视角，重复点选同一组目标。总是越过就下调一档，经常够不到就上调一档，分别保存。</p>`;
  const sources = `<h3>可查阅的资料</h3><p>菜单项目和社区换算模型的出处如下。评分权重、三档中心与倍镜起点属于本工具的设计选择。</p>
    ${Object.entries({ research:"测试方法背景", pubg:"PUBG 绝地求生", fortnite:"堡垒之夜", cs2:"Counter-Strike 2" }).map(([key, name]) =>
    `<details class="expand" open><summary>${name}</summary><div class="expand-inner">${sourceLinks(key)}</div></details>`).join("")}`;
  openDialog("校准方法与资料", section === "sources" ? sources + '<details class="expand"><summary>计算方法</summary><div class="expand-inner">' + method + "</div></details>" :
    method + '<details class="expand"><summary>资料来源</summary><div class="expand-inner">' + sources + "</div></details>");
}
function setPage(next, scroll = true) {
  page = next;
  document.querySelectorAll(".page").forEach(section => { section.hidden = section.id !== next; });
  const active = ["lab", "report", "optics"].includes(next) ? "setup" : next;
  document.querySelectorAll(".nav-tab").forEach(btn => {
    const on = btn.dataset.nav === active; btn.classList.toggle("active", on);
    if (on) btn.setAttribute("aria-current", "page"); else btn.removeAttribute("aria-current");
  });
  if (scroll) window.scrollTo(0, 0);
}
function showPage(next) {
  if (next === "optics") renderOptics();
  if (next === "library") renderLibrary();
  if (next === "history") { refreshHistory(); renderHistory(); }
  setPage(next);
}
function navigate(next) {
  if (!lab.active) { showPage(next); return; }
  if (lab.isTimed()) lab.pause("你打开了离开测试的选项。");
  if (lab.phase === "capture") {
    lab.captureTicket++; lab.phase = "intro"; lab.unlock();
    lab.card("鼠标捕捉已暂停", "继续后会重新请求捕捉。", [["继续测试", () => lab.capture()]], "mouse");
  }
  openDialog("结束这次校准？", '<p>现在结束会丢弃本轮未完成的测试数据。你也可以关闭此窗口，继续本轮。</p><div class="dialog-actions"><button class="secondary" id="stay-lab">留在测试</button><button class="primary" id="leave-lab">结束本轮</button></div>');
  byId("stay-lab").onclick = closeDialog;
  byId("leave-lab").onclick = () => { closeDialog(); lab.stop(); showPage(next); };
}
function setupGame() { return document.querySelector('input[name="primary-game"]:checked').value; }
function selectSetupView(view) {
  setupView = view; libraryView = view;
  for (const b of document.querySelectorAll("[data-setup-view]")) b.setAttribute("aria-pressed", String(b.dataset.setupView === view));
  updateBaseHint();
}
function updateBaseHint() {
  const g = Model.games[setupGame()];
  const isPubg = setupGame() === "pubg";
  byId("setup-view").hidden = !isPubg;
  byId("scope-entry").hidden = !isPubg || setupView !== "tpp";
  byId("recoil-entry").hidden = byId("scope-entry").hidden;
  byId("personal-entry").hidden = byId("scope-entry").hidden;
  byId("personal-toggle").setAttribute("aria-pressed", String(usesPersonalSetup()));
  byId("personal-toggle").textContent = usesPersonalSetup() ? "已选个人实战参数 · 点击取消" : "使用我的 800 DPI 实战参数";
  const center = usesPersonalSetup() ? Model.round(Model.pubgDistance(800,Model.personalPubg.general,"tpp"),1) : g.base;
  const context = isPubg ? Model.views[setupView].name + " 未开镜时" : "";
  byId("base-hint").textContent = "在训练场量取" + context + "水平转一圈的距离。留空会从 " + center + " cm/360° 的中心档开始。";
}
function updateDpi() {
  const value = byId("dpi").valueAsNumber;
  if (value !== 800) personalSelected = false;
  updateBaseHint();
  document.querySelectorAll("[data-dpi]").forEach(btn => {
    const on = Number(btn.dataset.dpi) === value;
    btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", String(on));
  });
  byId("dpi-error").hidden = true; byId("dpi").removeAttribute("aria-invalid");
}
function showError(id, text) {
  const field = byId(id), error = byId(id + "-error");
  error.textContent = text; error.hidden = false; field.setAttribute("aria-invalid", "true"); field.focus();
}
function startCalibration(e) {
  e.preventDefault();
  const dpi = byId("dpi").valueAsNumber;
  if (!Number.isInteger(dpi) || dpi < 50 || dpi > 100000) {
    showError("dpi", "请填写鼠标当前的 DPI（50–100000 的整数），或点选一个常用值。"); return;
  }
  const game = setupGame();
  const baseField = byId("base");
  const defaultBase = usesPersonalSetup() ? Model.pubgDistance(dpi,Model.personalPubg.general,"tpp") : Model.games[game].base;
  const base = baseField.value === "" && !baseField.validity.badInput ? defaultBase : baseField.valueAsNumber;
  if (!Number.isFinite(base) || base < 8 || base > 120) {
    byId("base-details").open = true;
    showError("base", "请填写 8–120 厘米之间的距离，或清空以使用主游戏的默认起点。"); return;
  }
  setPage("lab"); lab.start(dpi, game, Model.round(base, 1), setupView, null, [], usesPersonalSetup());
}
function gameTabs(game, scope) {
  return `<div class="game-tabs" role="group" aria-label="选择游戏">${Object.entries(Model.games).map(([key, g]) =>
    `<button data-game-tab="${key}" data-tab-scope="${scope}" aria-pressed="${game === key}">${icon(g.icon)}${g.short}</button>`).join("")}</div>`;
}
function noteBox(text, warn = false) {
  return `<div class="note-strip${warn ? " warn" : ""}">${icon("help")}<span>${escapeHtml(text)}</span></div>`;
}
function coverageIntro(game, r, view = Model.pubgView(r)) {
  if (game === "pubg") {
    const v = Model.views[view], a = Model.pubgProfile(r, view).anchor;
    const origin = a ? `常规转身已按实测滑块 ${a.slider}、整圈行程 ${a.cm} cm 换算。` :
      `常规转身按 16:9、${v.short} ${v.fov}° 社区模型估算。`;
    return origin + " 游戏共用常规和瞄准菜单，按常用视角填入一套。关闭「所有倍镜通用灵敏度」可逐镜填写。";
  }
  if (game === "fortnite") return "基础值按大逃杀第三人称视角换算。改装镜片以该赛季或岛屿提供的装备为准，零建造可略过建造和编辑。若模式提供变焦缩放（Zoom Scaling），复核时保持该选项一致。";
  return "基础值使用默认转向系数。所有有镜武器共用一个开镜倍率，同一武器的不同变焦段也沿用它。";
}
function attachmentSetting(game, rows, name, key, result) {
  const row = rows.find(r => r.key === key);
  if (row) return row.name + (result ? "　" + row.display : "");
  if (name.includes("内置镜")) return "按当前内置瞄具在训练场复核";
  if (!result) return "沿用当前视角或瞄具设置";
  const val = key => rows.find(r => r.key === key).display;
  if (game === "pubg") return `常规 ${val("general")} · 肩射 ${val("aim")} · 机瞄 ${val("ads")} · 倍镜见对应档`;
  if (game === "fortnite") return `X / Y ${val("x")} / ${val("y")} · 瞄准 ${val("ads")} · 镜内 ${val("scope")}`;
  return "常规 " + val("general");
}
function attachPanel(game, rows, result) {
  const aliases = Model.attachments[game].map(([name, key, note]) => {
    const setting = attachmentSetting(game, rows, name, key, result);
    return `<div class="attachment"><strong>${name}</strong><b>${setting}</b><p>${note}</p></div>`;
  }).join("");
  return `<details class="expand" data-fold="attachments" open><summary>${icon("layers")}配件与共用设置</summary><div class="expand-inner">
    <input type="search" class="attachment-filter" aria-label="查找本游戏的配件" placeholder="查找瞄具、倍率或配件名称">
    <div class="attach-list">${aliases}</div><p class="attachment-note" data-no-match hidden>没有匹配的配件。可改用倍率或配件类别查找。</p></div></details>`;
}
function filterAttachments(input) {
  const normalize = s => s.toLowerCase().replace(/\s+/gu, "").replace(/(\d+(?:\.\d+)?)[×x]/gu, "$1倍");
  const query = normalize(input.value);
  let count = 0;
  const area = input.closest(".expand-inner");
  for (const row of area.querySelectorAll(".attachment")) {
    row.hidden = !normalize(row.textContent).includes(query);
    if (!row.hidden) count++;
  }
  area.querySelector("[data-no-match]").hidden = count !== 0;
}
function anchorPanel(report, view) {
  const profile = Model.pubgProfile(report, view);
  const form = (key, name, id) => {
    const a = profile[key];
    return `<form class="anchor-form" id="${id}" data-anchor-key="${key}">
      <strong>${name}</strong><div class="inline-form">
      <label>实测时的滑块值<input required name="slider" type="number" step="1" min="1" max="100" placeholder="1–100" value="${a?.slider ?? ""}"></label>
      <label>水平转向<select name="degrees"><option value="360">整圈 360°</option><option value="180">半圈 180°</option></select></label>
      <label>鼠标行程（cm）<input required name="cm" type="number" step="any" min="1" max="500" placeholder="例如 36.2" value="${a?.cm ?? ""}"></label>
      <button class="secondary">应用校正</button>${a ? `<button type="button" class="quiet" data-clear-anchor="${key}">清除此项实测</button>` : ""}</div></form>`;
  };
  return `<details class="expand" data-fold="anchor"><summary>${icon("ruler")}用训练场实测校正 ${Model.views[view].name}</summary>
    <div class="expand-inner"><p class="note">保持 ${report.dpi} DPI 和平常的画幅，在对应视角下平移鼠标，用罗盘确认水平转过半圈或整圈。记录游戏当时的滑块值与实际行程。</p>
    ${form("anchor","未开镜 · 常规转身","anchor-form")}
    ${view === "tpp" ? form("aimAnchor","保持越肩瞄准 · 肩射转身","aim-anchor-form") : ""}
    <p class="field-note">系统会将半圈换算为整圈，分别标定所选状态。已保存的微调量会叠加在新起点上。</p></div></details>`;
}
function pubgViewSwitch(view) {
  return `<div class="setup-view report-view"><span>视角方案</span><div class="view-switch" role="group" aria-label="PUBG 视角方案">
    ${Object.entries(Model.views).map(([key, v]) => `<button data-profile-view="${key}" aria-pressed="${key === view}">${v.name}</button>`).join("")}</div></div>`;
}
function tppTravel(report, key, value) {
  const p = Model.pubgProfile(report, "tpp");
  const a = key === "general" ? p.anchor : p.aimAnchor;
  if (key === "aim" && !a) return "可通过肩射实测换算行程";
  const cm = Model.pubgDistance(report.dpi, value, "tpp", a);
  return (a ? "按实测换算" : "模型估算") + "　≈ " + Model.round(cm, 1) + " cm/360°";
}
function tppTuner(report, rows) {
  const controls = [["general", "未开镜转身", "常规灵敏度"], ["aim", "越肩瞄准", "瞄准灵敏度"]].map(([key, label, setting]) => {
    const row = rows.find(item => item.key === key);
    return `<div class="tpp-control"><div class="field-head"><label for="tpp-${key}">${label} <small>${setting}</small></label>
      <output for="tpp-${key}" class="mono" data-fader-value>${row.value}</output></div>
      <input type="range" id="tpp-${key}" data-tpp-range="${key}" min="1" max="100" step="1" value="${row.value}" aria-label="TPP ${label}灵敏度">
      <p class="field-note" data-fader-travel>${tppTravel(report, key, row.value)}</p></div>`;
  }).join("");
  return `<section class="tpp-tuner"><div class="tuner-head">${icon("slider")}<h4>第三人称手感调节</h4></div>
    <div class="tpp-controls">${controls}</div><p class="field-note">向左调慢，向右调快。松开即保存，并同步到下方的游戏填写值。</p></section>`;
}
function menuPanel(game, report) {
  const view = report ? Model.pubgView(report) : libraryView;
  const rows = Model.menuRows(game, report, view), g = Model.games[game], result = Boolean(report);
  const groups = [...new Set(rows.map(row => row.group))];
  const tables = groups.map(group => `<h4 class="group-label">${group}</h4><table class="menu-table ${result ? "report-table" : ""}">
    <thead><tr><th scope="col">游戏内设置</th><th scope="col">适用范围</th>${result ? '<th class="value-col" scope="col">填写值</th><th class="adjust-col" scope="col">微调</th>' : ""}</tr></thead><tbody>
    ${rows.filter(row => row.group === group).map(row => {
      const basis = row.adjusted ? "已手动微调" : row.limited ? "已到菜单边界" : row.basis;
      const controls = row.literal ? '<span class="note">—</span>' : `<div class="row-buttons">
        <button class="adjust" data-adjust="${row.key}" data-direction="-1" aria-label="调低${row.name}" title="经常越过目标，调低" ${row.value <= row.min ? "disabled" : ""}>−</button>
        <button class="adjust" data-adjust="${row.key}" data-direction="1" aria-label="调高${row.name}" title="经常够不到目标，调高" ${row.value >= row.max ? "disabled" : ""}>＋</button></div>`;
      return `<tr><td>${row.name}<small>${row.en}</small></td><td class="meaning">${row.use}</td>${result ? `<td class="val">${row.display}<small>${basis}</small></td><td>${controls}</td>` : ""}</tr>`;
    }).join("")}</tbody></table>`).join("");
  const boundary = result && rows.some(x => x.limited) ? noteBox("部分理论值超出可填范围，表中已取最近的菜单边界。该游戏内的实际转身距离可能偏离目标。", true) : "";
  const tweaked = result && rows.some(x => x.adjusted);
  return `<div class="menu-heading"><span class="panel-icon lime">${icon(g.icon)}</span><div><h3>${g.name}</h3><p>${g.path}</p></div></div>
    ${game === "pubg" ? pubgViewSwitch(view) : ""}<p class="note">${coverageIntro(game, report, view)}</p>${boundary}
    ${game === "pubg" && result && view === "tpp" ? tppTuner(report, rows) + '<button type="button" class="secondary scope-entry" data-open-optics>' + icon("aim") + '开镜专项测试 · 已测 ' + Object.keys(Model.pubgProfile(report,"tpp").optics || {}).length + ' / 7 组</button>' : ""}
    ${game === "pubg" && result && view === "tpp" ? '<button type="button" class="quiet recoil-entry" data-open-recoil>用 PUBG 训练场表现校正压枪手感 ' + icon("right") + '</button>' : ""}
    ${game === "pubg" && result ? anchorPanel(report, view) : ""}
    ${result ? '<p class="field-note">在游戏内反复越过目标就按 −，总是够不到就按 ＋。PUBG 普通滑块每次调 1 格，其他数值每次约调 5%。</p>' : ""}
    ${tables}${tweaked ? '<button class="quiet" data-reset-tweaks>撤销当前方案的手动微调</button>' : ""}
    ${attachPanel(game, rows, result)}
    <details class="expand" data-fold="sources"><summary>${icon("book")}资料来源</summary><div class="expand-inner">${sourceLinks(game)}</div></details>`;
}
function renderLibrary() {
  byId("library").innerHTML = `<div class="page-head"><div><div class="kicker">PC 键鼠</div><h1>游戏参数库</h1><p>按游戏查看菜单项目、各类瞄具和共用同一数值的配件。</p></div>
    <button class="secondary" data-nav="setup">${icon("arrowback")}返回校准</button></div>
    <section class="panel content-panel">${gameTabs(libraryGame, "library")}${menuPanel(libraryGame, null)}</section>`;
}
function renderHistory() {
  const all = [...reports.values()].sort((a, b) => b.time - a.time);
  byId("history").innerHTML = `<div class="page-head"><div><div class="kicker">本机记录</div><h1>校准记录</h1><p>查看历次测试与游戏内微调后的配置。</p></div>
    <button class="secondary" data-nav="setup">${icon("aim")}进行校准</button></div>` + (all.length ? all.map(r => {
      const stats = Model.summarize(r);
      return `<article class="history-item"><div class="history-line"><div><strong>${testedGame(r)}</strong><small>${dateLabel(r.time)} · ${modeName(r.input)}</small></div>
        <button class="secondary" data-open-report="${escapeHtml(r.id)}">查看报告 ${icon("smallright")}</button></div>
        <div class="history-values"><span>${r.dpi} DPI</span><span>${stats.best.cm} cm/360°</span><span>${stats.rt} ms</span></div></article>`;
    }).join("") : `<div class="panel empty-state"><span class="big-icon">${icon("history")}</span><h2>还没有校准记录</h2><p>完成一次测试，就可以在这里重新打开报告和配件设置。</p><button class="primary" data-nav="setup">前往校准台 ${icon("right")}</button></div>`);
}
function resultSummary(r, s) {
  if (s.poor) return "本次命中或跟踪样本偏弱，仅供试填。建议以同一条件再测一次，确认结果可重复。";
  if (s.tied) return "有多档得分在最高分的 4 分以内，建议先试其中最接近起始手感的一档。";
  if (s.best.index !== 1) return "本次表现最好的是测试范围边缘的一档。可以此距离为中心复测，比较相邻手感。";
  return "中间档在本次三档对照中的综合分最高，可用它开始游戏内复核。";
}
function renderReport() {
  const r = reports.get(selectedReport);
  const s = Model.summarize(r), best = s.best;
  const kpi = (name, val, unit, note) => `<div class="stat-card"><span>${name}</span><b>${val}<small>${unit}</small></b><span>${note}</span></div>`;
  byId("report").innerHTML = `<div class="page-head"><div><div class="kicker">${r.dpi} DPI　/　${testedGame(r)}</div><h1>你的校准报告</h1><p>${dateLabel(r.time)} · ${modeName(r.input)}</p></div>
    <div class="result-actions"><button class="secondary" data-retest>${icon("history")}以此手感复测</button><button class="primary" data-download>${icon("download")}下载完整报告</button></div></div>
    <div class="metrics">${kpi("建议转身距离", (r.input === "estimate" ? "≈" : "") + best.cm, "cm/360°", "三档对照的基础手感")}
    ${kpi("视觉反应", s.rt, "ms", "5 次有效反应的中位数")}${kpi("首击命中率", Math.round(best.accuracy * 100), "%", "所选档 · 6 个目标")}
    ${kpi("跟踪在靶率", Math.round(best.tracking * 100), "%", "所选档 · 7 秒跟踪")}</div>
    ${noteBox(resultSummary(r, s), s.poor)}${r.input === "estimate" ? noteBox("本次窗口位移未用尺标定，厘米数与游戏值均为估算。可用鼠标捕捉或尺量模式复测。", true) : ""}
    <details class="report-bands"><summary>查看三档表现与反应样本 ${icon("down")}</summary><div class="band-grid">
    ${s.rows.map(row => `<div class="band ${row.index === best.index ? "best" : ""}"><b>${row.cm} cm</b> ${row.index === best.index ? "<small>所选档</small>" : ""}
      <p>点选 ${percent(row.accuracy)} · 跟踪 ${percent(row.tracking)}</p><p>综合 ${row.score.toFixed(1)} / 100</p></div>`).join("")}</div>
    <p class="note">反应样本　${r.rt.join(" / ")} ms　·　提前 ${r.early} 次　·　超时 ${r.late} 次</p>
    <p class="field-note">综合分取首击命中率 45%、有效点选速度 20%、跟踪在靶率 35%。</p></details>
    <section class="panel content-panel"><div class="section-head"><h2>游戏灵敏度清单</h2><button class="quiet" data-copy>${icon("copy")}复制当前游戏</button></div>
    <div id="report-tabs">${gameTabs(reportGame, "report")}</div><div id="settings-area">${menuPanel(reportGame, r)}</div></section>`;
}
function refreshSettings(action, focusSelector) {
  const container = byId("settings-area");
  const folds = [...container.querySelectorAll("details[open][data-fold]")].map(e => e.dataset.fold);
  const filter = container.querySelector(".attachment-filter").value;
  const r = freshestReport();
  if (reportGame === "pubg") r.pubgView = Model.pubgView(reports.get(selectedReport));
  action(r); save(r);
  container.innerHTML = menuPanel(reportGame, r);
  const input = container.querySelector(".attachment-filter");
  input.value = filter; filterAttachments(input);
  for (const el of container.querySelectorAll("details[data-fold]")) el.open = folds.includes(el.dataset.fold);
  if (focusSelector) container.querySelector(focusSelector)?.focus({ preventScroll: true });
}
function openReport(id) {
  const r = reports.get(id);
  if (!r) return;
  selectedReport = id; reportGame = r.game;
  renderReport(); setPage("report");
}
function textForReport(r, games, bothViews = false) {
  const s = Model.summarize(r), b = s.best;
  const lines = ["VectorLab · 个人灵敏度报告", dateLabel(r.time) + "  |  " + r.dpi + " DPI  |  " + modeName(r.input),
    "测试 " + testedGame(r) + "，起始中心 " + r.base + " cm/360°，建议 " + b.cm + " cm/360°" + (r.input === "estimate" ? "（窗口估算，未经尺量）" : ""),
    "反应中位数 " + s.rt + " ms，样本 " + r.rt.join(" / ") + " ms，提前 " + r.early + " 次，超时 " + r.late + " 次",
    "所选档首击命中率 " + percent(b.accuracy) + "，跟踪在靶率 " + percent(b.tracking), resultSummary(r, s), "",
    "三档对照（首击命中率／跟踪在靶率／综合分）"];
  for (const v of s.rows) lines.push(v.cm + " cm/360°　" + percent(v.accuracy) + "　" + percent(v.tracking) + "　" + v.score.toFixed(1));
  for (const game of games) {
    const g = Model.games[game], active = Model.pubgView(r);
    const alternatives = game === "pubg" && bothViews ? [active, active === "tpp" ? "fpp" : "tpp"] : [active];
    for (const view of alternatives) {
      const rows = Model.menuRows(game, r, view);
      const suffix = game === "pubg" ? " · " + Model.views[view].name + (bothViews && view === active ? "（当前方案）" : "") : "";
      lines.push("", "【" + g.name + suffix + "】", g.path, coverageIntro(game, r, view));
      if (game === "pubg" && view === "tpp") {
        const anchor = Model.pubgProfile(r, view).aimAnchor;
        if (anchor) lines.push("越肩瞄准实测　滑块 " + anchor.slider + "，整圈行程 " + anchor.cm + " cm");
      }
      for (const row of rows) {
        lines.push(row.name + "（" + row.en + "）　" + row.display + "　" + (row.adjusted ? "已微调" : row.basis)
          + (row.limited ? " · 原建议超出菜单边界" : "") + "　" + row.use);
      }
      lines.push("", "配件与共用设置");
      for (const [name, key, note] of Model.attachments[game]) {
        lines.push(name + "　" + attachmentSetting(game, rows, name, key, true) + "　" + note);
      }
    }
    lines.push("", "资料来源", ...Model.sources[game].map(([label, url]) => label + "　" + url));
  }
  lines.push("", "倍镜、瞄准及模式倍率为试填起点。在游戏内用同一 DPI、视角与瞄具复核。");
  return lines.join("\r\n");
}
async function copyCurrent() {
  const value = textForReport(reports.get(selectedReport), [reportGame]);
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard");
    await navigator.clipboard.writeText(value);
    toast("已复制" + Model.games[reportGame].short + "配置"); return;
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = value; tmp.style.cssText = "position:fixed;top:0;left:-9999px";
    document.body.append(tmp); tmp.select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch { /* Provide a selectable fallback. */ }
    tmp.remove();
    if (copied) { toast("已复制当前游戏配置"); return; }
    openDialog("复制当前游戏配置", '<p>选中下方内容后，按 Ctrl+C（Mac 使用 ⌘C）。</p><textarea id="copy-area" aria-label="游戏配置文本" readonly style="width:100%;height:210px;margin-top:10px"></textarea>');
    byId("copy-area").value = value; byId("copy-area").select();
  }
}
function downloadReport() {
  const r = reports.get(selectedReport);
  const blob = new Blob(["\ufeff", textForReport(r, Object.keys(Model.games), true)], { type:"text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url; anchor.download = "VectorLab-灵敏度报告-" + r.dpi + "DPI-" + r.time + ".txt";
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function retest() {
  const r = reports.get(selectedReport);
  document.querySelector('input[name="primary-game"][value="' + reportGame + '"]').checked = true;
  byId("dpi").value = r.dpi;
  personalSelected = !!Model.pubgProfile(r,"tpp").personal;
  byId("base").value = Model.clamp(Model.summarize(r).best.cm, 8, 120);
  byId("base-details").open = true;
  updateDpi(); selectSetupView(Model.pubgView(r)); showPage("setup"); toast("已带入当前方案、DPI 与转身距离");
}
const lab = new TrainingLab((r, optic) => {
  if (optic) { finishOptic(r, optic); return; }
  save(r); openReport(r.id);
}, toast);
document.addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.nav) { navigate(btn.dataset.nav); return; }
  if (btn.dataset.guide) { showGuide(btn.dataset.guide); return; }
  if (btn.dataset.dpi) { byId("dpi").value = btn.dataset.dpi; updateDpi(); return; }
  if (btn.dataset.setupView) { selectSetupView(btn.dataset.setupView); return; }
  if (btn.dataset.profileView) {
    const view = btn.dataset.profileView;
    if (!Object.hasOwn(Model.views, view)) return;
    const selector = '[data-profile-view="' + view + '"]';
    if (page === "library") {
      libraryView = view; renderLibrary(); byId("library").querySelector(selector)?.focus({preventScroll:true});
    } else refreshSettings(r => { r.pubgView = view; }, selector);
    return;
  }
  if (btn.dataset.gameTab) {
    const game = btn.dataset.gameTab;
    if (!Object.hasOwn(Model.games, game)) return;
    if (btn.dataset.tabScope === "library") { libraryGame = game; renderLibrary(); byId("library").querySelector('[data-game-tab="' + game + '"]').focus({ preventScroll:true }); }
    else {
      reportGame = game; byId("report-tabs").innerHTML = gameTabs(game, "report");
      byId("settings-area").innerHTML = menuPanel(game, reports.get(selectedReport));
      byId("report-tabs").querySelector('[data-game-tab="' + game + '"]').focus({ preventScroll:true });
    }
    return;
  }
  if (btn.dataset.openReport) { openReport(btn.dataset.openReport); return; }
  if (btn.hasAttribute("data-retest")) { retest(); return; }
  if (btn.hasAttribute("data-download")) { downloadReport(); return; }
  if (btn.hasAttribute("data-copy")) { copyCurrent(); return; }
  if (btn.dataset.adjust) {
    const { adjust, direction } = btn.dataset;
    refreshSettings(r => {
      const row = Model.menuRows(reportGame, r).find(item => item.key === adjust);
      const change = Model.nextAdjustment(row, Number(direction));
      if (reportGame === "pubg") {
        const p = Model.editPubgProfile(r); p.tweaks ??= {}; p.tweaks[adjust] = change;
      } else {
        r.tweaks ??= {}; r.tweaks[reportGame] ??= {}; r.tweaks[reportGame][adjust] = change;
      }
    }, '[data-adjust="' + adjust + '"][data-direction="' + direction + '"]');
    return;
  }
  if (btn.hasAttribute("data-reset-tweaks")) {
    refreshSettings(r => {
      if (reportGame === "pubg") Model.editPubgProfile(r).tweaks = {};
      else if (r.tweaks) delete r.tweaks[reportGame];
    });
    toast("已恢复当前方案的校准起点"); return;
  }
  if (btn.dataset.clearAnchor) {
    const key = btn.dataset.clearAnchor;
    refreshSettings(r => { delete Model.editPubgProfile(r)[key]; });
    toast("已清除此项实测"); return;
  }
});
document.addEventListener("submit", e => {
  const key = e.target.dataset.anchorKey;
  if (key !== "anchor" && key !== "aimAnchor") return;
  e.preventDefault();
  const slider = e.target.elements.slider.valueAsNumber;
  const cm = e.target.elements.cm.valueAsNumber * 360 / Number(e.target.elements.degrees.value);
  if (!Number.isInteger(slider) || slider < 1 || slider > 100 || !Number.isFinite(cm) || cm < 1 || cm > 500) {
    toast("换算后的整圈行程需在 1–500 厘米之间。"); return;
  }
  refreshSettings(r => { Model.editPubgProfile(r)[key] = { slider, cm:Model.round(cm, 3) }; });
  toast(key === "aimAnchor" ? "已按越肩实测更新肩射起点" : "已按实测距离更新本视角常规起点");
});
byId("setup-form").addEventListener("submit", startCalibration);
document.addEventListener("input", e => {
  if (e.target.matches(".attachment-filter")) filterAttachments(e.target);
  const key = e.target.dataset.tppRange;
  if (!key) return;
  const control = e.target.closest(".tpp-control");
  const value = e.target.valueAsNumber;
  control.querySelector("[data-fader-value]").textContent = value;
  control.querySelector("[data-fader-travel]").textContent = tppTravel(reports.get(selectedReport), key, value);
});
document.addEventListener("change", e => {
  const key = e.target.dataset.tppRange;
  if (!key) return;
  const value = e.target.valueAsNumber;
  refreshSettings(r => {
    const base = Model.menuRows("pubg", r, "tpp").find(row => row.key === key).base;
    const p = Model.editPubgProfile(r, "tpp"); p.tweaks ??= {}; p.tweaks[key] = value - base;
  }, '[data-tpp-range="' + key + '"]');
});
byId("dpi").addEventListener("input", updateDpi);
byId("personal-toggle").addEventListener("click", () => {
  personalSelected = !usesPersonalSetup();
  if (personalSelected) byId("dpi").value = 800;
  updateDpi();
});
byId("base").addEventListener("input", () => { byId("base-error").hidden = true; byId("base").removeAttribute("aria-invalid"); });
byId("exit-lab").addEventListener("click", () => navigate(lab.optic ? "optics" : "setup"));
byId("modal-close").addEventListener("click", closeDialog);
byId("modal").addEventListener("click", e => {
  if (e.target !== byId("modal")) return;
  const r = byId("modal").getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
});
byId("setup-games").innerHTML = Object.entries(Model.games).map(([key, g]) =>
  `<label class="game-choice"><input type="radio" name="primary-game" value="${key}" ${key === "pubg" ? "checked" : ""}><span class="tile">${icon(g.icon)}<b>${g.short}</b></span></label>`).join("");
byId("setup-games").addEventListener("change", () => { libraryGame = setupGame(); updateBaseHint(); });
window.addEventListener("storage", e => { if (e.key?.startsWith(STORE_PREFIX) && page === "history") { refreshHistory(); renderHistory(); } });
initIcons(); updateBaseHint(); updateDpi(); refreshHistory(); setPage("setup", false);
