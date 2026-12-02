/* Checks Admin: Food complaints (table food_complaints).
   Plain ES5: no arrow functions, let/const, template literals or fetch. */
(function(){
"use strict";

var C = { rows:[], stage:"", nature:"", range:"90", from:"", to:"", q:"", sel:"", loaded:false, drawn:false };
var NATURES = [["allergen","Allergen"],["foreign body","Foreign body"],["illness","Illness"],["quality","Quality"],["temperature","Temperature"],["other","Other"]];
var STAGES = [["new","New"],["investigating","Investigating"],["resolved","Resolved"],["closed","Closed"]];
var CHANNELS = [["in person","In person"],["phone","Phone"],["email","Email"],["online review","Online review"],["other","Other"]];
var STAGE_CLS = { "new":"open", investigating:"expiring", resolved:"completed", closed:"none" };
var TILE_COL = { "new":"#b4452f", investigating:"#c9822e", resolved:"#2f6d3d", closed:"#9a9a8a", serious:"#96402f" };

function injectStyle(){
  if(document.getElementById("zfStyle")) return;
  var s = document.createElement("style"); s.id = "zfStyle";
  s.appendChild(document.createTextNode(
    ".zf{display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;margin:0 -5px}" +
    ".zf>label{-webkit-flex:1 1 200px;flex:1 1 200px;margin:0 5px 10px;font-size:12px;font-weight:700;display:block}" +
    ".zf>label.full{-webkit-flex:1 1 100%;flex:1 1 100%}" +
    ".zf>label>input:not([type=checkbox]),.zf>label>select,.zf>label>textarea{display:block;width:100%;margin-top:3px;font-weight:400}" +
    ".zf>label>textarea{min-height:72px}" +
    ".zbtns{display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-items:center;align-items:center}" +
    ".zbtns>*{margin:4px 8px 4px 0}" +
    ".zhead{display:-webkit-flex;display:flex;-webkit-justify-content:space-between;justify-content:space-between;-webkit-align-items:flex-start;align-items:flex-start;margin-bottom:10px}" +
    ".zmat th,.zmat td{white-space:nowrap}" +
    ".zmat td.cell{cursor:pointer;border-left:1px solid rgba(26,26,26,.08)}" +
    ".zmat td.cell:hover{background:#fff}" +
    ".zmat td.cell.hit{background:#fff;box-shadow:inset 0 0 0 2px #141414}" +
    ".zmat td.nm,.zmat th.nm{position:-webkit-sticky;position:sticky;left:0;background:#f7f6f1;font-weight:700;z-index:1}" +
    ".zmat th.nm{background:#efe9db}" +
    ".zmat .sub{font-size:11px;color:rgba(0,0,0,.55);margin-top:3px}"
  ));
  document.head.appendChild(s);
}

function today(){ return ymd(new Date()); }
function qs(root, sel){ return root.querySelector(sel); }
function each(root, sel, fn){ Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
function fv(root, f){ var e = qs(root, '[data-f="'+f+'"]'); return e ? e.value : ""; }
function short(s, n){ s = String(s||""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function lbl(list, v){ var o = list.filter(function(x){ return x[0] === v; })[0]; return o ? o[1] : (v || ""); }
function isSerious(r){ return r.nature === "allergen" || r.nature === "illness"; }
function isOpen(r){ return r.stage !== "closed"; }

function reload(){
  return sbAll("food_complaints?select=*&order=received_on.desc,ref_no.desc").then(function(r){ C.rows = r; C.loaded = true; });
}
function naturePill(n){
  if(!n) return "";
  return '<span class="pill ' + (n === "allergen" || n === "illness" ? "overdue" : "none") + '">' + esc(lbl(NATURES, n)) + '</span>';
}
function stagePill(s){ return '<span class="pill ' + (STAGE_CLS[s] || "none") + '">' + esc(lbl(STAGES, s)) + '</span>'; }

/* ---------------- page ---------------- */
function render(box){
  injectStyle();
  C.drawn = true;
  box.innerHTML =
    '<h2 class="pagetitle">Food complaints</h2>' +
    '<p class="muted" style="margin:0 0 12px">Every complaint about food, from first report to closure. Allergen and illness complaints are shown in red until they are closed. Click a tile to see only those, or click a row to open it.</p>' +
    '<div id="cmTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Stage<select id="cmStage"></select></label>' +
      '<label>Nature<select id="cmNature"></select></label>' +
      '<label>Received<select id="cmRange"></select></label>' +
      '<span id="cmDates" class="filters"></span>' +
      '<label>Search<input id="cmQ" placeholder="Dish, guest, description" value="'+escA(C.q)+'"></label>' +
      '<label><button class="primary" id="cmAdd" style="margin-top:4px">Log a complaint</button></label>' +
      '<label><button id="cmCsv" style="margin-top:4px">Download CSV</button></label>' +
    '</div></div>' +
    '<div id="cmBody"><div class="card muted">Loading…</div></div>';
  drawFilters();
  $("cmQ").oninput = function(){ C.q = this.value; drawBody(); };
  $("cmAdd").onclick = function(){ openComplaint(null); };
  $("cmCsv").onclick = doCsv;
  reload().then(drawAll).catch(function(e){
    var b = $("cmBody"); if(b) b.innerHTML = '<div class="card"><b>The complaints could not be loaded.</b><br><span class="muted">'+escA(e.message)+'</span></div>';
  });
}
function refresh(){
  if(!C.drawn || !$("cmBody")) return;
  reload().then(drawAll).catch(function(){});
}
function drawAll(){ drawTiles(); drawBody(); }
function drawFilters(){
  function opts(list, cur, all){ return '<option value="">'+all+'</option>' + list.map(function(o){ return '<option value="'+escA(o[0])+'"'+(cur===o[0]?" selected":"")+'>'+esc(o[1])+'</option>'; }).join(""); }
  $("cmStage").innerHTML = opts(STAGES, C.stage, "All stages");
  $("cmNature").innerHTML = opts(NATURES, C.nature, "All types");
  var rng = [["30","Last 30 days"],["90","Last 90 days"],["365","Last 12 months"],["all","All time"],["custom","Choose dates…"]];
  $("cmRange").innerHTML = rng.map(function(o){ return '<option value="'+o[0]+'"'+(C.range===o[0]?" selected":"")+'>'+o[1]+'</option>'; }).join("");
  $("cmDates").innerHTML = C.range === "custom" ? '<label>From<input type="date" id="cmFrom" value="'+escA(C.from)+'"></label><label>To<input type="date" id="cmTo" value="'+escA(C.to)+'"></label>' : '';
  $("cmStage").onchange = function(){ C.stage = this.value; C.sel = ""; drawTiles(); drawBody(); };
  $("cmNature").onchange = function(){ C.nature = this.value; drawBody(); };
  $("cmRange").onchange = function(){ C.range = this.value; drawFilters(); drawBody(); };
  if($("cmFrom")){ $("cmFrom").onchange = function(){ C.from = this.value; drawBody(); }; $("cmTo").onchange = function(){ C.to = this.value; drawBody(); }; }
}
function drawTiles(){
  var el = $("cmTiles"); if(!el) return;
  var yr = String(new Date().getFullYear()), c = { "new":0, investigating:0, resolved:0, closed:0, serious:0 };
  C.rows.forEach(function(r){
    if(r.stage === "closed"){ if(String(r.closed_on || r.received_on || "").slice(0, 4) === yr) c.closed++; }
    else if(c[r.stage] != null) c[r.stage]++;
    if(isSerious(r) && isOpen(r)) c.serious++;
  });
  var h = '<div class="tiles">';
  [["new","New","not yet looked at"],["investigating","Investigating","being looked into"],["resolved","Resolved","dealt with, not yet closed"],["closed","Closed this year",yr]].forEach(function(t){
    h += '<button class="tile'+(C.sel===t[0]?" sel":"")+'" data-s="'+t[0]+'" style="border-top-color:'+TILE_COL[t[0]]+'"><div class="n">'+c[t[0]]+'</div><div class="l">'+t[1]+'</div><div class="s">'+t[2]+'</div></button>';
  });
  h += '<button class="tile'+(C.sel==="serious"?" sel":"")+'" data-s="serious" style="border-top-color:'+TILE_COL.serious+(c.serious ? ';background:#f5e0da' : '')+'"><div class="n" style="color:#96402f">'+c.serious+'</div><div class="l" style="color:#96402f">Allergen or illness complaints still open</div><div class="s">needs a manager\'s attention</div></button></div>';
  el.innerHTML = h;
  each(el, "button.tile", function(b){ b.onclick = function(){
    var k = b.getAttribute("data-s"); C.sel = (C.sel === k ? "" : k);
    if(C.sel){ C.stage = ""; var s = $("cmStage"); if(s) s.value = ""; }
    drawTiles(); drawBody();
  }; });
}
function visible(){
  var q = String(C.q||"").toLowerCase().trim(), yr = String(new Date().getFullYear());
  var from = "", to = "";
  if(C.range === "30" || C.range === "90" || C.range === "365"){ from = ymd(new Date(new Date().getTime() - (+C.range) * 86400000)); }
  else if(C.range === "custom"){ from = C.from; to = C.to; }
  return C.rows.filter(function(r){
    if(C.sel){
      if(C.sel === "serious"){ if(!(isSerious(r) && isOpen(r))) return false; }
      else if(C.sel === "closed"){ if(!(r.stage === "closed" && String(r.closed_on || r.received_on || "").slice(0, 4) === yr)) return false; }
      else if(r.stage !== C.sel) return false;
    } else {
      if(C.stage && r.stage !== C.stage) return false;
      if(from && r.received_on < from) return false;
      if(to && r.received_on > to) return false;
    }
    if(C.nature && r.nature !== C.nature) return false;
    if(q && ((r.dish||"") + " " + (r.guest_name||"") + " " + (r.description||"") + " " + (r.ref_no||"") + " " + (r.logged_by||"")).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}
function drawBody(){
  var body = $("cmBody"); if(!body) return;
  if(!C.rows.length){
    body.innerHTML = '<div class="card"><b>No food complaints logged.</b><br><span class="muted">When a guest tells you about a problem with their food, use "Log a complaint" so it is recorded, investigated and closed properly.</span></div>';
    return;
  }
  var rows = visible();
  var h = '';
  if(C.sel) h += '<p class="muted" style="margin:0 0 8px">Showing the selected tile for every date. <button class="linkbtn" id="cmClearSel">Show everything again</button></p>';
  h += '<div class="tablewrap"><table><thead><tr><th>Ref</th><th>Received</th><th>Nature</th><th>Dish</th><th>Guest</th><th>Stage</th><th>What happened</th><th>Logged by</th></tr></thead><tbody>';
  if(!rows.length) h += '<tr><td colspan="8" class="muted">Nothing matches the filters.</td></tr>';
  rows.forEach(function(r, i){
    h += '<tr class="clk" data-i="'+i+'"><td>#'+esc(r.ref_no)+'</td><td style="white-space:nowrap">'+esc(fmtDate(r.received_on))+'</td><td>'+naturePill(r.nature)+'</td><td>'+esc(r.dish||"")+'</td><td>'+esc(r.guest_name||"")+'</td>' +
      '<td>'+stagePill(r.stage)+(r.reported_to_authority?'<div class="muted" style="margin-top:3px">Reported to authority</div>':'')+'</td><td style="min-width:200px">'+esc(short(r.description, 90))+'</td><td>'+esc(r.logged_by||"")+'</td></tr>';
  });
  h += '</tbody></table></div><p class="muted" style="margin:8px 0 0">'+rows.length+' complaint'+(rows.length===1?"":"s")+'.</p>';
  body.innerHTML = h;
  each(body, "tr.clk", function(tr){ tr.onclick = function(){ openComplaint(rows[+tr.getAttribute("data-i")].id); }; });
  var cl = $("cmClearSel"); if(cl) cl.onclick = function(){ C.sel = ""; drawTiles(); drawBody(); };
}

function doCsv(){
  /* guest_name and contact are left out on purpose */
  var rows = [["Ref","Received","Channel","Dish","Nature","Description","Stage","Investigation","Outcome","Reported to authority","Logged by","Closed on"]];
  visible().forEach(function(r){
    rows.push([r.ref_no, fmtDate(r.received_on), lbl(CHANNELS, r.channel), r.dish||"", lbl(NATURES, r.nature), r.description||"", lbl(STAGES, r.stage), r.investigation||"", r.outcome||"",
      r.reported_to_authority ? "Yes" : "No", r.logged_by||"", r.closed_on ? fmtDate(r.closed_on) : ""]);
  });
  csvDownload("food-complaints-" + today() + ".csv", rows);
}

/* ---------------- add / edit ---------------- */
function openComplaint(id){
  var m = showModal('<div></div>', true);
  drawComplaint(m, id);
}
function drawComplaint(m, id){
  var box = m.firstChild.firstChild;
  var r = id ? C.rows.filter(function(x){ return x.id === id; })[0] : null;
  if(id && !r){ m.remove(); return; }
  r = r || { received_on:today(), channel:"in person", guest_name:"", contact:"", dish:"", nature:"quality", description:"", stage:"new", investigation:"", outcome:"", reported_to_authority:false, logged_by:adminName(), closed_on:null };
  function sel(f, list, cur){ return '<select data-f="'+f+'">' + list.map(function(o){ return '<option value="'+escA(o[0])+'"'+(cur===o[0]?" selected":"")+'>'+esc(o[1])+'</option>'; }).join("") + '</select>'; }
  var h = '<div class="zhead"><div><h2 style="font-size:20px">'+(id ? 'Complaint #'+esc(r.ref_no) : 'Log a complaint')+'</h2>'+(id ? '<div class="muted" style="margin-top:2px">'+naturePill(r.nature)+' '+stagePill(r.stage)+(r.closed_on ? ' closed '+esc(fmtDate(r.closed_on)) : '')+'</div>' : '')+'</div><button data-x="close">Close</button></div>' +
    '<div class="zf">' +
    '<label>Date received<input type="date" data-f="received" value="'+escA(r.received_on||"")+'"></label>' +
    '<label>How it came in'+sel("channel", CHANNELS, r.channel)+'</label>' +
    '<label>Dish<input data-f="dish" value="'+escA(r.dish||"")+'"></label>' +
    '<label>Nature of complaint'+sel("nature", NATURES, r.nature)+'</label>' +
    '<label class="full">What happened<textarea data-f="description">'+esc(r.description||"")+'</textarea></label>' +
    '<label>Guest name (optional)<input data-f="guest" value="'+escA(r.guest_name||"")+'"></label>' +
    '<label>Guest contact (optional)<input data-f="contact" value="'+escA(r.contact||"")+'"></label>' +
    '<label class="full" style="margin-top:-6px"><span class="muted" style="font-weight:400">Only record the guest\'s details if they want a reply. They are left out of the CSV download.</span></label>' +
    '<label>Stage'+sel("stage", STAGES, r.stage)+'</label>' +
    '<label>Logged by<input data-f="by" value="'+escA(r.logged_by||"")+'"></label>' +
    '<label class="full">Investigation<textarea data-f="investigation" placeholder="What was checked: kitchen, allergen records, who cooked it">'+esc(r.investigation||"")+'</textarea></label>' +
    '<label class="full">Outcome<textarea data-f="outcome" placeholder="What we did, and what we told the guest">'+esc(r.outcome||"")+'</textarea></label>' +
    '<label class="full" style="font-weight:600"><input type="checkbox" data-f="reported"'+(r.reported_to_authority?" checked":"")+' style="width:18px;height:18px;margin-right:6px;vertical-align:middle">Reported to the authority<span class="muted" style="display:block;font-weight:400;margin:2px 0 0 24px">Serious allergen or illness complaints should be discussed with Environmental Health.</span></label>' +
    '</div>' +
    '<div class="zbtns"><button class="primary" data-x="save">'+(id ? "Save changes" : "Add complaint")+'</button>' +
    (id ? '<button data-x="action">Create an action</button><button class="del" data-x="del">Delete</button>' : '') + '</div>';
  box.innerHTML = h;
  qs(box, '[data-x="close"]').onclick = function(){ m.remove(); };
  var save = qs(box, '[data-x="save"]');
  save.onclick = function(){
    var rec = fv(box, "received");
    if(!rec){ toast("Enter the date it was received"); return; }
    var desc = fv(box, "description").trim();
    if(!desc){ toast("Describe what happened"); return; }
    var stage = fv(box, "stage");
    var row = { received_on:rec, channel:fv(box, "channel"), guest_name:fv(box, "guest").trim()||null, contact:fv(box, "contact").trim()||null, dish:fv(box, "dish").trim()||null,
      nature:fv(box, "nature"), description:desc, stage:stage, investigation:fv(box, "investigation").trim()||null, outcome:fv(box, "outcome").trim()||null,
      reported_to_authority:qs(box, '[data-f="reported"]').checked, logged_by:fv(box, "by").trim()||adminName(),
      closed_on: stage === "closed" ? ((r && r.closed_on) || today()) : null };
    save.disabled = true; save.textContent = "Saving…";
    (id ? sb("food_complaints?id=eq." + id, { method:"PATCH", prefer:"return=minimal", body:row })
        : sb("food_complaints", { method:"POST", prefer:"return=minimal", body:[row] }))
      .then(function(){ toast(id ? "Saved" : "Complaint logged"); m.remove(); return reload(); })
      .then(drawAll)
      .catch(function(e){ toast("Failed: " + e.message); save.disabled = false; save.textContent = id ? "Save changes" : "Add complaint"; });
  };
  if(!id) return;
  qs(box, '[data-x="del"]').onclick = function(){
    if(!confirm("Delete complaint #" + r.ref_no + "? This cannot be undone. If it is finished with, set it to Closed instead.")) return;
    sb("food_complaints?id=eq." + id, { method:"DELETE" }).then(function(){ toast("Deleted"); m.remove(); return reload(); }).then(drawAll).catch(function(e){ toast("Failed: " + e.message); });
  };
  qs(box, '[data-x="action"]').onclick = function(){
    var b = this;
    sb("checklist_actions?select=id,ref_no&source=eq.complaint&source_ref=eq." + id).then(function(ex){
      if(ex && ex.length && !confirm("An action (#" + ex[0].ref_no + ") already exists for this complaint. Create another?")) return null;
      b.disabled = true;
      return createAction({ title:"Complaint #" + r.ref_no + " follow-up", detail:[r.dish ? "Dish: " + r.dish : "", r.description || ""].filter(function(x){ return x; }).join("\n") || null, source:"complaint", source_ref:id, priority:isSerious(r) ? 1 : 3 })
        .then(function(a){ toast("Action created" + (a && a.ref_no ? " (#" + a.ref_no + ")" : "") + ": see the Actions page"); });
    }).catch(function(e){ toast("Failed: " + e.message); }).then(function(){ b.disabled = false; });
  };
}

MODULES.complaints = {
  render: render,
  refresh: refresh,
  /* red badge when an allergen or illness complaint is open, amber otherwise */
  badge: function(cb){
    sb("food_complaints?select=id,nature&stage=neq.closed").then(function(r){
      r = r || [];
      var serious = r.some(function(x){ return x.nature === "allergen" || x.nature === "illness"; });
      cb(r.length, !serious);
    }).catch(function(){});
  }
};
})();
