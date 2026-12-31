"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "model.js"), "utf8");
const m = vm.runInNewContext(source + "\nModel");
function fixture(dpi = 800, base = 36) {
  const r = { schema:1, id:"verification", time:1700000000000, game:"pubg", dpi, base, input:"ruler",
    early:0, late:0, rt:[200,230,1000,190,210], bands:m.candidates(base), tweaks:{} };
  for (const b of r.bands) {
    b.shots = Array.from({length:6}, () => ({ clicked:true, hit:true, ms:620, error:0.4 }));
    b.track = {on:3500,total:7000};
  }
  return r;
}
const f = fixture(), g = (r, game, key) => m.menuRows(game, r).find(v => v.key === key);
assert(m.isReport(f));
assert.equal(m.summarize(f).rt,210);
assert.equal(m.summarize(f).best.cm,36);
assert.equal(m.summarize(f).tied,true);
assert.equal(g(f,"pubg","general").value,40);
assert.equal(g(f,"fortnite","x").value,5.7);
assert.equal(g(f,"cs2","general").value,1.44);
assert.equal(g(fixture(1600),"cs2","general").value,0.72);
assert.equal(g(fixture(1600),"pubg","general").value,25);
const benchmark=fixture(800,22.86);
assert.equal(g(benchmark,"pubg","general").value,50);
assert.equal(g(benchmark,"cs2","general").value,2.27);
const winner=fixture();
winner.bands[2].track.on=6650;
assert.equal(m.summarize(winner).best.index,2);
const fine=fixture();
fine.bands[2].shots.forEach(s=>{s.error=0.01;});
assert(m.summarize(fine).fineGain<1);
assert(g(fine,"pubg","scope15").value<g(fine,"pubg","general").value);
assert(g(fine,"fortnite","scope").value<g(f,"fortnite","scope").value);
f.pubgAnchor={slider:46,cm:36};
assert.equal(g(f,"pubg","general").value,46);
f.tweaks.pubg = {scope6:m.nextAdjustment(g(f,"pubg","scope6"),-1)};
assert.equal(g(f,"pubg","scope6").value,45);
assert.equal(g(f,"pubg","scope8").value,46);
for (const dpi of [50,400,800,1600,32000,100000]) {
  for (const base of [8,36,120]) {
    const r=fixture(dpi,base);
    for (const game of Object.keys(m.games)) {
      const rows=m.menuRows(game,r);
      for (const row of rows) {
        if (row.literal) continue;
        assert(Number.isFinite(row.value) && row.value>=row.min && row.value<=row.max);
        assert(!row.display.includes("NaN"));
      }
      for (const [,key] of m.attachments[game]) if (key) assert(rows.some(row=>row.key===key));
    }
  }
}
assert(g(fixture(100000,120),"pubg","general").limited);
assert(!m.isReport({...f,early:"invalid"}));
assert(!m.isReport({...f,tweaks:{pubg:{ads:"invalid"}}}));
assert(!m.isReport({...f,pubgAnchor:{slider:20,cm:-1}}));
const views=fixture();
assert.equal(m.pubgView(views),"fpp");
const viewRow=(r,view,key)=>m.menuRows("pubg",r,view).find(row=>row.key===key);
assert.equal(viewRow(views,"fpp","general").value,40);
assert.equal(viewRow(views,"tpp","general").value,43);
assert.equal(viewRow(views,"fpp","scope8").value,viewRow(views,"tpp","scope8").value);
const tpp=m.editPubgProfile(views,"tpp");
tpp.anchor={slider:47,cm:36};tpp.aimAnchor={slider:52,cm:36};tpp.tweaks={general:-1,aim:2,scope6:3};
assert(m.isReport(views));
assert.equal(viewRow(views,"tpp","general").value,46);
assert.equal(viewRow(views,"tpp","aim").value,54);
assert.equal(viewRow(views,"fpp","general").value,40);
assert.equal(viewRow(views,"fpp","aim").value,40);
assert.equal(m.pubgDistance(800,52,"tpp",tpp.aimAnchor),36);
assert(Math.abs(m.pubgDistance(800,50,"tpp")-25.7175)<0.001);
views.pubgView="tpp";assert.equal(g(views,"pubg","general").value,46);
const legacy=fixture();legacy.pubgAnchor={slider:44,cm:36};legacy.tweaks.pubg={general:2};
assert.equal(g(legacy,"pubg","general").value,46);
const fp=m.editPubgProfile(legacy,"fpp");delete fp.anchor;fp.tweaks={};
assert.equal(g(legacy,"pubg","general").value,40);
assert(!m.isReport({...views,pubgProfiles:{tpp:{aimAnchor:{slider:510,cm:1}}}}));
console.log("PASS conversion, scorer, data checks, TPP/FPP models, separate shoulder calibration, view persistence and legacy settings");
const sample = {seed:50,vertical:1.5,input:"raw",rtBase:0,poor:false,scores:[48,50,52].map(slider=>({slider}))};
function sampleSet(values) {
  return values.reduce((prev,value)=>m.addOpticRound(prev,{...sample,value}),null);
}
const mixed = sampleSet([48,50,52,48,52]);
assert.equal(m.opticEvidence(mixed).stable,false);
assert.equal(mixed.value,50);
assert.equal(m.opticEvidence(sampleSet([48,48,52])).value,48);
assert.equal(m.opticEvidence(sampleSet([48,48,52])).stable,true);
assert.equal(m.addOpticRound(mixed,{...sample,value:52,vertical:1.3}).votes.length,1);
assert.equal(m.addOpticRound(mixed,{...sample,value:52,input:"ruler"}).votes.length,1);
assert.deepEqual(Array.from(m.opticEvidence(sampleSet([50,48,52,48,52,52])).votes),[48,52,48,52,52]);
console.log("PASS repeated per-scope sampling, majority decision, baseline fallback, rolling limit and condition isolation");
