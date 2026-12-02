/* Checks Admin: Risk assessments & COSHH register (table ra_register).
   Plugs in as MODULES.risk. ES5 only (old tablets): var, function, XMLHttpRequest through sb(). */
(function(){
"use strict";

var AREA_SUGGEST = ["Kitchen","Bar","Front of house","Housekeeping","Grounds","Marquee","Whole venue"];
var TITLE_SUGGEST = ["Fire","Legionella","Manual handling","Slips trips and falls","Working at height","Lone working","Event/marquee","Allergen management"];
var ST_LBL = { ok:"Current", soon:"Review due within 30 days", overdue:"Review overdue", none:"No review date set" };
var ST_COL = { ok:"#2f6d3d", soon:"#c9822e", overdue:"#b4452f", none:"#9a9a8a" };
var SM = "padding:4px 9px;font-size:12px;margin:2px 4px 2px 0";
var KIND_LBL = { risk_assessment:"Risk assessments", coshh:"COSHH substances" };

var RS = { kind:"risk_assessment", state:"", area:"", q:"", rows:[], visible:[], box:null, token:0 };

/* ---------- helpers ---------- */
function safeUrl(u){ return /^https?:\/\//i.test(u||"") ? u : "#"; }
function trim(s){ return String(s==null?"":s).replace(/^\s+|\s+$/g,""); }
function byId(id){ for(var i=0;i<RS.rows.length;i++){ if(RS.rows[i].id===id) return RS.rows[i]; } return null; }
/* ok | soon | overdue | none | archived */
function rState(r){
  if(r.status==="archived") return "archived";
  var s = expiryState(r.review_due, 30);
  if(s==="expired") return "overdue";
  if(r.status==="review_needed") return "overdue";
  return s==="valid" ? "ok" : s;
}
function actEl(e, root){ var n = e.target; while(n && n!==root){ if(n.getAttribute && n.getAttribute("data-act")) return n; n = n.parentNode; } return null; }
function setOptions(sel, items, value, firstLabel){
  if(!sel) return;
  var sig = items.join("\u0001") + "|" + firstLabel;
  if(sel._sig !== sig){
    sel._sig = sig;
    var h = '<option value="">'+esc(firstLabel)+'</option>';
    items.forEach(function(c){ h += '<option value="'+escA(c)+'">'+esc(c)+'</option>'; });
    sel.innerHTML = h;
  }
  sel.value = value;
}
function plusMonths(dateStr, n){
  var p = dateStr.split("-"), y = +p[0], m = +p[1]-1, d = +p[2];
  var x = new Date(y, m+n, d);
  if(x.getDate()!==d) x = new Date(y, m+n+1, 0);   // 29 Feb etc: last day of the month
  return ymd(x);
}
function load(){ return sbAll("ra_register?select=*&order=title.asc").then(function(rows){ RS.rows = rows || []; }); }
function reloadAndDraw(){ var tk = RS.token; return load().then(function(){ if(tk===RS.token) draw(); }); }
function kindRows(){ return RS.rows.filter(function(r){ return (r.kind||"risk_assessment")===RS.kind; }); }
function kindWord(){ return RS.kind==="coshh" ? "COSHH substance" : "risk assessment"; }
function uploadFile(f){ return sbUpload("compliance", uid()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_"), f, f.type||"application/octet-stream"); }
function areaNames(){
  var seen = {}, out = [];
  RS.rows.forEach(function(r){ if(r.area && !seen[r.area.toLowerCase()]){ seen[r.area.toLowerCase()] = 1; out.push(r.area); } });
  out.sort(function(a,b){ return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  return out;
}

/* ---------- page shell ---------- */
function render(box){
  RS.box = box; RS.token++;
  var tk = RS.token;
  box.innerHTML =
    '<h2 class="pagetitle">Risk assessments &amp; COSHH</h2>' +
    '<p class="muted" style="margin:0 0 12px">The venue\'s risk assessments and the hazardous substances (COSHH) in use, with when each is next due for review. Click a tile to see only those.</p>' +
    '<div style="margin-bottom:12px"><div class="seg" id="rxSeg"><button data-act="kind" data-v="risk_assessment">Risk assessments</button><button data-act="kind" data-v="coshh">COSHH substances</button></div></div>' +
    '<div id="rxTiles"><div class="card muted">Loading…</div></div>' +
    '<div class="card"><div class="addbar">' +
      '<select id="rxArea"><option value="">All areas</option></select>' +
      '<select id="rxState"></select>' +
      '<input id="rxQ" placeholder="Search…" style="min-width:200px">' +
      '<span class="muted" id="rxCount"></span>' +
      '<button class="primary" id="rxAdd"></button>' +
      '<button id="rxCsv">Download CSV</button>' +
    '</div></div>' +
    '<div class="tablewrap"><table><thead><tr><th id="rxThTitle">Title</th><th>Area</th><th>Assessed by</th><th>Assessed on</th><th>Review due</th><th>File</th><th></th></tr></thead><tbody id="rxBody"></tbody></table></div>';

  $("rxQ").value = RS.q;
  $("rxArea").onchange = function(){ RS.area = this.value; draw(); };
  $("rxState").onchange = function(){ RS.state = this.value; draw(); };
  $("rxQ").oninput = function(){ RS.q = this.value; draw(); };
  $("rxAdd").onclick = function(){ openForm(null); };
  $("rxCsv").onclick = exportCsv;
  box.onclick = function(e){
    var el = actEl(e, box); if(!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id"), v = el.getAttribute("data-v");
    if(act==="kind"){ if(RS.kind!==v){ RS.kind = v; RS.state = ""; RS.area = ""; draw(); } }
    else if(act==="tile"){ RS.state = (RS.state===v ? "" : v); draw(); }
    else if(act==="showarch"){ RS.state = "archived"; draw(); }
    else if(act==="edit") openForm(id);
    else if(act==="rev") openReviewed(id);
    else if(act==="arch") setStatus(id, "archived");
    else if(act==="rest") setStatus(id, "current");
    else if(act==="del") deleteRow(id);
  };
  load().then(function(){ if(tk===RS.token) draw(); }).catch(function(e){
    if(tk!==RS.token) return;
    $("rxTiles").innerHTML = '<div class="card"><b>The register could not be loaded.</b><br><span class="muted">'+esc(e.message)+'</span></div>';
  });
}
function refresh(box){
  if(!RS.box || RS.box!==box || !$("rxBody")) return;
  reloadAndDraw().catch(function(){});
}

/* ---------- drawing ---------- */
function draw(){
  if(!$("rxBody")) return;
  var coshh = RS.kind==="coshh";
  var all = kindRows();
  var live = all.filter(function(r){ return r.status!=="archived"; });
  var archived = all.length - live.length;

  Array.prototype.forEach.call($("rxSeg").querySelectorAll("button"), function(b){ b.className = (b.getAttribute("data-v")===RS.kind ? "on" : ""); });
  $("rxThTitle").textContent = coshh ? "Substance" : "Assessment";
  $("rxAdd").textContent = coshh ? "Add a COSHH substance" : "Add a risk assessment";
  $("rxQ").placeholder = coshh ? "Search substance, supplier or hazard…" : "Search title, area or hazard…";

  var counts = { ok:0, soon:0, overdue:0, none:0 };
  live.forEach(function(r){ counts[rState(r)]++; });
  var th = '<div class="tiles">';
  ["ok","soon","overdue","none"].forEach(function(s){
    th += '<button class="tile'+(RS.state===s?" sel":"")+'" data-act="tile" data-v="'+s+'" style="border-top-color:'+ST_COL[s]+'"><div class="n">'+counts[s]+'</div><div class="l">'+ST_LBL[s]+'</div>'+(s==="ok"?'<div class="s">review more than 30 days away</div>':'')+'</button>';
  });
  th += '</div>';
  th += '<p class="muted" style="margin:0 0 8px">'+(archived ? archived+' archived. <button class="linkbtn" data-act="showarch">Show archived</button>' : 'Nothing archived.')+'</p>';
  $("rxTiles").innerHTML = th;

  setOptions($("rxArea"), areaNames(), RS.area, "All areas");
  var stOpts = '<option value="">All (not archived)</option><option value="ok">'+ST_LBL.ok+'</option><option value="soon">'+ST_LBL.soon+'</option><option value="overdue">'+ST_LBL.overdue+'</option><option value="none">'+ST_LBL.none+'</option><option value="archived">Archived</option>';
  var sSel = $("rxState"); if(!sSel._built){ sSel._built = 1; sSel.innerHTML = stOpts; } sSel.value = RS.state;

  var q = (RS.q||"").toLowerCase(), rows = [];
  all.forEach(function(r){
    var s = rState(r);
    if(RS.state==="archived"){ if(s!=="archived") return; }
    else { if(s==="archived") return; if(RS.state && s!==RS.state) return; }
    if(RS.area && r.area!==RS.area) return;
    if(q){
      var hay = ((r.title||"")+" "+(r.area||"")+" "+(r.hazard||"")+" "+(r.supplier||"")+" "+(r.assessed_by||"")).toLowerCase();
      if(hay.indexOf(q) < 0) return;
    }
    rows.push(r);
  });
  RS.visible = rows;
  var h = "";
  rows.forEach(function(r){
    var s = rState(r), n = daysUntil(r.review_due), pill;
    if(s==="archived") pill = '<span class="pill none">Archived</span>';
    else if(s==="overdue") pill = '<span class="pill overdue">'+(n!==null && n<0 ? "Overdue by "+(-n)+" day"+(n===-1?"":"s") : "Review needed")+'</span>';
    else if(s==="soon") pill = '<span class="pill expiring">'+(n===0?"Due today":"Due in "+n+" day"+(n===1?"":"s"))+'</span>';
    else if(s==="ok") pill = '<span class="pill valid">In date</span>';
    else pill = '<span class="pill none">No date</span>';
    var sub = "";
    if(coshh && r.supplier) sub += '<div class="muted">Supplier: '+esc(r.supplier)+'</div>';
    if(r.hazard) sub += '<div class="muted">'+esc(r.hazard.length>110 ? r.hazard.slice(0,110)+"…" : r.hazard)+'</div>';
    h += '<tr'+(s==="archived"?' style="opacity:.65"':'')+'><td style="min-width:170px"><button class="linkbtn" data-act="edit" data-id="'+escA(r.id)+'">'+esc(r.title)+'</button>'+sub+'</td>' +
      '<td>'+esc(r.area||"—")+'</td><td>'+esc(r.assessed_by||"—")+'</td><td>'+esc(fmtDate(r.assessed_on))+'</td>' +
      '<td>'+esc(fmtDate(r.review_due))+'<div style="margin-top:3px">'+pill+'</div></td>' +
      '<td>'+(r.file_url?'<a href="'+escA(safeUrl(r.file_url))+'" target="_blank">'+esc(r.file_name||"View")+'</a>':'—')+'</td>' +
      '<td style="white-space:nowrap">' +
        (s!=="archived" ? '<button data-act="rev" data-id="'+escA(r.id)+'" style="'+SM+'">Reviewed today</button>' : '') +
        '<button data-act="edit" data-id="'+escA(r.id)+'" style="'+SM+'">Edit</button>' +
        (s==="archived" ? '<button data-act="rest" data-id="'+escA(r.id)+'" style="'+SM+'">Restore</button>' : '<button data-act="arch" data-id="'+escA(r.id)+'" style="'+SM+'">Archive</button>') +
        '<button class="del" data-act="del" data-id="'+escA(r.id)+'" style="'+SM+'">Delete</button>' +
      '</td></tr>';
  });
  if(!rows.length){
    var msg;
    if(!all.length) msg = coshh ? "No COSHH substances recorded yet. Click Add a COSHH substance to record the first one: for example a cleaning chemical, with its hazard, controls and first aid." : "No risk assessments recorded yet. Click Add a risk assessment to record the first one: for example Fire, Legionella or Manual handling.";
    else msg = "Nothing matches these filters.";
    h = '<tr><td colspan="7" class="muted">'+msg+'</td></tr>';
  }
  $("rxBody").innerHTML = h;
  $("rxCount").textContent = rows.length + (coshh ? " substance" : " assessment") + (rows.length===1?"":"s");
}

/* ---------- add / edit ---------- */
function openForm(id){
  var r = id ? byId(id) : null;
  if(id && !r) return;
  var isNew = !r;
  var kind = r ? (r.kind||"risk_assessment") : RS.kind;
  var areas = []; var seenA = {};
  areaNames().concat(AREA_SUGGEST).forEach(function(a){ var k = a.toLowerCase(); if(!seenA[k]){ seenA[k] = 1; areas.push(a); } });
  var h = '<h2>'+(isNew ? "Add to the register" : "Edit "+esc(r.title))+'</h2>' +
    '<datalist id="rxAreaList">'+areas.map(function(a){ return '<option value="'+escA(a)+'"></option>'; }).join("")+'</datalist>' +
    '<datalist id="rxTitleList">'+TITLE_SUGGEST.map(function(a){ return '<option value="'+escA(a)+'"></option>'; }).join("")+'</datalist>' +
    '<div class="card" style="margin-top:10px"><div class="filters" style="display:block">' +
    '<label>Type<select id="rfKind" style="width:100%"><option value="risk_assessment"'+(kind==="risk_assessment"?" selected":"")+'>Risk assessment</option><option value="coshh"'+(kind==="coshh"?" selected":"")+'>COSHH substance</option></select></label>' +
    '<label><span id="rfTitleL">Assessment title</span><input id="rfTitle" value="'+escA(r?r.title:"")+'" style="width:100%"></label>' +
    '<label>Area<input id="rfArea" list="rxAreaList" value="'+escA(r?r.area||"":(RS.area||""))+'" placeholder="e.g. Kitchen" style="width:100%"></label>' +
    '<label id="rfSupW">Supplier<input id="rfSup" value="'+escA(r?r.supplier||"":"")+'" style="width:100%"></label>' +
    '<label>Assessed by<input id="rfBy" value="'+escA(r?r.assessed_by||"":adminName())+'" style="width:100%"></label>' +
    '<label>Assessed on<input id="rfOn" type="date" value="'+escA(r?r.assessed_on||"":"")+'"></label>' +
    '<label>Review due<input id="rfDue" type="date" value="'+escA(r?r.review_due||"":"")+'"></label>' +
    (isNew ? '' : '<label>Status<select id="rfStatus"><option value="current"'+(r.status==="current"?" selected":"")+'>Current</option><option value="review_needed"'+(r.status==="review_needed"?" selected":"")+'>Review needed</option><option value="archived"'+(r.status==="archived"?" selected":"")+'>Archived</option></select></label>') +
    '<label><span id="rfHazL">Hazard</span><textarea id="rfHaz" rows="3" style="width:100%">'+esc(r?r.hazard||"":"")+'</textarea></label>' +
    '<label><span id="rfCtlL">Controls</span><textarea id="rfCtl" rows="3" style="width:100%">'+esc(r?r.controls||"":"")+'</textarea></label>' +
    '<label>Notes<textarea id="rfNotes" rows="2" style="width:100%">'+esc(r?r.notes||"":"")+'</textarea></label>' +
    '<label>File (the assessment or safety data sheet)<input id="rfFile" type="file" style="width:100%"></label>' +
    (r && r.file_url ? '<p class="muted" style="margin:0 0 10px">Current file: <a href="'+escA(safeUrl(r.file_url))+'" target="_blank">'+esc(r.file_name||"View")+'</a>. Choose a file above to replace it.</p>' : '') +
    '</div><div class="addbar"><button class="primary" id="rfSave">'+(isNew?"Add":"Save")+'</button><button id="rfCancel">Cancel</button></div></div>';
  var m = showModal(h);
  function applyKind(){
    var c = $("rfKind").value==="coshh";
    $("rfTitleL").textContent = c ? "Substance name" : "Assessment title";
    $("rfHazL").textContent = c ? "Hazard (e.g. irritant, corrosive)" : "Hazard";
    $("rfCtlL").textContent = c ? "Controls and first aid" : "Controls";
    $("rfSupW").style.display = c ? "block" : "none";
    if(c) $("rfTitle").removeAttribute("list"); else $("rfTitle").setAttribute("list","rxTitleList");
    $("rfTitle").placeholder = c ? "e.g. Oven cleaner" : "e.g. Fire, Legionella";
  }
  applyKind();
  $("rfKind").onchange = applyKind;
  $("rfOn").onchange = function(){ if(this.value && !$("rfDue").value) $("rfDue").value = plusMonths(this.value, 12); };
  $("rfCancel").onclick = function(){ m.remove(); };
  $("rfSave").onclick = function(){
    var title = trim($("rfTitle").value);
    if(!title){ toast("Enter a title"); return; }
    var c = $("rfKind").value==="coshh";
    var row = { kind:$("rfKind").value, title:title, area:trim($("rfArea").value)||null, assessed_by:trim($("rfBy").value)||null,
      assessed_on:$("rfOn").value||null, review_due:$("rfDue").value||null, hazard:trim($("rfHaz").value)||null, controls:trim($("rfCtl").value)||null,
      supplier:c ? (trim($("rfSup").value)||null) : null, notes:trim($("rfNotes").value)||null };
    row.status = isNew ? "current" : $("rfStatus").value;
    var f = $("rfFile").files && $("rfFile").files[0];
    var btn = $("rfSave"); btn.disabled = true; btn.textContent = f ? "Uploading…" : "Saving…";
    var step = f ? uploadFile(f).then(function(url){ row.file_url = url; row.file_name = f.name; }) : Promise.resolve();
    step.then(function(){
      return isNew ? sb("ra_register", { method:"POST", prefer:"return=minimal", body:[row] })
                   : sb("ra_register?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:row });
    }).then(function(){
      m.remove(); toast(isNew ? "Added" : "Saved");
      if(row.kind!==RS.kind){ RS.kind = row.kind; RS.state = ""; RS.area = ""; }
      return reloadAndDraw();
    }).catch(function(e){ toast("Failed: "+e.message); btn.disabled = false; btn.textContent = isNew?"Add":"Save"; });
  };
}

/* ---------- reviewed today ---------- */
function openReviewed(id){
  var r = byId(id); if(!r) return;
  var today = ymd(new Date());
  var h = '<h2>Reviewed today</h2>' +
    '<p class="muted" style="margin:4px 0 10px">'+esc(r.title)+'. This records the review and sets the next one 12 months away. Change the dates if they are different.</p>' +
    '<div class="card"><div class="filters" style="display:block">' +
    '<label>Reviewed on<input id="rvOn" type="date" value="'+today+'"></label>' +
    '<label>Next review due<input id="rvDue" type="date" value="'+plusMonths(today,12)+'"></label>' +
    '<label>Reviewed by<input id="rvBy" value="'+escA(r.assessed_by||adminName())+'" style="width:100%"></label></div>' +
    '<div class="addbar"><button class="primary" id="rvSave">Save review</button><button id="rvCancel">Cancel</button></div></div>';
  var m = showModal(h);
  $("rvOn").onchange = function(){ if(this.value) $("rvDue").value = plusMonths(this.value, 12); };
  $("rvCancel").onclick = function(){ m.remove(); };
  $("rvSave").onclick = function(){
    if(!$("rvOn").value || !$("rvDue").value){ toast("Enter both dates"); return; }
    var btn = $("rvSave"); btn.disabled = true;
    sb("ra_register?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ assessed_on:$("rvOn").value, review_due:$("rvDue").value, assessed_by:trim($("rvBy").value)||null, status:"current" } })
      .then(function(){ m.remove(); toast("Review recorded"); return reloadAndDraw(); })
      .catch(function(e){ toast("Failed: "+e.message); btn.disabled = false; });
  };
}

/* ---------- archive / delete ---------- */
function setStatus(id, status){
  sb("ra_register?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ status:status } })
    .then(function(){ toast(status==="archived" ? "Archived" : "Restored"); return reloadAndDraw(); })
    .catch(function(e){ toast("Failed: "+e.message); });
}
function deleteRow(id){
  var r = byId(id); if(!r) return;
  if(!confirm('Delete "'+r.title+'"? This cannot be undone. To keep it on file without it counting, use Archive instead.')) return;
  sb("ra_register?id=eq."+id, { method:"DELETE" })
    .then(function(){ toast("Deleted"); return reloadAndDraw(); })
    .catch(function(e){ toast("Failed: "+e.message); });
}

/* ---------- CSV ---------- */
function exportCsv(){
  var coshh = RS.kind==="coshh";
  var rows = [[coshh?"Substance":"Assessment","Area","Supplier","Assessed by","Assessed on","Review due","Review state","Status","Hazard",coshh?"Controls and first aid":"Controls","Notes","File"]];
  RS.visible.forEach(function(r){
    var s = rState(r);
    rows.push([r.title, r.area||"", r.supplier||"", r.assessed_by||"", r.assessed_on||"", r.review_due||"", s==="archived" ? "Archived" : ST_LBL[s], r.status||"", r.hazard||"", r.controls||"", r.notes||"", r.file_url||""]);
  });
  csvDownload((coshh?"coshh-register-":"risk-assessments-")+ymd(new Date())+".csv", rows);
}

/* ---------- side-panel badge: reviews overdue or due within 30 days, both kinds ---------- */
function badge(cb){
  sb("ra_register?select=status,review_due").then(function(rows){
    var n = 0;
    (rows||[]).forEach(function(r){ var s = rState(r); if(s==="overdue" || s==="soon") n++; });
    cb(n, true);
  }).catch(function(){ cb(0, true); });
}

MODULES.risk = { render:render, refresh:refresh, badge:badge };
})();
