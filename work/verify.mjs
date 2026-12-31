import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const work = fileURLToPath(new URL(".", import.meta.url));
const mode = process.argv[2] || "snapshot";
const dir = join(work, "qa-" + mode + "-" + Date.now());
await mkdir(dir, { recursive: true });
const appPath = resolve(work, "../outputs/灵敏度校准台.html");
const browserPath = process.env.BROWSER_PATH || [
  join(process.env["ProgramFiles(x86)"] || "C:/Program Files (x86)", "Microsoft/Edge/Application/msedge.exe"),
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/microsoft-edge", "/usr/bin/chromium", "/usr/bin/google-chrome"
].find(existsSync);
if (!browserPath) throw new Error("Set BROWSER_PATH to a Chromium or Edge executable.");
const browser = spawn(browserPath, [
  "--headless=new", "--disable-gpu", "--disable-extensions", "--disable-background-networking",
  "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-component-update",
  "--remote-debugging-port=0", "--user-data-dir=" + dir, "--window-size=1360,900", "about:blank"
], { windowsHide:true, stdio:["ignore","ignore","pipe"] });
let stderr = "";
browser.stderr.on("data", b => { stderr = (stderr + b).slice(-3000); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let seq = 0, ws, pending = new Map(), errors = [], requests = [];
async function waitFor(check, label, timeout = 12000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { last = await check(); if (last) return last; } catch (e) { last = e; }
    await sleep(30);
  }
  throw new Error("Timed out: " + label + " / " + last);
}
function call(method, params = {}) {
  if (ws?.readyState !== WebSocket.OPEN) throw Error("Browser connection closed at " + method);
  return new Promise((ok, fail) => {
    const id = ++seq;
    pending.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await call("Runtime.evaluate", { expression, returnByValue:true, awaitPromise:true, userGesture:true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const waitJs = (expr, label, timeout) => waitFor(() => evaluate(expr), label, timeout);
async function click(selector) {
  const pt = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el||!el.getClientRects().length) throw Error("Missing control: " + ${JSON.stringify(selector)});el.scrollIntoView({block:"nearest"});const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  await mouse("mouseMoved", ...pt); await mouse("mousePressed", ...pt); await mouse("mouseReleased", ...pt);
  return pt;
}
async function mouse(type,x,y,held=false) {
  const options = { type, x, y };
  if(type !== "mouseMoved") { options.button="left"; options.clickCount=1; }
  options.buttons = type==="mousePressed" || held ? 1 : 0;
  await call("Input.dispatchMouseEvent",options);
}
async function capture(filename) {
  const {data} = await call("Page.captureScreenshot",{format:"png"});
  await writeFile(join(work,filename),Buffer.from(data,"base64"));
}
const phase = () => evaluate("lab.phase");
async function gateButton(text) {
  await evaluate(`(()=>{const b=[...document.querySelectorAll("#arena-overlay button")].find(b=>b.textContent.includes(${JSON.stringify(text)})); if(!b)throw Error("missing gate"); b.id="qa-gate"})()`);
  return click("#qa-gate");
}

try {
  const port = await waitFor(async () => {
    return (await readFile(join(dir,"DevToolsActivePort"),"utf8")).split("\n")[0].trim();
  }, "Edge ready", 16000);
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  console.log("Isolated browser ready",mode);
  const tab = tabs.find(t => t.type === "page");
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,fail) => { ws.onopen=ok; ws.onerror=fail; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p=pending.get(m.id); pending.delete(m.id); m.error ? p.fail(Error(m.error.message)) : p.ok(m.result); }
    if (m.method==="Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method==="Network.requestWillBeSent") requests.push(m.params.request.url);
  };
  ws.onclose = e => { for (const p of pending.values()) p.fail(Error("Browser disconnected " + e.code + " " + e.reason)); pending.clear(); };
  await Promise.all([call("Page.enable"),call("Runtime.enable"),call("Network.enable")]);
  if (mode === "flow") {
    await call("Page.addScriptToEvaluateOnNewDocument", {source:`(() => {
      const now = performance.now.bind(performance);
      const raf = window.requestAnimationFrame.bind(window);
      Object.defineProperty(performance, "now", {value: () => now() * 2.5});
      window.requestAnimationFrame = fn => raf(ts => fn(ts * 2.5));
    })()`});
  }
  await call("Emulation.setDeviceMetricsOverride",{width:1360,height:900,deviceScaleFactor:1,mobile:false});
  await call("Page.navigate",{url:pathToFileURL(appPath).href});
  await waitJs('document.readyState==="complete" && typeof lab!=="undefined" && !!document.querySelector(".hero")', "app loaded");
  assert.equal(await evaluate("document.documentElement.lang"), "zh-CN");
  if(mode==="optics") {
    const {verifyOptics} = await import("./verify-optics.mjs");
    await verifyOptics({evaluate,click,gateButton,capture,call,waitJs,dir,waitFor});
  } else if(mode==="snapshot") {
    await capture("setup-desktop.png");
    assert.equal(await evaluate('document.querySelector("[data-setup-view=tpp]").getAttribute("aria-pressed")'),"true");
    await click('[data-setup-view="fpp"]');
    await click('label.game-choice:has(input[value="fortnite"]) .tile');
    assert.equal(await evaluate('document.getElementById("setup-view").hidden'),true);
    await click('label.game-choice:has(input[value="pubg"]) .tile');
    assert.equal(await evaluate('document.querySelector("[data-setup-view=fpp]").getAttribute("aria-pressed")'),"true");
    await click('[data-setup-view="tpp"]');
    await click(".start"); assert.equal(await evaluate('document.getElementById("dpi-error").hidden'), false);
    await click('[data-dpi="800"]'); assert.equal(await evaluate('document.getElementById("dpi").value'),"800");
    await click('[data-guide="dpi"]'); assert.equal(await evaluate('document.getElementById("modal").open'),true); await click("#modal-close");
    await click('.nav-tab[data-nav="library"]');
    assert.equal(await evaluate('document.querySelectorAll("#library .menu-table tbody tr").length'),12);
    await click('#library [data-game-tab="fortnite"]');
    assert.equal(await evaluate('document.querySelectorAll("#library .menu-table tbody tr").length'),7);
    assert.match(await evaluate('document.getElementById("library").innerText'),/P2X/);
    await evaluate('const filter=document.querySelector("#library .attachment-filter");filter.value="P2X";filter.dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await evaluate('document.querySelectorAll("#library .attachment:not([hidden])").length'),1);
    await evaluate('filter.value="没有这类配件";filter.dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await evaluate('document.querySelector("#library [data-no-match]").hidden'),false);
    await click('#library [data-game-tab="cs2"]');
    assert.equal(await evaluate('document.querySelectorAll("#library .menu-table tbody tr").length'),2);
    await click('.nav-tab[data-nav="history"]'); assert.match(await evaluate('document.getElementById("history").innerText'),/还没有/);
    await click('.nav-tab[data-nav="setup"]'); await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await capture("setup-mobile.png");
    assert.equal(await evaluate("document.documentElement.scrollWidth<=390"),true);
  } else {
    if(mode==="raw") await click('[data-setup-view="fpp"]');
    await click('[data-dpi="800"]'); await click(".start"); await gateButton("开始反应测试");
    assert.equal(await evaluate("lab.run.testPubgView"),mode==="raw"?"fpp":"tpp");
    const testFov=await evaluate("2*Math.atan(lab.w/(2*lab.focal))*180/Math.PI");
    assert(Math.abs(testFov-(mode==="raw"?90:80))<0.001);
    const center=await evaluate('(()=>{const r=lab.field.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
    await mouse("mousePressed",...center); await mouse("mouseReleased",...center);
    await waitJs("lab.run.early===1", "false starts");
    for(let i=0;i<5;i++){
      await waitJs('lab.phase==="react-on"',"reaction signal");
      await sleep(170+i*8); await mouse("mousePressed",...center); await mouse("mouseReleased",...center);
      assert.equal(await evaluate("lab.run.rt.length"),i+1);
    }
    await waitJs('lab.stage===1 && lab.phase==="intro"',"aim intro");
    if(mode==="raw"){
      await call("Page.bringToFront");
      await call("Emulation.setFocusEmulationEnabled", {enabled:true});
      await evaluate('window.lastCaptureError="";const nativeLock=lab.field.requestPointerLock?.bind(lab.field);if(nativeLock)lab.field.requestPointerLock=async o=>{try{return await nativeLock(o)}catch(e){window.lastCaptureError=e.name+" "+e.message;throw e}}');
      try { await call("Browser.grantPermissions", {permissions:["pointerLock"], origin:"file://"}); } catch(e) { console.log("QA permission availability",e.message); }
      await gateButton("捕捉鼠标"); await waitJs('["shot-prep","shot","capture-failed"].includes(lab.phase)',"capture response");
      const result=await evaluate('({phase:lab.phase,input:lab.run.input,focused:document.hasFocus(),locked:!!document.pointerLockElement,reason:window.lastCaptureError})');
      console.log("Pointer lock", result);
      if(result.locked) {
        await evaluate("document.exitPointerLock()"); await waitJs('lab.phase==="paused"', "lost pointer lock pauses");
      }
    } else {
      await gateButton("窗口模式"); await gateButton("测 1 厘米");
      const [ax,ay]=await evaluate('(()=>{const r=lab.field.getBoundingClientRect();return [r.x+80,r.y+r.height/2]})()');
      await mouse("mouseMoved",ax,ay); await mouse("mousePressed",ax,ay);
      await mouse("mouseMoved",ax+30,ay,true); await mouse("mouseReleased",ax+30,ay);
      await waitJs('lab.phase==="window-ready"',"ruler finish"); assert.equal(await evaluate("lab.run.pixelsPerCm"),30);
      await gateButton("开始点选");
      await waitJs('lab.phase==="shot"',"practice");
      await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
      await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
      await waitJs('lab.phase==="paused"', "Escape pause");
      await gateButton("继续测试");
      let pos = center.map(Math.round), lastBand = -1, clickIndex = 0, lastBlock = "";
      const limit=Date.now()+110000;
      while(Date.now()<limit){
        const state=await evaluate('(()=>{const b=lab.active && lab.stage>0 && lab.block<3 ? lab.currentBand():null;return {p:page,ph:lab.phase,stage:lab.stage,id:lab.block,cm:b?.cm,warm:lab.warmed,t:lab.target,ax:lab.aimX,ay:lab.aimY,ms:lab.mousePos,n:b?.shots.length}})()');
        if(state.p==="report")break;
        if (lastBlock !== state.stage + "/" + state.id) { lastBlock = state.stage + "/" + state.id; console.log("Control stage/block", lastBlock); }
        if(state.ph==="shot-prep"||state.ph==="track-prep"){
          pos=center.map(Math.round);await mouse("mouseMoved",...pos);
          if(state.stage===1 && lastBand!==state.id){lastBand=state.id;clickIndex=0;}
        } else if(state.ph==="shot"||state.ph==="track"){
          if(!state.ms){await mouse("mouseMoved",...pos);continue;}
          // Drive visible pointer events. Vary one band's accuracy to challenge the selector.
          const factor = state.ph==="shot" && state.warm && state.cm<36 && clickIndex%2===1 ? 0.60 : 1;
          const gain=360/(30*state.cm);
          pos=[Math.round(state.ms.x+(state.t.x-state.ax)*factor/gain),Math.round(state.ms.y+(state.t.y-state.ay)*factor/gain)];
          await mouse("mouseMoved",...pos);
          if(state.ph==="shot"){
            await sleep(180);
            await mouse("mousePressed",...pos);await mouse("mouseReleased",...pos);if(state.warm)clickIndex++;
          }
        } else if(state.ph==="paused"||state.ph==="retry-block"){throw Error("Unexpected QA pause " + await evaluate('document.getElementById("arena-overlay").innerText'));}
        await sleep(38);
      }
      await waitJs('page==="report"',"report completion");
      const saved=await evaluate('JSON.parse(JSON.stringify(reports.get(selectedReport)))');
      assert.equal(saved.input,"ruler");assert.equal(saved.early,1);
      assert.deepEqual(saved.bands.map(b=>b.shots.length),[6,6,6]);
      assert(saved.bands.every(b=>b.track.total>6900));assert.equal(await evaluate('Model.isReport(reports.get(selectedReport))'),true);
      await capture("report-desktop.png");
      await evaluate('document.getElementById("tpp-general").scrollIntoView({block:"center"})');
      await capture("report-tpp.png");
      const startGeneral=await evaluate('Number(document.getElementById("tpp-general").value)');
      const firstGeneral=await evaluate('Model.menuRows("pubg",reports.get(selectedReport),"fpp").find(x=>x.key==="general").value');
      await evaluate('document.getElementById("tpp-general").focus()');
      await call("Input.dispatchKeyEvent",{type:"keyDown",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
      await call("Input.dispatchKeyEvent",{type:"keyUp",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
      assert.equal(await evaluate('Number(document.getElementById("tpp-general").value)'),startGeneral+1);
      await click('#report [data-profile-view="fpp"]');
      assert.equal(await evaluate('document.getElementById("tpp-general")===null'),true);
      assert.equal(await evaluate('Model.menuRows("pubg",reports.get(selectedReport)).find(x=>x.key==="general").value'),firstGeneral);
      await click('#report [data-profile-view="tpp"]');
      assert.equal(await evaluate('Number(document.getElementById("tpp-general").value)'),startGeneral+1);
      const before=await evaluate('Model.menuRows("pubg",reports.get(selectedReport)).find(x=>x.key==="scope6").value');
      await click('[data-adjust="scope6"][data-direction="-1"]');
      const after=await evaluate('Model.menuRows("pubg",reports.get(selectedReport)).find(x=>x.key==="scope6").value');assert.equal(after,before-1);
      await click('#settings-area [data-fold="anchor"]>summary');
      await evaluate('document.querySelector("#anchor-form [name=slider]").value=45;document.querySelector("#anchor-form [name=cm]").value=36');
      await click("#anchor-form button");assert.equal(await evaluate('Model.pubgProfile(reports.get(selectedReport)).anchor.slider'),45);
      await evaluate('const aim=document.getElementById("aim-anchor-form");aim.elements.slider.value=53;aim.elements.degrees.value=180;aim.elements.cm.value=18');
      await click("#aim-anchor-form button");
      assert.equal(await evaluate('Model.pubgProfile(reports.get(selectedReport)).aimAnchor.cm'),36);
      assert.equal(await evaluate('Model.pubgProfile(reports.get(selectedReport),"fpp").aimAnchor===undefined'),true);
      await click('#report-tabs [data-game-tab="fortnite"]');assert.equal(await evaluate('document.querySelectorAll("#settings-area .menu-table tbody tr").length'),7);
      if (!await evaluate('document.querySelector("#settings-area [data-fold=attachments]").open')) await click('#settings-area [data-fold="attachments"]>summary');
      assert.match(await evaluate('document.getElementById("settings-area").innerText'),/1.15×/);
      await click('#report-tabs [data-game-tab="cs2"]');assert.equal(await evaluate('document.querySelectorAll("#settings-area .menu-table tbody tr").length'),2);
      const downloads=join(dir,"downloads");await mkdir(downloads);
      await call("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
      await click("[data-download]");
      const txt=await waitFor(async()=>(await readdir(downloads)).find(f=>f.endsWith(".txt")),"report download");
      const exported=await readFile(join(downloads,txt),"utf8");assert.match(exported,/P2X/);assert.match(exported,/15 倍/);assert.match(exported,/zoom_sensitivity_ratio/);assert.match(exported,/已微调/);
      assert.match(exported,/【PUBG 绝地求生 · 第三人称 TPP（当前方案）】/);assert.match(exported,/【PUBG 绝地求生 · 第一人称 FPP】/);assert.match(exported,/越肩瞄准实测　滑块 53，整圈行程 36 cm/);
      await call("Page.reload");await waitJs('document.readyState==="complete" && typeof lab!=="undefined"', "reload");
      await click('.nav-tab[data-nav="history"]');await click('[data-open-report]');
      assert.equal(await evaluate('Model.menuRows("pubg",reports.get(selectedReport)).find(x=>x.key==="scope6").adjusted'),true);
      assert.equal(await evaluate('Model.pubgProfile(reports.get(selectedReport)).aimAnchor.slider'),53);
      await click('[data-retest]');assert.equal(await evaluate('document.getElementById("dpi").value'),"800");
      console.log("Flow complete with 5 reactions, 18 scored targets, 3 tracks, export and persisted settings.");
    }
  }
  assert.deepEqual(errors,[]);assert(!requests.some(r=>/^https?:/.test(r)),"Unexpected remote app dependency");
  console.log("PASS " + mode);
} catch(e) {
  console.error(e.message,stderr);
  if(ws?.readyState===1) console.error("UI:",await evaluate('({page:typeof page!=="undefined"?page:null,phase:typeof lab!=="undefined"?lab.phase:null,ui:document.body.innerText.slice(-1200)})').catch(()=>null));
  process.exitCode=1;
} finally {
  if(ws?.readyState===1) { try{await call("Browser.close");}catch{} ws.close(); }
  if(browser.exitCode===null) browser.kill();
}
