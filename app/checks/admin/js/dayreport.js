/* Checks Admin: Day report (8 Dec 2026).
   Pick a day, tick the checklists to include, and get one printable document (Print, then Save as PDF) with every question and
   answer, who signed it and when, the signature, and optionally the temperature readings, log book checks and actions raised that day.
   For an EHO or fire officer visit, or as evidence for a claim. Plugs in as MODULES.dayreport. ES5 only. */
(function(){
"use strict";

var R = { day:"", runs:[], box:null, req:0, ticks:{}, inc:{ temps:true, logbooks:true, actions:true, accidents:true }, loaded:false };

function tplOf(id){ var r = null; ST.templates.forEach(function(t){ if(t.id === id) r = t; }); return r; }
function localYmd(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function dayBounds(ymd){ var p = ymd.split("-"), a = new Date(+p[0], +p[1] - 1, +p[2]); return [a, new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1)]; }

function render(box){
  R.box = box;
  if(!R.day) R.day = localYmd(new Date());
  box.innerHTML = '<h2 class="pagetitle">Day report (PDF)</h2>' +
    '<p class="muted" style="margin:0 0 12px">Every question and answer for a day, in one document. Tick the checklists to include, then press Create. A print window opens: choose <b>Save as PDF</b> as the printer to keep it as a file.</p>' +
    '<div class="card"><div class="filters"><label>Day<input type="date" id="drDay" value="' + escA(R.day) + '"></label>' +
    '<button id="drPrev">&larr; Previous day</button><button id="drNext">Next day &rarr;</button></div></div>' +
    '<div id="drBody"><div class="card muted">Loading…</div></div>';
  $("drDay").onchange = function(){ if(this.value){ R.day = this.value; R.ticks = {}; load(); } };
  $("drPrev").onclick = function(){ shift(-1); }; $("drNext").onclick = function(){ shift(1); };
  load();
}
function shift(n){ var p = R.day.split("-"); R.day = localYmd(new Date(+p[0], +p[1] - 1, +p[2] + n)); $("drDay").value = R.day; R.ticks = {}; load(); }
function refresh(box){ /* the minute refresh must not wipe the ticks */ R.box = box; if(!$("drBody")) render(box); }

function load(){
  var mine = ++R.req, b = dayBounds(R.day);
  $("drBody").innerHTML = '<div class="card muted">Loading…</div>';
  sbAll("checklist_runs?select=*&completed_at=gte." + encodeURIComponent(b[0].toISOString()) + "&completed_at=lt." + encodeURIComponent(b[1].toISOString()) + "&order=completed_at,id").then(function(rows){
    if(mine !== R.req) return;
    R.runs = rows || []; R.loaded = true;
    R.runs.forEach(function(r){ if(R.ticks[r.id] === undefined) R.ticks[r.id] = true; });
    draw();
  }).catch(function(e){ if(mine === R.req) $("drBody").innerHTML = '<div class="card"><b>Could not load that day.</b><br><span class="muted">' + escA(e.message) + '</span></div>'; });
}
function draw(){
  var html = '<div class="card"><b>Checklists completed on ' + escA(fmtDate(R.day)) + '</b>';
  if(!R.runs.length) html += '<div class="muted" style="margin-top:6px">No checklist was completed on this day.</div>';
  else {
    html += '<div style="margin-top:8px"><button id="drAll">Tick all</button> <button id="drNone">Tick none</button></div><div class="tablewrap" style="margin-top:8px"><table><thead><tr><th></th><th>Checklist</th><th>For</th><th>Completed by</th><th>At</th><th>Result</th></tr></thead><tbody>';
    R.runs.forEach(function(r){
      var t = tplOf(r.template_id);
      html += '<tr><td><input type="checkbox" data-run="' + escA(r.id) + '"' + (R.ticks[r.id] ? " checked" : "") + ' style="width:20px;height:20px"></td><td><b>' + esc(t ? t.name : "(deleted checklist)") + '</b></td>' +
        '<td>' + escA(t ? periodLabel(t.frequency, r.period_key) : r.period_key) + '</td><td>' + escA(r.completed_by || "") + '</td><td>' + escA(new Date(r.completed_at).toLocaleTimeString("en-GB", { hour:"2-digit", minute:"2-digit" })) + '</td>' +
        '<td>' + (r.fail_count ? '<span class="pill overdue">' + r.fail_count + ' flagged</span>' : '<span class="pill valid">No flags</span>') + (r.late_reason ? ' <span class="pill soon">Late</span>' : '') + '</td></tr>';
    });
    html += '</tbody></table></div>';
  }
  html += '</div><div class="card"><b>Also include for the same day</b>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" data-inc="temps"' + (R.inc.temps ? " checked" : "") + '> Temperature readings (fridges, freezers, deliveries, cooking, holding, chilling)</label>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" data-inc="logbooks"' + (R.inc.logbooks ? " checked" : "") + '> Log book checks (water temperatures, fire alarm, extinguishers, fire doors, emergency lighting)</label>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" data-inc="actions"' + (R.inc.actions ? " checked" : "") + '> Follow-up actions raised that day</label>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" data-inc="accidents"' + (R.inc.accidents ? " checked" : "") + '> Accident reports for incidents that day</label></div>' +
    '<div class="addbar"><button class="primary" id="drGo">Create the PDF</button><span class="muted" id="drMsg"></span></div>';
  $("drBody").innerHTML = html;
  Array.prototype.forEach.call($("drBody").querySelectorAll("[data-run]"), function(c){ c.onchange = function(){ R.ticks[c.getAttribute("data-run")] = c.checked; }; });
  Array.prototype.forEach.call($("drBody").querySelectorAll("[data-inc]"), function(c){ c.onchange = function(){ R.inc[c.getAttribute("data-inc")] = c.checked; }; });
  if($("drAll")) $("drAll").onclick = function(){ R.runs.forEach(function(r){ R.ticks[r.id] = true; }); draw(); };
  if($("drNone")) $("drNone").onclick = function(){ R.runs.forEach(function(r){ R.ticks[r.id] = false; }); draw(); };
  $("drGo").onclick = create;
}

function ansText(it, a){
  if(!a) return '<span class="fail">Not answered</span>';
  var v = a.value;
  if(it.logbook) return (v === "yes" ? "Yes: recorded in the log book" : (v === "na" ? "N/A" : (v === "no" ? '<span class="fail">No</span>' : esc(v))));
  if(it.input_type === "yes_no") return v === "yes" ? "Yes" : (v === "no" ? '<span class="fail">No</span>' : (v === "na" ? "N/A" : esc(v)));
  if(it.input_type === "temperature") return esc(v) + "°C";
  if(it.input_type === "photo") return a.photo_url ? '<a href="' + escA(a.photo_url) + '">Photo taken</a>' : "Photo";
  return esc(v);
}
function create(){
  var picked = R.runs.filter(function(r){ return R.ticks[r.id]; });
  if(!picked.length && !R.inc.temps && !R.inc.logbooks && !R.inc.actions && !R.inc.accidents){ toast("Tick at least one checklist or extra to include"); return; }
  var msg = $("drMsg"); msg.textContent = "Gathering the answers…"; $("drGo").disabled = true;
  var b = dayBounds(R.day), s = encodeURIComponent(b[0].toISOString()), e = encodeURIComponent(b[1].toISOString());
  var ids = picked.map(function(r){ return r.id; });
  Promise.all([
    ids.length ? sbAll("checklist_answers?select=*&run_id=in.(" + ids.join(",") + ")&order=run_id,id") : Promise.resolve([]),
    R.inc.temps ? sbAll("temp_readings?select=*&recorded_at=gte." + s + "&recorded_at=lt." + e + "&order=recorded_at,id") : Promise.resolve([]),
    R.inc.temps ? sbAll("temp_appliances?select=id,name,area&order=id") : Promise.resolve([]),
    R.inc.logbooks ? sbAll("lb_checks?select=*,lb_assets(book,group_name,name)&checked_at=gte." + s + "&checked_at=lt." + e + "&order=checked_at,id") : Promise.resolve([]),
    R.inc.actions ? sbAll("checklist_actions?select=*&created_at=gte." + s + "&created_at=lt." + e + "&order=created_at,id") : Promise.resolve([]),
    R.inc.accidents ? sbAll("accident_reports?select=*&incident_at=gte." + s + "&incident_at=lt." + e + "&order=incident_at,id").catch(function(){ return []; }) : Promise.resolve([])
  ]).then(function(r){
    var answers = {}; (r[0] || []).forEach(function(a){ (answers[a.run_id] = answers[a.run_id] || {})[a.item_id] = a; });
    var apps = {}; (r[2] || []).forEach(function(a){ apps[a.id] = a; });
    var html = '<h1>Safety checks report: ' + esc(new Date(b[0]).toLocaleDateString("en-GB", { weekday:"long", day:"numeric", month:"long", year:"numeric" })) + '</h1>' +
      '<div class="sub">' + esc(CFG.COMPANY_NAME) + ' · created ' + esc(fmtDT(new Date())) + ' by ' + esc(adminName()) + '</div>' +
      '<p>Every record below was made in the Black Horse Checks app. The name of the person and the date and time are recorded automatically when a checklist is signed.</p>';
    picked.forEach(function(run){
      var t = tplOf(run.template_id), items = ST.items.filter(function(i){ return i.template_id === run.template_id && i.active !== false; });
      var secs = (ST.sections || []).filter(function(x){ return x.template_id === run.template_id; });
      var refDate = refDateFromKey(t ? t.frequency : "daily", run.period_key);
      html += '<h2>' + esc(t ? t.name : "Checklist") + '</h2><div class="box"><b>For:</b> ' + esc(t ? periodLabel(t.frequency, run.period_key) : run.period_key) + ' &nbsp; <b>Completed by:</b> ' + esc(run.completed_by || "") + ' &nbsp; <b>On:</b> ' + esc(fmtDT(run.completed_at)) +
        (run.late_reason ? ' &nbsp; <b>Late, because:</b> ' + esc(run.late_reason) : '') + (run.score_pct != null ? ' &nbsp; <b>Score:</b> ' + run.score_pct + '%' : '') + (run.fail_count ? ' &nbsp; <b class="fail">' + run.fail_count + ' flagged</b>' : '') +
        (run.signature_url ? '<div style="margin-top:6px"><b>Signature:</b><br><img src="' + escA(run.signature_url) + '" style="height:50px"></div>' : '') +
        (run.notes ? '<div style="margin-top:6px"><b>Notes:</b> ' + esc(run.notes) + '</div>' : '') + '</div>';
      var order = secs.length ? secs : [{ id:"", name:"" }], any = false;
      order.concat(secs.length ? [{ id:"__none", name:"" }] : []).forEach(function(s){
        var list = items.filter(function(i){ return s.id === "__none" ? (!i.section_id || !secs.filter(function(x){ return x.id === i.section_id; }).length) : (secs.length ? i.section_id === s.id : true); });
        var rows = list.filter(function(i){ return answers[run.id] && answers[run.id][i.id]; });
        if(!rows.length) return; any = true;
        if(s.name) html += '<h3 style="font-size:12px;margin:10px 0 3px">' + esc(s.name) + '</h3>';
        html += '<table><thead><tr><th style="width:58%">Question</th><th>Answer</th><th>Comment</th></tr></thead><tbody>' + rows.map(function(i){
          var a = answers[run.id][i.id];
          return '<tr><td>' + esc(i.prompt) + '</td><td' + (a.flagged ? ' class="fail"' : '') + '>' + ansText(i, a) + (a.flagged ? ' (flagged)' : '') + '</td><td>' + esc(a.comment || "") + '</td></tr>';
        }).join("") + '</tbody></table>';
      });
      if(!any) html += '<p>No individual answers were recorded for this checklist (' + esc(run.notes || "completed with nothing to check") + ').</p>';
    });
    if(R.inc.temps){
      var tr = r[1] || [];
      html += '<h2>Temperature readings (' + tr.length + ')</h2>' + (tr.length ? '<table><thead><tr><th>Time</th><th>Type</th><th>What</th><th>Reading</th><th>Limit</th><th>By</th><th>Result</th><th>Action taken</th></tr></thead><tbody>' + tr.map(function(x){
        var a = x.appliance_id ? apps[x.appliance_id] : null, lim = x.limit_min_c != null && x.limit_max_c != null ? x.limit_min_c + " to " + x.limit_max_c : (x.limit_max_c != null ? x.limit_max_c + " or below" : (x.limit_min_c != null ? x.limit_min_c + " or above" : ""));
        return '<tr><td>' + esc(new Date(x.recorded_at).toLocaleTimeString("en-GB", { hour:"2-digit", minute:"2-digit" })) + '</td><td>' + esc(x.check_type.replace(/_/g, " ")) + '</td><td>' + esc(a ? a.name + (a.area ? " (" + a.area + ")" : "") : (x.item || "")) + '</td><td>' + esc(x.value_c) + '°C' + (x.second_value_c != null ? ' then ' + esc(x.second_value_c) + '°C' : '') + '</td><td>' + esc(lim) + (lim ? '°C' : '') + '</td><td>' + esc(x.recorded_by || "") + '</td><td' + (x.ok === false ? ' class="fail"' : '') + '>' + (x.ok === false ? "Out of range" : "OK") + '</td><td>' + esc(x.corrective_action || x.note || "") + '</td></tr>';
      }).join("") + '</tbody></table>' : '<p>No temperature readings were recorded.</p>');
    }
    if(R.inc.logbooks){
      var lc = r[3] || [];
      html += '<h2>Log book checks (' + lc.length + ')</h2>' + (lc.length ? '<table><thead><tr><th>Time</th><th>Log book</th><th>Room or area</th><th>Item</th><th>Result</th><th>By</th><th>Note</th></tr></thead><tbody>' + lc.map(function(x){
        var a = x.lb_assets || {}, bk = LB_BOOKS[a.book];
        return '<tr><td>' + esc(new Date(x.checked_at).toLocaleTimeString("en-GB", { hour:"2-digit", minute:"2-digit" })) + '</td><td>' + esc(bk ? bk.title : a.book) + '</td><td>' + esc(a.group_name || "") + '</td><td>' + esc(a.name || "") + '</td><td' + (x.result === "fail" ? ' class="fail"' : '') + '>' + (x.value_c != null ? esc(x.value_c) + '°C ' : '') + (x.result === "fail" ? "FAIL" : "Pass") + '</td><td>' + esc(x.checked_by || "") + '</td><td>' + esc(x.note || "") + '</td></tr>';
      }).join("") + '</tbody></table>' : '<p>No log book checks were recorded.</p>');
    }
    if(R.inc.actions){
      var ac = r[4] || [];
      html += '<h2>Follow-up actions raised (' + ac.length + ')</h2>' + (ac.length ? '<table><thead><tr><th>Ref</th><th>Action</th><th>Detail</th><th>Due</th><th>Status</th></tr></thead><tbody>' + ac.map(function(x){
        return '<tr><td>' + esc(x.ref_no) + '</td><td>' + esc(x.title) + '</td><td>' + esc(x.detail || "") + '</td><td>' + esc(x.due_date || "") + '</td><td>' + esc(x.status) + (x.closure_note ? ': ' + esc(x.closure_note) : '') + '</td></tr>';
      }).join("") + '</tbody></table>' : '<p>No follow-up actions were raised.</p>');
    }
    if(R.inc.accidents){
      var ar = r[5] || [];
      html += '<h2>Accident reports (' + ar.length + ')</h2>' + (ar.length ? '<table><thead><tr><th>Ref</th><th>Time</th><th>Where</th><th>Who</th><th>What happened</th><th>Injury and treatment</th><th>Actions taken</th><th>Status</th></tr></thead><tbody>' + ar.map(function(x){
        return '<tr><td>' + esc(x.ref_no || "") + '</td><td>' + esc(fmtDT(x.incident_at)) + '</td><td>' + esc(x.location || "") + '</td><td>' + esc((x.injured_name || "") + (x.injured_type ? " (" + x.injured_type + ")" : "")) + '</td><td>' + esc(x.what_happened || "") + '</td><td>' + esc((x.injury_description || "") + (x.treatment_given ? ". Treatment: " + x.treatment_given : "")) + '</td><td>' + esc(x.actions_taken || "") + '</td><td>' + esc(x.status || "") + '</td></tr>';
      }).join("") + '</tbody></table>' : '<p>No accident reports for this day.</p>');
    }
    window.printDoc("Safety checks " + R.day, html);
    msg.textContent = ""; $("drGo").disabled = false;
  }).catch(function(e){ msg.textContent = "Could not create the report: " + e.message; $("drGo").disabled = false; });
}

MODULES.dayreport = { render: render, refresh: refresh };
})();
