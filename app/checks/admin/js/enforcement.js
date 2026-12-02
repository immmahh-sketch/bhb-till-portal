/* Checks Admin: Enforcement visits (table enforcement_visits).
   Plain ES5: no arrow functions, let/const, template literals or fetch. */
(function(){
"use strict";

var E = { rows:[], authority:"", year:"", q:"", sel:"", loaded:false, drawn:false };
var AUTH = ["Environmental Health","Fire and Rescue Service","Licensing","Trading Standards","Health and Safety Executive","Police","Other"];
var VTYPES = ["Routine inspection","Follow-up visit","Complaint investigation","Advice visit","Audit"];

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
function yearOf(d){ return d ? String(d).slice(0, 4) : ""; }
function short(s, n){ s = String(s||""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

function reload(){
  return sbAll("enforcement_visits?select=*&order=visited_on.desc").then(function(r){ E.rows = r; E.loaded = true; });
}
function followState(r){
  if(!r.follow_up_due) return null;
  var n = daysUntil(r.follow_up_due);
  return n < 0 ? "overdue" : (n <= 30 ? "soon" : "later");
}
function followPill(r){
  var st = followState(r), n = r.follow_up_due ? daysUntil(r.follow_up_due) : 0;
  if(!st) return '<span class="muted">&mdash;</span>';
  var txt = fmtDate(r.follow_up_due);
  if(st === "overdue") return esc(txt) + '<div style="margin-top:3px"><span class="pill overdue">Overdue by ' + (-n) + ' day' + (n===-1?"":"s") + '</span></div>';
  if(st === "soon") return esc(txt) + '<div style="margin-top:3px"><span class="pill expiring">' + (n===0 ? "Due today" : "Due in " + n + " day" + (n===1?"":"s")) + '</span></div>';
  return esc(txt) + '<div style="margin-top:3px"><span class="pill notdue">Not yet due</span></div>';
}
function latestRated(){
  var best = null;
  E.rows.forEach(function(r){
    if(r.food_hygiene_rating == null) return;
    if(!best || r.visited_on > best.visited_on || (r.visited_on === best.visited_on && String(r.created_at) > String(best.created_at))) best = r;
  });
  return best;
}

/* ---------------- page ---------------- */
function render(box){
  injectStyle();
  E.drawn = true;
  box.innerHTML =
    '<h2 class="pagetitle">Enforcement visits</h2>' +
    '<p class="muted" style="margin:0 0 12px">Visits from Environmental Health, the fire service, licensing and other authorities: what they found, our food hygiene rating and any follow-up we owe them.</p>' +
    '<div id="enTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Authority<select id="enAuth"></select></label>' +
      '<label>Year<select id="enYear"></select></label>' +
      '<label>Search<input id="enQ" placeholder="Officer, outcome or notes" value="'+escA(E.q)+'"></label>' +
      '<label><button class="primary" id="enAdd" style="margin-top:4px">Log a visit</button></label>' +
      '<label><button id="enCsv" style="margin-top:4px">Download CSV</button></label>' +
    '</div></div>' +
    '<div id="enChart"></div>' +
    '<div id="enBody"><div class="card muted">Loading…</div></div>';
  $("enAuth").onchange = function(){ E.authority = this.value; drawBody(); };
  $("enYear").onchange = function(){ E.year = this.value; E.sel = (E.sel === "year" ? "" : E.sel); drawTiles(); drawBody(); };
  $("enQ").oninput = function(){ E.q = this.value; drawBody(); };
  $("enAdd").onclick = function(){ openVisit(null); };
  $("enCsv").onclick = doCsv;
  reload().then(drawAll).catch(function(e){
    var b = $("enBody"); if(b) b.innerHTML = '<div class="card"><b>The visits could not be loaded.</b><br><span class="muted">'+escA(e.message)+'</span></div>';
  });
}
function refresh(){
  if(!E.drawn || !$("enBody")) return;
  reload().then(drawAll).catch(function(){});
}
function drawAll(){ drawFilters(); drawTiles(); drawChart(); drawBody(); }
function drawFilters(){
  var a = $("enAuth"), y = $("enYear"); if(!a || !y) return;
  var auths = AUTH.slice(), years = {}, yl = [];
  E.rows.forEach(function(r){ if(r.authority && auths.indexOf(r.authority) < 0) auths.push(r.authority); if(r.visited_on) years[yearOf(r.visited_on)] = 1; });
  years[String(new Date().getFullYear())] = 1;
  var k; for(k in years) if(years.hasOwnProperty(k)) yl.push(k);
  yl.sort().reverse();
  a.innerHTML = '<option value="">All authorities</option>' + auths.map(function(x){ return '<option value="'+escA(x)+'"'+(E.authority===x?" selected":"")+'>'+esc(x)+'</option>'; }).join("");
  y.innerHTML = '<option value="">All years</option>' + yl.map(function(x){ return '<option value="'+x+'"'+(E.year===x?" selected":"")+'>'+x+'</option>'; }).join("");
}
function drawTiles(){
  var el = $("enTiles"); if(!el) return;
  var yr = String(new Date().getFullYear()), nYear = 0, soon = 0, over = 0;
  E.rows.forEach(function(r){
    if(yearOf(r.visited_on) === yr) nYear++;
    var st = followState(r);
    if(st === "overdue") over++; else if(st === "soon") soon++;
  });
  var lr = latestRated();
  var h = '<div class="tiles">' +
    '<button class="tile'+(E.sel==="year"?" sel":"")+'" data-s="year" style="border-top-color:#5c6b52"><div class="n">'+nYear+'</div><div class="l">Visits this year</div><div class="s">'+yr+'</div></button>' +
    '<div class="tile static" style="border-top-color:#9a7b3c">' + (lr
      ? '<div class="n">'+lr.food_hygiene_rating+'<span style="font-size:15px;font-weight:700"> out of 5</span></div><div class="l">Latest food hygiene rating</div><div class="s">'+esc(fmtDate(lr.visited_on))+'</div>'
      : '<div class="n">&ndash;</div><div class="l">Latest food hygiene rating</div><div class="s">No rating recorded</div>') + '</div>' +
    '<button class="tile'+(E.sel==="soon"?" sel":"")+'" data-s="soon" style="border-top-color:#c9822e"><div class="n">'+soon+'</div><div class="l">Follow-ups due within 30 days</div><div class="s">promised to an authority</div></button>' +
    '<button class="tile'+(E.sel==="overdue"?" sel":"")+'" data-s="overdue" style="border-top-color:#b4452f"><div class="n">'+over+'</div><div class="l">Follow-ups overdue</div><div class="s">past the date, not marked done</div></button>' +
    '</div>';
  el.innerHTML = h;
  each(el, "button.tile", function(b){ b.onclick = function(){
    var k = b.getAttribute("data-s");
    E.sel = (E.sel === k ? "" : k);
    if(E.sel === "year"){ E.year = yr; var ys = $("enYear"); if(ys) ys.value = yr; } else if(!E.sel && E.year === yr){ E.year = ""; var ys2 = $("enYear"); if(ys2) ys2.value = ""; }
    drawTiles(); drawBody();
  }; });
}

function drawChart(){
  var el = $("enChart"); if(!el) return;
  var pts = E.rows.filter(function(r){ return r.food_hygiene_rating != null; }).sort(function(a, b){ return a.visited_on < b.visited_on ? -1 : (a.visited_on > b.visited_on ? 1 : 0); });
  if(pts.length < 2){ el.innerHTML = ""; return; }
  var W = 640, H = 190, L = 34, R = 18, TP = 28, B = 34;
  var t0 = parseYmd(pts[0].visited_on).getTime(), t1 = parseYmd(pts[pts.length-1].visited_on).getTime(), span = (t1 - t0) || 1;
  function X(d){ return L + (parseYmd(d).getTime() - t0) / span * (W - L - R); }
  function Y(v){ return TP + (5 - v) / 5 * (H - TP - B); }
  var g = "", i;
  for(i = 0; i <= 5; i++) g += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(i)+'" y2="'+Y(i)+'" stroke="#e1ded3" stroke-width="1"/><text x="'+(L-8)+'" y="'+(Y(i)+4)+'" font-size="11" text-anchor="end" fill="#6b6b6b">'+i+'</text>';
  var path = "M" + X(pts[0].visited_on) + " " + Y(pts[0].food_hygiene_rating);
  for(i = 1; i < pts.length; i++) path += " H" + X(pts[i].visited_on) + " V" + Y(pts[i].food_hygiene_rating);
  path += " H" + (W - R);
  var dots = "";
  pts.forEach(function(p, j){
    var x = X(p.visited_on), y = Y(p.food_hygiene_rating);
    dots += '<circle cx="'+x+'" cy="'+y+'" r="5" fill="#2f6d3d" stroke="#fff" stroke-width="2"/>';
    var anchor = j === 0 ? "start" : (j === pts.length - 1 ? "end" : "middle");
    dots += '<text x="'+x+'" y="'+(H-12)+'" font-size="11" text-anchor="'+anchor+'" fill="#6b6b6b">'+esc(fmtDate(p.visited_on))+'</text>';
    dots += '<text x="'+x+'" y="'+(y-10)+'" font-size="12" font-weight="700" text-anchor="'+anchor+'" fill="#141414">'+p.food_hygiene_rating+'</text>';
  });
  el.innerHTML = '<div class="box" style="margin-bottom:14px"><h3>Food hygiene rating over time</h3><div class="chartwrap"><svg viewBox="0 0 '+W+' '+H+'" width="100%" style="min-width:420px;max-width:'+W+'px" role="img" aria-label="Food hygiene rating at each inspection">' +
    g + '<path d="'+path+'" fill="none" stroke="#2f6d3d" stroke-width="2.5"/>' + dots + '</svg></div></div>';
}

function visible(){
  var q = String(E.q||"").toLowerCase().trim(), yr = String(new Date().getFullYear());
  return E.rows.filter(function(r){
    if(E.authority && r.authority !== E.authority) return false;
    if(E.year && yearOf(r.visited_on) !== E.year) return false;
    if(E.sel === "year" && yearOf(r.visited_on) !== yr) return false;
    if(E.sel === "soon" && followState(r) !== "soon") return false;
    if(E.sel === "overdue" && followState(r) !== "overdue") return false;
    if(q && ((r.officer||"") + " " + (r.outcome||"") + " " + (r.notes||"") + " " + (r.authority||"") + " " + (r.visit_type||"")).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}
function drawBody(){
  var body = $("enBody"); if(!body) return;
  if(!E.rows.length){
    body.innerHTML = '<div class="card"><b>No visits logged yet.</b><br><span class="muted">Use "Log a visit" whenever an inspector or officer calls. Record what they found, the food hygiene rating if one was given, and any follow-up date.</span></div>';
    return;
  }
  var rows = visible();
  var h = '<div class="tablewrap"><table><thead><tr><th>Date</th><th>Authority</th><th>Officer</th><th>Visit type</th><th>Outcome</th><th>Rating</th><th>Follow-up due</th><th>File</th><th></th></tr></thead><tbody>';
  if(!rows.length) h += '<tr><td colspan="9" class="muted">Nothing matches the filters.</td></tr>';
  rows.forEach(function(r, i){
    h += '<tr class="clk" data-i="'+i+'"><td style="white-space:nowrap">'+esc(fmtDate(r.visited_on))+'</td><td>'+esc(r.authority||"")+'</td><td>'+esc(r.officer||"")+'</td><td>'+esc(r.visit_type||"")+'</td>' +
      '<td style="min-width:180px">'+esc(short(r.outcome, 120))+'</td>' +
      '<td>'+(r.food_hygiene_rating!=null ? '<b>'+r.food_hygiene_rating+'</b> / 5' : '<span class="muted">&mdash;</span>')+'</td>' +
      '<td style="white-space:nowrap">'+followPill(r)+'</td>' +
      '<td>'+(r.file_url ? '<a href="'+escA(r.file_url)+'" target="_blank" rel="noopener">'+esc(r.file_name||"View")+'</a>' : '<span class="muted">&mdash;</span>')+'</td>' +
      '<td style="white-space:nowrap">'+(r.follow_up_due ? '<button data-done="'+i+'">Mark follow-up done</button>' : '')+'</td></tr>';
  });
  h += '</tbody></table></div><p class="muted" style="margin:8px 0 0">'+rows.length+' visit'+(rows.length===1?"":"s")+'. Click a row to open it.</p>';
  body.innerHTML = h;
  each(body, "tr.clk", function(tr){ tr.onclick = function(){ openVisit(rows[+tr.getAttribute("data-i")].id); }; });
  each(body, "a", function(a){ a.onclick = function(e){ e.stopPropagation(); }; });
  each(body, "button[data-done]", function(b){ b.onclick = function(e){ e.stopPropagation(); markDone(rows[+b.getAttribute("data-done")]); }; });
}

function markDone(r, after){
  if(!confirm("Mark the follow-up for the " + (r.authority||"") + " visit on " + fmtDate(r.visited_on) + " as done?")) return;
  var note = "Follow-up done " + fmtDate(today());
  sb("enforcement_visits?id=eq." + r.id, { method:"PATCH", prefer:"return=minimal", body:{ follow_up_due:null, notes: r.notes ? r.notes + "\n" + note : note } })
    .then(function(){ toast("Follow-up marked done"); return reload(); }).then(function(){ drawAll(); if(after) after(); }).catch(function(e){ toast("Failed: " + e.message); });
}

function doCsv(){
  var rows = [["Date","Authority","Officer","Visit type","Outcome","Food hygiene rating","Follow-up due","Notes","File","Logged by"]];
  visible().forEach(function(r){
    rows.push([fmtDate(r.visited_on), r.authority||"", r.officer||"", r.visit_type||"", r.outcome||"", r.food_hygiene_rating==null?"":r.food_hygiene_rating,
      r.follow_up_due ? fmtDate(r.follow_up_due) : "", r.notes||"", r.file_url||"", r.logged_by||""]);
  });
  csvDownload("enforcement-visits-" + today() + ".csv", rows);
}

/* ---------------- add / edit ---------------- */
function openVisit(id){
  var m = showModal('<div></div>', true);
  drawVisit(m, id);
}
function drawVisit(m, id){
  var box = m.firstChild.firstChild;
  var r = id ? E.rows.filter(function(x){ return x.id === id; })[0] : null;
  if(id && !r){ m.remove(); return; }
  r = r || { visited_on:today(), authority:"", officer:"", visit_type:"", outcome:"", food_hygiene_rating:null, follow_up_due:"", notes:"", file_url:null, file_name:null, logged_by:adminName() };
  var rate = '<option value="">No rating given</option>';
  for(var i = 5; i >= 0; i--) rate += '<option value="'+i+'"'+(r.food_hygiene_rating===i?" selected":"")+'>'+i+(i===5?" (very good)":(i===0?" (urgent improvement)":""))+'</option>';
  var h = '<div class="zhead"><div><h2 style="font-size:20px">'+(id ? 'Visit on '+esc(fmtDate(r.visited_on)) : 'Log a visit')+'</h2>'+(id ? '<div class="muted" style="margin-top:2px">'+esc(r.authority||"")+(r.logged_by ? ' &middot; logged by '+esc(r.logged_by) : '')+'</div>' : '')+'</div><button data-x="close">Close</button></div>' +
    '<div class="zf">' +
    '<label>Date of visit<input type="date" data-f="date" value="'+escA(r.visited_on||"")+'"></label>' +
    '<label>Authority<input data-f="authority" list="enAuthList" placeholder="Choose or type" value="'+escA(r.authority||"")+'"><datalist id="enAuthList">'+AUTH.map(function(a){ return '<option value="'+escA(a)+'">'; }).join("")+'</datalist></label>' +
    '<label>Officer<input data-f="officer" value="'+escA(r.officer||"")+'"></label>' +
    '<label>Type of visit<input data-f="vtype" list="enTypeList" placeholder="Choose or type" value="'+escA(r.visit_type||"")+'"><datalist id="enTypeList">'+VTYPES.map(function(a){ return '<option value="'+escA(a)+'">'; }).join("")+'</datalist></label>' +
    '<label class="full">Outcome<textarea data-f="outcome" placeholder="What they found and what they asked for">'+esc(r.outcome||"")+'</textarea></label>' +
    '<label>Food hygiene rating<select data-f="rating">'+rate+'</select></label>' +
    '<label>Follow-up due<input type="date" data-f="follow" value="'+escA(r.follow_up_due||"")+'"></label>' +
    '<label class="full">Notes<textarea data-f="notes">'+esc(r.notes||"")+'</textarea></label>' +
    '<label class="full">Report or letter (optional)<input type="file" data-f="file"></label></div>' +
    (r.file_url ? '<p class="muted" style="margin:0 0 8px">Current file: <a href="'+escA(r.file_url)+'" target="_blank" rel="noopener">'+esc(r.file_name||"View")+'</a>. Choose another file above to replace it.</p>' : '') +
    '<div class="zbtns"><button class="primary" data-x="save">'+(id ? "Save changes" : "Add visit")+'</button>' +
    (id && r.follow_up_due ? '<button data-x="done">Mark follow-up done</button>' : '') +
    (id ? '<button data-x="action">Create an action</button><button class="del" data-x="del">Delete</button>' : '') + '</div>';
  box.innerHTML = h;
  qs(box, '[data-x="close"]').onclick = function(){ m.remove(); };
  var save = qs(box, '[data-x="save"]');
  save.onclick = function(){
    var date = fv(box, "date");
    if(!date){ toast("Enter the date of the visit"); return; }
    var rt = fv(box, "rating");
    var fi = qs(box, '[data-f="file"]'), file = fi.files && fi.files[0];
    var row = { visited_on:date, authority:fv(box, "authority").trim()||null, officer:fv(box, "officer").trim()||null, visit_type:fv(box, "vtype").trim()||null,
      outcome:fv(box, "outcome").trim()||null, food_hygiene_rating: rt === "" ? null : parseInt(rt, 10), follow_up_due:fv(box, "follow")||null, notes:fv(box, "notes").trim()||null };
    if(!id) row.logged_by = adminName();
    save.disabled = true; save.textContent = "Saving…";
    var step = file ? sbUpload("compliance", uid() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, file.type || "application/octet-stream").then(function(url){ row.file_url = url; row.file_name = file.name; }) : Promise.resolve();
    step.then(function(){
      return id ? sb("enforcement_visits?id=eq." + id, { method:"PATCH", prefer:"return=minimal", body:row })
                : sb("enforcement_visits", { method:"POST", prefer:"return=minimal", body:[row] });
    }).then(function(){ toast(id ? "Saved" : "Visit added"); m.remove(); return reload(); })
      .then(drawAll)
      .catch(function(e){ toast("Failed: " + e.message); save.disabled = false; save.textContent = id ? "Save changes" : "Add visit"; });
  };
  if(!id) return;
  var dn = qs(box, '[data-x="done"]');
  if(dn) dn.onclick = function(){ markDone(r, function(){ m.remove(); }); };
  qs(box, '[data-x="del"]').onclick = function(){
    if(!confirm("Delete this visit from " + fmtDate(r.visited_on) + "? This cannot be undone.")) return;
    sb("enforcement_visits?id=eq." + id, { method:"DELETE" }).then(function(){ toast("Deleted"); m.remove(); return reload(); }).then(drawAll).catch(function(e){ toast("Failed: " + e.message); });
  };
  qs(box, '[data-x="action"]').onclick = function(){
    var b = this;
    sb("checklist_actions?select=id,ref_no&source=eq.enforcement&source_ref=eq." + id).then(function(ex){
      if(ex && ex.length && !confirm("An action (#" + ex[0].ref_no + ") already exists for this visit. Create another?")) return null;
      b.disabled = true;
      return createAction({ title:"Enforcement follow-up: " + (r.authority || "visit"), detail:[r.outcome, r.notes].filter(function(x){ return x; }).join("\n\n") || null, source:"enforcement", source_ref:id, due_date:r.follow_up_due || null, priority:2 })
        .then(function(a){ toast("Action created" + (a && a.ref_no ? " (#" + a.ref_no + ")" : "") + ": see the Actions page"); });
    }).catch(function(e){ toast("Failed: " + e.message); }).then(function(){ b.disabled = false; });
  };
}

MODULES.enforcement = {
  render: render,
  refresh: refresh,
  badge: function(cb){
    sb("enforcement_visits?select=id,follow_up_due&follow_up_due=lt." + ymd(new Date())).then(function(r){ cb((r||[]).length, true); }).catch(function(){});
  }
};
})();
