import assert from "node:assert/strict";
import {mkdir,readFile} from "node:fs/promises";
import {join} from "node:path";
export async function verifyOptics({evaluate,click,gateButton,capture,call,waitJs,dir,waitFor}) {
  await click("#scope-entry");
  assert.equal(await evaluate("page"),"setup");
  await click('[data-dpi="800"]'); await click("#scope-entry");
  assert.equal(await evaluate("page"),"optics");
  assert.equal(await evaluate('document.querySelector("[data-player-feedback]").disabled'),true);
  await evaluate(`(()=>{
    let clock=performance.now(), id=0, callbacks=new Map();
    Object.defineProperty(performance,"now",{value:()=>clock});
    window.requestAnimationFrame=fn=>{callbacks.set(++id,fn);return id};
    window.cancelAnimationFrame=k=>callbacks.delete(k);
    window.advanceFrame=()=>{clock+=25;const list=[...callbacks.values()];callbacks.clear();for(const fn of list)fn(clock)};
  })()`);
  const keys=["ads","scope2","scope3","scope4","scope6","scope8","scope15"];
  for (const [i,key] of [...keys,"ads","ads"].entries()) {
    console.log("Checking independent optic",key);
    await click(`#optics .scope-table [data-test-optic="${key}"]`);
    await evaluate(`(()=>{const f=byId("optic-config");f.elements.seed.value=40;f.elements.vertical.value=1.15;})()`);
    await click('#optic-config button.primary');
    assert.equal(await evaluate("lab.optic.key"),key);
    await gateButton("窗口模式"); await gateButton("跳过"); await gateButton("开始点选");
    const chosen= i===8 ? 35 : [35,45,40][i%3];
    const outcomes=await evaluate(`(()=>{
      const move=(x,y)=>document.dispatchEvent(new MouseEvent("mousemove",{clientX:x,clientY:y,bubbles:true}));
      for (let frame=0;frame<6000&&lab.active;frame++){
        advanceFrame();
        if (!lab.active)break;
        if(["shot-prep","track-prep"].includes(lab.phase)) move(600,400);
        if(!["shot","track"].includes(lab.phase)) continue;
        const b=lab.currentBand(), hit=b.slider===${chosen} || (lab.phase==="shot"&&!lab.warmed);
        const gain=360/(lab.unitsPerCm*b.cm);
        const off=hit?0:3*lab.target.r;
        const m=lab.mousePos || {x:600,y:400};
        if(!lab.mousePos)move(m.x,m.y);
        move(Math.round(m.x+(lab.target.x+off-lab.aimX)/gain),Math.round(m.y+(lab.target.y-lab.aimY)/gain/lab.optic.vertical));
        if(lab.phase==="shot" && performance.now()-lab.onset>=275) lab.field.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,pointerType:"mouse"}));
      }
      return {phase:lab.phase,page,value:opticResults()[${JSON.stringify(key)}]?.value};
    })()`);
    assert.equal(outcomes.page,"optics",JSON.stringify(outcomes));
    assert.equal(outcomes.value,i===7?40:chosen,key);
  }
  assert.deepEqual(await evaluate('Model.opticEvidence(opticResults().ads).votes'),[35,45,35]);
  assert.equal(await evaluate('Model.opticEvidence(opticResults().ads).stable'),true);
  await click('[data-player-feedback]');
  assert.deepEqual(await evaluate('Array.from(byId("player-feedback").elements.optic.options,o=>o.value)'),["ads"]);
  await evaluate('(()=>{const f=byId("player-feedback").elements;f.pair1.value="previous";f.pair2.value="previous";f.adopted.value=40})()');
  await click('#player-feedback button.primary');
  const record=await evaluate('JSON.parse(byId("feedback-json").value)');
  assert.equal(record.recommended,35); assert.equal(record.previous,40); assert.equal(record.adopted,40);
  assert.deepEqual(record.pairs,["previous","previous"]);
  const downloads=join(dir,"feedback-downloads"); await mkdir(downloads);
  await call("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  await click('#download-feedback');
  const filename=join(downloads,`PUBG-feedback-${record.participant}-800-ads.json`);
  const exported=await waitFor(async()=>JSON.parse(await readFile(filename,"utf8")),"feedback download");
  assert.deepEqual(exported,record);
  await click('#modal-close'); await click('[data-player-feedback]');
  await evaluate('(()=>{const f=byId("player-feedback").elements;f.previous.value=35;f.previous.dispatchEvent(new Event("input"));f.adopted.value=35;})()');
  assert.equal(await evaluate('byId("pair-choices").hidden'),true);
  await click('#player-feedback button.primary');
  const same=await evaluate('JSON.parse(byId("feedback-json").value)');
  assert.equal(same.participant,record.participant); assert.deepEqual(same.pairs,[]);
  await click('#modal-close'); await click('[data-feedback-summary]');
  const others={...same,participant:record.participant==="000000000001"?"000000000002":"000000000001"};
  async function summary(records) {
    await evaluate('byId("summary-form").elements.pasted.value='+JSON.stringify(JSON.stringify(records)));
    await click('#summary-form button.primary');
    return evaluate('byId("feedback-summary").innerText');
  }
  const grouped=await summary([record,record,others,{}]);
  assert.match(grouped,/计入 2 个参与码。重复记录 1 条/);assert.match(grouped,/格式或版本不符 1 条/);
  assert.match(grouped,/偏好原值 1，.*原值与推荐相同 1/);assert.match(grouped,/\+2\.5 格/);
  assert.match(await summary([record,same,others]),/计入 1 个参与码。重复记录 0 条，内容冲突的玩家／瞄具／DPI 组合 1 个/);
  await click('#modal-close');
  console.log("PASS volunteer comparison, actual JSON download, participation codes and conflict-aware cohort summary");
  await capture("optics-complete.png");
  assert.equal(await evaluate("Object.keys(shelfResults()).length"),7);
  await click('[data-calibrate-recoil]');
  await evaluate(`(()=>{const f=byId("recoil-form");f.elements.current.value="1.20";[...f.querySelectorAll('[name="observation"]')].forEach(el=>el.value="up");f.requestSubmit()})()`);
  assert.equal(await evaluate("corrections().vertical.after"),1.26);
  await click('[data-calibrate-recoil]');
  await evaluate(`(()=>{const f=byId("recoil-form");f.elements.range.value="single";f.elements.range.dispatchEvent(new Event("change"));f.elements.lens.value="scope3";f.elements.lens.dispatchEvent(new Event("change"));f.elements.current.value=40;[...f.querySelectorAll('[name="observation"]')].forEach(el=>el.value="down");f.requestSubmit()})()`);
  assert.equal(await evaluate("corrections().scope3.after"),39);
  await click('[data-undo-correction="scope3"]'); assert.equal(await evaluate("corrections().scope3.after"),40);
  await call("Page.reload"); await waitJs('typeof lab!=="undefined" && document.readyState==="complete"',"reload optics");
  await click('[data-dpi="800"]'); await click("#scope-entry");
  assert.equal(await evaluate("Object.keys(opticResults()).length"),7);
  assert.equal(await evaluate("corrections().vertical.after"),1.26);
  await click('[data-back-optics]');await click('[data-dpi="1600"]');await click("#scope-entry");
  assert.equal(await evaluate("Object.keys(opticResults()).length"),0);
  await evaluate(`(()=>{
    const r={schema:1,id:"qa-linked-scope",time:Date.now(),dpi:800,game:"pubg",base:36,pubgView:"tpp",testPubgView:"tpp",input:"raw",
      rt:[190,205,210,230,215],early:0,late:0,tweaks:{},bands:Model.candidates(36)};
    for(const b of r.bands){b.shots=Model.targets.map(()=>({hit:true,clicked:true,error:.25,ms:600}));b.track={on:3500,total:7000}}
    save(r);openReport(r.id)
  })()`);
  await click('#report [data-open-optics]');await click('[data-import-optics]');await click('[data-back-optics]');
  const verification=await evaluate(`(()=>{
    const r=reports.get(selectedReport), tpp=Model.menuRows("pubg",r,"tpp"),fpp=Model.menuRows("pubg",r,"fpp");
    return [Model.isReport(r),tpp.find(x=>x.key==="ads").value,tpp.find(x=>x.key==="scope2").value,tpp.find(x=>x.key==="vertical").value,fpp.find(x=>x.key==="vertical").value,textForReport(r,["pubg"]).includes("分镜测试")];
  })()`);
  assert.deepEqual(verification,[true,35,45,1.26,1,true]);
  await click('.nav-tab[data-nav="setup"]');
  await click('#personal-toggle');
  assert.equal(await evaluate('byId("dpi").value'),"800");
  await click('#scope-entry');
  assert.equal(await evaluate("Object.keys(opticResults()).length"),0);
  assert.equal(await evaluate("currentField('vertical')"),1.5);
  await click('#optics .scope-table [data-test-optic="scope4"]');
  assert.deepEqual(await evaluate('[byId("optic-config").elements.seed.value,byId("optic-config").elements.vertical.value]'),["50","1.50"]);
  await click('#optic-config .primary');
  assert.deepEqual(await evaluate('lab.run.bands.map(b=>b.slider).sort((a,b)=>a-b)'),[48,50,52]);
  await click('#exit-lab'); await click('#leave-lab');
  await click('[data-calibrate-recoil]');
  assert.equal(await evaluate('byId("recoil-form").elements.current.value'),"1.50");
  await click('[data-cancel-scope]'); await click('[data-back-optics]');
  await click('.start');
  assert.deepEqual(await evaluate('[lab.run.pubgProfiles.tpp.personal,lab.run.base]'),[true,19.5]);
  console.log("PASS seven independent sight tests with controlled pointer events, distinct winners, correction and undo, DPI isolation and persistence");
}
