/* Log books for the staff Checks app (8 Dec 2026): water temperatures, fire alarm call points, extinguishers, fire doors and
   emergency lighting are recorded here, room by room / item by item, with the date and the person added automatically.
   Also: the checklist question that is answered by recording in a log book, and the "function today" strip.
   ES5 only (stock Android 5.1 tablets): no arrow functions, let/const, template literals or fetch.
   Uses the globals of the staff page: S, $, show, toast, actionDue, TP, openTemps, openTempForm. */
"use strict";
var LB = { cur: null, all: null, ret: "home", filter: "need", cache: {} };
var LB_RET = "";            /* "fill" while a log book or the fridge screen was opened from a checklist question */

function lbSince(days){ var d = new Date(); if(days <= 1){ d.setHours(0,0,0,0); return d; } return new Date(Date.now() - days * 86400000); }
function lbFmt(c){ if(!c) return "Never checked"; return fmtDT(c.checked_at) + " by " + (c.checked_by || "someone"); }
function lbLimit(a){
  if(a.min_c != null && a.max_c != null) return a.min_c + " to " + a.max_c + "°C";
  if(a.min_c != null) return a.min_c + "°C or above";
  if(a.max_c != null) return a.max_c + "°C or below";
  return "";
}
/* every active asset of a book, plus its newest check (and the checks themselves for the last year) */
function lbLoadBook(key){
  return Promise.all([
    sbAll("lb_assets?select=*&book=eq." + key + "&active=eq.true&order=sort_order,name,id"),
    sbAll("lb_checks?select=id,asset_id,checked_at,checked_by,result,value_c,note,lb_assets!inner(book)&lb_assets.book=eq." + key + "&checked_at=gte." + encodeURIComponent(new Date(Date.now() - 400 * 86400000).toISOString()) + "&order=checked_at.desc,id"),
    key === "water_flush" ? lbFlushLoad() : null
  ]).then(function(r){
    var o = { key: key, assets: r[0] || [], checks: r[1] || [] };
    o.last = lbLatest(o.checks);
    LB.cache[key] = o;
    return o;
  });
}
function lbSummary(o){
  var s = { n: o.assets.length, ok: 0, due: 0, bad: 0, never: 0, fail: 0 };
  o.assets.forEach(function(a){
    var st = lbState(a, o.last[a.id]).state;
    if(st === "ok") s.ok++; else if(st === "due") s.due++; else if(st === "overdue") s.bad++; else if(st === "never") s.never++; else if(st === "fail") s.fail++;
  });
  return s;
}

/* ---------------- the list of log books ---------------- */
function lbOpenMenu(from){
  LB.ret = from || "home";
  show("lbmenu");
  $("lbmBody").innerHTML = '<div class="empty">Loading…</div>';
  Promise.all(LB_ORDER.map(lbLoadBook)).then(function(all){
    LB.all = all;
    var html = '<p style="font-size:13px;color:rgba(0,0,0,.6);margin:0 0 12px">This is the place these checks are recorded and signed off. Your name and the date are added for you.</p>';
    all.forEach(function(o){
      var def = LB_BOOKS[o.key], s = lbSummary(o);
      html += '<button class="lbcard" data-k="' + o.key + '"><b>' + esc(def.title) + '</b><span>' + esc(def.sub) + '</span><div class="pills">' +
        (s.n ? '<span class="pill">' + (s.ok + s.due) + ' of ' + s.n + ' in date</span>' : '<span class="pill never">Nothing listed yet</span>') +
        (s.due ? '<span class="pill due">' + s.due + ' due soon</span>' : '') +
        (s.bad ? '<span class="pill bad">' + s.bad + ' overdue</span>' : '') +
        (s.never ? '<span class="pill never">' + s.never + ' never checked</span>' : '') +
        (s.fail ? '<span class="pill bad">' + s.fail + ' failed</span>' : '') + '</div></button>';
    });
    $("lbmBody").innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll("#lbmBody .lbcard"), function(b){ b.onclick = function(){ lbOpenBook(b.getAttribute("data-k"), "menu"); }; });
  }).catch(function(e){ $("lbmBody").innerHTML = '<div class="empty">Couldn’t load the log books.<br>' + esc(e.message) + '</div>'; });
}

/* ---------------- one log book ---------------- */
function lbOpenBook(key, from){
  LB.ret = from || "menu";
  var def = LB_BOOKS[key];
  show("lbook"); $("lbTitle").textContent = def.title;
  $("lbBody").innerHTML = '<div class="empty">Loading…</div>';
  lbLoadBook(key).then(function(o){ LB.cur = o; LB.filter = "need"; lbDrawBook(); })
    .catch(function(e){ $("lbBody").innerHTML = '<div class="empty">Couldn’t load.<br>' + esc(e.message) + '</div>'; });
}
function lbGroups(o){
  var order = [], by = {};
  o.assets.forEach(function(a){ var g = lbGroupOf(a); if(!by.hasOwnProperty("k" + g)){ by["k" + g] = []; order.push(g); } by["k" + g].push(a); });
  return order.map(function(g){ return { name: g, items: by["k" + g] }; });
}
function lbDrawBook(){
  var o = LB.cur, def = LB_BOOKS[o.key], s = lbSummary(o), temp = def.kind === "temp";
  var html = '<div class="q"><div class="help" style="margin:0">' + esc(def.help) + '</div>' +
    '<div class="pills" style="margin-top:10px">' + (s.n ? '<span class="pill">' + (s.ok + s.due) + ' of ' + s.n + ' in date</span>' : '') +
    (s.due ? '<span class="pill due">' + s.due + ' due soon</span>' : '') + (s.bad ? '<span class="pill bad">' + s.bad + ' overdue</span>' : '') +
    (s.never ? '<span class="pill never">' + s.never + ' never checked</span>' : '') + (s.fail ? '<span class="pill bad">' + s.fail + ' failed</span>' : '') + '</div>' +
    '<div style="margin-top:10px"><button type="button" class="cmtlink" id="lbFilter" style="margin:0">' + (LB.filter === "need" ? "Show everything" : "Show only what needs doing") + '</button></div></div>';
  var groups = lbGroups(o), shown = 0;
  groups.forEach(function(g, gi){
    var need = 0;
    g.items.forEach(function(a){ var st = lbState(a, o.last[a.id]).state; if(st !== "ok") need++; });
    if(LB.filter === "need" && !need) return;
    shown++;
    html += '<div class="lbgrp' + (need && groups.length < 6 ? ' open' : '') + '" data-g="' + gi + '"><div class="gh"><b>' + esc(g.name) + '</b>' +
      (need ? '<span class="pill due">' + need + ' to do</span>' : '<span class="pill">All in date</span>') + '</div><div class="gb">';
    g.items.forEach(function(a){
      var last = o.last[a.id], st = lbState(a, last), pill = st.state === "ok" ? "" : (st.state === "due" ? "due" : (st.state === "never" ? "never" : "bad"));
      var sub = (a.detail ? esc(a.detail) + (a.serial ? " · " + esc(a.serial) : "") + " · " : (a.serial ? esc(a.serial) + " · " : "")) +
        (last ? "Last " + esc(fmtDT(last.checked_at)) + " by " + esc(last.checked_by || "someone") + (last.value_c != null ? " · " + last.value_c + "°C" : "") + (last.result === "fail" ? " · FAILED" : "") : "Never checked") +
        (temp && lbLimit(a) ? " · needs " + esc(lbLimit(a)) : "") + (a.service_due ? " · service due " + esc(new Date(a.service_due).toLocaleDateString("en-GB")) : "");
      var flush = def.kind === "flush";
      if(flush){
        var fi = lbFlushIdle(a), dn =function(s){ return new Date(s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); };
        var fixed = a.outlet_type === "weekly" || a.outlet_type === "marquee";
        sub = fixed ? ((a.outlet_type === "marquee" ? "Flushed weekly unless a function was held here in the last 7 days" : "Flushed every week") + (last ? " · last flushed " + esc(fmtDT(last.checked_at)) + " by " + esc(last.checked_by || "someone") : " · never flushed")) :
          (fi.none ? "No guest found in the last 90 days" : (fi.idle >= 7 ? "Empty for " + fi.idle + " nights · last guest slept " + dn(fi.last) : "Guest slept here " + (fi.idle === 0 ? "last night" : fi.idle + " nights ago"))) +
          (fi.next ? " · next guest arrives " + dn(fi.next) : "") + (last ? " · last flushed " + esc(fmtDT(last.checked_at)) + " by " + esc(last.checked_by || "someone") : " · never flushed");
      }
      html += '<div class="lbrow" data-a="' + a.id + '"><div class="top"><div class="nm"><b>' + esc(a.name) + '</b><span>' + sub + '</span>' + (pill ? ' <span class="pill ' + pill + '" style="margin-left:6px">' + esc(st.label) + '</span>' : '') + '</div>' +
        (temp ? '<input type="number" step="0.1" data-temp inputmode="decimal" placeholder="°C">' : (flush ? '<div class="pf"><button type="button" data-v="pass">Flushed</button></div>' : '<div class="pf"><button type="button" data-v="pass">Pass</button><button type="button" data-v="fail">Fail</button></div>')) +
        '</div><div class="fix hidden"><textarea placeholder="' + (temp ? "Out of range: what did you do about it? (required)" : "What is wrong, and what did you do about it? (required)") + '"></textarea></div></div>';
    });
    html += '</div></div>';
  });
  if(!o.assets.length) html += '<div class="empty">Nothing is listed in this log book yet.' + (temp ? '<br>A manager adds the outlets in Checks Admin, under Log books.' : '') + '</div>';
  else if(!shown) html += '<div class="empty">' + (def.kind === "flush" ? 'No room needs flushing today.<br>Every room has had a guest in the last 7 nights, or has been flushed this week.' : 'Everything in this log book is in date.') + '<br><br><button type="button" class="btn out" style="width:auto;padding:10px 18px" id="lbAll">Show everything</button></div>';
  if(def.kind === "flush" && LB_FLUSH.error) html += '<div class="q" style="margin-top:12px"><div class="help" style="margin:0;color:#a33">The guest rooms can’t be listed yet because the reservations could not be read (' + esc(LB_FLUSH.error) + '). The toilets, outside taps and Marquee taps are still listed.</div></div>';
  if(def.kind === "flush" && LB_FLUSH.updated && (Date.now() - new Date(LB_FLUSH.updated).getTime()) > 2 * 86400000) html += '<div class="q" style="margin-top:12px"><div class="help" style="margin:0;color:#a33">The reservations list was last updated ' + esc(fmtDT(LB_FLUSH.updated)) + ', so a room that has had a guest since may still be listed.</div></div>';
  if(!temp && def.kind !== "flush") html += '<div class="q" style="margin-top:14px"><div class="prompt">Add one that is not listed</div><div class="help">So the register stays complete: say where it is.</div>' +
    '<div class="fld"><label>Where is it?</label><input id="lbaName" type="text" placeholder="e.g. Corridor outside room 7"></div>' +
    '<div class="fld"><label>Area</label><input id="lbaGroup" type="text" list="lbaGroups" placeholder="e.g. Ground floor"><datalist id="lbaGroups">' + groups.map(function(g){ return '<option value="' + esc(g.name) + '">'; }).join("") + '</datalist></div>' +
    '<div class="fld"><label>' + (o.key === "extinguisher" ? "Type and serial number" : "Details (optional)") + '</label><input id="lbaDetail" type="text"></div>' +
    '<button type="button" class="btn out" id="lbaAdd">Add to the register</button></div>';
  html += '<div class="lbsave"><div class="help" style="margin:0 0 6px;text-align:center">Recorded as <b>' + esc(S.name) + '</b> on <b id="lbNow"></b></div><button class="btn" id="lbSave" disabled>Nothing to save yet</button></div>';
  $("lbBody").innerHTML = html;
  lbTickNow();
  lbWireBook();
}
var lbTimer = null;
function lbTickNow(){ if(lbTimer){ clearTimeout(lbTimer); lbTimer = null; } var el = $("lbNow"); if(!el) return; el.textContent = fmtDT(new Date()); lbTimer = setTimeout(lbTickNow, 20000); }
function lbWireBook(){
  var o = LB.cur, def = LB_BOOKS[o.key], temp = def.kind === "temp";
  function assetOf(row){ var id = row.getAttribute("data-a"); return o.assets.filter(function(a){ return a.id === id; })[0]; }
  function count(){
    var n = 0;
    Array.prototype.forEach.call(document.querySelectorAll("#lbBody .lbrow"), function(r){ if(lbRowVal(r, temp) !== null) n++; });
    var b = $("lbSave"); b.disabled = !n; b.textContent = n ? "Save " + n + (n === 1 ? " record" : " records") : "Nothing to save yet";
  }
  if($("lbFilter")) $("lbFilter").onclick = function(){ LB.filter = LB.filter === "need" ? "all" : "need"; lbDrawBook(); };
  if($("lbAll")) $("lbAll").onclick = function(){ LB.filter = "all"; lbDrawBook(); };
  Array.prototype.forEach.call(document.querySelectorAll("#lbBody .lbgrp .gh"), function(h){ h.onclick = function(){ h.parentNode.classList.toggle("open"); }; });
  Array.prototype.forEach.call(document.querySelectorAll("#lbBody .lbrow"), function(row){
    var a = assetOf(row), fix = row.querySelector(".fix");
    if(temp){
      var inp = row.querySelector("input");
      inp.addEventListener("input", function(){
        var v = parseFloat(inp.value), bad = inp.value !== "" && !isNaN(v) && !lbPass(a, v);
        row.classList.toggle("bad", bad); fix.classList.toggle("hidden", !bad); count();
      });
    } else {
      var btns = row.querySelectorAll(".pf button");
      Array.prototype.forEach.call(btns, function(b){
        b.onclick = function(){
          var v = b.getAttribute("data-v"), was = row.getAttribute("data-v");
          Array.prototype.forEach.call(btns, function(x){ x.className = ""; });
          if(was === v){ row.removeAttribute("data-v"); fix.classList.add("hidden"); row.classList.remove("bad"); }
          else { row.setAttribute("data-v", v); b.className = "sel-" + v; fix.classList.toggle("hidden", v !== "fail"); row.classList.toggle("bad", v === "fail"); }
          count();
        };
      });
    }
  });
  if($("lbaAdd")) $("lbaAdd").onclick = function(){
    var name = $("lbaName").value.trim(); if(!name){ toast("Please say where it is"); return; }
    var top = 0; o.assets.forEach(function(a){ if((a.sort_order || 0) > top) top = a.sort_order || 0; });
    var btn = $("lbaAdd"); btn.disabled = true;
    sb("lb_assets", { method: "POST", prefer: "return=minimal", body: [{ book: o.key, group_name: $("lbaGroup").value.trim() || null, name: name, detail: $("lbaDetail").value.trim() || null, sort_order: top + 1 }] })
      .then(function(){ toast("Added to the register"); lbOpenBook(o.key, LB.ret); })
      .catch(function(e){ btn.disabled = false; toast("Could not add: " + e.message); });
  };
  $("lbSave").onclick = lbSave;
}
/* the entered value of a row: a number (water), "pass" / "fail" (others) or null when nothing was entered */
function lbRowVal(row, temp){
  if(temp){ var i = row.querySelector("input"); if(!i || i.value === "") return null; var v = parseFloat(i.value); return isNaN(v) ? null : v; }
  return row.getAttribute("data-v") || null;
}
function lbSave(){
  var o = LB.cur, def = LB_BOOKS[o.key], temp = def.kind === "temp", rows = [], bad = false, now = new Date().toISOString();
  Array.prototype.forEach.call(document.querySelectorAll("#lbBody .lbrow"), function(row){
    var v = lbRowVal(row, temp); if(v === null) return;
    var a = o.assets.filter(function(x){ return x.id === row.getAttribute("data-a"); })[0];
    var failed = temp ? !lbPass(a, v) : v === "fail";
    var ta = row.querySelector(".fix textarea"), note = ta ? ta.value.trim() : "";
    if(failed && !note){ bad = true; row.scrollIntoView({ block: "center" }); return; }
    rows.push({ id: uid(), asset_id: a.id, checked_at: now, checked_by: S.name, result: failed ? "fail" : "pass", value_c: temp ? v : null, note: note || null, _a: a });
  });
  if(bad){ toast("Please say what you did about anything that failed"); return; }
  if(!rows.length){ toast("Nothing to save yet"); return; }
  var btn = $("lbSave"); btn.disabled = true; btn.textContent = "Saving…";
  var body = rows.map(function(r){ return { id: r.id, asset_id: r.asset_id, checked_at: r.checked_at, checked_by: r.checked_by, result: r.result, value_c: r.value_c, note: r.note }; });
  sb("lb_checks", { method: "POST", prefer: "return=minimal", body: body }).then(function(){
    /* every failure also becomes a follow-up action for a manager; if that part fails the record is still kept */
    var jobs = [];
    rows.forEach(function(r){
      if(r.result !== "fail") return;
      var a = r._a, where = lbGroupOf(a) + " – " + a.name, pr = (o.key === "extinguisher" || o.key === "emergency_light") ? 2 : 1;
      var title = temp ? "Water temperature out of range: " + where + " (" + r.value_c + "°C, needs " + lbLimit(a) + ")" : def.title + " failed: " + where;
      jobs.push(sb("checklist_actions", { method: "POST", prefer: "return=representation", body: [{ title: title.slice(0, 200), detail: r.note, source: "logbook", source_ref: r.id, area: def.title, priority: pr, due_date: actionDue(pr), created_by: S.name }] })
        .then(function(res){ if(res && res[0]) return sb("lb_checks?id=eq." + r.id, { method: "PATCH", prefer: "return=minimal", body: { action_id: res[0].id } }); })
        .catch(function(){}));
    });
    return Promise.all(jobs);
  }).then(function(){
    var nf = rows.filter(function(r){ return r.result === "fail"; }).length;
    toast(nf ? "Saved. A manager has been given an action for " + nf + (nf === 1 ? " failure" : " failures") : "Saved: " + rows.length + (rows.length === 1 ? " record" : " records"));
    delete LB.cache[o.key];
    lbOpenBook(o.key, LB.ret);
  }).catch(function(e){ btn.disabled = false; btn.textContent = "Save"; toast("Save failed: " + e.message); });
}
function lbGoBack(){
  if(LB_RET === "fill"){ LB_RET = ""; show("fill"); lbRefreshItems(); return; }
  if(LB.ret === "menu") lbOpenMenu("home"); else { show("home"); }
}

/* ---------------- a checklist question answered by recording in a log book ---------------- */
var LBW_NAMES = { water: "the water temperature log", water_flush: "the water flushing log", fire_alarm: "the fire alarm call point log", extinguisher: "the fire extinguisher log", fire_door: "the fire door log", emergency_light: "the emergency lighting log", fridge_kitchen: "the kitchen fridge and freezer temperatures", fridge_marquee: "the Marquee fridge and freezer temperatures" };
function lbItemHtml(it){
  return '<div class="lbw" data-lb="' + it.logbook + '"><div class="st">Checking…</div>' +
    '<button type="button" class="btn out" data-lb-open="1">Open ' + esc(LBW_NAMES[it.logbook] || "the log book") + '</button>' +
    (it.logbook === "fridge_marquee" && it.allow_na ? '<button type="button" class="btn out hidden" data-lb-na="1">Marquee not in use today: mark N/A</button>' : '') +
    '<button type="button" class="cmtlink" data-lb-no="1">This could not be done</button></div>';
}
function lbWireItem(q, it, cbox, clink, nonote){
  var w = q.querySelector(".lbw");
  w.querySelector("[data-lb-open]").onclick = function(){
    LB_RET = "fill";
    if(it.logbook === "fridge_kitchen" || it.logbook === "fridge_marquee"){ TP.showMarquee = (it.logbook === "fridge_marquee"); openTemps().then(function(){ openTempForm("fridge_freezer"); }); }
    else lbOpenBook(it.logbook, "fill");
  };
  var no = w.querySelector("[data-lb-no]");
  no.onclick = function(){
    q.setAttribute("data-value", "no"); w.querySelector(".st").className = "st bad"; w.querySelector(".st").textContent = "Recorded as not done: say why below";
    if(cbox){ cbox.classList.remove("hidden"); if(clink) clink.classList.add("hidden"); cbox.focus(); }
    if(nonote) nonote.classList.remove("hidden");
    updateSecCounts();
  };
  var nab = w.querySelector("[data-lb-na]");
  if(nab) nab.onclick = function(){
    if(!confirm("Mark the Marquee fridges and freezers as not in use today?")) return;
    sb("temp_area_na", { method: "POST", prefer: "return=minimal", body: [{ day: ymdOf(new Date()), area: "Marquee", marked_by: S.name }] })
      .then(function(){ lbEvalItem(q, it); }).catch(function(e){ toast("Could not save: " + e.message); });
  };
  lbEvalItem(q, it);
}
function lbRefreshItems(){
  var list = (S.items[FILL.template.id] || []);
  Array.prototype.forEach.call(document.querySelectorAll("#fillBody .q[data-item]"), function(q){
    var it = list.filter(function(x){ return x.id === q.getAttribute("data-item"); })[0];
    if(it && it.logbook) lbEvalItem(q, it);
  });
}
function lbSet(q, ok, text, value){
  var w = q.querySelector(".lbw"), st = w.querySelector(".st");
  st.textContent = text; st.className = "st " + (ok ? "ok" : "bad");
  var cur = q.getAttribute("data-value");
  if(value){ q.setAttribute("data-value", value); } else if(cur === "yes" || cur === "na") { q.setAttribute("data-value", ""); }
  var nonote = q.querySelector(".nonote"); if(nonote && value !== "no") nonote.classList.add("hidden");
  updateSecCounts();
}
function lbEvalItem(q, it){
  var key = it.logbook, w = q.querySelector(".lbw");
  if(q.getAttribute("data-value") === "no") q.setAttribute("data-value", "");
  if(key === "fridge_kitchen" || key === "fridge_marquee") return lbEvalFridge(q, it, w);
  lbLoadBook(key).then(function(o){
    var freq = FILL.template.frequency, days = it.logbook_days || ({ daily: 1, weekly: 7, monthly: 31, six_monthly: 183, annual: 366 })[freq] || 7;
    if(!o.assets.length){ lbSet(q, false, "Nothing is listed in this log book yet. Open the log, add what is there, then record it.", ""); return; }
    if(it.logbook_min){
      var since = lbSince(days).toISOString(), seen = {};
      o.checks.forEach(function(c){ if(c.checked_at >= since){ var a = o.assets.filter(function(x){ return x.id === c.asset_id; })[0]; if(a) seen[key === "water" ? lbGroupOf(a) : a.id] = 1; } });
      var n = Object.keys(seen).length, unit = key === "water" ? (it.logbook_min === 1 ? "room or area" : "rooms or areas") : LB_BOOKS[key].noun + (it.logbook_min === 1 ? "" : "s");
      var span = days <= 1 ? "today" : (days === 7 ? "this week" : "in the last " + days + " days");
      if(n >= it.logbook_min) lbSet(q, true, n + " " + unit + " recorded " + span + ". That is enough.", "yes");
      else lbSet(q, false, n + " of " + it.logbook_min + " " + unit + " recorded " + span + ". Open the log and record " + (it.logbook_min - n) + " more.", "");
    } else {
      var s = lbSummary(o), late = s.bad + s.never;
      if(key === "water_flush"){
        if(!late) lbSet(q, true, "No room needs flushing today.", "yes");
        else lbSet(q, false, late + (late === 1 ? " room has" : " rooms have") + " been empty for a week and need flushing. Open the log and record " + (late === 1 ? "it" : "them") + ".", "");
        return;
      }
      if(!late) lbSet(q, true, "All " + s.n + " are in date" + (s.fail ? " (" + s.fail + " failed and with a manager)" : "") + ".", "yes");
      else lbSet(q, false, late + " of " + s.n + " " + (late === 1 ? "is" : "are") + " overdue or never checked. Open the log and record " + (late === 1 ? "it" : "them") + ".", "");
    }
  }).catch(function(e){ var st = w.querySelector(".st"); st.className = "st bad"; st.textContent = "Couldn’t read the log book: " + e.message; });
}
function lbEvalFridge(q, it, w){
  var marq = it.logbook === "fridge_marquee", today = ymdOf(new Date()), d0 = new Date(); d0.setHours(0, 0, 0, 0);
  var from = d0;
  if(it.logbook_from){ var p = String(it.logbook_from).split(":"); from = new Date(); from.setHours(+p[0] || 0, +p[1] || 0, 0, 0); }
  var nab = w.querySelector("[data-lb-na]"); if(nab) nab.classList.add("hidden");
  Promise.all([
    sb("temp_appliances?select=id,name,area&active=eq.true&order=sort_order,name"),
    sb("temp_readings?select=appliance_id,recorded_at&check_type=eq.fridge_freezer&recorded_at=gte." + encodeURIComponent(from.toISOString())),
    sb("temp_area_na?select=*&day=eq." + today).catch(function(){ return []; })
  ]).then(function(r){
    var apps = (r[0] || []).filter(function(a){ return marq ? a.area === "Marquee" : a.area !== "Marquee"; });
    var seen = {}; (r[1] || []).forEach(function(x){ seen[x.appliance_id] = 1; });
    var na = (r[2] || []).some(function(x){ return x.area === "Marquee"; });
    if(marq){
      if(!apps.length){ lbSet(q, true, "No Marquee fridges are set up.", it.allow_na ? "na" : "yes"); return; }
      var done0 = apps.some(function(a){ return seen[a.id]; });
      if(na){ lbSet(q, true, "Marked as not in use today.", it.allow_na ? "na" : "yes"); return; }
      if(!marqueeWindow(today) && !done0){ lbSet(q, true, "Not needed today: there is no Marquee function yesterday, today or tomorrow.", it.allow_na ? "na" : "yes"); return; }
      if(nab) nab.classList.remove("hidden");
    }
    if(!apps.length){ lbSet(q, false, "No kitchen fridges or freezers are set up yet. A manager adds them in Checks Admin, under Temperature log.", ""); return; }
    var missing = apps.filter(function(a){ return !seen[a.id]; });
    if(!missing.length) lbSet(q, true, "All " + apps.length + " " + (marq ? "Marquee" : "kitchen") + " units have a reading" + (it.logbook_from ? " since " + String(it.logbook_from).slice(0, 5) : " today") + ".", "yes");
    else lbSet(q, false, (apps.length - missing.length) + " of " + apps.length + " units recorded. Still to do: " + missing.map(function(a){ return a.name; }).join(", ") + ".", "");
  }).catch(function(e){ var st = w.querySelector(".st"); st.className = "st bad"; st.textContent = "Couldn’t read the fridge records: " + e.message; });
}

/* ---------------- function today strip ---------------- */
function functionNames(ymd, venue){ var e = CHK_EV && CHK_EV.days[ymd]; return (e && e[venue]) ? e[venue] : []; }
function fnStripHtml(){
  if(!CHK_EV) return "";
  var k = ymdOf(new Date()), e = CHK_EV.days[k] || {}, html = "";
  if(e["?"] && e["?"].length && !e["Marquee"] && !e["George Ridley"] && !e["None"]){
    html += '<div class="fnstrip" data-fn="ask"><b>A function is booked today</b><div>' + esc(e["?"].join(" · ")) + '</div><div class="row">Which space is it in? <br>' +
      '<button type="button" data-fn-v="Marquee">Marquee</button><button type="button" data-fn-v="George Ridley">George Ridley Suite</button><button type="button" data-fn-v="None">Neither</button></div></div>';
  }
  html += '<div class="fnnote">A function not showing here? <button type="button" data-fn="add">Add one</button></div>';
  return html;
}
function wireFnStrip(){
  function save(venue, name){
    sb("chk_manual_events", { method: "POST", prefer: "return=minimal", body: [{ day: ymdOf(new Date()), venue: venue, name: name || null, marked_by: S.name }] })
      .then(function(){ toast(venue === "None" ? "Noted" : "Function added: its checklists are now on the list"); loadAll(); })
      .catch(function(e){ toast("Could not save: " + e.message); });
  }
  Array.prototype.forEach.call(document.querySelectorAll("#homeBody [data-fn-v]"), function(b){
    b.onclick = function(){ var e = (CHK_EV && CHK_EV.days[ymdOf(new Date())]) || {}; save(b.getAttribute("data-fn-v"), (e["?"] || []).join(", ")); };
  });
  var add = document.querySelector('#homeBody [data-fn="add"]');
  if(add) add.onclick = function(){
    var v = prompt("Which space is the function in?\n\nType 1 for the Marquee or 2 for the George Ridley Suite.");
    if(v === null) return;
    v = String(v).trim().toLowerCase();
    var venue = (v === "1" || v.indexOf("marq") === 0) ? "Marquee" : ((v === "2" || v.indexOf("george") === 0 || v.indexOf("ridley") === 0) ? "George Ridley" : "");
    if(!venue){ toast("Please type 1 or 2"); return; }
    var nm = prompt("What is the function? (optional)") || "";
    save(venue, nm.trim() || "Added by hand");
  };
}

/* ---------------- screen buttons ---------------- */
function lbHookButtons(){
  $("lbmBack").onclick = function(){ if(LB_RET === "fill"){ LB_RET = ""; show("fill"); lbRefreshItems(); } else show("home"); };
  $("lbBack").onclick = lbGoBack;
}
