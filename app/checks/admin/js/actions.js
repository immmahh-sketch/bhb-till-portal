/* Checks Admin: Actions.
   Follow-up tasks from failed checks, the temperature log, complaints, enforcement visits, accidents, or added by hand.
   Table: checklist_actions. Plugs in as MODULES.actions (see the module contract at the top of admin/index.html).
   Other pages can open one action with MODULES.actions.openAction(id) after setTab("actions"). ES5 only. */
(function(){
"use strict";

var A = { rows:[], loaded:false, err:"", box:null, tile:"", status:"active", prio:"", source:"", area:"", owner:"", q:"", sort:"due", pending:null, req:0 };
var SRC = { checklist:"Checklist", temperature:"Temperature log", complaint:"Food complaint", enforcement:"Enforcement visit", accident:"Accident report", manual:"Added by hand" };
var SRC_ORDER = ["checklist","temperature","complaint","enforcement","accident","manual"];
var PRIO = { 1:"Critical", 2:"High", 3:"Medium", 4:"Low", 5:"Minor" };
var STAT = { open:"Open", in_progress:"In progress", closed:"Closed" };

function isClosed(r){ return r.status === "closed"; }
function isOverdue(r){ if(isClosed(r) || !r.due_date) return false; return daysUntil(r.due_date) < 0; }
function tplFind(id){ var t = null; (ST.templates || []).forEach(function(x){ if(x.id === id) t = x; }); return t; }
function tplName(id){ var t = id ? tplFind(id) : null; return t ? t.name : ""; }
function runFind(id){ var r = null; (ST.runs || []).forEach(function(x){ if(x.id === id) r = x; }); return r; }
function rowById(id){ var r = null; A.rows.forEach(function(x){ if(x.id === id) r = x; }); return r; }
function prioPill(p){
  p = +p || 3;
  var cls = p === 2 ? "overdue" : (p === 3 ? "late" : (p === 4 ? "notdue" : "none"));
  var style = p === 1 ? ' style="background:#96402f;color:#fff"' : "";
  return '<span class="pill ' + cls + '"' + style + '>' + (PRIO[p] || p) + '</span>';
}
function statPill(s){
  var cls = s === "closed" ? "closed" : (s === "in_progress" ? "due" : "open");
  return '<span class="pill ' + cls + '">' + escA(STAT[s] || s) + '</span>';
}
function dueHtml(r){
  if(!r.due_date) return '<span class="muted">No date</span>';
  if(isOverdue(r)){ var n = -daysUntil(r.due_date); return '<b style="color:#96402f">' + escA(fmtDate(r.due_date)) + '</b><div class="muted" style="color:#96402f">' + n + (n === 1 ? " day" : " days") + ' overdue</div>'; }
  return escA(fmtDate(r.due_date));
}
function distinct(key){
  var seen = {}, out = [];
  A.rows.forEach(function(r){ var v = r[key]; if(v && !seen[v]){ seen[v] = 1; out.push(v); } });
  out.sort(function(a, b){ return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  return out;
}
function fld(label, inner, basis){ return '<label style="display:block;-webkit-flex:1 1 ' + (basis || 200) + 'px;flex:1 1 ' + (basis || 200) + 'px;margin:0 10px 10px 0;font-size:12px;font-weight:800;color:#5c6b52">' + label + '<span style="display:block;margin-top:4px;font-weight:400;color:#141414">' + inner + '</span></label>'; }
var INP = ' style="width:100%"';
var ROW = '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap">';

/* ---------------- data ---------------- */
function load(){
  var mine = ++A.req;
  return sbAll("checklist_actions?select=*&order=created_at.desc").then(function(rows){
    if(mine !== A.req) return;
    A.rows = rows; A.loaded = true; A.err = "";
    if(A.box && ST.tab === "actions") drawAll();
    tryPending();
  }).catch(function(e){
    if(mine !== A.req) return;
    A.err = e.message;
    if(A.box && !A.loaded) A.box.innerHTML = '<h2 class="pagetitle">Actions</h2><div class="card"><b>The actions could not be loaded.</b><br><span class="muted">' + escA(e.message) + '</span></div>';
  });
}
function tryPending(){
  if(!A.pending || !A.loaded) return;
  var r = rowById(A.pending); A.pending = null;
  if(r) openEdit(r.id);
}
function patchRow(id, patch){
  return sb("checklist_actions?id=eq." + id, { method:"PATCH", prefer:"return=representation", body:patch }).then(function(res){
    var upd = (res || [])[0];
    A.rows = A.rows.map(function(r){ return r.id === id ? (upd || r) : r; });
    drawAll();
    return upd;
  });
}

/* ---------------- filtering ---------------- */
function tileOk(t, r){
  var n;
  if(t === "open") return !isClosed(r);
  if(t === "overdue") return isOverdue(r);
  if(t === "week"){ n = (!isClosed(r) && r.due_date) ? daysUntil(r.due_date) : null; return n !== null && n >= 0 && n <= 7; }
  if(t === "progress") return r.status === "in_progress";
  if(t === "closed30") return isClosed(r) && !!r.closed_at && (Date.now() - new Date(r.closed_at).getTime()) <= 30 * 86400000;
  return true;
}
function filtered(){
  var q = A.q.trim().toLowerCase();
  var out = A.rows.filter(function(r){
    if(A.tile){ if(!tileOk(A.tile, r)) return false; }
    else if(A.status === "active"){ if(isClosed(r)) return false; }
    else if(A.status !== "all" && r.status !== A.status) return false;
    if(A.prio && String(r.priority) !== A.prio) return false;
    if(A.source && r.source !== A.source) return false;
    if(A.area && r.area !== A.area) return false;
    if(A.owner && r.owner_name !== A.owner) return false;
    if(q){
      var hay = ((r.title || "") + " " + (r.detail || "") + " " + (r.owner_name || "") + " " + (r.area || "") + " " + (r.closure_note || "") + " " + (r.source_ref || "") + " #" + r.ref_no + " " + tplName(r.template_id)).toLowerCase();
      if(hay.indexOf(q) < 0) return false;
    }
    return true;
  });
  function cmpDue(a, b){
    var ca = isClosed(a) ? 1 : 0, cb = isClosed(b) ? 1 : 0; if(ca !== cb) return ca - cb;
    if(a.due_date && !b.due_date) return -1; if(!a.due_date && b.due_date) return 1;
    if(a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1;
    if((a.priority || 3) !== (b.priority || 3)) return (a.priority || 3) - (b.priority || 3);
    return (b.ref_no || 0) - (a.ref_no || 0);
  }
  out.sort(function(a, b){
    if(A.sort === "new") return a.created_at < b.created_at ? 1 : (a.created_at > b.created_at ? -1 : 0);
    if(A.sort === "priority"){ if((a.priority || 3) !== (b.priority || 3)) return (a.priority || 3) - (b.priority || 3); return cmpDue(a, b); }
    return cmpDue(a, b);
  });
  return out;
}

/* ---------------- page ---------------- */
function render(box){
  A.box = box;
  box.innerHTML =
    '<h2 class="pagetitle">Actions</h2>' +
    '<p class="muted" style="margin:0 0 12px">Jobs that need doing after a failed check, a temperature out of range, a complaint, a visit or an accident. Every one has an owner and a date, and stays here until it is closed with a note.</p>' +
    '<div class="tiles" id="axTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Show<select id="axStatus"><option value="active">Not closed</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="closed">Closed</option><option value="all">All</option></select></label>' +
      '<label>Priority<select id="axPrio"><option value="">All priorities</option>' + [1,2,3,4,5].map(function(p){ return '<option value="' + p + '">' + PRIO[p] + '</option>'; }).join("") + '</select></label>' +
      '<label>Source<select id="axSource"><option value="">All sources</option>' + SRC_ORDER.map(function(s){ return '<option value="' + s + '">' + SRC[s] + '</option>'; }).join("") + '</select></label>' +
      '<label>Area<select id="axArea"></select></label>' +
      '<label>Owner<select id="axOwner"></select></label>' +
      '<label>Search<input id="axQ" type="search" placeholder="Title, notes, owner"></label>' +
      '<label>Sort by<select id="axSort"><option value="due">Overdue first, then due date</option><option value="new">Newest first</option><option value="priority">Priority</option></select></label>' +
    '</div><div class="addbar" style="margin-top:4px"><button class="primary" id="axAdd">Add an action</button><button id="axCsv">Download as CSV</button><button id="axClear">Clear filters</button></div></div>' +
    '<div id="axList"></div>';
  $("axStatus").onchange = function(){ A.status = this.value; A.tile = ""; drawAll(); };
  $("axPrio").onchange = function(){ A.prio = this.value; drawAll(); };
  $("axSource").onchange = function(){ A.source = this.value; drawAll(); };
  $("axArea").onchange = function(){ A.area = this.value; drawAll(); };
  $("axOwner").onchange = function(){ A.owner = this.value; drawAll(); };
  $("axQ").oninput = function(){ A.q = this.value; drawList(); };
  $("axSort").onchange = function(){ A.sort = this.value; drawList(); };
  $("axAdd").onclick = openAdd;
  $("axCsv").onclick = exportCsv;
  $("axClear").onclick = function(){ A.tile = ""; A.status = "active"; A.prio = ""; A.source = ""; A.area = ""; A.owner = ""; A.q = ""; A.sort = "due"; syncControls(); drawAll(); };
  syncControls();
  if(A.loaded){ drawAll(); load(); }
  else { $("axList").innerHTML = '<div class="card muted">Loading…</div>'; load(); }
}
function syncControls(){
  $("axStatus").value = A.status; $("axPrio").value = A.prio; $("axSource").value = A.source; $("axQ").value = A.q; $("axSort").value = A.sort;
  fillSelect("axArea", "All areas", distinct("area"), A.area); fillSelect("axOwner", "All owners", distinct("owner_name"), A.owner);
}
function fillSelect(id, allLabel, values, cur){
  var s = $(id); if(!s) return;
  var html = '<option value="">' + escA(allLabel) + '</option>';
  values.forEach(function(v){ html += '<option value="' + escA(v) + '"' + (v === cur ? " selected" : "") + '>' + escA(v) + '</option>'; });
  if(cur && values.indexOf(cur) < 0){ html += '<option value="' + escA(cur) + '" selected>' + escA(cur) + '</option>'; }
  s.innerHTML = html;
}
function refresh(box){
  A.box = box;
  if(!$("axList")){ render(box); return; }
  load();
}
function drawAll(){
  if(!$("axTiles")) return;
  fillSelect("axArea", "All areas", distinct("area"), A.area);
  fillSelect("axOwner", "All owners", distinct("owner_name"), A.owner);
  $("axStatus").value = A.status;
  drawTiles(); drawList();
}
function drawTiles(){
  var c = { open:0, overdue:0, week:0, progress:0, closed30:0 };
  A.rows.forEach(function(r){ Object.keys(c).forEach(function(k){ if(tileOk(k, r)) c[k]++; }); });
  var defs = [
    ["open", "Open", "not closed yet", "#c9822e"],
    ["overdue", "Overdue", "past the due date", c.overdue ? "#96402f" : "#2f6d3d"],
    ["week", "Due in the next 7 days", "today up to a week away", "#c8a13c"],
    ["progress", "In progress", "someone is on it", "#5c6b52"],
    ["closed30", "Closed in the last 30 days", "finished with a note", "#2f6d3d"]
  ];
  $("axTiles").innerHTML = defs.map(function(d){
    return '<button class="tile' + (A.tile === d[0] ? " sel" : "") + '" data-t="' + d[0] + '" style="border-top-color:' + d[3] + '"><div class="n">' + c[d[0]] + '</div><div class="l">' + d[1] + '</div><div class="s">' + d[2] + '</div></button>';
  }).join("");
  Array.prototype.forEach.call($("axTiles").querySelectorAll("button[data-t]"), function(b){
    b.onclick = function(){ var t = b.getAttribute("data-t"); if(A.tile === t){ A.tile = ""; A.status = "active"; } else { A.tile = t; A.status = "all"; } drawAll(); };
  });
}
function drawList(){
  var el = $("axList"); if(!el) return;
  var list = filtered();
  if(!A.rows.length){
    el.innerHTML = '<div class="card"><b>No actions yet.</b><div class="muted" style="margin-top:4px">When a check fails, a temperature is out of range or a complaint needs following up, the job appears here with an owner and a due date. You can also log one yourself with Add an action.</div></div>';
    return;
  }
  var html = '<div class="muted" style="margin:0 0 6px">Showing ' + list.length + ' of ' + A.rows.length + ' actions' + (A.tile ? ' (a tile is selected: click it again to clear it)' : '') + '</div>';
  if(!list.length){
    el.innerHTML = html + '<div class="card"><b>Nothing matches these filters.</b><div class="muted" style="margin-top:4px">Try Clear filters, or choose All in the Show box to include closed actions.</div></div>';
    return;
  }
  html += '<div class="tablewrap"><table><thead><tr><th>Ref</th><th>Action</th><th>Source</th><th>Area</th><th>Priority</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead><tbody>';
  list.forEach(function(r){
    var tn = tplName(r.template_id), snip = r.detail ? String(r.detail).replace(/\s+/g, " ") : "";
    if(snip.length > 110) snip = snip.slice(0, 110) + "…";
    html += '<tr class="clk" data-id="' + escA(r.id) + '"><td>#' + escA(r.ref_no) + '</td>' +
      '<td style="min-width:200px"><b>' + esc(r.title) + '</b>' + (snip ? '<div class="muted">' + esc(snip) + '</div>' : '') + (tn ? '<div class="muted">Check: ' + esc(tn) + '</div>' : '') + '</td>' +
      '<td>' + escA(SRC[r.source] || r.source || "") + '</td><td>' + (r.area ? esc(r.area) : '<span class="muted">–</span>') + '</td><td>' + prioPill(r.priority) + '</td>' +
      '<td>' + (r.owner_name ? esc(r.owner_name) : '<span class="muted">Nobody yet</span>') + '</td><td>' + dueHtml(r) + '</td><td>' + statPill(r.status) + '</td></tr>';
  });
  el.innerHTML = html + '</tbody></table></div>';
  Array.prototype.forEach.call(el.querySelectorAll("tr[data-id]"), function(tr){ tr.onclick = function(){ openEdit(tr.getAttribute("data-id")); }; });
}
function exportCsv(){
  var rows = [["Ref", "Title", "Detail", "Source", "Source reference", "Check", "Area", "Priority", "Owner", "Owner email", "Due date", "Status", "Raised", "Raised by", "Closed", "Closed by", "Closure note", "Photo"]];
  filtered().forEach(function(r){
    rows.push([r.ref_no, r.title, r.detail || "", SRC[r.source] || r.source, r.source_ref || "", tplName(r.template_id), r.area || "", PRIO[r.priority] || r.priority, r.owner_name || "", r.owner_email || "", r.due_date || "", STAT[r.status] || r.status, r.created_at ? fmtDT(r.created_at) : "", r.created_by || "", r.closed_at ? fmtDT(r.closed_at) : "", r.closed_by || "", r.closure_note || "", r.photo_url || ""]);
  });
  csvDownload("actions-" + ymd(new Date()) + ".csv", rows);
}

/* ---------------- add / edit ---------------- */
function lists(){
  return '<datalist id="axOwners">' + distinct("owner_name").map(function(o){ return '<option value="' + escA(o) + '"></option>'; }).join("") + '</datalist>' +
    '<datalist id="axAreas">' + distinct("area").map(function(o){ return '<option value="' + escA(o) + '"></option>'; }).join("") + '</datalist>';
}
function prioSelect(cur){ return '<select data-f="priority"' + INP + '>' + [1,2,3,4,5].map(function(p){ return '<option value="' + p + '"' + (p === (+cur || 3) ? " selected" : "") + '>' + p + ' - ' + PRIO[p] + '</option>'; }).join("") + '</select>'; }
function wireOwner(m){
  var nm = m.querySelector('[data-f="owner_name"]'), em = m.querySelector('[data-f="owner_email"]');
  nm.onchange = function(){
    if(em.value.trim()) return;
    var hit = null; A.rows.forEach(function(r){ if(r.owner_name === nm.value.trim() && r.owner_email) hit = r.owner_email; });
    if(hit) em.value = hit;
  };
}
function val(m, f){ var e = m.querySelector('[data-f="' + f + '"]'); return e ? e.value.trim() : ""; }
function emailOk(s){ return !s || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }

function openAdd(){
  var m = showModal(
    '<h2>Add an action</h2><p class="muted" style="margin:4px 0 12px">For a job that did not come from a check. Say what needs doing, who owns it and when it is due.</p>' + lists() +
    ROW + fld("What needs doing", '<input data-f="title"' + INP + ' maxlength="200" placeholder="For example: Replace the cracked chopping board in the main kitchen">', 400) +
      fld("More detail (optional)", '<textarea data-f="detail" rows="3"' + INP + '></textarea>', 400) +
    '</div>' + ROW +
      fld("Area", '<input data-f="area" list="axAreas"' + INP + ' placeholder="Kitchen, Bar, Rooms…">') + fld("Priority", prioSelect(3)) +
      fld("Owner", '<input data-f="owner_name" list="axOwners"' + INP + ' placeholder="Who is responsible">') + fld("Owner email (optional)", '<input data-f="owner_email" type="email"' + INP + '>') +
      fld("Due date", '<input data-f="due_date" type="date"' + INP + '>') +
    '</div><div class="addbar" style="margin-top:8px"><button class="primary" data-a="save">Add this action</button><button data-a="cancel">Cancel</button><span class="muted" data-r="msg"></span></div>');
  wireOwner(m);
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  var save = m.querySelector('[data-a="save"]'), msg = m.querySelector('[data-r="msg"]');
  save.onclick = function(){
    var title = val(m, "title"); if(!title){ msg.textContent = "Please say what needs doing."; msg.style.color = "#96402f"; return; }
    if(!emailOk(val(m, "owner_email"))){ msg.textContent = "That is not an email address."; msg.style.color = "#96402f"; return; }
    save.disabled = true; msg.style.color = ""; msg.textContent = "Saving…";
    createAction({ title:title, detail:val(m, "detail"), source:"manual", area:val(m, "area"), priority:+val(m, "priority") || 3, owner_name:val(m, "owner_name"), owner_email:val(m, "owner_email"), due_date:val(m, "due_date") })
      .then(function(row){ if(row) A.rows.unshift(row); drawAll(); m.remove(); toast("Action added"); })
      .catch(function(e){ save.disabled = false; msg.style.color = "#96402f"; msg.textContent = "Could not save: " + e.message; });
  };
  setTimeout(function(){ var t = m.querySelector('[data-f="title"]'); if(t) t.focus(); }, 30);
}

function openEdit(id){
  var r = rowById(id); if(!r) return;
  var closed = isClosed(r), run = r.run_id ? runFind(r.run_id) : null, tpl = r.template_id ? tplFind(r.template_id) : null;
  var meta = 'Raised ' + (r.created_at ? escA(fmtDT(r.created_at)) : "") + (r.created_by ? ' by ' + esc(r.created_by) : "") + ' · From: ' + escA(SRC[r.source] || r.source || "") + (tpl ? ' · Check: ' + esc(tpl.name) : "") + (r.source_ref && r.source !== "checklist" ? ' · Reference: ' + esc(r.source_ref) : "");
  var statusSel = closed ? "" : fld("Status", '<select data-f="status"' + INP + '><option value="open"' + (r.status === "open" ? " selected" : "") + '>Open</option><option value="in_progress"' + (r.status === "in_progress" ? " selected" : "") + '>In progress</option></select>');
  var closeBlock;
  if(closed){
    closeBlock = '<div class="box" style="margin:6px 0 10px"><h3>Closed</h3><div>' + escA(fmtDT(r.closed_at)) + (r.closed_by ? ' by ' + esc(r.closed_by) : "") + '</div>' +
      '<div style="margin-top:6px;white-space:pre-wrap">' + (r.closure_note ? esc(r.closure_note) : '<span class="muted">No closing note was recorded.</span>') + '</div>' +
      (r.photo_url ? '<div style="margin-top:8px"><a href="' + escA(r.photo_url) + '" target="_blank" rel="noopener"><img src="' + escA(r.photo_url) + '" alt="Photo" style="max-width:260px;max-height:200px;border:1px solid rgba(26,26,26,.14);border-radius:8px"></a></div>' : "") +
      '<div class="addbar" style="margin-top:8px"><button data-a="reopen">Reopen this action</button></div></div>';
  } else {
    closeBlock = '<div class="box" style="margin:6px 0 10px"><h3>Close this action</h3><p class="muted" style="margin:0 0 8px">Say what was done. A note is needed before it can be closed. A photo of the finished job is optional.</p>' +
      ROW + fld("What was done", '<textarea data-f="closure_note" rows="3"' + INP + ' placeholder="For example: Board binned and replaced, all staff told"></textarea>', 300) +
      fld("Photo (optional)", '<input type="file" data-f="photo" accept="image/*"' + INP + '>', 300) + '</div>' +
      (r.photo_url ? '<div class="muted" style="margin-bottom:8px">There is already a photo on this action: <a href="' + escA(r.photo_url) + '" target="_blank" rel="noopener">view it</a>. A new photo here replaces it.</div>' : "") +
      '<div class="addbar"><button class="primary" data-a="close">Close this action</button></div></div>';
  }
  var m = showModal(
    '<h2>Action #' + escA(r.ref_no) + ' ' + statPill(r.status) + '</h2><p class="muted" style="margin:4px 0 12px">' + meta + '</p>' + lists() +
    ROW + fld("Title", '<input data-f="title"' + INP + ' maxlength="200" value="' + escA(r.title) + '">', 400) +
      fld("Detail", '<textarea data-f="detail" rows="3"' + INP + '>' + esc(r.detail || "") + '</textarea>', 400) +
    '</div>' + ROW +
      fld("Priority", prioSelect(r.priority)) + statusSel +
      fld("Owner", '<input data-f="owner_name" list="axOwners"' + INP + ' value="' + escA(r.owner_name || "") + '">') + fld("Owner email", '<input data-f="owner_email" type="email"' + INP + ' value="' + escA(r.owner_email || "") + '">') +
      fld("Due date", '<input data-f="due_date" type="date"' + INP + ' value="' + escA(r.due_date || "") + '">') +
      fld("Area", '<input data-f="area" list="axAreas"' + INP + ' value="' + escA(r.area || "") + '">') +
    '</div>' + closeBlock +
    '<div class="addbar" style="margin-top:8px"><button class="primary" data-a="save">Save changes</button>' +
      (run && tpl ? '<button data-a="check">Open the check</button>' : '') +
      '<button data-a="cancel">Cancel</button><button class="del" data-a="del">Delete</button><span class="muted" data-r="msg"></span></div>');
  wireOwner(m);
  var msg = m.querySelector('[data-r="msg"]');
  function bad(t){ msg.style.color = "#96402f"; msg.textContent = t; }
  function busy(on, t){ Array.prototype.forEach.call(m.querySelectorAll("button"), function(b){ b.disabled = on; }); msg.style.color = ""; msg.textContent = on ? (t || "Saving…") : ""; }
  function collect(){
    var o = { title:val(m, "title"), detail:val(m, "detail") || null, priority:+val(m, "priority") || 3, owner_name:val(m, "owner_name") || null, owner_email:val(m, "owner_email") || null, due_date:val(m, "due_date") || null, area:val(m, "area") || null };
    if(!closed) o.status = val(m, "status") || "open";
    return o;
  }
  function check(o){ if(!o.title){ bad("The title cannot be empty."); return false; } if(!emailOk(o.owner_email || "")){ bad("That is not an email address."); return false; } return true; }
  function fail(e){ busy(false); bad("Could not save: " + e.message); }
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  m.querySelector('[data-a="save"]').onclick = function(){
    var o = collect(); if(!check(o)) return;
    busy(true); patchRow(id, o).then(function(){ m.remove(); toast("Saved"); }).catch(fail);
  };
  m.querySelector('[data-a="del"]').onclick = function(){
    if(!confirm("Delete action #" + r.ref_no + "? This cannot be undone. If it is finished, close it instead so the record is kept.")) return;
    busy(true, "Deleting…");
    sb("checklist_actions?id=eq." + id, { method:"DELETE", prefer:"return=minimal" }).then(function(){
      A.rows = A.rows.filter(function(x){ return x.id !== id; }); drawAll(); m.remove(); toast("Action deleted");
    }).catch(function(e){ busy(false); bad("Could not delete: " + e.message); });
  };
  var cb = m.querySelector('[data-a="check"]');
  if(cb) cb.onclick = function(){ openRun(run, tpl); };
  var ro = m.querySelector('[data-a="reopen"]');
  if(ro) ro.onclick = function(){
    busy(true, "Reopening…");
    patchRow(id, { status:"open", closed_at:null, closed_by:null, closure_note:null }).then(function(){ m.remove(); toast("Action reopened"); }).catch(fail);
  };
  var cl = m.querySelector('[data-a="close"]');
  if(cl) cl.onclick = function(){
    var o = collect(); if(!check(o)) return;
    var note = val(m, "closure_note"); if(!note){ bad("Please say what was done before closing this action."); return; }
    var file = m.querySelector('[data-f="photo"]').files[0];
    busy(true, file ? "Uploading the photo…" : "Closing…");
    var up = file ? sbUpload("compliance", uid() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, file.type || "application/octet-stream") : Promise.resolve(null);
    up.then(function(url){
      o.status = "closed"; o.closed_at = new Date().toISOString(); o.closed_by = adminName(); o.closure_note = note;
      if(url) o.photo_url = url;
      return patchRow(id, o);
    }).then(function(){ m.remove(); toast("Action closed"); }).catch(fail);
  };
}

MODULES.actions = {
  render: render,
  refresh: refresh,
  openAction: function(id){ A.pending = id; tryPending(); },
  badge: function(cb){
    sb("checklist_actions?select=id,due_date,status&status=neq.closed").then(function(rows){
      rows = rows || []; var od = 0;
      rows.forEach(function(r){ if(r.due_date && daysUntil(r.due_date) < 0) od++; });
      cb(rows.length, od === 0);      // red when anything is overdue, amber otherwise (second argument true = amber)
    }).catch(function(){});
  }
};
})();
