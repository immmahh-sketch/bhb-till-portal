/* Checks Admin: Log books (8 Dec 2026).
   The registers (every water outlet, fire alarm call point, extinguisher, fire door and emergency light) and the record of every
   check made against them. This is the fire log book / water safety log book in online form: print it for an inspector, or
   export it as a spreadsheet. Staff record against it in the Checks app (Log books).
   Tables: lb_assets, lb_checks (and checklist_actions for failures). Plugs in as MODULES.logbooks. ES5 only. */
(function(){
"use strict";

var A = { book:"water", assets:[], checks:[], last:{}, loaded:false, box:null, q:"", st:"", inactive:false, req:0 };

var PILL = { ok:"valid", due:"soon", overdue:"overdue", never:"none", fail:"overdue" };

function fld(label, inner, basis){
  return '<label style="display:block;-webkit-flex:1 1 ' + (basis || 200) + 'px;flex:1 1 ' + (basis || 200) + 'px;margin:0 10px 10px 0;font-size:12px;font-weight:800;color:#5c6b52">' + label +
    '<span style="display:block;margin-top:4px;font-weight:400;color:#141414">' + inner + '</span></label>';
}
var INP = ' style="width:100%"';
var ROW = '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap">';
function numOrNull(v){ v = String(v == null ? "" : v).trim(); if(v === "") return null; var n = Number(v); return isNaN(n) ? null : n; }
function dstr(v){ return v ? new Date(v).toLocaleDateString("en-GB", { day:"numeric", month:"short", year:"numeric" }) : ""; }
function limitText(a){
  if(a.min_c != null && a.max_c != null) return a.min_c + " to " + a.max_c + "°C";
  if(a.min_c != null) return a.min_c + "°C or above";
  if(a.max_c != null) return a.max_c + "°C or below";
  return "";
}

/* ---------------- data ---------------- */
function load(){
  var mine = ++A.req, key = A.book;
  return Promise.all([
    sbAll("lb_assets?select=*&book=eq." + key + "&order=sort_order,name,id"),
    sbAll("lb_checks?select=*,lb_assets!inner(book)&lb_assets.book=eq." + key + "&order=checked_at.desc,id"),
    key === "water_flush" ? lbFlushLoad() : null
  ]).then(function(r){
    if(mine !== A.req) return;
    A.assets = r[0] || []; A.checks = r[1] || []; A.last = lbLatest(A.checks); A.loaded = true;
    if(A.box && ST.tab === "logbooks") draw();
  }).catch(function(e){
    if(mine === A.req && A.box) $("lbaBody").innerHTML = '<div class="card"><b>The log book could not be loaded.</b><br><span class="muted">' + escA(e.message) + '</span></div>';
  });
}
function render(box){
  A.box = box;
  box.innerHTML = '<h2 class="pagetitle">Log books</h2>' +
    '<p class="muted" style="margin:0 0 12px">The fire log book and water safety log book, online. Every item is listed once here, staff record each check in the Checks app (Log books) with the date and their name added automatically, and everything is kept as evidence. Print a book for the fire officer or the EHO, or export it to a spreadsheet.</p>' +
    '<div style="margin-bottom:12px"><span class="seg" id="lbaSeg">' + LB_ORDER.map(function(k){ return '<button data-v="' + k + '">' + esc(LB_BOOKS[k].title) + '</button>'; }).join("") + '</span></div>' +
    '<div id="lbaBody"><div class="card muted">Loading…</div></div>';
  Array.prototype.forEach.call($("lbaSeg").querySelectorAll("button"), function(b){ b.onclick = function(){ A.book = b.getAttribute("data-v"); A.loaded = false; A.q = ""; A.st = ""; syncSeg(); $("lbaBody").innerHTML = '<div class="card muted">Loading…</div>'; load(); }; });
  syncSeg(); load();
}
function refresh(box){ A.box = box; if(!$("lbaBody")){ render(box); return; } load(); }
function syncSeg(){ Array.prototype.forEach.call($("lbaSeg").querySelectorAll("button"), function(b){ b.className = b.getAttribute("data-v") === A.book ? "on" : ""; }); }

/* ---------------- the register ---------------- */
function summary(){
  var s = { n:0, ok:0, due:0, overdue:0, never:0, fail:0 };
  A.assets.forEach(function(a){ if(!a.active) return; s.n++; s[lbState(a, A.last[a.id]).state]++; });
  return s;
}
function draw(){
  var def = LB_BOOKS[A.book], temp = def.kind === "temp", s = summary();
  var html = '<div class="card"><div style="font-weight:800;font-size:15px">' + esc(def.title) + '</div><div class="muted" style="margin:2px 0 8px">' + esc(def.sub) + '. ' + esc(def.help) + '</div>' +
    '<div><span class="pill valid">' + (s.ok + s.due) + ' of ' + s.n + ' in date</span> ' + (s.due ? '<span class="pill soon">' + s.due + ' due soon</span> ' : '') + (s.overdue ? '<span class="pill overdue">' + s.overdue + ' overdue</span> ' : '') +
    (s.never ? '<span class="pill none">' + s.never + ' never checked</span> ' : '') + (s.fail ? '<span class="pill overdue">' + s.fail + ' failed</span> ' : '') +
    '<span class="muted">Each one is due every ' + def.every + ' days unless it has its own interval.</span></div></div>' +
    '<div class="card"><div class="addbar"><button class="primary" id="lbaAdd">' + (temp ? "Add outlets for a room or area" : "Add one") + '</button>' + (temp ? '' : '<button id="lbaMany">Add several</button>') +
    '<button id="lbaCsv">Export to spreadsheet</button><button id="lbaPrint">Print this log book</button></div>' +
    '<div class="filters" style="margin-top:8px"><label>Find<input id="lbaQ" value="' + escA(A.q) + '" placeholder="Room, location, serial…" style="min-width:200px"></label>' +
    '<label>Show<select id="lbaSt">' + [["","Everything"],["need","Needs doing"],["overdue","Overdue"],["never","Never checked"],["fail","Failed"],["ok","In date"]].map(function(o){ return '<option value="' + o[0] + '"' + (A.st === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select></label>' +
    '<label style="-webkit-align-self:flex-end;align-self:flex-end"><input type="checkbox" id="lbaInact"' + (A.inactive ? " checked" : "") + '> include switched off</label></div></div>';
  var list = A.assets.filter(function(a){
    if(!a.active && !A.inactive) return false;
    var st = lbState(a, A.last[a.id]).state;
    if(A.st === "need" && st === "ok") return false;
    if(A.st && A.st !== "need" && st !== A.st) return false;
    if(A.q){ var hay = (lbGroupOf(a) + " " + a.name + " " + (a.detail || "") + " " + (a.serial || "")).toLowerCase(); if(hay.indexOf(A.q.toLowerCase()) < 0) return false; }
    return true;
  });
  if(!A.assets.length){
    html += '<div class="card"><b>Nothing is listed yet.</b><div class="muted" style="margin-top:4px">' + (temp ? "Add the outlets room by room." : "Use Add one, or Add several to paste a list, so every " + esc(def.noun) + " is on the register.") + '</div></div>';
  } else {
    html += '<div class="tablewrap"><table><thead><tr><th>' + (temp ? "Room or area" : "Area") + '</th><th>' + (temp ? "Outlet" : "Where it is") + '</th>' + (temp ? '<th>Needs</th>' : '<th>Details</th>') + '<th>Every</th><th>Last checked</th><th>Status</th><th></th></tr></thead><tbody>';
    list.forEach(function(a){
      var l = A.last[a.id], st = lbState(a, l);
      html += '<tr' + (a.active ? '' : ' style="opacity:.55"') + '><td>' + esc(lbGroupOf(a)) + '</td><td><b>' + esc(a.name) + '</b></td>' +
        '<td>' + (temp ? escA(limitText(a)) : escA((a.detail || "") + (a.serial ? (a.detail ? " · " : "") + a.serial : "") + (a.service_due ? " · service due " + dstr(a.service_due) : ""))) + '</td>' +
        '<td>' + lbEvery(a) + ' d</td>' +
        '<td>' + (l ? escA(fmtDT(l.checked_at)) + '<div class="muted">' + escA(l.checked_by || "") + (l.value_c != null ? " · " + l.value_c + "°C" : "") + (l.result === "fail" ? " · failed" : "") + '</div>' : '<span class="muted">Never</span>') + '</td>' +
        '<td><span class="pill ' + PILL[st.state] + '">' + escA(a.active ? st.label : "Switched off") + '</span></td>' +
        '<td style="white-space:nowrap"><button data-hist="' + escA(a.id) + '">Record</button> <button data-edit="' + escA(a.id) + '">Edit</button> <button data-tog="' + escA(a.id) + '">' + (a.active ? "Switch off" : "Switch on") + '</button></td></tr>';
    });
    html += '</tbody></table></div><div class="muted" style="margin-top:6px">' + list.length + ' shown of ' + A.assets.length + '</div>';
  }
  var body = $("lbaBody"); body.innerHTML = html;
  $("lbaAdd").onclick = function(){ if(temp) addWater(); else openAsset(null); };
  if($("lbaMany")) $("lbaMany").onclick = addMany;
  $("lbaCsv").onclick = exportCsv;
  $("lbaPrint").onclick = printBook;
  $("lbaQ").oninput = function(){ A.q = this.value; clearTimeout(draw._t); var el = this; draw._t = setTimeout(function(){ draw(); var q = $("lbaQ"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); };
  $("lbaSt").onchange = function(){ A.st = this.value; draw(); };
  $("lbaInact").onchange = function(){ A.inactive = this.checked; draw(); };
  Array.prototype.forEach.call(body.querySelectorAll("button[data-edit]"), function(b){ b.onclick = function(){ openAsset(byId(b.getAttribute("data-edit"))); }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-hist]"), function(b){ b.onclick = function(){ openHistory(byId(b.getAttribute("data-hist"))); }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-tog]"), function(b){ b.onclick = function(){
    var a = byId(b.getAttribute("data-tog")); b.disabled = true;
    sb("lb_assets?id=eq." + a.id, { method:"PATCH", prefer:"return=minimal", body:{ active:!a.active } }).then(function(){ a.active = !a.active; draw(); toast(a.active ? "Switched on" : "Switched off"); }).catch(function(e){ b.disabled = false; toast("Could not change it: " + e.message); });
  }; });
}
function byId(id){ var r = null; A.assets.forEach(function(a){ if(a.id === id) r = a; }); return r; }
function nextSort(){ var t = 0; A.assets.forEach(function(a){ if((a.sort_order || 0) > t) t = a.sort_order || 0; }); return t + 1; }
function groupsList(){ var seen = {}, out = []; A.assets.forEach(function(a){ var g = lbGroupOf(a); if(!seen[g]){ seen[g] = 1; out.push(g); } }); return out; }

/* ---------------- add / edit ---------------- */
function addWater(){
  var def = LB_BOOKS.water;
  var m = showModal('<h2>Add outlets for a room or area</h2><p class="muted" style="margin:4px 0 12px">Tick the outlets this room or area has. Hot outlets pass at 50°C or above and cold at 20°C or below; you can change a limit afterwards.</p>' +
    ROW + fld("Room or area", '<input data-f="grp"' + INP + ' list="lbaGrp" placeholder="For example: Room 20, Spa, Marquee toilets"><datalist id="lbaGrp">' + groupsList().map(function(g){ return '<option value="' + escA(g) + '">'; }).join("") + '</datalist>', 260) + '</div>' +
    '<div style="margin:0 0 12px">' + def.outlets.map(function(o, i){ return '<label style="display:block;margin:4px 0"><input type="checkbox" data-o="' + i + '"' + (i < 5 ? " checked" : "") + '> ' + esc(o[1]) + '</label>'; }).join("") + '</div>' +
    '<div class="addbar"><button class="primary" data-a="save">Add these outlets</button><button data-a="cancel">Cancel</button><span class="muted" data-r="msg"></span></div>');
  var msg = m.querySelector('[data-r="msg"]');
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  m.querySelector('[data-a="save"]').onclick = function(){
    var g = m.querySelector('[data-f="grp"]').value.trim(), rows = [], n = nextSort();
    if(!g){ msg.textContent = "Please name the room or area."; return; }
    Array.prototype.forEach.call(m.querySelectorAll("[data-o]"), function(c){
      if(!c.checked) return; var o = def.outlets[+c.getAttribute("data-o")];
      rows.push({ book:"water", group_name:g, name:o[1], outlet_type:o[0], min_c:o[2], max_c:o[3], sort_order:n++ });
    });
    if(!rows.length){ msg.textContent = "Tick at least one outlet."; return; }
    msg.textContent = "Saving…";
    sb("lb_assets", { method:"POST", prefer:"return=minimal", body:rows }).then(function(){ m.remove(); toast(rows.length + " outlets added"); load(); }).catch(function(e){ msg.textContent = "Could not save: " + e.message; });
  };
}
function addMany(){
  var def = LB_BOOKS[A.book];
  var m = showModal('<h2>Add several ' + esc(def.noun) + 's</h2><p class="muted" style="margin:4px 0 12px">One per line, in the form <b>Area | Where it is | Details (optional)</b>. For example:<br><i style="font-style:normal">Ground floor | Reception, by the front door | ' + (A.book === "extinguisher" ? "CO2 2kg, serial 12345" : "FD30") + '</i><br>A line with no | is taken as just the place, in the area "Other".</p>' +
    '<textarea data-f="lines" style="width:100%;min-height:200px"></textarea>' +
    '<div class="addbar"><button class="primary" data-a="save">Add these</button><button data-a="cancel">Cancel</button><span class="muted" data-r="msg"></span></div>');
  var msg = m.querySelector('[data-r="msg"]');
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  m.querySelector('[data-a="save"]').onclick = function(){
    var n = nextSort(), rows = [];
    m.querySelector('[data-f="lines"]').value.split(/\r?\n/).forEach(function(l){
      l = l.trim(); if(!l) return;
      var p = l.split("|").map(function(x){ return x.trim(); });
      if(p.length === 1) rows.push({ book:A.book, group_name:null, name:p[0], sort_order:n++ });
      else rows.push({ book:A.book, group_name:p[0] || null, name:p[1] || p[0], detail:p[2] || null, sort_order:n++ });
    });
    if(!rows.length){ msg.textContent = "Type or paste at least one line."; return; }
    msg.textContent = "Saving…";
    sb("lb_assets", { method:"POST", prefer:"return=minimal", body:rows }).then(function(){ m.remove(); toast(rows.length + " added"); load(); }).catch(function(e){ msg.textContent = "Could not save: " + e.message; });
  };
}
function openAsset(a){
  var edit = !!a, def = LB_BOOKS[A.book], temp = def.kind === "temp";
  var m = showModal('<h2>' + (edit ? "Edit " + esc(a.name) : "Add " + esc(def.noun)) + '</h2>' + ROW +
    fld(temp ? "Room or area" : "Area", '<input data-f="grp"' + INP + ' list="lbaGrp2" value="' + escA(edit ? a.group_name || "" : "") + '" placeholder="' + (temp ? "Room 5" : "Ground floor, Kitchen, Marquee…") + '"><datalist id="lbaGrp2">' + groupsList().map(function(g){ return '<option value="' + escA(g) + '">'; }).join("") + '</datalist>', 220) +
    fld(temp ? "Outlet" : "Where it is", '<input data-f="name"' + INP + ' value="' + escA(edit ? a.name : "") + '" placeholder="' + (temp ? "Hot water sink tap" : "Reception, by the front door") + '">', 260) + '</div>' + ROW +
    (temp ? fld("Lowest passing (°C)", '<input data-f="min" data-temp type="number" step="0.1"' + INP + ' value="' + escA(edit && a.min_c != null ? a.min_c : "") + '">', 140) + fld("Highest passing (°C)", '<input data-f="max" data-temp type="number" step="0.1"' + INP + ' value="' + escA(edit && a.max_c != null ? a.max_c : "") + '">', 140)
          : fld(A.book === "extinguisher" ? "Type" : "Details", '<input data-f="detail"' + INP + ' value="' + escA(edit ? a.detail || "" : "") + '" placeholder="' + (A.book === "extinguisher" ? "CO2 2kg, water 9L, foam…" : (A.book === "fire_door" ? "FD30, FD60…" : "")) + '">', 200) +
            fld("Serial or asset number", '<input data-f="serial"' + INP + ' value="' + escA(edit ? a.serial || "" : "") + '">', 160) +
            fld("Service or survey due", '<input data-f="due" type="date"' + INP + ' value="' + escA(edit && a.service_due ? String(a.service_due).slice(0, 10) : "") + '">', 160)) +
    fld("Check every (days)", '<input data-f="every" type="number" min="1"' + INP + ' value="' + escA(edit && a.test_every_days ? a.test_every_days : "") + '" placeholder="' + def.every + ' (default)">', 150) + '</div>' +
    '<label style="display:block;margin:0 0 10px;font-weight:700"><input type="checkbox" data-f="active"' + (!edit || a.active ? " checked" : "") + '> In use</label>' +
    '<div class="addbar"><button class="primary" data-a="save">' + (edit ? "Save changes" : "Add") + '</button><button data-a="cancel">Cancel</button>' + (edit ? '<button class="del" data-a="del">Delete</button>' : '') + '<span class="muted" data-r="msg"></span></div>');
  function q(f){ return m.querySelector('[data-f="' + f + '"]'); }
  var msg = m.querySelector('[data-r="msg"]');
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  if(edit) m.querySelector('[data-a="del"]').onclick = function(){
    if(!confirm("Delete " + a.name + " and every check recorded against it? Switching it off instead keeps the record. This cannot be undone.")) return;
    sb("lb_assets?id=eq." + a.id, { method:"DELETE", prefer:"return=minimal" }).then(function(){ m.remove(); toast("Deleted"); load(); }).catch(function(e){ msg.textContent = "Could not delete: " + e.message; });
  };
  m.querySelector('[data-a="save"]').onclick = function(){
    var name = q("name").value.trim(); if(!name){ msg.textContent = "Please say where it is."; return; }
    var body = { group_name:q("grp").value.trim() || null, name:name, test_every_days:q("every").value ? parseInt(q("every").value, 10) : null, active:q("active").checked };
    if(temp){ body.min_c = numOrNull(q("min").value); body.max_c = numOrNull(q("max").value); }
    else { body.detail = q("detail").value.trim() || null; body.serial = q("serial").value.trim() || null; body.service_due = q("due").value || null; }
    if(!edit){ body.book = A.book; body.sort_order = nextSort(); }
    msg.textContent = "Saving…";
    (edit ? sb("lb_assets?id=eq." + a.id, { method:"PATCH", prefer:"return=minimal", body:body }) : sb("lb_assets", { method:"POST", prefer:"return=minimal", body:[body] }))
      .then(function(){ m.remove(); toast(edit ? "Saved" : "Added"); load(); }).catch(function(e){ msg.textContent = "Could not save: " + e.message; });
  };
  setTimeout(function(){ q("name").focus(); }, 30);
}

/* ---------------- history of one item, and a way to add an older record ---------------- */
function openHistory(a){
  var def = LB_BOOKS[A.book], temp = def.kind === "temp";
  var rows = A.checks.filter(function(c){ return c.asset_id === a.id; });
  var m = showModal('<h2>' + esc(lbGroupOf(a)) + ' – ' + esc(a.name) + '</h2><p class="muted" style="margin:2px 0 10px">' + (temp ? "Needs " + escA(limitText(a)) + ". " : "") + 'Every check recorded for this ' + esc(def.noun) + ', newest first.</p>' +
    '<div class="card"><b>Record a check</b><span class="muted"> (for an older paper record, or one done at the panel)</span>' + ROW +
    fld("Date and time", '<input data-f="when" type="datetime-local"' + INP + '>', 200) +
    (temp ? fld("Temperature (°C)", '<input data-f="val" data-temp type="number" step="0.1"' + INP + '>', 120) : fld("Result", '<select data-f="res"' + INP + '><option value="pass">Pass</option><option value="fail">Fail</option></select>', 120)) +
    fld("Done by", '<input data-f="by"' + INP + ' value="' + escA(adminName()) + '">', 160) + fld("Note", '<input data-f="note"' + INP + '>', 220) + '</div>' +
    '<div class="addbar"><button class="primary" data-a="rec">Save this record</button><span class="muted" data-r="msg"></span></div></div>' +
    (rows.length ? '<div class="tablewrap"><table><thead><tr><th>Date</th><th>By</th><th>Result</th><th>Note</th></tr></thead><tbody>' +
      rows.map(function(c){ return '<tr><td>' + escA(fmtDT(c.checked_at)) + '</td><td>' + escA(c.checked_by || "") + '</td><td>' + (c.value_c != null ? escA(c.value_c + "°C ") : "") + '<span class="pill ' + (c.result === "fail" ? "overdue" : "valid") + '">' + (c.result === "fail" ? "Failed" : "Passed") + '</span></td><td>' + escA(c.note || "") + '</td></tr>'; }).join("") + '</tbody></table></div>'
      : '<div class="muted">Nothing recorded yet.</div>') +
    '<div class="addbar" style="margin-top:12px"><button data-a="close">Close</button></div>', true);
  function q(f){ return m.querySelector('[data-f="' + f + '"]'); }
  var d = new Date(); q("when").value = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  m.querySelector('[data-a="close"]').onclick = function(){ m.remove(); };
  var msg = m.querySelector('[data-r="msg"]');
  m.querySelector('[data-a="rec"]').onclick = function(){
    var when = q("when").value ? new Date(q("when").value) : null;
    if(!when || isNaN(when.getTime())){ msg.textContent = "Please give the date and time."; return; }
    var v = temp ? numOrNull(q("val").value) : null;
    if(temp && v === null){ msg.textContent = "Please enter the temperature."; return; }
    var fail = temp ? !lbPass(a, v) : q("res").value === "fail";
    msg.textContent = "Saving…";
    sb("lb_checks", { method:"POST", prefer:"return=minimal", body:[{ asset_id:a.id, checked_at:when.toISOString(), checked_by:q("by").value.trim() || adminName(), result:fail ? "fail" : "pass", value_c:v, note:q("note").value.trim() || null }] })
      .then(function(){ m.remove(); toast("Recorded"); load(); }).catch(function(e){ msg.textContent = "Could not save: " + e.message; });
  };
}

/* ---------------- spreadsheet and print ---------------- */
function exportCsv(){
  var def = LB_BOOKS[A.book], rows = [["Area", "Where / outlet", "Details", "Serial", "Needs", "Date and time", "Checked by", "Result", "Temperature C", "Note"]];
  A.assets.forEach(function(a){
    var cs = A.checks.filter(function(c){ return c.asset_id === a.id; });
    if(!cs.length) rows.push([lbGroupOf(a), a.name, a.detail || "", a.serial || "", limitText(a), "", "", "Never checked", "", ""]);
    cs.forEach(function(c){ rows.push([lbGroupOf(a), a.name, a.detail || "", a.serial || "", limitText(a), fmtDT(c.checked_at), c.checked_by || "", c.result === "fail" ? "Fail" : "Pass", c.value_c == null ? "" : c.value_c, c.note || ""]); });
  });
  csvDownload("Black-Horse-" + def.title.replace(/[^A-Za-z0-9]+/g, "-") + "-" + ymdOf(new Date()) + ".csv", rows);
}
function printBook(){
  var def = LB_BOOKS[A.book], temp = def.kind === "temp", now = new Date();
  var reg = A.assets.filter(function(a){ return a.active; });
  var html = '<h1>' + esc(def.title) + ' log book</h1><div class="sub">' + esc(CFG.COMPANY_NAME) + ' · printed ' + esc(fmtDT(now)) + '</div><p>' + esc(def.help) + '</p>' +
    '<h2>Register: ' + reg.length + ' ' + esc(def.noun) + (reg.length === 1 ? "" : "s") + '</h2><table><thead><tr><th>' + (temp ? "Room or area" : "Area") + '</th><th>' + (temp ? "Outlet" : "Where") + '</th><th>' + (temp ? "Needs" : "Details") + '</th><th>Last checked</th><th>By</th><th>Result</th><th>Status</th></tr></thead><tbody>' +
    reg.map(function(a){ var l = A.last[a.id], st = lbState(a, l); return '<tr><td>' + esc(lbGroupOf(a)) + '</td><td>' + esc(a.name) + '</td><td>' + esc(temp ? limitText(a) : ((a.detail || "") + (a.serial ? " " + a.serial : "") + (a.service_due ? " (service due " + dstr(a.service_due) + ")" : ""))) + '</td><td>' + (l ? esc(fmtDT(l.checked_at)) : "Never") + '</td><td>' + esc(l ? l.checked_by || "" : "") + '</td><td>' + (l ? (l.value_c != null ? esc(l.value_c + "°C ") : "") + (l.result === "fail" ? "FAIL" : "Pass") : "") + '</td><td>' + esc(st.label) + '</td></tr>'; }).join("") + '</tbody></table>';
  var since = new Date(now.getTime() - 365 * 86400000).toISOString(), log = A.checks.filter(function(c){ return c.checked_at >= since; });
  html += '<h2>Every check in the last 12 months (' + log.length + ')</h2><table><thead><tr><th>Date and time</th><th>' + (temp ? "Room or area" : "Area") + '</th><th>' + (temp ? "Outlet" : "Where") + '</th><th>By</th><th>Result</th><th>Note</th></tr></thead><tbody>' +
    log.map(function(c){ var a = byId(c.asset_id) || { name:"(removed)" }; return '<tr><td>' + esc(fmtDT(c.checked_at)) + '</td><td>' + esc(lbGroupOf(a)) + '</td><td>' + esc(a.name) + '</td><td>' + esc(c.checked_by || "") + '</td><td>' + (c.value_c != null ? esc(c.value_c + "°C ") : "") + (c.result === "fail" ? "FAIL" : "Pass") + '</td><td>' + esc(c.note || "") + '</td></tr>'; }).join("") + '</tbody></table>';
  printDoc(def.title + " log book", html);
}
/* a clean printable page in a new window: the browser's Print dialog can save it as a PDF */
window.printDoc = function(title, bodyHtml){
  var w = window.open("", "_blank");
  if(!w){ toast("Allow pop-ups for this page to print"); return; }
  w.document.write('<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' +
    'body{font-family:Raleway,Arial,sans-serif;color:#141414;margin:18mm 14mm;font-size:11px}h1{font-size:20px;margin:0 0 2px;color:#4D604F}h2{font-size:14px;margin:18px 0 6px;color:#4D604F}.sub{color:#555;margin-bottom:8px}' +
    'table{border-collapse:collapse;width:100%;margin-bottom:10px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef1ee}tr{page-break-inside:avoid}' +
    '.q{margin:3px 0}.fail{color:#a33;font-weight:bold}.box{border:1px solid #bbb;border-radius:4px;padding:8px 10px;margin:8px 0;page-break-inside:avoid}' +
    '@media print{button{display:none}}</style></head><body>' + bodyHtml + '<script>window.onload=function(){setTimeout(function(){window.print();},400);};<\/script></body></html>');
  w.document.close();
};

MODULES.logbooks = {
  render: render,
  refresh: refresh,
  badge: function(cb){
    lbFlushLoad().catch(function(){}).then(function(){ return Promise.all(LB_ORDER.map(function(k){ return Promise.all([ sbAll("lb_assets?select=*&book=eq." + k + "&active=eq.true&order=id"), sbAll("lb_checks?select=asset_id,checked_at,result,lb_assets!inner(book)&lb_assets.book=eq." + k + "&checked_at=gte." + encodeURIComponent(new Date(Date.now() - 400 * 86400000).toISOString()) + "&order=checked_at.desc,id") ]); })); }).then(function(all){
      var n = 0;
      all.forEach(function(r){ var last = lbLatest(r[1]); r[0].forEach(function(a){ var s = lbState(a, last[a.id]).state; if(s === "overdue" || s === "fail") n++; }); });
      cb(n, true);
    }).catch(function(){});
  }
};
})();
