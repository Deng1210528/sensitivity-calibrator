"use strict";

(() => {
  const version = "pubg-tpp-optics-v1";
  const slider = n => Number.isInteger(n) && n >= 1 && n <= 100;
  let participant;

  function participantCode() {
    if (participant) return participant;
    const key = "vectorlab.volunteer-code.v1";
    try { participant = localStorage.getItem(key); } catch {}
    if (!/^[a-f0-9]{12}$/.test(participant || "")) {
      participant = Array.from(crypto.getRandomValues(new Uint8Array(6)), n=>n.toString(16).padStart(2,"0")).join("");
      try { localStorage.setItem(key,participant); } catch {}
    }
    return participant;
  }

  function feedbackForm() {
    const results = opticResults();
    const keys = opticKeys.filter(k => results[k] && Model.opticEvidence(results[k]).votes.length >= 3);
    if (!keys.length) return;
    openDialog("填写训练场反馈", `<form id="player-feedback">
      <div class="recoil-inputs"><label>本次验证的瞄具<select name="optic">${keys.map(k=>`<option value="${k}" ${lastOptic===k?"selected":""}>${Model.optics[k].name}</option>`).join("")}</select></label>
      <label class="scope-label">你测试前在游戏里常用的滑块值<input name="previous" type="number" min="1" max="100" step="1" required></label></div>
      <p id="feedback-setting" class="note"></p><p id="feedback-order"></p>
      <p class="field-note">保持同一 DPI、垂直倍率、变焦、游戏内装备和目标。每种设置做同样的操作，记录哪一种更容易回到目标。</p>
      <div class="recoil-inputs" id="pair-choices">${[1,2].map(i=>`<label>第 ${i} 组更容易控制<select name="pair${i}" required><option value="">请选择</option><option value="recommended">推荐值</option><option value="previous">原值</option><option value="tie">差不多</option></select></label>`).join("")}</div>
      <label class="scope-label">复核后你实际采用的游戏滑块值<input name="adopted" type="number" min="1" max="100" step="1" required></label>
      <p class="field-note">下一步可预览分享内容。包括随机参与码、DPI、瞄具、倍率、测试档位和你的复核结果。</p>
      <div class="dialog-actions"><button type="button" class="secondary" data-cancel-scope>返回</button><button class="primary">预览反馈</button></div></form>`);
    const form = byId("player-feedback"), fields = form.elements;
    const recommendedFirst = Math.random() < 0.5;
    function showOrder() {
      const o = results[fields.optic.value], previous = fields.previous.valueAsNumber;
      const identical = previous === o.value;
      for (const select of [fields.pair1,fields.pair2]) { select.disabled=identical; select.value=""; }
      fields.adopted.value="";
      byId("pair-choices").hidden=identical;
      byId("feedback-order").textContent = !slider(previous) ? "先核对你的原值。" : identical
        ? "推荐值和原值相同。请在训练场复核一次，再填入最终采用值。"
        : "第 1 组先试 "+(recommendedFirst?o.value:previous)+"，再试 "+(recommendedFirst?previous:o.value)+"。第 2 组交换顺序。";
    }
    function selectOptic() {
      const o=results[fields.optic.value];
      fields.previous.value=o.seed;
      byId("feedback-setting").textContent = `本次浏览器推荐 ${o.value} · ${opticDpi} DPI · 垂直 ${(o.vertical ?? 1).toFixed(2)}× · ${Model.opticEvidence(o).label}。请核对上方原值。`;
      showOrder();
    }
    fields.optic.onchange=selectOptic; fields.previous.oninput=showOrder; selectOptic();
    form.onsubmit=e=>{
      e.preventDefault();
      if (!form.reportValidity()) return;
      const optic=fields.optic.value, o=results[optic], previous=fields.previous.valueAsNumber;
      const identical=previous===o.value;
      const record={
        version, participant:participantCode(), dpi:opticDpi, optic, vertical:o.vertical ?? 1, input:o.input,
        anchored:!!o.anchor, seed:o.seed, rounds:Model.opticEvidence(o).votes, recommended:o.value,
        previous, order:identical?"same":recommendedFirst?"recommended-first":"previous-first",
        pairs:identical?[]:[fields.pair1.value,fields.pair2.value], adopted:fields.adopted.valueAsNumber
      };
      preview(record);
    };
  }

  function preview(record) {
    const json=JSON.stringify(record,null,2);
    openDialog("可分享的反馈", `<p>这份反馈含有以下全部字段。你可以复制文本回复招募帖，也可以下载文件后自己发送。公开回复时，其他人可以看到发布回复的账号。</p>
      <textarea id="feedback-json" class="feedback-box" aria-label="反馈 JSON" readonly></textarea>
      <div class="dialog-actions"><button class="secondary" id="copy-feedback">复制文本</button><button class="primary" id="download-feedback">下载 JSON</button></div>`);
    const area=byId("feedback-json"); area.value=json;
    byId("copy-feedback").onclick=async()=>{
      try { await navigator.clipboard.writeText(json); toast("已复制反馈文本"); }
      catch { area.focus(); area.select(); toast("反馈已选中，请按 Ctrl+C 或 ⌘C 复制"); }
    };
    byId("download-feedback").onclick=()=>{
      const url=URL.createObjectURL(new Blob([json],{type:"application/json"}));
      const a=document.createElement("a"); a.href=url;
      a.download=`PUBG-feedback-${record.participant}-${record.dpi}-${record.optic}.json`;
      document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
  }

  function validRecord(r) {
    if (!r || r.version!==version || typeof r.participant!=="string" || !/^[a-f0-9]{12}$/.test(r.participant)) return false;
    if (typeof r.optic!=="string" || !Object.hasOwn(Model.optics,r.optic)) return false;
    if (!Number.isInteger(r.dpi) || r.dpi<50 || r.dpi>100000 || !Number.isFinite(r.vertical) || r.vertical<0.5 || r.vertical>2) return false;
    if (!["raw","ruler","estimate"].includes(r.input) || typeof r.anchored!=="boolean" || ![r.seed,r.previous,r.recommended,r.adopted].every(slider)) return false;
    if (!Array.isArray(r.rounds) || r.rounds.length<3 || r.rounds.length>5 || !r.rounds.every(slider) || !Array.isArray(r.pairs)) return false;
    if (Model.opticEvidence({seed:r.seed,votes:r.rounds}).value!==r.recommended) return false;
    return r.previous===r.recommended ? r.order==="same" && r.pairs.length===0 :
      ["recommended-first","previous-first"].includes(r.order) && r.pairs.length===2 && r.pairs.every(v=>["recommended","previous","tie"].includes(v));
  }

  function summarize(records) {
    const unique=new Map(), conflicts=new Set(), players=new Set(), groups=new Map();
    let duplicates=0;
    for (const r of records) {
      const key=[r.participant,r.dpi,r.optic].join("/");
      const existing=unique.get(key);
      if (!existing) { unique.set(key,r); continue; }
      const fields=["previous","adopted","recommended","vertical","input","anchored","seed","rounds","order","pairs"];
      if (fields.every(k=>JSON.stringify(r[k])===JSON.stringify(existing[k]))) duplicates++;
      else conflicts.add(key);
    }
    for (const [key,r] of unique) {
      if (conflicts.has(key)) continue;
      players.add(r.participant);
      const groupKey=r.optic+"/"+r.dpi;
      const group=groups.get(groupKey) ?? {name:Model.optics[r.optic].name,dpi:r.dpi,deltas:[],recommended:0,previous:0,tie:0,identical:0};
      groups.set(groupKey,group);
      group.deltas.push(r.adopted-r.recommended);
      if (!r.pairs.length) group.identical++;
      else {
        const net=r.pairs.reduce((n,v)=>n+(v==="recommended"?1:v==="previous"?-1:0),0);
        group[net>0?"recommended":net<0?"previous":"tie"]++;
      }
    }
    return {groups,players:players.size,conflicts:conflicts.size,duplicates};
  }

  function summaryForm() {
    openDialog("汇总玩家反馈", `<p>选择收到的 JSON 文件，也可每行粘贴一条回复（单条支持多行格式）。文件只在本页读取。</p>
      <form id="summary-form"><label class="scope-label">反馈文件<input type="file" name="files" accept=".json,application/json" multiple></label>
      <label class="scope-label">粘贴反馈<textarea class="feedback-box" name="pasted"></textarea></label>
      <div class="dialog-actions"><button class="primary">查看汇总</button></div></form><div id="feedback-summary" class="feedback-summary" aria-live="polite"></div>`);
    const form=byId("summary-form"), output=byId("feedback-summary");
    form.onsubmit=async e=>{
      e.preventDefault(); const records=[]; let invalid=0;
      const add=r=>{if(validRecord(r)) records.push(r); else invalid++;};
      const pasted=form.elements.pasted.value.trim();
      if (pasted) {
        try { const parsed=JSON.parse(pasted); (Array.isArray(parsed)?parsed:[parsed]).forEach(add); }
        catch { for (const line of pasted.split(/\r?\n/).filter(s=>s.trim())) {try {add(JSON.parse(line));} catch {invalid++;}} }
      }
      for (const file of form.elements.files.files) {
        try { if(file.size>65536) invalid++; else add(JSON.parse(await file.text())); } catch {invalid++;}
      }
      const s=summarize(records);
      const lines=[`计入 ${s.players} 个参与码。重复记录 ${s.duplicates} 条，内容冲突的玩家／瞄具／DPI 组合 ${s.conflicts} 个，格式或版本不符 ${invalid} 条。`];
      for (const g of s.groups.values()) {
        const delta=Model.median(g.deltas);
        lines.push(`${g.name} · ${g.dpi} DPI · ${g.deltas.length} 人\n偏好推荐 ${g.recommended}，偏好原值 ${g.previous}，无明显偏好 ${g.tie}，原值与推荐相同 ${g.identical}。\n实际采用值减推荐值的中位数为 ${delta>0?"+":""}${delta} 格。`);
      }
      if (s.groups.size) lines.push("正值表示玩家最后倾向调高，负值表示倾向调低。改算法前请用另一批玩家验证。");
      output.replaceChildren(...lines.map(line=>{const p=document.createElement("p");p.style.whiteSpace="pre-line";p.textContent=line;return p;}));
    };
  }

  document.addEventListener("click",e=>{
    if(e.target.closest("[data-player-feedback]")) feedbackForm();
    if(e.target.closest("[data-feedback-summary]")) summaryForm();
  });
})();
