/* Checks Admin: Temperature log.
   Manager's view of the readings staff record in the staff app, plus the appliance register.
   Tables: temp_appliances, temp_readings (and checklist_actions for the "Create an action" link).
   Plugs in as MODULES.temps (see the module contract at the top of admin/index.html). ES5 only. */
(function(){
"use strict";

var T = { view:"readings", apps:[], rows:[], oorAll:[], acts:{}, loaded:false, box:null, range:"7", from:"", to:"", type:"", app:"", oor:false, tile:"",
  chartApp:"", chartRows:[], chartFor:"", req:0, chartReq:0 };

var KIND_LBL = { fridge:"Fridge", freezer:"Freezer", hot_hold:"Hot hold", cold_display:"Cold display", other:"Other" };
var KIND_ORDER = ["fridge","freezer","hot_hold","cold_display","other"];
/* suggested limits: [min, max, words] */
var KIND_HINT = { fridge:[0, 5, "0 to 5°C"], freezer:[null, -18, "-18°C or below"], hot_hold:[63, null, "63°C or above"], cold_display:[null, 8, "8°C or below"], other:[null, null, "set the limits that apply"] };
var TYPE_LBL = { fridge_freezer:"Fridge and freezer check", delivery:"Delivery", cooking:"Cooking", hot_cold_holding:"Hot or cold holding", chilling:"Chilling" };
var TYPE_ORDER = ["fridge_freezer","delivery","cooking","hot_cold_holding","chilling"];
var TYPE_CFG = {
  fridge_freezer:{ useApp:true, appReq:true, item:false, second:false, presets:[] },
  delivery:{ useApp:false, item:true, itemLabel:"Food item and supplier", second:false, presets:[["Chilled delivery: 8°C or below", null, 8], ["Frozen delivery: -15°C or below", null, -15]] },
  cooking:{ useApp:false, item:true, itemLabel:"Food item", second:false, presets:[["Cooking core temperature: 75°C or above", 75, null]] },
  hot_cold_holding:{ useApp:true, appReq:false, item:true, itemLabel:"Food item (optional)", second:false, presets:[["Hot holding: 63°C or above", 63, null], ["Cold holding: 8°C or below", null, 8]] },
  chilling:{ useApp:false, item:true, itemLabel:"Food item", second:true, presets:[["Must reach 8°C or below", null, 8]] }
};

/* ---------------- small helpers ---------------- */
function num(v){ if(v === null || v === undefined || v === "") return null; var n = Number(v); return isNaN(n) ? null : n; }   // a lone "-" is not a number
function f1(v){ return String(Math.round(Number(v) * 10) / 10); }
function limitText(mn, mx){
  mn = num(mn); mx = num(mx);
  if(mn !== null && mx !== null) return f1(mn) + " to " + f1(mx) + "°C";
  if(mx !== null) return f1(mx) + "°C or below";
  if(mn !== null) return f1(mn) + "°C or above";
  return "No limit set";
}
function judge(val, mn, mx){ if(val === null || isNaN(val)) return null; if(mn !== null && val < mn) return false; if(mx !== null && val > mx) return false; return true; }
function appById(id){ var a = null; T.apps.forEach(function(x){ if(x.id === id) a = x; }); return a; }
function ts(r){ return new Date(r.recorded_at).getTime(); }
function todayStart(){ return dayStart(new Date()).getTime(); }
function isUnactioned(r){ return r.ok === false && !String(r.corrective_action || "").replace(/\s+/g, "") && !r.action_id; }
function unactioned(){ return T.oorAll.filter(isUnactioned); }
function nameOf(r){
  var a = r.appliance_id ? appById(r.appliance_id) : null;
  if(a) return a.name;
  if(r.item) return r.item;
  return r.appliance_id ? "Appliance removed" : "Not named";
}
function readingText(r){
  if(r.check_type === "chilling" && r.second_value_c !== null && r.second_value_c !== undefined) return f1(r.value_c) + "°C then " + f1(r.second_value_c) + "°C";
  return f1(r.value_c) + "°C";
}
function resultPill(r){ return r.ok === false ? '<span class="pill overdue">Out of range</span>' : '<span class="pill valid">OK</span>'; }
function fld(label, inner, basis, attr){
  return '<label' + (attr || "") + ' style="display:block;-webkit-flex:1 1 ' + (basis || 200) + 'px;flex:1 1 ' + (basis || 200) + 'px;margin:0 10px 10px 0;font-size:12px;font-weight:800;color:#5c6b52"><span data-lab="1">' + label + '</span><span style="display:block;margin-top:4px;font-weight:400;color:#141414">' + inner + '</span></label>';
}
var INP = ' style="width:100%"';
var ROW = '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap">';
function localInput(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
function parseLocal(s){ var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ""); if(!m) return null; return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); }
function rangeBounds(){
  var now = new Date(), from, to = now;
  if(T.range === "1") from = new Date(now.getTime() - 86400000);
  else if(T.range === "30") from = dayStart(new Date(now.getTime() - 29 * 86400000));
  else if(T.range === "custom"){ from = T.from ? dayStart(parseYmd(T.from)) : dayStart(new Date(now.getTime() - 6 * 86400000)); to = T.to ? dayEnd(parseYmd(T.to)) : now; }
  else from = dayStart(new Date(now.getTime() - 6 * 86400000));
  return { from:from, to:to };
}

/* ---------------- data ---------------- */
function load(){
  var mine = ++T.req;
  var rb = rangeBounds(), eight = dayStart(new Date(Date.now() - 8 * 86400000));
  var from = new Date(Math.min(rb.from.getTime(), eight.getTime()));
  return Promise.all([
    sb("temp_appliances?select=*&order=sort_order.asc,name.asc"),
    sbAll("temp_readings?select=*&recorded_at=gte." + encodeURIComponent(from.toISOString()) + "&order=recorded_at.desc"),
    sbAll("temp_readings?select=*&ok=eq.false&order=recorded_at.desc"),
    sbAll("checklist_actions?select=id,ref_no,status,title&source=eq.temperature&order=ref_no.desc")
  ]).then(function(r){
    if(mine !== T.req) return;
    T.apps = r[0] || []; T.rows = r[1]; T.oorAll = r[2];
    T.acts = {}; r[3].forEach(function(a){ T.acts[a.id] = a; });
    T.winFrom = from; T.loaded = true; T.chartAt = 0;
    if(!T.chartApp || !appById(T.chartApp)) T.chartApp = defaultChartApp();
    if(T.box && ST.tab === "temps") drawView();
  }).catch(function(e){
    if(mine !== T.req) return;
    if(T.box && !T.loaded) $("tpBody").innerHTML = '<div class="card"><b>The temperature log could not be loaded.</b><br><span class="muted">' + escA(e.message) + '</span></div>';
  });
}
function defaultChartApp(){
  var pick = "";
  if(T.app && appById(T.app)) return T.app;
  T.apps.forEach(function(a){ if(!pick && a.active && (a.kind === "fridge" || a.kind === "freezer")) pick = a.id; });
  if(!pick && T.apps.length) pick = T.apps[0].id;
  return pick;
}
function replaceRow(id, upd){
  [T.rows, T.oorAll].forEach(function(list){ for(var i = 0; i < list.length; i++){ if(list[i].id === id){ list[i] = upd; } } });
  if(upd.ok === false){ var has = false; T.oorAll.forEach(function(x){ if(x.id === id) has = true; }); if(!has) T.oorAll.unshift(upd); }
}

/* ---------------- page shell ---------------- */
function render(box){
  T.box = box;
  box.innerHTML =
    '<h2 class="pagetitle">Temperature log</h2>' +
    '<p class="muted" style="margin:0 0 12px">The temperatures staff record in the app: fridges and freezers, deliveries, cooking, hot and cold holding and chilling. Anything outside its limit should have a corrective action written against it.</p>' +
    '<div style="margin-bottom:12px"><span class="seg" id="tpSeg"><button data-v="readings">Readings</button><button data-v="appliances">Appliances</button></span></div>' +
    '<div id="tpBody"><div class="card muted">Loading…</div></div>';
  Array.prototype.forEach.call($("tpSeg").querySelectorAll("button"), function(b){ b.onclick = function(){ T.view = b.getAttribute("data-v"); T.shell = ""; drawView(); }; });
  if(T.loaded) drawView(); else syncSeg();
  load();
}
function refresh(box){
  T.box = box;
  if(!$("tpBody")){ render(box); return; }
  load();
}
function syncSeg(){ Array.prototype.forEach.call($("tpSeg").querySelectorAll("button"), function(b){ b.className = b.getAttribute("data-v") === T.view ? "on" : ""; }); }
function drawView(){
  if(!$("tpBody")) return;
  syncSeg();
  if(T.view === "appliances") drawAppliances(); else drawReadings();
}

/* ---------------- readings view ---------------- */
function readingsShell(){
  if(T.shell === "readings" && $("tpList")) return;
  T.shell = "readings";
  $("tpBody").innerHTML =
    '<div class="tiles" id="tpTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Period<select id="tpRange"><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Choose dates…</option></select></label>' +
      '<label id="tpFromL" class="hidden">From<input type="date" id="tpFrom"></label><label id="tpToL" class="hidden">To<input type="date" id="tpTo"></label>' +
      '<label>Type of check<select id="tpType"><option value="">All types</option>' + TYPE_ORDER.map(function(t){ return '<option value="' + t + '">' + TYPE_LBL[t] + '</option>'; }).join("") + '</select></label>' +
      '<label>Appliance<select id="tpApp"></select></label>' +
      '<label style="text-transform:none;letter-spacing:0;font-size:13px;color:#141414;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;margin-bottom:12px"><input type="checkbox" id="tpOor" style="min-width:0;width:20px;height:20px;margin:0 6px 0 0">Out of range only</label>' +
    '</div><div class="addbar" style="margin-top:4px"><button class="primary" id="tpAdd">Add a reading</button><button id="tpCsv">Download as CSV</button><button id="tpClear">Clear filters</button></div></div>' +
    '<div id="tpNote"></div><div id="tpList"></div>' +
    '<div class="box" style="margin-top:14px"><h3>Trend over the last 30 days</h3><div class="filters"><label>Appliance<select id="tpChartApp"></select></label></div><div class="chartwrap" id="tpChart"></div><div class="legend2" id="tpLegend"></div></div>';
  $("tpRange").onchange = function(){ T.range = this.value; T.tile = ""; syncFilterBar(); load(); };
  $("tpFrom").onchange = function(){ T.from = this.value; T.tile = ""; load(); };
  $("tpTo").onchange = function(){ T.to = this.value; T.tile = ""; load(); };
  $("tpType").onchange = function(){ T.type = this.value; drawReadings(); };
  $("tpApp").onchange = function(){ T.app = this.value; if(T.app){ T.chartApp = T.app; } drawReadings(); };
  $("tpOor").onchange = function(){ T.oor = this.checked; drawReadings(); };
  $("tpAdd").onclick = function(){ openAdd(""); };
  $("tpCsv").onclick = exportCsv;
  $("tpClear").onclick = function(){ T.range = "7"; T.from = ""; T.to = ""; T.type = ""; T.app = ""; T.oor = false; T.tile = ""; syncFilterBar(); load(); };
  $("tpChartApp").onchange = function(){ T.chartApp = this.value; drawChart(); };
  syncFilterBar();
}
function syncFilterBar(){
  $("tpRange").value = T.range; $("tpFrom").value = T.from; $("tpTo").value = T.to; $("tpType").value = T.type; $("tpOor").checked = T.oor;
  $("tpFromL").className = $("tpToL").className = T.range === "custom" ? "" : "hidden";
}
function fillApps(id, allLabel, cur, onlyChartable){
  var s = $(id); if(!s) return;
  var html = allLabel ? '<option value="">' + escA(allLabel) + '</option>' : "";
  T.apps.forEach(function(a){ html += '<option value="' + escA(a.id) + '"' + (a.id === cur ? " selected" : "") + '>' + escA(a.name) + (a.active ? "" : " (switched off)") + '</option>'; });
  s.innerHTML = html; if(cur) s.value = cur;
}
function listRows(){
  var rb = rangeBounds(), now = new Date(), base;
  if(T.tile === "today"){ var t0 = todayStart(); base = T.rows.filter(function(r){ return ts(r) >= t0; }); }
  else if(T.tile === "oor7"){ var t7 = dayStart(new Date(now.getTime() - 6 * 86400000)).getTime(); base = T.rows.filter(function(r){ return r.ok === false && ts(r) >= t7; }); }
  else if(T.tile === "unactioned") base = unactioned();
  else base = T.rows.filter(function(r){ return ts(r) >= rb.from.getTime() && ts(r) <= rb.to.getTime(); });
  return base.filter(function(r){
    if(T.type && r.check_type !== T.type) return false;
    if(T.app && r.appliance_id !== T.app) return false;
    if(T.oor && r.ok !== false) return false;
    return true;
  });
}
function uncheckedToday(){
  var t0 = todayStart(), done = {};
  T.rows.forEach(function(r){ if(r.check_type === "fridge_freezer" && r.appliance_id && ts(r) >= t0) done[r.appliance_id] = 1; });
  return T.apps.filter(function(a){ return a.active && (a.kind === "fridge" || a.kind === "freezer") && !done[a.id]; });
}
function drawReadings(){
  readingsShell();
  fillApps("tpApp", "All appliances", T.app);
  fillApps("tpChartApp", "", T.chartApp);
  var now = new Date(), t0 = todayStart(), t7 = dayStart(new Date(now.getTime() - 6 * 86400000)).getTime();
  var cToday = 0, cOor7 = 0;
  T.rows.forEach(function(r){ if(ts(r) >= t0) cToday++; if(r.ok === false && ts(r) >= t7) cOor7++; });
  var unchk = uncheckedToday(), cUn = unactioned().length;
  var defs = [
    ["today", cToday, "Readings today", "recorded since midnight", cToday ? "#2f6d3d" : "#bbb"],
    ["oor7", cOor7, "Out of range, last 7 days", "outside the limit", cOor7 ? "#c9822e" : "#2f6d3d"],
    ["unchecked", unchk.length, "Fridges and freezers not checked today", "no check recorded yet", unchk.length ? "#c9822e" : "#2f6d3d"],
    ["unactioned", cUn, "Out of range, nothing done", "no corrective action or action", cUn ? "#96402f" : "#2f6d3d"]
  ];
  $("tpTiles").innerHTML = defs.map(function(d){
    return '<button class="tile' + (T.tile === d[0] ? " sel" : "") + '" data-t="' + d[0] + '" style="border-top-color:' + d[4] + '"><div class="n">' + d[1] + '</div><div class="l">' + d[2] + '</div><div class="s">' + d[3] + '</div></button>';
  }).join("");
  Array.prototype.forEach.call($("tpTiles").querySelectorAll("button[data-t]"), function(b){
    b.onclick = function(){ var t = b.getAttribute("data-t"); T.tile = (T.tile === t) ? "" : t; drawReadings(); };
  });
  var names = { today:"readings recorded today", oor7:"readings out of range in the last 7 days", unchecked:"fridges and freezers with no check recorded today", unactioned:"out-of-range readings with no corrective action and no action raised (all dates)" };
  $("tpNote").innerHTML = T.tile ? '<div class="muted" style="margin:0 0 6px">Showing ' + names[T.tile] + '. <button class="linkbtn" id="tpUntile">Clear this</button></div>' : "";
  if(T.tile) $("tpUntile").onclick = function(){ T.tile = ""; drawReadings(); };
  if(T.tile === "unchecked") drawUnchecked(unchk); else drawReadingList();
  drawChart();
}
function drawUnchecked(list){
  var el = $("tpList");
  if(!list.length){ el.innerHTML = '<div class="card"><b>Every fridge and freezer has been checked today.</b></div>'; return; }
  var last = {};
  T.rows.forEach(function(r){ if(r.check_type === "fridge_freezer" && r.appliance_id && (!last[r.appliance_id] || ts(r) > ts(last[r.appliance_id]))) last[r.appliance_id] = r; });
  var days = Math.max(1, Math.ceil((Date.now() - T.winFrom.getTime()) / 86400000));
  var html = '<div class="tablewrap"><table><thead><tr><th>Appliance</th><th>Where</th><th>Type</th><th>Last check</th><th></th></tr></thead><tbody>';
  list.forEach(function(a){
    var l = last[a.id];
    html += '<tr><td><b>' + esc(a.name) + '</b></td><td>' + (a.location ? esc(a.location) : '<span class="muted">–</span>') + '</td><td>' + escA(KIND_LBL[a.kind] || a.kind) + '</td>' +
      '<td>' + (l ? escA(fmtDT(l.recorded_at)) + ' · ' + escA(readingText(l)) : '<span class="muted">None in the last ' + days + ' days</span>') + '</td>' +
      '<td><button data-rec="' + escA(a.id) + '">Record a reading</button></td></tr>';
  });
  el.innerHTML = html + '</tbody></table></div>';
  Array.prototype.forEach.call(el.querySelectorAll("button[data-rec]"), function(b){ b.onclick = function(){ openAdd(b.getAttribute("data-rec")); }; });
}
function actLink(r){
  if(!r.action_id) return '<span class="muted">–</span>';
  var a = T.acts[r.action_id];
  return '<button class="linkbtn" data-act="' + escA(r.action_id) + '">' + (a ? 'Action #' + escA(a.ref_no) : 'Open action') + '</button>' + (a ? '<div class="muted">' + escA(a.status === "closed" ? "Closed" : (a.status === "in_progress" ? "In progress" : "Open")) + '</div>' : "");
}
function drawReadingList(){
  var el = $("tpList"), list = listRows();
  if(!T.rows.length && !T.oorAll.length){
    el.innerHTML = '<div class="card"><b>No temperatures have been recorded yet.</b><div class="muted" style="margin-top:4px">Readings staff record in the app appear here. ' + (T.apps.length ? "You can also add one yourself with Add a reading." : "Start by adding your fridges and freezers on the Appliances view, then staff can record against them.") + '</div></div>';
    return;
  }
  if(!list.length){ el.innerHTML = '<div class="card"><b>No readings match these filters.</b><div class="muted" style="margin-top:4px">Try a longer period, or Clear filters.</div></div>'; return; }
  var html = '<div class="muted" style="margin:0 0 6px">' + list.length + (list.length === 1 ? " reading" : " readings") + '</div>' +
    '<div class="tablewrap"><table><thead><tr><th>When</th><th>Type</th><th>Appliance or item</th><th>Reading</th><th>Limit</th><th>Result</th><th>Recorded by</th><th>Note</th><th>What was done</th><th>Action</th></tr></thead><tbody>';
  list.forEach(function(r){
    var a = r.appliance_id ? appById(r.appliance_id) : null;
    var corr = r.corrective_action ? esc(r.corrective_action) : (r.ok === false && !r.action_id ? '<b style="color:#96402f">Nothing recorded</b>' : '<span class="muted">–</span>');
    html += '<tr class="clk" data-id="' + escA(r.id) + '"><td style="white-space:nowrap">' + escA(fmtDT(r.recorded_at)) + '</td><td>' + escA(TYPE_LBL[r.check_type] || r.check_type) + '</td>' +
      '<td><b>' + esc(nameOf(r)) + '</b>' + (a && r.item ? '<div class="muted">' + esc(r.item) + '</div>' : '') + '</td><td style="white-space:nowrap"><b>' + escA(readingText(r)) + '</b></td>' +
      '<td style="white-space:nowrap">' + escA(limitText(r.limit_min_c, r.limit_max_c)) + '</td><td>' + resultPill(r) + '</td><td>' + (r.recorded_by ? esc(r.recorded_by) : '<span class="muted">–</span>') + '</td>' +
      '<td>' + (r.note ? esc(r.note) : '<span class="muted">–</span>') + '</td><td style="min-width:160px">' + corr + '</td><td>' + actLink(r) + '</td></tr>';
  });
  el.innerHTML = html + '</tbody></table></div>';
  Array.prototype.forEach.call(el.querySelectorAll("tr[data-id]"), function(tr){ tr.onclick = function(){ openReading(tr.getAttribute("data-id")); }; });
  Array.prototype.forEach.call(el.querySelectorAll("button[data-act]"), function(b){ b.onclick = function(e){ e.stopPropagation(); gotoAction(b.getAttribute("data-act")); }; });
}
function gotoAction(id){
  if(MODULES.actions && MODULES.actions.openAction){ setTab("actions"); MODULES.actions.openAction(id); }
}
function exportCsv(){
  var rows = [["When", "Type of check", "Appliance or item", "Item", "Reading (°C)", "Second reading (°C)", "Lower limit (°C)", "Upper limit (°C)", "Result", "Recorded by", "Note", "What was done", "Action ref"]];
  listRows().forEach(function(r){
    var a = r.appliance_id ? appById(r.appliance_id) : null;
    rows.push([fmtDT(r.recorded_at), TYPE_LBL[r.check_type] || r.check_type, nameOf(r), r.item || "", r.value_c, r.second_value_c === null || r.second_value_c === undefined ? "" : r.second_value_c,
      r.limit_min_c === null || r.limit_min_c === undefined ? "" : r.limit_min_c, r.limit_max_c === null || r.limit_max_c === undefined ? "" : r.limit_max_c, r.ok === false ? "Out of range" : "OK", r.recorded_by || "", r.note || "", r.corrective_action || "",
      r.action_id && T.acts[r.action_id] ? "#" + T.acts[r.action_id].ref_no : ""]);
  });
  csvDownload("temperature-log-" + ymd(new Date()) + ".csv", rows);
}

/* ---------------- trend chart ---------------- */
function drawChart(){
  var el = $("tpChart"); if(!el) return;
  var a = T.chartApp ? appById(T.chartApp) : null;
  if(!a){ el.innerHTML = '<p class="muted">Add your fridges and freezers on the Appliances view to see how each one has run over the last 30 days.</p>'; $("tpLegend").innerHTML = ""; return; }
  var key = a.id, mine = ++T.chartReq;
  if(T.chartFor === key && Date.now() - (T.chartAt || 0) < 45000){ paintChart(a, T.chartRows); return; }
  if(T.chartFor !== key) el.innerHTML = '<p class="muted">Loading…</p>';
  var since = new Date(Date.now() - 30 * 86400000).toISOString();
  sbAll("temp_readings?select=*&appliance_id=eq." + a.id + "&recorded_at=gte." + encodeURIComponent(since) + "&order=recorded_at.asc").then(function(rows){
    if(mine !== T.chartReq || !$("tpChart")) return;
    T.chartFor = key; T.chartRows = rows; T.chartAt = Date.now();
    paintChart(a, rows);
  }).catch(function(e){ if(mine === T.chartReq && $("tpChart")) el.innerHTML = '<p class="muted">The trend could not be loaded: ' + escA(e.message) + '</p>'; });
}
function paintChart(a, rows){
  $("tpChart").innerHTML = chartSvg(a, rows);
  $("tpLegend").innerHTML = '<span><i style="background:#cfe3d3;border-radius:2px"></i>Allowed range (' + escA(limitText(a.min_c, a.max_c)) + ')</span><span><i style="background:#5c6b52"></i>In range</span><span><i style="background:#96402f"></i>Out of range</span><span>' + rows.length + (rows.length === 1 ? " reading" : " readings") + '</span>';
}
function niceTicks(lo, hi){
  var span = hi - lo, steps = [0.5, 1, 2, 5, 10, 20, 50], step = 50, i;
  for(i = 0; i < steps.length; i++){ if(span / steps[i] <= 6){ step = steps[i]; break; } }
  var out = [], v = Math.ceil(lo / step) * step;
  for(; v <= hi + 0.0001; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
function chartSvg(a, rows){
  var mn = num(a.min_c), mx = num(a.max_c), W = 760, H = 280, pl = 44, pr = 14, pt = 14, pb = 34;
  if(!rows.length) return '<p class="muted">No readings were recorded for ' + esc(a.name) + ' in the last 30 days.</p>';
  var lo = Infinity, hi = -Infinity;
  rows.forEach(function(r){ var v = Number(r.value_c); if(v < lo) lo = v; if(v > hi) hi = v; });
  if(mn !== null){ lo = Math.min(lo, mn); hi = Math.max(hi, mn); }
  if(mx !== null){ lo = Math.min(lo, mx); hi = Math.max(hi, mx); }
  lo = Math.floor(lo - 2); hi = Math.ceil(hi + 2);
  var t1 = Date.now(), t0 = t1 - 30 * 86400000, pw = W - pl - pr, ph = H - pt - pb;
  function X(t){ return pl + (t - t0) / (t1 - t0) * pw; }
  function Y(v){ return pt + (hi - v) / (hi - lo) * ph; }
  var s = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" style="display:block;min-width:600px;font-family:inherit">';
  var bandTop = mx !== null ? Y(mx) : pt, bandBot = mn !== null ? Y(mn) : pt + ph;
  s += '<rect x="' + pl + '" y="' + bandTop + '" width="' + pw + '" height="' + Math.max(0, bandBot - bandTop) + '" fill="#cfe3d3" opacity="0.7"/>';
  niceTicks(lo, hi).forEach(function(v){ s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#e4e1d6"/><text x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" font-size="11" text-anchor="end" fill="#777">' + v + '°</text>'; });
  if(mx !== null) s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(mx) + '" y2="' + Y(mx) + '" stroke="#2f6d3d" stroke-dasharray="5 4"/>';
  if(mn !== null) s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(mn) + '" y2="' + Y(mn) + '" stroke="#2f6d3d" stroke-dasharray="5 4"/>';
  var d, k;
  for(k = 0; k <= 6; k++){
    d = t0 + (t1 - t0) * k / 6;
    s += '<text x="' + X(d) + '" y="' + (H - 12) + '" font-size="11" text-anchor="middle" fill="#555">' + escA(new Date(d).toLocaleDateString("en-GB", { day:"numeric", month:"short" })) + '</text>';
  }
  s += '<polyline fill="none" stroke="#5c6b52" stroke-width="2" stroke-linejoin="round" points="' + rows.map(function(r){ return X(ts(r)).toFixed(1) + "," + Y(Number(r.value_c)).toFixed(1); }).join(" ") + '"/>';
  rows.forEach(function(r){
    var bad = r.ok === false;
    s += '<circle cx="' + X(ts(r)).toFixed(1) + '" cy="' + Y(Number(r.value_c)).toFixed(1) + '" r="' + (bad ? 5 : 3.5) + '" fill="' + (bad ? "#96402f" : "#5c6b52") + '" stroke="#fff" stroke-width="1"><title>' + escA(fmtDT(r.recorded_at)) + ': ' + escA(f1(r.value_c)) + '°C' + (bad ? ' (out of range)' : '') + '</title></circle>';
  });
  return s + '</svg>';
}

/* ---------------- reading detail ---------------- */
function findReading(id){ var r = null; T.rows.concat(T.oorAll).forEach(function(x){ if(x.id === id && !r) r = x; }); return r; }
function openReading(id){
  var r = findReading(id); if(!r) return;
  var a = r.appliance_id ? appById(r.appliance_id) : null, act = r.action_id ? T.acts[r.action_id] : null;
  var tomorrow = ymd(new Date(Date.now() + 86400000));
  var html = '<h2>' + esc(nameOf(r)) + ' ' + resultPill(r) + '</h2><p class="muted" style="margin:4px 0 12px">' + escA(TYPE_LBL[r.check_type] || r.check_type) + ' · ' + escA(fmtDT(r.recorded_at)) + (r.recorded_by ? ' · recorded by ' + esc(r.recorded_by) : '') + '</p>' +
    '<div class="detail" style="margin-bottom:12px"><div class="kv"><span>Reading</span><b>' + escA(readingText(r)) + '</b></div><div class="kv"><span>Limit at the time</span><span>' + escA(limitText(r.limit_min_c, r.limit_max_c)) + '</span></div>' +
    (r.item ? '<div class="kv"><span>Item</span><span>' + esc(r.item) + '</span></div>' : '') + (a && a.location ? '<div class="kv"><span>Where</span><span>' + esc(a.location) + '</span></div>' : '') +
    (r.note ? '<div class="kv"><span>Note</span><span>' + esc(r.note) + '</span></div>' : '') + '</div>' +
    fld("What was done about it (corrective action)", '<textarea data-f="corr" rows="3"' + INP + ' placeholder="For example: Food moved to the other fridge, engineer called, items checked and discarded">' + esc(r.corrective_action || "") + '</textarea>', 400) +
    '<div class="addbar"><button class="primary" data-a="save">Save</button><button data-a="cancel">Close</button><span class="muted" data-r="msg"></span></div>';
  if(act){
    html += '<div class="box" style="margin-top:12px"><h3>Action raised</h3><div>Action #' + escA(act.ref_no) + ': ' + esc(act.title) + '</div><div class="addbar" style="margin-top:8px"><button data-a="goact">Open this action</button></div></div>';
  } else if(r.action_id){
    html += '<div class="box" style="margin-top:12px"><h3>Action raised</h3><div class="addbar"><button data-a="goact">Open the action</button></div></div>';
  } else {
    html += '<div class="box" style="margin-top:12px"><h3>Create an action</h3><p class="muted" style="margin:0 0 8px">Puts a job in the Actions list with an owner and a due date, and links it to this reading.</p>' + ROW +
      fld("Owner", '<input data-f="owner"' + INP + ' placeholder="Who is responsible">') + fld("Due date", '<input data-f="due" type="date"' + INP + ' value="' + tomorrow + '">') + '</div>' +
      '<div class="addbar"><button data-a="mk">Create an action</button></div></div>';
  }
  var m = showModal(html);
  var msg = m.querySelector('[data-r="msg"]');
  function bad(t){ msg.style.color = "#96402f"; msg.textContent = t; }
  function busy(on, t){ Array.prototype.forEach.call(m.querySelectorAll("button"), function(b){ b.disabled = on; }); msg.style.color = ""; msg.textContent = on ? (t || "Saving…") : ""; }
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  function saveCorr(){
    var txt = m.querySelector('[data-f="corr"]').value.trim();
    return sb("temp_readings?id=eq." + id, { method:"PATCH", prefer:"return=representation", body:{ corrective_action:txt || null } }).then(function(res){ var u = (res || [])[0]; if(u) replaceRow(id, u); return u; });
  }
  m.querySelector('[data-a="save"]').onclick = function(){
    busy(true); saveCorr().then(function(){ drawView(); m.remove(); toast("Saved"); }).catch(function(e){ busy(false); bad("Could not save: " + e.message); });
  };
  var go = m.querySelector('[data-a="goact"]');
  if(go) go.onclick = function(){ m.remove(); gotoAction(r.action_id); };
  var mk = m.querySelector('[data-a="mk"]');
  if(mk) mk.onclick = function(){
    busy(true, "Creating the action…");
    var owner = m.querySelector('[data-f="owner"]').value.trim(), due = m.querySelector('[data-f="due"]').value;
    var corr = m.querySelector('[data-f="corr"]').value.trim();
    var detail = (r.check_type ? (TYPE_LBL[r.check_type] || r.check_type) + ' on ' : '') + fmtDT(r.recorded_at) + ': ' + readingText(r) + ' against a limit of ' + limitText(r.limit_min_c, r.limit_max_c) + '.' + (r.recorded_by ? ' Recorded by ' + r.recorded_by + '.' : '') + (r.note ? ' Note: ' + r.note : '');
    createAction({ title:"Temperature out of range: " + nameOf(r) + " " + f1(r.value_c) + "°C", detail:detail, source:"temperature", source_ref:r.id, area:a && a.location ? a.location : null, priority:2, owner_name:owner, due_date:due })
      .then(function(row){
        return sb("temp_readings?id=eq." + id, { method:"PATCH", prefer:"return=representation", body:{ action_id:row.id, corrective_action:corr || r.corrective_action || null } }).then(function(res){
          var u = (res || [])[0]; if(u) replaceRow(id, u);
          T.acts[row.id] = { id:row.id, ref_no:row.ref_no, status:row.status, title:row.title };
        });
      }).then(function(){ drawView(); m.remove(); toast("Action created"); })
      .catch(function(e){ busy(false); bad("Could not create the action: " + e.message); });
  };
}

/* ---------------- add a reading ---------------- */
function openAdd(presetApp){
  var activeApps = T.apps.filter(function(a){ return a.active; });
  var m = showModal(
    '<h2>Add a reading</h2><p class="muted" style="margin:4px 0 12px">For a temperature that was not recorded in the staff app. Whether it is in range is worked out from the limits below.</p>' +
    ROW + fld("Type of check", '<select data-f="type"' + INP + '>' + TYPE_ORDER.map(function(t){ return '<option value="' + t + '">' + TYPE_LBL[t] + '</option>'; }).join("") + '</select>') +
      fld("Appliance", '<select data-f="app"' + INP + '></select>', 200, ' data-w="app"') +
      fld("Food item", '<input data-f="item"' + INP + ' maxlength="120">', 220, ' data-w="item"') + '</div>' + ROW +
      fld("Limits to check against", '<select data-f="preset"' + INP + '></select>', 280, ' data-w="preset"') + '</div>' + ROW +
      fld("Temperature (°C)", '<input data-f="value" data-temp type="number" step="0.1"' + INP + '>', 150, ' data-w="value"') +
      fld("Temperature at the end (°C)", '<input data-f="second" data-temp type="number" step="0.1"' + INP + '>', 150, ' data-w="second"') +
      fld("Lowest allowed (°C)", '<input data-f="min" data-temp type="number" step="0.1"' + INP + ' placeholder="No lower limit">', 150) +
      fld("Highest allowed (°C)", '<input data-f="max" data-temp type="number" step="0.1"' + INP + ' placeholder="No upper limit">', 150) + '</div>' + ROW +
      fld("Recorded by", '<input data-f="by"' + INP + ' value="' + escA(adminName()) + '">') + fld("When", '<input data-f="at" type="datetime-local"' + INP + ' value="' + localInput(new Date()) + '">') +
      fld("Note (optional)", '<input data-f="note"' + INP + '>', 260) + '</div>' +
    '<div data-r="verdict" style="font-weight:800;margin:2px 0 10px"></div>' +
    '<div data-w="corr" class="hidden">' + ROW + fld("What was done about it (needed because it is out of range)", '<textarea data-f="corr" rows="3"' + INP + '></textarea>', 400) + '</div>' +
      '<label style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;margin:0 0 10px;font-weight:700"><input type="checkbox" data-f="mkact" checked style="width:20px;height:20px;margin-right:8px">Also create an action in the Actions list</label></div>' +
    '<div class="addbar"><button class="primary" data-a="save">Add this reading</button><button data-a="cancel">Cancel</button><span class="muted" data-r="msg"></span></div>');
  function q(f){ return m.querySelector('[data-f="' + f + '"]'); }
  function w(n){ return m.querySelector('[data-w="' + n + '"]'); }
  function show(n, on){ w(n).className = w(n).className.replace(/\bhidden\b/g, "").replace(/\s+$/, "") + (on ? "" : " hidden"); }
  function lab(n, t){ w(n).querySelector("[data-lab]").textContent = t; }
  var msg = m.querySelector('[data-r="msg"]'), verdict = m.querySelector('[data-r="verdict"]'), cfg;
  function bad(t){ msg.style.color = "#96402f"; msg.textContent = t; }
  function setLimits(mn, mx){ q("min").value = mn === null || mn === undefined ? "" : mn; q("max").value = mx === null || mx === undefined ? "" : mx; }
  function applyPreset(){
    var i = q("preset").value;
    if(i === "" || !cfg.presets[+i]) return;
    setLimits(cfg.presets[+i][1], cfg.presets[+i][2]);
  }
  function recalc(){
    var t = q("type").value, c = TYPE_CFG[t], v = num(q(c.second ? "second" : "value").value), mn = num(q("min").value), mx = num(q("max").value), ok = judge(v, mn, mx);
    if(ok === null){ verdict.textContent = ""; show("corr", false); return null; }
    if(mn === null && mx === null){ verdict.style.color = "#8a6d1e"; verdict.textContent = "No limit set, so this will be saved as OK."; show("corr", false); return true; }
    verdict.style.color = ok ? "#2f6d3d" : "#96402f";
    verdict.textContent = ok ? "In range" : "Out of range: say what was done about it.";
    show("corr", !ok);
    return ok;
  }
  function syncApp(){
    var a = q("app").value ? appById(q("app").value) : null;
    if(a){ setLimits(num(a.min_c), num(a.max_c)); show("preset", false); }
    else { show("preset", cfg.presets.length > 0); applyPreset(); }
    recalc();
  }
  function syncType(){
    var t = q("type").value; cfg = TYPE_CFG[t];
    show("app", cfg.useApp); show("item", cfg.item); show("second", cfg.second);
    if(cfg.item) lab("item", cfg.itemLabel);
    lab("value", cfg.second ? "Temperature at the start (°C)" : "Temperature (°C)");
    var ah = cfg.appReq ? "" : '<option value="">No appliance</option>';
    activeApps.forEach(function(a){ ah += '<option value="' + escA(a.id) + '">' + escA(a.name) + ' (' + escA(KIND_LBL[a.kind] || a.kind) + ')</option>'; });
    q("app").innerHTML = ah;
    if(cfg.appReq && presetApp && appById(presetApp)) q("app").value = presetApp;
    q("preset").innerHTML = cfg.presets.map(function(p, i){ return '<option value="' + i + '">' + escA(p[0]) + '</option>'; }).join("") + (cfg.presets.length ? '<option value="">My own limits</option>' : "");
    setLimits(null, null);
    syncApp();
  }
  q("type").onchange = syncType;
  q("app").onchange = syncApp;
  q("preset").onchange = function(){ applyPreset(); recalc(); };
  ["value", "second", "min", "max"].forEach(function(f){ q(f).oninput = recalc; });
  if(presetApp && appById(presetApp)){ q("type").value = "fridge_freezer"; }
  syncType();
  if(TYPE_CFG[q("type").value].appReq && !activeApps.length){ bad("There are no appliances yet. Add them on the Appliances view first, or choose another type of check."); }
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  var save = m.querySelector('[data-a="save"]');
  save.onclick = function(){
    var t = q("type").value, c = TYPE_CFG[t], appId = c.useApp ? q("app").value : "", item = q("item").value.trim();
    var v = num(q("value").value), v2 = num(q("second").value), mn = num(q("min").value), mx = num(q("max").value);
    msg.style.color = "#96402f";
    if(c.appReq && !appId){ msg.textContent = "Please pick the appliance."; return; }
    if(c.item && !c.appReq && t !== "hot_cold_holding" && !item){ msg.textContent = "Please say which food item or supplier this is."; return; }
    if(t === "hot_cold_holding" && !appId && !item){ msg.textContent = "Please pick an appliance or say which food item this is."; return; }
    if(v === null || isNaN(v)){ msg.textContent = "Please enter the temperature."; return; }
    if(c.second && (v2 === null || isNaN(v2))){ msg.textContent = "Please enter the temperature at the end of chilling."; return; }
    var at = parseLocal(q("at").value); if(!at){ msg.textContent = "Please enter the date and time."; return; }
    var ok = judge(c.second ? v2 : v, mn, mx); if(ok === null) ok = true;
    var corr = q("corr").value.trim();
    if(!ok && !corr){ msg.textContent = "This is out of range, so please say what was done about it."; return; }
    var row = { check_type:t, appliance_id:appId || null, item:(c.item && item) ? item : null, value_c:v, second_value_c:c.second ? v2 : null, limit_min_c:mn, limit_max_c:mx, ok:ok,
      note:q("note").value.trim() || null, recorded_by:q("by").value.trim() || adminName(), recorded_at:at.toISOString(), corrective_action:(!ok && corr) ? corr : null };
    var mkAct = !ok && q("mkact").checked;
    save.disabled = true; msg.style.color = ""; msg.textContent = "Saving…";
    sb("temp_readings", { method:"POST", prefer:"return=representation", body:[row] }).then(function(res){
      var saved = (res || [])[0];
      if(!mkAct || !saved) return;
      var a = saved.appliance_id ? appById(saved.appliance_id) : null;
      return createAction({ title:"Temperature out of range: " + nameOf(saved) + " " + f1(saved.value_c) + "°C", detail:(TYPE_LBL[t] || t) + " on " + fmtDT(saved.recorded_at) + ": " + readingText(saved) + " against a limit of " + limitText(mn, mx) + ". Corrective action: " + corr, source:"temperature", source_ref:saved.id, area:a && a.location ? a.location : null, priority:2, due_date:ymd(new Date(Date.now() + 86400000)) })
        .then(function(act){ return sb("temp_readings?id=eq." + saved.id, { method:"PATCH", prefer:"return=minimal", body:{ action_id:act.id } }); });
    }).then(function(){ m.remove(); toast("Reading added"); load(); })
      .catch(function(e){ save.disabled = false; msg.style.color = "#96402f"; msg.textContent = "Could not save: " + e.message; });
  };
}

/* ---------------- appliances view ---------------- */
function sortedApps(){ return T.apps.slice().sort(function(a, b){ return ((a.sort_order || 0) - (b.sort_order || 0)) || (a.name < b.name ? -1 : 1); }); }
function drawAppliances(){
  T.shell = "appliances";
  var list = sortedApps(), last = {};
  T.rows.forEach(function(r){ if(r.appliance_id && (!last[r.appliance_id] || ts(r) > ts(last[r.appliance_id]))) last[r.appliance_id] = r; });
  var html = '<div class="card"><div class="addbar"><button class="primary" id="tpAddApp">Add an appliance</button><span class="muted">Fridges, freezers, hot-hold units and cold displays that staff record temperatures against. Switch one off instead of deleting it, so its old readings keep their name.</span></div></div>';
  if(!list.length){
    html += '<div class="card"><b>No appliances yet.</b><div class="muted" style="margin-top:4px">Add each fridge, freezer, hot-hold unit and cold display. Staff then record a temperature against each one, and it is checked against the limits you set here.</div></div>';
  } else {
    html += '<div class="tablewrap"><table><thead><tr><th>Order</th><th>Name</th><th>Type</th><th>Set</th><th>Where</th><th>Limit</th><th>Last reading</th><th>Status</th><th></th></tr></thead><tbody>';
    list.forEach(function(a, i){
      var l = last[a.id];
      html += '<tr><td style="white-space:nowrap"><button data-up="' + i + '"' + (i === 0 ? " disabled" : "") + ' title="Move up" style="padding:3px 9px">&#9650;</button> <button data-dn="' + i + '"' + (i === list.length - 1 ? " disabled" : "") + ' title="Move down" style="padding:3px 9px">&#9660;</button></td>' +
        '<td><b>' + esc(a.name) + '</b></td><td>' + escA(KIND_LBL[a.kind] || a.kind) + '</td><td>' + escA(a.area || 'Kitchen') + '</td><td>' + (a.location ? esc(a.location) : '<span class="muted">–</span>') + '</td><td style="white-space:nowrap">' + escA(limitText(a.min_c, a.max_c)) + '</td>' +
        '<td>' + (l ? escA(fmtDT(l.recorded_at)) + '<div class="muted">' + escA(readingText(l)) + (l.ok === false ? ' (out of range)' : '') + '</div>' : '<span class="muted">None lately</span>') + '</td>' +
        '<td>' + (a.active ? '<span class="pill valid">In use</span>' : '<span class="pill none">Switched off</span>') + '</td>' +
        '<td style="white-space:nowrap"><button data-edit="' + escA(a.id) + '">Edit</button> <button data-tog="' + escA(a.id) + '">' + (a.active ? "Switch off" : "Switch on") + '</button> <button class="del" data-del="' + escA(a.id) + '">Delete</button></td></tr>';
    });
    html += '</tbody></table></div>';
  }
  var body = $("tpBody"); body.innerHTML = html;
  $("tpAddApp").onclick = function(){ openAppliance(null); };
  Array.prototype.forEach.call(body.querySelectorAll("button[data-up]"), function(b){ b.onclick = function(){ moveApp(list, +b.getAttribute("data-up"), -1); }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-dn]"), function(b){ b.onclick = function(){ moveApp(list, +b.getAttribute("data-dn"), 1); }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-edit]"), function(b){ b.onclick = function(){ openAppliance(appById(b.getAttribute("data-edit"))); }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-tog]"), function(b){ b.onclick = function(){
    var a = appById(b.getAttribute("data-tog")); b.disabled = true;
    sb("temp_appliances?id=eq." + a.id, { method:"PATCH", prefer:"return=minimal", body:{ active:!a.active } }).then(function(){ a.active = !a.active; drawView(); toast(a.active ? "Switched on" : "Switched off"); }).catch(function(e){ b.disabled = false; toast("Could not change it: " + e.message); });
  }; });
  Array.prototype.forEach.call(body.querySelectorAll("button[data-del]"), function(b){ b.onclick = function(){
    var a = appById(b.getAttribute("data-del"));
    if(!confirm("Delete " + a.name + "? Its past readings are kept, but they will no longer show this appliance's name. Switching it off is usually better. This cannot be undone.")) return;
    b.disabled = true;
    sb("temp_appliances?id=eq." + a.id, { method:"DELETE", prefer:"return=minimal" }).then(function(){ T.apps = T.apps.filter(function(x){ return x.id !== a.id; }); if(T.chartApp === a.id) T.chartApp = defaultChartApp(); drawView(); toast("Appliance deleted"); load(); }).catch(function(e){ b.disabled = false; toast("Could not delete: " + e.message); });
  }; });
}
function moveApp(list, i, dir){
  var j = i + dir; if(j < 0 || j >= list.length) return;
  var seen = {}, distinct = true;
  list.forEach(function(a){ if(seen[a.sort_order]) distinct = false; seen[a.sort_order] = 1; });
  var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
  var chain = Promise.resolve();
  function setOrder(a, want){ chain = chain.then(function(){ return sb("temp_appliances?id=eq." + a.id, { method:"PATCH", prefer:"return=minimal", body:{ sort_order:want } }).then(function(){ a.sort_order = want; }); }); }
  if(distinct){          // every appliance has its own number: only the two that swap places change
    var oi = list[i].sort_order, oj = list[j].sort_order;
    setOrder(list[i], oj); setOrder(list[j], oi);
  } else {               // ties (for example all 0): number the whole list 1, 2, 3...
    list.forEach(function(a, k){ if(a.sort_order !== k + 1) setOrder(a, k + 1); });
  }
  chain.then(function(){ drawView(); }).catch(function(e){ toast("Could not reorder: " + e.message); load(); });
}
function openAppliance(a){
  var edit = !!a;
  var hintHtml = KIND_ORDER.map(function(k){ return '<b>' + KIND_LBL[k] + '</b>: ' + KIND_HINT[k][2]; }).join(' · ');
  var m = showModal('<h2>' + (edit ? 'Edit ' + esc(a.name) : 'Add an appliance') + '</h2><p class="muted" style="margin:4px 0 12px">Suggested limits: ' + hintHtml + '.</p>' +
    ROW + fld("Name", '<input data-f="name"' + INP + ' maxlength="80" placeholder="For example: Kitchen fridge 1" value="' + escA(edit ? a.name : "") + '">', 260) +
      fld("Type", '<select data-f="kind"' + INP + '>' + KIND_ORDER.map(function(k){ return '<option value="' + k + '"' + (edit && a.kind === k ? " selected" : "") + '>' + KIND_LBL[k] + '</option>'; }).join("") + '</select>') +
      fld("Set", '<select data-f="area"' + INP + '><option value="Kitchen"' + (!edit || (a.area || 'Kitchen') === 'Kitchen' ? ' selected' : '') + '>Kitchen</option><option value="Marquee"' + (edit && a.area === 'Marquee' ? ' selected' : '') + '>Marquee (only checked around a Marquee function)</option></select>', 200) +
      fld("Where it is", '<input data-f="loc"' + INP + ' placeholder="Main kitchen, Bar, Cellar…" value="' + escA(edit ? a.location || "" : "") + '">') + '</div>' + ROW +
      fld("Lowest allowed (°C)", '<input data-f="min" data-temp type="number" step="0.1"' + INP + ' placeholder="No lower limit" value="' + escA(edit && a.min_c !== null && a.min_c !== undefined ? a.min_c : "") + '">', 150) +
      fld("Highest allowed (°C)", '<input data-f="max" data-temp type="number" step="0.1"' + INP + ' placeholder="No upper limit" value="' + escA(edit && a.max_c !== null && a.max_c !== undefined ? a.max_c : "") + '">', 150) + '</div>' +
    '<div data-r="hint" class="muted" style="margin:0 0 10px"></div>' +
    '<label style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;margin:0 0 10px;font-weight:700"><input type="checkbox" data-f="active"' + (!edit || a.active ? " checked" : "") + ' style="width:20px;height:20px;margin-right:8px">In use (staff can record against it)</label>' +
    '<div class="addbar"><button class="primary" data-a="save">' + (edit ? "Save changes" : "Add this appliance") + '</button><button data-a="cancel">Cancel</button><span class="muted" data-r="msg"></span></div>');
  function q(f){ return m.querySelector('[data-f="' + f + '"]'); }
  var msg = m.querySelector('[data-r="msg"]'), hint = m.querySelector('[data-r="hint"]'), touched = edit;
  function showHint(){ var h = KIND_HINT[q("kind").value]; hint.textContent = "Suggested for this type: " + h[2] + "."; }
  q("min").oninput = q("max").oninput = function(){ touched = true; };
  q("kind").onchange = function(){ var h = KIND_HINT[q("kind").value]; if(!touched){ q("min").value = h[0] === null ? "" : h[0]; q("max").value = h[1] === null ? "" : h[1]; } showHint(); };
  if(!edit){ var h0 = KIND_HINT[q("kind").value]; q("min").value = h0[0] === null ? "" : h0[0]; q("max").value = h0[1] === null ? "" : h0[1]; }
  showHint();
  m.querySelector('[data-a="cancel"]').onclick = function(){ m.remove(); };
  var save = m.querySelector('[data-a="save"]');
  save.onclick = function(){
    var name = q("name").value.trim(), mn = num(q("min").value), mx = num(q("max").value);
    msg.style.color = "#96402f";
    if(!name){ msg.textContent = "Please give the appliance a name."; return; }
    if(mn !== null && mx !== null && mn > mx){ msg.textContent = "The lowest allowed is higher than the highest allowed."; return; }
    var body = { name:name, kind:q("kind").value, location:q("loc").value.trim() || null, area:q("area").value, min_c:mn, max_c:mx, active:q("active").checked };
    var top = 0; T.apps.forEach(function(x){ if((x.sort_order || 0) > top) top = x.sort_order || 0; });
    if(!edit) body.sort_order = top + 1;
    save.disabled = true; msg.style.color = ""; msg.textContent = "Saving…";
    var req = edit ? sb("temp_appliances?id=eq." + a.id, { method:"PATCH", prefer:"return=representation", body:body }) : sb("temp_appliances", { method:"POST", prefer:"return=representation", body:[body] });
    req.then(function(res){
      var row = (res || [])[0];
      if(row){ if(edit) T.apps = T.apps.map(function(x){ return x.id === row.id ? row : x; }); else T.apps.push(row); }
      if(!T.chartApp) T.chartApp = defaultChartApp();
      drawView(); m.remove(); toast(edit ? "Saved" : "Appliance added");
    }).catch(function(e){ save.disabled = false; msg.style.color = "#96402f"; msg.textContent = "Could not save: " + e.message; });
  };
  setTimeout(function(){ q("name").focus(); }, 30);
}

MODULES.temps = {
  render: render,
  refresh: refresh,
  badge: function(cb){
    sbAll("temp_readings?select=id,corrective_action,action_id,ok&ok=eq.false&order=recorded_at.desc").then(function(rows){
      cb(rows.filter(isUnactioned).length, false);
    }).catch(function(){});
  }
};
})();
