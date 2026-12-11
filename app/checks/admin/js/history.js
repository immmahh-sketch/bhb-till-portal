/* Checks Admin: History (11 Dec 2026).
   Every check that has been completed, in one list, wherever it came from: checklists done in the Checks app, log book checks (fire alarm call points,
   fire extinguishers, fire doors, emergency lights, water temperatures, flushing) whether they were made in the app or copied in from the paper log book,
   and the temperature checks. Log book and temperature checks made together (same book, same day, same person) are one line that opens to show each one.
   Plugs in as MODULES.history. ES5 only (old tablets): var, function, XMLHttpRequest through sb(). */
(function(){
"use strict";

var H = { box:null, loaded:false, req:0, entries:[], templates:{}, flagged:{}, q:"", what:"", src:"", from:"", to:"", problems:false, shown:100, visible:[] };
var SRC_LBL = { app:"Checks app", paper:"Paper log book", later:"Entered afterwards" };
var SRC_PILL = { app:"valid", paper:"none", later:"soon" };
var TCHK_LBL = { fridge_freezer:"Fridge and freezer checks", delivery:"Delivery check", cooking:"Cooking and reheating", hot_cold_holding:"Hot and cold holding", chilling:"Chilling" };

function dayOf(iso){ try{ return new Date(iso).toLocaleDateString("en-CA", { timeZone:"Europe/London" }); }catch(e){ return String(iso).slice(0,10); } }
function timeOf(iso){ try{ return new Date(iso).toLocaleTimeString("en-GB", { timeZone:"Europe/London", hour:"2-digit", minute:"2-digit" }); }catch(e){ return ""; } }
function dateLong(iso){ try{ return new Date(iso).toLocaleDateString("en-GB", { timeZone:"Europe/London", weekday:"short", day:"numeric", month:"short", year:"numeric" }); }catch(e){ return String(iso).slice(0,10); } }
function trim(s){ return String(s==null?"":s).replace(/^\s+|\s+$/g,""); }
function srcOf(note){
  var n = String(note||"");
  if(/^Paper log book/i.test(n)) return "paper";
  if(/^Entered afterwards/i.test(n)) return "later";
  return "app";
}
function plural(n, w){ return n + " " + w + (n===1 ? "" : "s"); }

/* ---------- loading ---------- */
function load(){
  var mine = ++H.req;
  return Promise.all([
    sbAll("checklist_runs?select=*&order=completed_at.desc,id"),
    sbAll("lb_checks?select=*&order=checked_at.desc,id"),
    sbAll("lb_assets?select=id,book,group_name,name,detail,serial,active&order=id"),
    sbAll("temp_readings?select=*&order=recorded_at.desc,id").catch(function(){ return []; }),
    sbAll("checklist_answers?select=run_id&flagged=eq.true&order=id").catch(function(){ return []; })
  ]).then(function(r){
    if(mine !== H.req) return;
    H.templates = {}; (ST.templates||[]).forEach(function(t){ H.templates[t.id] = t; });
    var assets = {}; (r[2]||[]).forEach(function(a){ assets[a.id] = a; });
    H.flagged = {}; (r[4]||[]).forEach(function(a){ H.flagged[a.run_id] = (H.flagged[a.run_id]||0) + 1; });
    var out = [];

    /* checklists */
    (r[0]||[]).forEach(function(run){
      var t = H.templates[run.template_id]; if(!t) return;
      var flags = H.flagged[run.id] || 0;
      out.push({ kind:"run", what:t.name, whatKey:"t:"+t.id, group:"Checklists", detail:periodLabel(t.frequency, run.period_key), by:run.completed_by||"", when:run.completed_at, src:"app",
        n:1, fail:flags, run:run, tpl:t, text:(t.name+" "+(run.completed_by||"")).toLowerCase() });
    });

    /* log book checks: one line per book + day + person + where it came from */
    var groups = {}, order = [];
    (r[1]||[]).forEach(function(c){
      var a = assets[c.asset_id]; if(!a) return;
      var book = LB_BOOKS[a.book]; if(!book) return;
      var src = srcOf(c.note), k = a.book + "|" + dayOf(c.checked_at) + "|" + (c.checked_by||"") + "|" + src;
      var g = groups[k];
      if(!g){ g = groups[k] = { kind:"lb", book:a.book, what:book.title, whatKey:"b:"+a.book, group:"Log books", by:c.checked_by||"", when:c.checked_at, src:src, items:[], n:0, fail:0, noun:book.noun }; order.push(k); }
      g.items.push({ c:c, a:a }); g.n++; if(c.result==="fail") g.fail++;
      if(new Date(c.checked_at) > new Date(g.when)) g.when = c.checked_at;
    });
    order.forEach(function(k){
      var g = groups[k];
      var names = g.items.map(function(x){ return x.a.name; });
      g.detail = g.n===1 ? names[0] + (g.items[0].a.group_name && g.items[0].a.group_name!==names[0] ? " (" + g.items[0].a.group_name + ")" : "") : plural(g.n, g.noun) + " checked";
      g.text = (g.what+" "+g.by+" "+names.join(" ")+" "+g.items.map(function(x){ return (x.a.group_name||"")+" "+(x.c.note||""); }).join(" ")).toLowerCase();
      out.push(g);
    });

    /* temperature checks: one line per type + day + person */
    var tg = {}, to = [];
    (r[3]||[]).forEach(function(t){
      var k = t.check_type + "|" + dayOf(t.recorded_at) + "|" + (t.recorded_by||"");
      var g = tg[k];
      if(!g){ g = tg[k] = { kind:"temp", what:TCHK_LBL[t.check_type] || "Temperature checks", whatKey:"temps", group:"Temperature checks", by:t.recorded_by||"", when:t.recorded_at, src:"app", items:[], n:0, fail:0 }; to.push(k); }
      g.items.push(t); g.n++; if(t.ok===false) g.fail++;
      if(new Date(t.recorded_at) > new Date(g.when)) g.when = t.recorded_at;
    });
    to.forEach(function(k){
      var g = tg[k];
      g.detail = g.n===1 ? (g.items[0].item || "") + (g.items[0].value_c!=null ? " " + g.items[0].value_c + "°C" : "") : plural(g.n, "reading");
      g.text = (g.what+" "+g.by+" "+g.items.map(function(x){ return x.item||""; }).join(" ")).toLowerCase();
      out.push(g);
    });

    out.sort(function(a, b){ return new Date(b.when) - new Date(a.when); });
    H.entries = out; H.loaded = true;
    if(H.box && ST.tab==="history" && $("hxBody")) draw();
  }).catch(function(e){
    if(mine===H.req && H.box && $("hxBody")) $("hxBody").innerHTML = '<tr><td colspan="6"><b>The history could not be loaded.</b> <span class="muted">'+escA(e.message)+'</span></td></tr>';
  });
}

/* ---------- page ---------- */
function render(box){
  H.box = box; H.shown = 100;
  var tplOpts = (ST.templates||[]).slice().sort(function(a, b){ return String(a.name).localeCompare(String(b.name)); }).map(function(t){ return '<option value="t:'+escA(t.id)+'">'+esc(t.name)+'</option>'; }).join("");
  var bookOpts = LB_ORDER.map(function(k){ return '<option value="b:'+k+'">'+esc(LB_BOOKS[k].title)+'</option>'; }).join("");
  box.innerHTML =
    '<h2 class="pagetitle">History</h2>' +
    '<p class="muted" style="margin:0 0 12px">Every check that has been completed, in one place: checklists, the fire alarm, fire extinguisher, fire door, emergency light and water log books, and the temperature checks. It does not matter whether a check was done in the Checks app or copied in from the paper log book. Click a line to see the detail.</p>' +
    '<div class="card"><div class="addbar">' +
      '<select id="hxWhat"><option value="">All checks</option>' +
        '<optgroup label="Log books">'+bookOpts+'</optgroup>' +
        '<optgroup label="Temperature checks"><option value="temps">All temperature checks</option></optgroup>' +
        '<optgroup label="Checklists">'+tplOpts+'</optgroup></select>' +
      '<select id="hxSrc"><option value="">Any source</option><option value="app">Checks app</option><option value="paper">Paper log book</option><option value="later">Entered afterwards</option></select>' +
      '<label class="muted">From <input id="hxFrom" type="date"></label>' +
      '<label class="muted">To <input id="hxTo" type="date"></label>' +
      '<input id="hxQ" placeholder="Search a name, room, extinguisher…" style="min-width:200px">' +
      '<label class="muted" style="display:inline-flex;align-items:center"><input type="checkbox" id="hxProb" style="width:18px;height:18px;margin-right:6px"> failed or flagged only</label>' +
      '<span class="muted" id="hxCount"></span>' +
      '<button id="hxCsv">Download CSV</button>' +
    '</div></div>' +
    '<div class="tablewrap"><table><thead><tr><th>When</th><th>Check</th><th>Detail</th><th>Done by</th><th>Source</th><th>Result</th></tr></thead><tbody id="hxBody"><tr><td colspan="6" class="muted">Loading…</td></tr></tbody></table></div>' +
    '<div id="hxMore" style="margin:12px 0"></div>';
  $("hxWhat").value = H.what; $("hxSrc").value = H.src; $("hxFrom").value = H.from; $("hxTo").value = H.to; $("hxQ").value = H.q; $("hxProb").checked = H.problems;
  $("hxWhat").onchange = function(){ H.what = this.value; H.shown = 100; draw(); };
  $("hxSrc").onchange = function(){ H.src = this.value; H.shown = 100; draw(); };
  $("hxFrom").onchange = function(){ H.from = this.value; H.shown = 100; draw(); };
  $("hxTo").onchange = function(){ H.to = this.value; H.shown = 100; draw(); };
  $("hxQ").oninput = function(){ H.q = this.value; H.shown = 100; draw(); };
  $("hxProb").onchange = function(){ H.problems = this.checked; H.shown = 100; draw(); };
  $("hxCsv").onclick = exportCsv;
  $("hxBody").onclick = function(e){
    var n = e.target; while(n && n!==$("hxBody") && !(n.getAttribute && n.getAttribute("data-i"))) n = n.parentNode;
    if(n && n.getAttribute && n.getAttribute("data-i")) openEntry(+n.getAttribute("data-i"));
  };
  if(H.loaded) draw();
  load();
}
/* once a minute: fetch fresh data and redraw the list (filters stay as they are); landing straight on this tab draws the page's built-in list first, so take over from it */
function refresh(box){
  if(!H.box || H.box!==box || !$("hxBody")){ render(box); return; }
  load();
}

function draw(){
  if(!$("hxBody")) return;
  var q = trim(H.q).toLowerCase(), rows = [];
  H.entries.forEach(function(e){
    if(H.what && e.whatKey!==H.what) return;
    if(H.src && e.src!==H.src) return;
    var d = dayOf(e.when);
    if(H.from && d < H.from) return;
    if(H.to && d > H.to) return;
    if(H.problems && !e.fail) return;
    if(q && e.text.indexOf(q) < 0) return;
    rows.push(e);
  });
  H.visible = rows;
  var h = "", lim = Math.min(rows.length, H.shown);
  for(var i=0;i<lim;i++){
    var e = rows[i], res;
    if(e.kind==="run") res = e.fail ? '<span class="pill overdue">'+e.fail+' flagged</span>' : '<span class="pill valid">Completed</span>';
    else if(e.fail) res = '<span class="pill overdue">'+e.fail+' of '+e.n+' failed</span>';
    else res = '<span class="pill valid">'+(e.n===1 ? (e.book==="water_flush" ? "Flushed" : "Passed") : "All passed")+'</span>';
    h += '<tr class="clk" data-i="'+H.entries.indexOf(e)+'"><td style="white-space:nowrap">'+esc(dateLong(e.when))+'<div class="muted" style="font-size:12px">'+esc(timeOf(e.when))+'</div></td>' +
      '<td><b>'+esc(e.what)+'</b></td><td>'+esc(e.detail||"")+'</td><td>'+esc(e.by)+'</td>' +
      '<td><span class="pill '+SRC_PILL[e.src]+'">'+esc(SRC_LBL[e.src])+'</span></td><td>'+res+'</td></tr>';
  }
  if(!rows.length) h = '<tr><td colspan="6" class="muted">'+(H.loaded ? "No completed checks match these filters." : "Loading…")+'</td></tr>';
  $("hxBody").innerHTML = h;
  $("hxCount").textContent = rows.length + " entr" + (rows.length===1 ? "y" : "ies") + (H.loaded ? "" : " so far");
  $("hxMore").innerHTML = rows.length > lim ? '<button id="hxShowMore">Show more ('+(rows.length-lim)+' more)</button>' : "";
  if($("hxShowMore")) $("hxShowMore").onclick = function(){ H.shown += 200; draw(); };
}

/* ---------- detail ---------- */
function openEntry(idx){
  var e = H.entries[idx]; if(!e) return;
  if(e.kind==="run"){ openRun(e.run, e.tpl); return; }
  var rows = "";
  if(e.kind==="lb"){
    e.items.slice().sort(function(a, b){ return String(a.a.group_name||"").localeCompare(String(b.a.group_name||"")) || String(a.a.name).localeCompare(String(b.a.name)); }).forEach(function(x){
      var c = x.c, a = x.a, fail = c.result==="fail";
      rows += '<tr><td>'+esc(a.name)+(a.group_name && a.group_name!==a.name ? '<div class="muted" style="font-size:12px">'+esc(a.group_name)+'</div>' : "")+'</td>' +
        '<td><span class="pill '+(fail?"overdue":"valid")+'">'+(fail ? "Failed" : (e.book==="water_flush" ? "Flushed" : "Passed"))+'</span></td>' +
        '<td>'+(c.value_c!=null ? esc(c.value_c)+'°C' : "—")+'</td><td>'+esc(c.note||"")+'</td></tr>';
    });
  } else {
    e.items.forEach(function(t){
      var bad = t.ok===false;
      rows += '<tr><td>'+esc(t.item||"")+'</td><td><span class="pill '+(bad?"overdue":"valid")+'">'+(bad ? "Out of range" : "In range")+'</span></td>' +
        '<td>'+(t.value_c!=null ? esc(t.value_c)+'°C' : "—")+(t.second_value_c!=null ? ' to '+esc(t.second_value_c)+'°C' : "")+'</td><td>'+esc((t.note||"")+(t.corrective_action ? (t.note?" · ":"")+"Action: "+t.corrective_action : ""))+'</td></tr>';
    });
  }
  var h = '<h2>'+esc(e.what)+' — '+esc(dateLong(e.when))+'</h2>' +
    '<div class="detail" style="margin-top:8px">' +
    '<div class="kv"><span>Done by</span><span>'+esc(e.by||"—")+'</span></div>' +
    '<div class="kv"><span>Source</span><span>'+esc(SRC_LBL[e.src])+'</span></div>' +
    '<div class="kv"><span>Result</span><span>'+(e.fail ? e.fail+' of '+e.n+' failed' : 'All '+e.n+' passed')+'</span></div></div>' +
    '<div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>'+(e.kind==="lb" ? (e.noun ? e.noun.charAt(0).toUpperCase()+e.noun.slice(1) : "Item") : "Item")+'</th><th>Result</th><th>Reading</th><th>Note</th></tr></thead><tbody>'+rows+'</tbody></table></div>' +
    '<div class="addbar" style="margin-top:14px"><button class="primary" id="hxClose">Close</button></div>';
  var m = showModal(h, true);
  $("hxClose").onclick = function(){ m.remove(); };
}

/* ---------- CSV: one row per individual check ---------- */
function exportCsv(){
  var rows = [["Date","Time","Check","Item","Group","Result","Reading (°C)","Done by","Source","Note"]];
  H.visible.forEach(function(e){
    var d = dayOf(e.when), t = timeOf(e.when);
    if(e.kind==="run") rows.push([d, t, e.what, e.detail, "", e.fail ? e.fail+" flagged" : "Completed", "", e.by, SRC_LBL[e.src], e.run.notes||""]);
    else if(e.kind==="lb") e.items.forEach(function(x){ rows.push([dayOf(x.c.checked_at), timeOf(x.c.checked_at), e.what, x.a.name, x.a.group_name||"", x.c.result==="fail" ? "Failed" : "Passed", x.c.value_c!=null ? x.c.value_c : "", e.by, SRC_LBL[e.src], x.c.note||""]); });
    else e.items.forEach(function(x){ rows.push([dayOf(x.recorded_at), timeOf(x.recorded_at), e.what, x.item||"", "", x.ok===false ? "Out of range" : "In range", x.value_c!=null ? x.value_c : "", e.by, SRC_LBL[e.src], x.note||""]); });
  });
  csvDownload("check-history-"+ymdOf(new Date())+".csv", rows);
}

MODULES.history = { render:render, refresh:refresh };
})();
