"use strict";

class TrainingLab {
  constructor(onComplete, notify) {
    this.onComplete = onComplete;
    this.notify = notify;
    this.field = document.getElementById("field");
    this.arena = document.getElementById("arena");
    this.overlay = document.getElementById("arena-overlay");
    this.ctx = this.field.getContext("2d");
    this.active = false;
    this.frame = 0;
    this.captureTicket = 0;
    this.field.addEventListener("pointerdown", e => this.press(e));
    this.field.addEventListener("pointerup", e => this.rulerEnd(e));
    this.field.addEventListener("pointercancel", () => { if (this.phase === "ruler-drag") this.rulerPrompt(); });
    this.field.addEventListener("contextmenu", e => e.preventDefault());
    document.addEventListener("mousemove", e => this.move(e));
    this.arena.addEventListener("pointerleave", () => {
      if (this.active && this.transport === "window" && this.isMotion()) this.pause("鼠标离开了测试区，当前目标将重新开始。");
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === this.field && (!this.active || this.transport !== "raw" && this.phase !== "capture")) {
        document.exitPointerLock();
      } else if (this.active && this.transport === "raw" && !document.pointerLockElement && this.isMotion()) {
        this.pause("鼠标捕捉已释放。");
      }
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.pause("页面已切到后台。"); });
    window.addEventListener("blur", () => this.pause("测试窗口失去焦点。"));
    window.addEventListener("resize", () => { if (this.active && this.isTimed()) this.pause("窗口大小已改变。"); });
    document.addEventListener("keydown", e => {
      if (this.active && e.key === "Escape" && !document.getElementById("modal").open && this.isTimed()) this.pause("本轮已暂停。");
    });
    document.getElementById("pause-lab").addEventListener("click", () => this.pause("本轮已暂停。"));
    this.tick = this.tick.bind(this);
  }
  start(dpi, game, base, view = "tpp", optic = null, rt = [], personal = false) {
    this.stop();
    this.optic = optic;
    const fov = optic ? Model.optics[optic.key].fov : 80;
    this.taskScale = optic ? Math.tan(fov * Math.PI / 360) / Math.tan(80 * Math.PI / 360) : 1;
    this.active = true;
    const now = Date.now();
    this.run = { schema: 1, id: String(now) + "-" + Math.random().toString(36).slice(2, 8),
      time: now, dpi, game, base, pubgView:view, testPubgView:game === "pubg" ? view : null,
      rt: optic ? [...rt] : [], early: 0, late: 0, bands: [], input: null, tweaks: {} };
    if (personal) this.run.pubgProfiles = {tpp:{personal:true}};
    this.resetBands();
    this.order = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
    }
    this.stage = 0;
    this.block = 0;
    this.transport = null;
    this.warmed = false;
    this.motion = 0;
    this.mousePos = null;
    this.resize();
    this.stageHeading();
    if (optic) this.motionIntro(); else this.reactionIntro();
    this.frame = requestAnimationFrame(this.tick);
  }
  resetBands() {
    this.run.bands = this.optic ? Model.opticCandidates(this.run.dpi, this.optic) : Model.candidates(this.run.base);
  }
  stop() {
    this.active = false;
    this.captureTicket++;
    cancelAnimationFrame(this.frame);
    this.phase = "stopped";
    this.unlock();
    this.arena.classList.remove("testing", "reacting");
  }
  unlock() { if (document.pointerLockElement === this.field) document.exitPointerLock(); }
  isMotion() {
    return ["shot-prep", "shot", "shot-feedback", "track-prep", "track"].includes(this.phase);
  }
  isTimed() {
    return this.isMotion() || ["react-wait", "react-on", "react-feedback", "ruler-start", "ruler-drag"].includes(this.phase);
  }
  resize() {
    const rect = this.field.getBoundingClientRect();
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    this.field.width = Math.round(this.w * scale);
    this.field.height = Math.round(this.h * scale);
    this.ctx.setTransform(this.field.width / this.w, 0, 0, this.field.height / this.h, 0, 0);
    const fov = this.optic ? Model.optics[this.optic.key].fov : this.run.testPubgView ? Model.views[this.run.testPubgView].fov : 90;
    this.focal = this.w / (2 * Math.tan(fov * Math.PI / 360));
  }
  stageHeading() {
    const titles = ["视觉反应", "点选定位", "移动跟踪"];
    document.getElementById("lab-title").textContent = (this.optic ? Model.optics[this.optic.key].name + " · " : "") + titles[this.stage];
    const view = this.run.testPubgView ? " · " + Model.views[this.run.testPubgView].name : "";
    document.getElementById("lab-kicker").textContent = Model.games[this.run.game].short + view + "  /  " + this.run.dpi + " DPI";
    document.getElementById("lab-steps").innerHTML = titles.map((name, i) => this.optic && i === 0 ? "" :
      '<span class="' + (i === this.stage ? "active" : i < this.stage ? "done" : "") + '">' + ("0" + (i + 1)) + '　' + name + '</span>').join("");
  }
  hud(status, counter, hint) {
    document.getElementById("lab-status").textContent = status;
    document.getElementById("lab-counter").textContent = counter;
    document.getElementById("lab-hint").textContent = hint;
    document.getElementById("pause-lab").disabled = !this.isTimed();
  }
  card(title, body, actions, iconName = "aim") {
    this.overlay.replaceChildren();
    this.overlay.hidden = false;
    this.arena.classList.remove("testing", "reacting");
    const badge = document.createElement("div");
    badge.className = "big-icon";
    badge.innerHTML = icon(iconName);
    const h = document.createElement("h2");
    h.textContent = title;
    const p = document.createElement("p");
    p.textContent = body;
    const controls = document.createElement("div");
    controls.className = "overlay-controls";
    for (const [label, action] of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = controls.children.length ? "secondary" : "primary";
      button.textContent = label;
      button.addEventListener("click", action);
      controls.append(button);
    }
    this.overlay.append(badge, h, p, controls);
    document.getElementById("pause-lab").disabled = true;
  }
  showField() {
    this.overlay.hidden = true;
    this.resize();
    this.arena.classList.toggle("reacting", this.stage === 0);
    this.arena.classList.toggle("testing", this.stage > 0 && !this.phase.startsWith("ruler"));
  }
  reactionIntro() {
    this.phase = "intro";
    this.hud("准备测试", "0 / 5", "保持平时的握鼠姿势，用鼠标左键完成测试。");
    this.card("看到圆环亮起时点击", "把鼠标停在测试区内。等灰色圆环变成亮绿色，立即按下左键，点击区域内任意位置都有效。",
      [["开始反应测试", () => this.waitReaction()]], "pulse");
  }
  waitReaction() {
    this.phase = "react-wait";
    this.showField();
    this.until = performance.now() + 950 + Math.random() * 1850;
    this.hud("等待圆环变亮", (this.run.rt.length + 1) + " / 5", "随机等待中。抢点会重做当前轮。");
  }
  feedback(phase, text, color, duration, next) {
    this.phase = phase;
    this.feedbackText = text;
    this.feedbackColor = color;
    this.until = performance.now() + duration;
    this.afterFeedback = next;
    this.hud(text, this.stage === 0 ? this.run.rt.length + " / 5" : this.bandCounter(), "稍候，下一项将自动出现。");
  }
  finishReaction(ms) {
    const rt = Math.round(ms);
    let text, color;
    if (rt < 80) {
      this.run.early++;
      text = "提前点击 · 本次重测"; color = "#edbd80";
    } else if (rt > 2000) {
      this.run.late++;
      text = "等待超时 · 本次重测"; color = "#edbd80";
    } else {
      this.run.rt.push(rt);
      text = rt + " ms"; color = "#c5f464";
    }
    this.feedback("react-feedback", text, color, 650, () => {
      if (this.run.rt.length < 5) this.waitReaction();
      else this.motionIntro();
    });
  }
  motionIntro() {
    this.stage = 1;
    this.phase = "intro";
    this.stageHeading();
    this.hud(this.optic ? Model.optics[this.optic.key].field + " · 独立选档" : "反应中位数 " + Model.median(this.run.rt) + " ms", "3 档对照", "Esc 可暂停。测试期间请保持 DPI 不变。");
    this.card("移动鼠标，让准星对准圆点", "每档先练习 1 次，再点选 6 个目标。第一下点击就计分。三档顺序随机，点选后再比较移动跟踪。",
      [["捕捉鼠标并开始", () => this.capture()], ["使用窗口模式", () => this.windowOptions()]], "aim");
  }
  async capture() {
    const ticket = ++this.captureTicket;
    this.phase = "capture";
    this.card("正在捕捉鼠标", "若浏览器询问，请允许隐藏和锁定指针。Esc 可随时释放。",
      [["改用窗口模式", () => this.changeToWindow()]], "mouse");
    try {
      const result = this.field.requestPointerLock?.({ unadjustedMovement: true });
      if (!result || typeof result.then !== "function") throw new Error("raw-unconfirmed");
      await result;
      if (!this.active || this.captureTicket !== ticket) {
        if (this.phase !== "capture" && !this.isMotion()) this.unlock();
        return;
      }
      if (document.pointerLockElement !== this.field) throw new Error("no-lock");
      this.run.input = "raw";
      this.unitsPerCm = this.run.dpi / 2.54;
      this.transport = "raw";
      this.resumeMotion();
    } catch {
      if (!this.active || this.captureTicket !== ticket) return;
      this.phase = "capture-failed";
      this.unlock();
      this.card("浏览器未启用原始鼠标输入", "窗口模式也能完成校准。有尺子时可先测一小段移动距离，让浏览器位移对应实际厘米。",
        [["使用窗口模式", () => this.changeToWindow()], ["再次捕捉", () => this.capture()]], "mouse");
    }
  }
  changeToWindow() {
    this.captureTicket++;
    this.unlock();
    if (this.run.input === "raw" && (this.run.bands.some(b => b.shots.length) || this.stage === 2)) {
      this.phase = "input-change";
      this.card("切换输入方式", "为让三档使用同样的输入比例，将保留反应成绩，重新进行点选与跟踪。",
        [["重测控鼠并继续", () => {
          this.resetBands();
          this.stage = 1; this.block = 0; this.warmed = false; this.motion = 0;
          this.stageHeading(); this.windowOptions();
        }], ["返回鼠标捕捉", () => this.capture()]], "mouse");
    } else this.windowOptions();
  }
  windowOptions() {
    this.phase = "window-options";
    this.transport = "window";
    this.hud("窗口输入", "距离标定", "用实际测量消除系统指针速度与显示缩放造成的比例差异。");
    this.card("标定鼠标移动距离", "把尺子放在鼠标旁，用平时的速度水平移动。空间较小时可选 0.5 厘米。跳过后，报告中的距离将标记为估算。",
      [["测 1 厘米", () => this.rulerPrompt(1)], ["测 0.5 厘米", () => this.rulerPrompt(0.5)], ["跳过，用估算值", () => {
        this.run.input = "estimate"; this.unitsPerCm = this.run.dpi / 2.54; this.windowReady();
      }]], "ruler");
  }
  rulerPrompt(distance = this.rulerLength || 1) {
    this.rulerLength = distance;
    this.phase = "ruler-start";
    this.showField();
    this.hud("按住左键并向右移动 " + distance + " 厘米", "距离标定", "从测试区左侧开始，按住、水平移动、松开。");
    this.arena.classList.remove("testing");
  }
  rulerEnd(e) {
    if (!this.active || this.phase !== "ruler-drag" || e.pointerId !== this.rulerPointer) return;
    const dx = e.clientX - this.rulerX, dy = Math.abs(e.clientY - this.rulerY);
    if (this.field.hasPointerCapture(e.pointerId)) this.field.releasePointerCapture(e.pointerId);
    if (dx < 8 || dy > dx * 0.3 || e.clientX >= window.innerWidth - 2) {
      this.phase = "ruler-retry";
      this.card("请重新测量", "请沿尺子向右水平移动，预留足够屏幕空间，在碰到窗口边缘前松手。",
        [["重新测量", () => this.rulerPrompt()], ["选择其他方式", () => this.windowOptions()]], "ruler");
      return;
    }
    this.unitsPerCm = dx / this.rulerLength;
    this.run.input = "ruler";
    this.run.pixelsPerCm = Model.round(this.unitsPerCm, 2);
    this.windowReady();
  }
  windowReady() {
    this.phase = "window-ready";
    const info = this.run.input === "ruler" ? "已记录 " + this.run.pixelsPerCm + " 个浏览器像素／厘米。" : "当前按 DPI 估算位移，系统指针速度可能改变实际转身距离。";
    this.card("从区域中央开始", info + " 让鼠标留在测试区内；接近边缘可按 Esc 暂停，再从中央继续。",
      [["开始点选", () => this.resumeMotion()], ["重新标定", () => this.windowOptions()]], "aim");
  }
  currentBand() {
    return this.run.bands[this.order[this.stage === 2 ? 2 - this.block : this.block]];
  }
  bandCounter() {
    const band = this.currentBand();
    return this.stage === 1 ? "第 " + (this.block + 1) + " / 3 档 · " + band.shots.length + " / 6" : "第 " + (this.block + 1) + " / 3 轮";
  }
  resumeMotion() {
    this.mousePos = null;
    this.showField();
    if (this.stage === 1) {
      if (this.currentBand().shots.length >= Model.targets.length) { this.endShotBlock(); return; }
      this.prepareShot();
    } else this.prepareTrack();
  }
  prepareShot() {
    this.phase = "shot-prep";
    this.showField();
    this.until = performance.now() + (this.warmed ? 420 : 1100);
    this.hud(this.warmed ? "准备下一个目标" : "本档练习 · 暂不计分", this.bandCounter(), "移动视角，将中央准星对准圆点，点击一次。");
  }
  openShot(now) {
    this.phase = "shot";
    this.aimX = 0; this.aimY = 0;
    const t = this.warmed ? Model.targets[this.currentBand().shots.length] : { x: 9, y: -4, r: 3 };
    this.target = { x:t.x*this.taskScale, y:t.y*this.taskScale, r:t.r*this.taskScale };
    this.onset = now;
    this.hud(this.warmed ? "对准圆点并点击" : "练习 · 对准圆点并点击", this.bandCounter(), "首击计分。亮点在画面外时，沿边缘标记的方向移动。");
  }
  finishShot(clicked, now) {
    const error = Math.hypot(this.target.x - this.aimX, this.target.y - this.aimY) / this.target.r;
    const hit = clicked && error <= 1;
    const wasPractice = !this.warmed;
    if (wasPractice) this.warmed = hit;
    else this.currentBand().shots.push({ hit, clicked, error: Model.round(error, 3), ms: Math.min(3500, Math.round(now - this.onset)) });
    const text = wasPractice ? (hit ? "练习完成" : "再试一次 · 移动准星到圆心") : (hit ? "命中" : clicked ? "偏离目标" : "超时");
    this.feedback("shot-feedback", text, hit ? "#c5f464" : "#edbd80", 430, () => {
      if (this.currentBand().shots.length === Model.targets.length) this.endShotBlock();
      else this.prepareShot();
    });
  }
  endShotBlock() {
    const band = this.currentBand();
    if (band.shots.filter(s => s.clicked).length < 3 || this.motion < 16 * this.taskScale) {
      this.phase = "retry-block"; this.unlock();
      this.card("本档可用点选不足", "至少需要实际移动准星并主动点击 3 个目标，才能比较本档表现。已完成的其他档位会保留。",
        [["重试这一档", () => {
          band.shots = []; this.motion = 0; this.warmed = false;
          this.transport === "raw" ? this.capture() : this.resumeMotion();
        }]]);
      return;
    }
    this.block++; this.warmed = false; this.motion = 0;
    if (this.block < 3) { this.prepareShot(); return; }
    this.stage = 2; this.block = 0; this.stageHeading(); this.prepareTrack();
  }
  prepareTrack() {
    this.phase = "track-prep";
    this.showField();
    this.until = performance.now() + (this.block === 0 ? 2300 : 1250);
    this.hud("跟随移动圆点，无需点击", this.bandCounter(), "每轮预热 1 秒，随后记录 7 秒内对准圆点的时间。");
  }
  openTrack(now) {
    this.phase = "track";
    this.aimX = 0; this.aimY = 0; this.motion = 0;
    this.onset = now; this.lastSample = now;
    this.trackOn = 0; this.trackTotal = 0; this.trackSecond = -1;
    this.target = { x: 0, y: 0, r: 2.8 * this.taskScale };
  }
  sampleTrack(now) {
    const t = (now - this.onset) / 1000;
    this.target.x = this.taskScale * (13 * Math.sin(1.24 * t) + 3.2 * Math.sin(2.15 * t));
    this.target.y = this.taskScale * (5.5 * Math.sin(1.57 * t) - 2 * Math.sin(0.73 * t));
    const dt = Math.max(0, Math.min(now, this.onset + 8000) - Math.max(this.lastSample, this.onset + 1000));
    this.trackTotal += dt;
    if (Math.hypot(this.aimX - this.target.x, this.aimY - this.target.y) <= this.target.r) this.trackOn += dt;
    this.lastSample = now;
    const second = Math.ceil(8 - t);
    if (second !== this.trackSecond) {
      this.trackSecond = second;
      this.hud(t < 1 ? "跟踪预热" : "保持准星覆盖圆点", this.bandCounter() + " · " + Math.max(0, Math.min(second, 7)) + " s", "无需点击。保持移动，让准星留在圆内。");
    }
    if (t < 8) return;
    if (this.motion < 12 * this.taskScale) {
      this.phase = "retry-block"; this.unlock();
      this.card("未记录到足够的跟踪移动", "请用鼠标跟随亮点，完成这一轮 7 秒跟踪。前面的有效数据已保留。",
        [["重试这一轮", () => this.transport === "raw" ? this.capture() : this.resumeMotion()]], "track");
      return;
    }
    this.currentBand().track = { total: Math.round(this.trackTotal), on: Math.round(this.trackOn) };
    this.block++;
    if (this.block < 3) { this.prepareTrack(); return; }
    const noSignal = this.run.bands.every(b => !b.shots.some(s => s.hit) && b.track.on <= b.track.total * 0.05);
    if (noSignal) {
      this.phase = "no-signal"; this.unlock();
      this.hud("本次样本不足以选档", "", "反应成绩已保留，重新点选与跟踪后再生成报告。");
      this.card("这次还分辨不出合适的档位", "三档都没有命中计分目标，跟踪在靶时间也都很短。可保留反应成绩，重新比较三档。",
        [["重新比较三档", () => {
          this.resetBands();
          this.stage = 1; this.block = 0; this.warmed = false; this.motion = 0; this.stageHeading();
          if (this.transport === "raw") this.capture(); else this.resumeMotion();
        }]], "chart");
      return;
    }
    this.run.time = Date.now();
    const report = this.run;
    this.stop();
    this.onComplete(report, this.optic);
  }
  press(e) {
    if (!this.active || e.button !== 0) return;
    if (e.pointerType && e.pointerType !== "mouse") { this.notify("请使用电脑鼠标完成校准。"); return; }
    e.preventDefault();
    const now = performance.now();
    switch (this.phase) {
      case "react-wait": this.finishReaction(0); break;
      case "react-on": this.finishReaction(now - this.onset); break;
      case "shot": this.finishShot(true, now); break;
      case "ruler-start":
        this.rulerX = e.clientX; this.rulerY = e.clientY; this.rulerPointer = e.pointerId;
        this.field.setPointerCapture(e.pointerId); this.phase = "ruler-drag"; break;
    }
  }
  move(e) {
    if (!this.active || !this.isMotion()) return;
    let dx = 0, dy = 0;
    if (this.transport === "raw") {
      if (document.pointerLockElement !== this.field) return;
      dx = e.movementX; dy = e.movementY;
    } else {
      if (this.mousePos) { dx = e.clientX - this.mousePos.x; dy = e.clientY - this.mousePos.y; }
      this.mousePos = { x: e.clientX, y: e.clientY };
    }
    if (this.phase !== "shot" && this.phase !== "track") return;
    const gain = 360 / (this.unitsPerCm * this.currentBand().cm);
    this.aimX = Model.clamp(this.aimX + dx * gain, -50 * this.taskScale, 50 * this.taskScale);
    const vertical = this.optic?.vertical ?? (this.run.pubgProfiles?.tpp?.personal ? Model.personalPubg.vertical : 1);
    this.aimY = Model.clamp(this.aimY + dy * gain * vertical, -32 * this.taskScale, 32 * this.taskScale);
    this.motion += Math.hypot(dx, dy) * gain;
  }
  pause(reason) {
    if (!this.active || !this.isTimed()) return;
    // Finish an already recorded last target before resuming a block.
    const fromRuler = this.phase.startsWith("ruler");
    this.phase = "paused";
    this.unlock();
    this.hud("已暂停", "", reason);
    this.card("测试已暂停", reason + " 已完成的数据已保留。", [["继续测试", () => {
      if (fromRuler) this.rulerPrompt();
      else if (this.stage === 0) this.run.rt.length === 5 ? this.motionIntro() : this.waitReaction();
      else if (this.transport === "raw") this.capture();
      else this.resumeMotion();
    }]], "pause");
  }
  tick(now) {
    if (!this.active) return;
    if (this.isTimed() && this.prevFrame && now - this.prevFrame > 450) this.pause("画面显示中断。");
    this.prevFrame = now;
    if (this.phase === "react-wait" && now >= this.until) {
      this.phase = "react-on"; this.onset = performance.now();
      this.hud("现在点击", (this.run.rt.length + 1) + " / 5", "看到亮绿色后，立即按下鼠标左键。");
    } else if (this.phase === "react-on" && now - this.onset > 2000) this.finishReaction(2001);
    else if (["react-feedback", "shot-feedback"].includes(this.phase) && now >= this.until) this.afterFeedback();
    else if (this.phase === "shot-prep" && now >= this.until) this.openShot(now);
    else if (this.phase === "shot" && now - this.onset > (this.warmed ? 3500 : 6000)) this.finishShot(false, now);
    else if (this.phase === "track-prep" && now >= this.until) this.openTrack(now);
    else if (this.phase === "track") this.sampleTrack(now);
    if (!this.active) return;
    this.paint();
    this.frame = requestAnimationFrame(this.tick);
  }
  paint() {
    const c = this.ctx, w = this.w, h = this.h, cx = w / 2, cy = h / 2;
    c.fillStyle = "#111617"; c.fillRect(0, 0, w, h);
    const panX = this.isMotion() && this.aimX ? -this.aimX * 4 / this.taskScale : 0;
    const panY = this.isMotion() && this.aimY ? -this.aimY * 4 / this.taskScale : 0;
    c.strokeStyle = "#1c2426"; c.lineWidth = 1; c.beginPath();
    for (let x = (cx + panX) % 38; x < w; x += 38) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = (cy + panY) % 38; y < h; y += 38) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();
    if (!this.overlay.hidden) return;
    if (this.optic && this.isMotion()) {
      const o = Model.optics[this.optic.key];
      c.fillStyle = "#a4b59c"; c.textAlign = "left";
      c.font = '12px "Segoe UI","Microsoft YaHei",sans-serif';
      c.fillText(o.name + "　·　参考镜内视野 " + Model.round(o.fov,1) + "°", 16, 24);
    }
    const ring = (x, y, r, color, width = 2) => {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.strokeStyle = color; c.lineWidth = width; c.stroke();
    };
    const label = (text, y, color, size = 16) => {
      c.font = "600 " + size + 'px "Segoe UI","Microsoft YaHei",sans-serif'; c.fillStyle = color; c.textAlign = "center"; c.fillText(text, cx, y);
    };
    if (this.phase === "react-wait" || this.phase === "react-on") {
      const ready = this.phase === "react-on";
      c.fillStyle = ready ? "#c5f464" : "#202628"; c.beginPath(); c.arc(cx, cy - 11, 38, 0, 2 * Math.PI); c.fill();
      ring(cx, cy - 11, 47, ready ? "#93bd53" : "#4a5253");
      if (ready) ring(cx, cy - 11, 6, "#26351b", 2);
      label(ready ? "点击" : "等待变绿", cy + 68, ready ? "#c5f464" : "#a8b1af");
    } else if (this.phase.endsWith("feedback")) {
      label(this.feedbackText, cy + 10, this.feedbackColor, this.phase === "react-feedback" ? 32 : 23);
    } else if (this.phase === "shot-prep" || this.phase === "track-prep") {
      label(this.phase === "track-prep" ? "跟随亮点 · 无需点击" : this.warmed ? "准备" : "先试点 1 次", cy, "#dce6d6", 23);
    } else if (this.phase.startsWith("ruler")) {
      label(this.phase === "ruler-drag" ? "移足 " + this.rulerLength + " 厘米后松开" : "从左侧按住鼠标，向右移动 →", cy, "#c5f464", 19);
    } else if (this.phase === "shot" || this.phase === "track") {
      const rad = Math.PI / 180;
      const dx = this.target.x - this.aimX, dy = this.target.y - this.aimY;
      const radius = this.focal * Math.tan(this.target.r * rad);
      const rawX = cx + this.focal * Math.tan(dx * rad), rawY = cy + this.focal * Math.tan(dy * rad);
      const x = Model.clamp(rawX, radius + 4, w - radius - 4), y = Model.clamp(rawY, radius + 4, h - radius - 4);
      const outside = rawX !== x || rawY !== y;
      c.fillStyle = outside ? "#c69759" : "#b9e95c"; c.beginPath(); c.arc(x, y, radius, 0, 2 * Math.PI); c.fill();
      ring(x, y, radius + 4, outside ? "#7f6746" : "#647a41", 1);
      if (this.phase === "track" && Math.hypot(dx, dy) <= this.target.r) ring(x, y, radius + 7, "#c5f464");
      c.strokeStyle = "#f5faf6"; c.lineWidth = 2; c.beginPath();
      c.moveTo(cx - 10, cy); c.lineTo(cx - 4, cy); c.moveTo(cx + 4, cy); c.lineTo(cx + 10, cy);
      c.moveTo(cx, cy - 10); c.lineTo(cx, cy - 4); c.moveTo(cx, cy + 4); c.lineTo(cx, cy + 10); c.stroke();
      c.fillStyle = "#132018"; c.fillRect(cx - 1.5, cy - 1.5, 3, 3); c.fillStyle = "#fff"; c.fillRect(cx - 0.7, cy - 0.7, 1.4, 1.4);
    }
  }
}
