/* Checks Admin: Training & certificates
   A grid of people against certificate types (cert_types, cert_records). Each cell shows the person's
   latest record for that type. Plain ES5 (no arrow functions, let/const, template literals, fetch). */
(function(){
"use strict";

var T = { d:null, extra:[], q:"", typeId:"", sel:"", busy:false, drawn:false };
var COL = { valid:"#2f6d3d", soon:"#c9822e", expired:"#b4452f", missing:"#141414" };
var SEL_LBL = { valid:"Valid", soon:"Expires soon", expired:"Expired", missing:"Missing" };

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
function addMonths(s, n){
  var d = parseYmd(s), day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if(d.getDate() !== day) d.setDate(0);
  return ymd(d);
}
function pk(name){ return String(name||"").replace(/\s+/g," ").trim().toLowerCase(); }
function tidy(name){ return String(name||"").replace(/\s+/g," ").trim(); }
function qs(root, sel){ return root.querySelector(sel); }
function each(root, sel, fn){ Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
function fv(root, f){ var e = qs(root, '[data-f="'+f+'"]'); return e ? e.value : ""; }

function sortTypes(list){
  return (list||[]).slice().sort(function(a, b){
    if(!!a.required !== !!b.required) return a.required ? -1 : 1;
    if((a.sort_order||0) !== (b.sort_order||0)) return (a.sort_order||0) - (b.sort_order||0);
    return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1;
  });
}

/* types + records -> lookup structure */
function build(types, recs, extras){
  var d = { types:sortTypes(types), recs:recs||[], idx:{}, people:[], byKey:{} };
  var seen = {};
  d.recs.slice().sort(function(a, b){
    if(a.completed_on !== b.completed_on) return a.completed_on < b.completed_on ? 1 : -1;
    return String(a.created_at) < String(b.created_at) ? 1 : -1;
  }).forEach(function(r){
    var k = pk(r.person_name), ik = k + "|" + r.type_id;
    (d.idx[ik] = d.idx[ik] || []).push(r);
    if(!seen[k]){ seen[k] = 1; d.people.push({ key:k, name:tidy(r.person_name) }); }
  });
  (extras||[]).forEach(function(n){ var k = pk(n); if(k && !seen[k]){ seen[k] = 1; d.people.push({ key:k, name:tidy(n) }); } });
  d.people.sort(function(a, b){ return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : (a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0); });
  d.people.forEach(function(p){ d.byKey[p.key] = p; });
  return d;
}
function loadData(){
  return Promise.all([ sbAll("cert_types?select=*&order=sort_order,name"), sbAll("cert_records?select=*&order=completed_on.desc") ]);
}
function reload(){
  return loadData().then(function(r){ T.d = build(r[0], r[1], T.extra); });
}

/* state of one person/type cell: s = valid | soon | expired | noexp | missing | empty */
function cellOf(d, key, type){
  var list = d.idx[key + "|" + type.id];
  if(!list || !list.length) return { s: type.required ? "missing" : "empty", r:null };
  var r = list[0];
  if(!r.expires_on) return { s:"noexp", r:r };
  return { s: ({ expired:"expired", soon:"soon", valid:"valid" })[expiryState(r.expires_on, 30)] || "valid", r:r };
}
function cat(s){ return s==="noexp" ? "valid" : s; }
function counts(d){
  var c = { valid:0, soon:0, expired:0, missing:0 };
  d.people.forEach(function(p){ d.types.forEach(function(t){ var k = cat(cellOf(d, p.key, t).s); if(c[k] != null) c[k]++; }); });
  return c;
}
function pillFor(c){
  if(c.s === "valid") return '<span class="pill valid">Valid</span><div class="sub">until ' + esc(fmtDate(c.r.expires_on)) + '</div>';
  if(c.s === "soon") return '<span class="pill expiring">Expires soon</span><div class="sub">' + esc(fmtDate(c.r.expires_on)) + ' (' + daysUntil(c.r.expires_on) + ' days)</div>';
  if(c.s === "expired") return '<span class="pill expired">Expired</span><div class="sub">' + esc(fmtDate(c.r.expires_on)) + '</div>';
  if(c.s === "noexp") return '<span class="pill valid">No expiry</span><div class="sub">done ' + esc(fmtDate(c.r.completed_on)) + '</div>';
  if(c.s === "missing") return '<span class="pill overdue">Missing</span>';
  return '<span class="muted">&ndash;</span>';
}
function textFor(c){
  if(c.s === "valid") return "Valid, expires " + fmtDate(c.r.expires_on);
  if(c.s === "soon") return "Expires soon, " + fmtDate(c.r.expires_on);
  if(c.s === "expired") return "Expired " + fmtDate(c.r.expires_on);
  if(c.s === "noexp") return "No expiry, done " + fmtDate(c.r.completed_on);
  if(c.s === "missing") return "Missing";
  return "";
}

/* ---------------- page ---------------- */
function render(box){
  injectStyle();
  T.drawn = true;
  box.innerHTML =
    '<h2 class="pagetitle">Training &amp; certificates</h2>' +
    '<p class="muted" style="margin:0 0 12px">Who holds which certificate, and when it runs out. Click a tile to highlight those cells, or click any cell to see the history, add a certificate or renew one.</p>' +
    '<div id="trTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Person<input id="trQ" placeholder="Search a name" value="'+escA(T.q)+'"></label>' +
      '<label>Certificate<select id="trType"></select></label>' +
      '<label>Add a person<span class="addbar" style="display:-webkit-flex;display:flex;margin-top:4px"><input id="trNew" placeholder="Full name" style="min-width:150px"><button id="trAdd">Add</button></span></label>' +
      '<label><button id="trManage" style="margin-top:4px">Manage certificate types</button></label>' +
      '<label><button id="trCsv" style="margin-top:4px">Download CSV</button></label>' +
    '</div></div>' +
    '<div id="trBody"><div class="card muted">Loading…</div></div>';
  $("trQ").oninput = function(){ T.q = this.value; drawBody(); };
  $("trType").onchange = function(){ T.typeId = this.value; drawBody(); };
  $("trAdd").onclick = addPerson;
  $("trNew").onkeydown = function(e){ if(e.keyCode === 13) addPerson(); };
  $("trManage").onclick = openTypes;
  $("trCsv").onclick = doCsv;
  reload().then(function(){ drawAll(); }).catch(function(e){
    var b = $("trBody"); if(b) b.innerHTML = '<div class="card"><b>The certificates could not be loaded.</b><br><span class="muted">'+escA(e.message)+'</span></div>';
  });
}
function refresh(box){
  if(!T.drawn || !$("trBody")) return;
  reload().then(function(){ drawAll(); }).catch(function(){});
}
function addPerson(){
  var n = tidy($("trNew").value);
  if(!n){ toast("Type a name first"); return; }
  var k = pk(n);
  if(T.d.byKey[k]){ toast(T.d.byKey[k].name + " is already in the list"); $("trNew").value = ""; return; }
  T.extra.push(n);
  T.d = build(T.d.types, T.d.recs, T.extra);
  $("trNew").value = "";
  drawAll();
  toast(n + " added: click a cell to record a certificate");
}

function drawAll(){
  drawTypeSelect();
  drawTiles();
  drawBody();
}
function drawTypeSelect(){
  var s = $("trType"); if(!s) return;
  if(T.typeId && !T.d.types.some(function(t){ return t.id === T.typeId; })) T.typeId = "";
  var h = '<option value="">All certificates</option>';
  T.d.types.forEach(function(t){ h += '<option value="'+escA(t.id)+'"'+(T.typeId===t.id?" selected":"")+'>'+esc(t.name)+'</option>'; });
  s.innerHTML = h;
}
function drawTiles(){
  var c = counts(T.d), el = $("trTiles"); if(!el) return;
  var h = '<div class="tiles">';
  ["valid","soon","expired","missing"].forEach(function(s){
    var sub = s==="valid" ? "in date, or no expiry" : (s==="soon" ? "within 30 days" : (s==="expired" ? "past the expiry date" : "required, none on file"));
    h += '<button class="tile'+(T.sel===s?" sel":"")+'" data-s="'+s+'" style="border-top-color:'+COL[s]+'"><div class="n">'+c[s]+'</div><div class="l">'+SEL_LBL[s]+'</div><div class="s">'+sub+'</div></button>';
  });
  h += '</div>';
  el.innerHTML = h;
  each(el, "button.tile", function(b){ b.onclick = function(){ var s = b.getAttribute("data-s"); T.sel = (T.sel === s ? "" : s); drawTiles(); drawBody(); }; });
}
function visible(){
  var d = T.d, q = T.q.toLowerCase().trim();
  var types = d.types.filter(function(t){ return !T.typeId || t.id === T.typeId; });
  var people = d.people.filter(function(p){
    if(q && p.name.toLowerCase().indexOf(q) < 0) return false;
    if(T.sel){
      var any = types.some(function(t){ return cat(cellOf(d, p.key, t).s) === T.sel; });
      if(!any) return false;
    }
    return true;
  });
  return { types:types, people:people };
}
function drawBody(){
  var body = $("trBody"); if(!body || !T.d) return;
  var d = T.d;
  if(!d.types.length){
    body.innerHTML = '<div class="card"><b>No certificate types yet.</b><br><span class="muted">Use "Manage certificate types" to add the certificates your team needs, such as food hygiene or fire marshal.</span></div>';
    return;
  }
  if(!d.people.length){
    body.innerHTML = '<div class="card"><b>Nobody is on the list yet.</b><br><span class="muted">Type a name in "Add a person" above, then click a cell in their row to record a certificate. People stay on this list once they have a certificate recorded.</span></div>';
    return;
  }
  var v = visible();
  var h = '<div class="tablewrap"><table class="zmat"><thead><tr><th class="nm">Person</th>';
  v.types.forEach(function(t){
    h += '<th>'+esc(t.name)+'<div class="muted" style="font-weight:400">'+(t.required?"Required":"Optional")+' &middot; '+(t.valid_months ? t.valid_months+" months" : "no expiry")+'</div></th>';
  });
  h += '</tr></thead><tbody>';
  if(!v.people.length){
    h += '<tr><td colspan="'+(v.types.length+1)+'" class="muted">No one matches the filters.</td></tr>';
  }
  v.people.forEach(function(p){
    var pi = d.people.indexOf(p);
    h += '<tr><td class="nm">'+esc(p.name)+'</td>';
    v.types.forEach(function(t){
      var ti = d.types.indexOf(t), c = cellOf(d, p.key, t), hit = T.sel && cat(c.s) === T.sel;
      h += '<td class="cell'+(hit?" hit":"")+'" data-pi="'+pi+'" data-ti="'+ti+'"'+(T.sel && !hit ? ' style="opacity:.35"' : '')+'>'+pillFor(c)+'</td>';
    });
    h += '</tr>';
  });
  h += '</tbody></table></div>';
  if(T.sel) h += '<p class="muted" style="margin:8px 0 0">Showing people with a "'+SEL_LBL[T.sel].toLowerCase()+'" certificate. <button class="linkbtn" id="trClearSel">Show everyone</button></p>';
  body.innerHTML = h;
  each(body, "td.cell", function(td){ td.onclick = function(){ openCell(d.people[+td.getAttribute("data-pi")], d.types[+td.getAttribute("data-ti")].id); }; });
  var cl = $("trClearSel"); if(cl) cl.onclick = function(){ T.sel = ""; drawTiles(); drawBody(); };
}

function doCsv(){
  if(!T.d){ return; }
  var v = visible(), d = T.d;
  var rows = [ ["Person"].concat(v.types.map(function(t){ return t.name; })) ];
  v.people.forEach(function(p){ rows.push([p.name].concat(v.types.map(function(t){ return textFor(cellOf(d, p.key, t)); }))); });
  csvDownload("training-certificates-" + today() + ".csv", rows);
}

/* ---------------- one person + one certificate type ---------------- */
function openCell(person, typeId){
  var m = showModal('<div></div>', true);
  drawCell(m, person.key, typeId);
}
function drawCell(m, key, typeId){
  var d = T.d, person = d.byKey[key], type = d.types.filter(function(t){ return t.id === typeId; })[0];
  var box = m.firstChild.firstChild;
  if(!person || !type){ m.remove(); return; }
  var list = d.idx[key + "|" + typeId] || [];
  var h = '<div class="zhead"><div><h2 style="font-size:20px">'+esc(person.name)+'</h2><div class="muted" style="font-size:13px;margin-top:2px">'+esc(type.name)+' &middot; '+(type.required?"required":"optional")+' &middot; '+(type.valid_months ? "valid for "+type.valid_months+" months" : "never expires")+'</div></div><button data-x="close">Close</button></div>';
  h += '<h3 style="font-size:14px;margin:6px 0 8px">History</h3>';
  if(!list.length){
    h += '<div class="card muted" style="margin-bottom:12px">Nothing recorded yet for '+esc(person.name)+'. Add it below.</div>';
  } else {
    h += '<div class="tablewrap"><table><thead><tr><th>Completed</th><th>Expires</th><th>Provider</th><th>Notes</th><th>File</th><th></th></tr></thead><tbody>';
    list.forEach(function(r, i){
      var st = r.expires_on ? expiryState(r.expires_on, 30) : "none";
      var pill = i > 0 ? '<span class="pill none">Replaced</span>' : (st==="expired" ? '<span class="pill expired">Expired</span>' : (st==="soon" ? '<span class="pill expiring">Expires soon</span>' : (st==="valid" ? '<span class="pill valid">Valid</span>' : '<span class="pill valid">No expiry</span>')));
      h += '<tr><td>'+esc(fmtDate(r.completed_on))+'</td><td>'+(r.expires_on ? esc(fmtDate(r.expires_on)) : '&mdash;')+'<div style="margin-top:3px">'+pill+'</div></td><td>'+esc(r.provider||"")+'</td><td>'+esc(r.notes||"")+'</td>' +
        '<td>'+(r.file_url ? '<a href="'+escA(r.file_url)+'" target="_blank" rel="noopener">'+esc(r.file_name||"View")+'</a>' : '&mdash;')+'</td>' +
        '<td><button class="del" data-del="'+escA(r.id)+'">Delete</button></td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '<div class="card" style="margin-top:14px"><h3 style="font-size:14px;margin-bottom:8px">'+(list.length ? "Renew or add another" : "Add a certificate")+'</h3><div class="zf">' +
    '<label>Completed on<input type="date" data-f="completed" value="'+today()+'"></label>' +
    '<label>Expires on'+(type.valid_months ? '' : ' (never expires)')+'<input type="date" data-f="expires"></label>' +
    '<label>Provider<input data-f="provider" placeholder="Training provider"></label>' +
    '<label>Certificate file (optional)<input type="file" data-f="file"></label>' +
    '<label class="full">Notes<input data-f="notes"></label></div>' +
    '<p class="muted" style="margin:0 0 8px">'+(type.valid_months ? 'The expiry date fills in as '+type.valid_months+' months after the completed date. Change it if the certificate says something different.' : 'This certificate does not expire, so leave the expiry blank.')+'</p>' +
    '<div class="zbtns"><button class="primary" data-x="save">Save</button></div></div>';
  box.innerHTML = h;
  var comp = qs(box, '[data-f="completed"]'), exp = qs(box, '[data-f="expires"]'), dirty = false;
  function auto(){ if(dirty || !type.valid_months || !comp.value){ return; } exp.value = addMonths(comp.value, type.valid_months); }
  exp.oninput = function(){ dirty = true; };
  comp.onchange = auto; comp.oninput = auto; auto();
  qs(box, '[data-x="close"]').onclick = function(){ m.remove(); };
  each(box, "button[data-del]", function(b){ b.onclick = function(){
    if(!confirm("Delete this record for " + person.name + "? This cannot be undone.")) return;
    sb("cert_records?id=eq." + b.getAttribute("data-del"), { method:"DELETE" }).then(function(){ toast("Deleted"); return reload(); }).then(function(){ drawAll(); drawCell(m, key, typeId); }).catch(function(e){ toast("Failed: " + e.message); });
  }; });
  var save = qs(box, '[data-x="save"]');
  save.onclick = function(){
    if(!comp.value){ toast("Enter the date it was completed"); return; }
    var fi = qs(box, '[data-f="file"]'), file = fi.files && fi.files[0];
    var row = { person_name:person.name, type_id:typeId, completed_on:comp.value, expires_on:exp.value || null,
      provider:fv(box, "provider").trim() || null, notes:fv(box, "notes").trim() || null, file_url:null, file_name:null };
    save.disabled = true; save.textContent = "Saving…";
    var step = file ? sbUpload("compliance", uid() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, file.type || "application/octet-stream").then(function(url){ row.file_url = url; row.file_name = file.name; }) : Promise.resolve();
    step.then(function(){ return sb("cert_records", { method:"POST", prefer:"return=minimal", body:[row] }); })
      .then(function(){ toast("Saved"); return reload(); })
      .then(function(){ drawAll(); drawCell(m, key, typeId); })
      .catch(function(e){ toast("Failed: " + e.message); save.disabled = false; save.textContent = "Save"; });
  };
}

/* ---------------- certificate types ---------------- */
function openTypes(){
  var m = showModal('<div></div>', true);
  drawTypes(m);
}
function drawTypes(m){
  var box = m.firstChild.firstChild, d = T.d;
  var h = '<div class="zhead"><div><h2 style="font-size:20px">Certificate types</h2><div class="muted" style="font-size:13px;margin-top:2px">These are the columns of the grid. Leave "valid for" blank if the certificate never expires.</div></div><button data-x="close">Close</button></div>';
  if(!d.types.length) h += '<div class="card muted">No certificate types yet. Add the first one below.</div>';
  d.types.forEach(function(t){
    var n = (d.recs.filter(function(r){ return r.type_id === t.id; })).length;
    h += '<div class="tplcard" data-id="'+escA(t.id)+'"><div class="zf">' +
      '<label>Name<input data-f="name" value="'+escA(t.name)+'"></label>' +
      '<label style="-webkit-flex:0 1 130px;flex:0 1 130px">Valid for (months)<input type="number" min="1" max="240" data-f="months" value="'+(t.valid_months||"")+'"></label>' +
      '<label style="-webkit-flex:0 1 90px;flex:0 1 90px">Order<input type="number" data-f="order" value="'+(t.sort_order||0)+'"></label>' +
      '<label style="-webkit-flex:0 1 130px;flex:0 1 130px;padding-top:18px"><input type="checkbox" data-f="req"'+(t.required?" checked":"")+' style="width:18px;height:18px;margin-right:6px;vertical-align:middle"> Required</label></div>' +
      '<div class="zbtns"><button data-save>Save</button><button class="del" data-del>Delete</button><span class="muted">'+n+' record'+(n===1?"":"s")+'</span></div></div>';
  });
  h += '<div class="card"><h3 style="font-size:14px;margin-bottom:8px">Add a certificate type</h3><div class="zf" id="ctNew">' +
    '<label>Name<input data-f="name" placeholder="e.g. Personal licence"></label>' +
    '<label style="-webkit-flex:0 1 130px;flex:0 1 130px">Valid for (months)<input type="number" min="1" max="240" data-f="months"></label>' +
    '<label style="-webkit-flex:0 1 130px;flex:0 1 130px;padding-top:18px"><input type="checkbox" data-f="req" style="width:18px;height:18px;margin-right:6px;vertical-align:middle"> Required</label></div>' +
    '<div class="zbtns"><button class="primary" data-add>Add</button></div></div>';
  box.innerHTML = h;
  qs(box, '[data-x="close"]').onclick = function(){ m.remove(); };
  function after(msg){ toast(msg); return reload().then(function(){ drawAll(); drawTypes(m); }); }
  each(box, ".tplcard", function(c){
    var id = c.getAttribute("data-id");
    qs(c, "[data-save]").onclick = function(){
      var name = fv(c, "name").trim(); if(!name){ toast("A certificate needs a name"); return; }
      var mo = fv(c, "months").trim();
      sb("cert_types?id=eq." + id, { method:"PATCH", prefer:"return=minimal", body:{ name:name, valid_months: mo === "" ? null : parseInt(mo, 10), required: qs(c, '[data-f="req"]').checked, sort_order: parseInt(fv(c, "order"), 10) || 0 } })
        .then(function(){ return after("Saved"); }).catch(function(e){ toast("Failed: " + e.message); });
    };
    qs(c, "[data-del]").onclick = function(){
      var t = d.types.filter(function(x){ return x.id === id; })[0];
      if(!confirm('Delete "' + (t ? t.name : "this type") + '"? Every certificate recorded against it is deleted too. This cannot be undone.')) return;
      sb("cert_types?id=eq." + id, { method:"DELETE" }).then(function(){ return after("Deleted"); }).catch(function(e){ toast("Failed: " + e.message); });
    };
  });
  qs(box, "[data-add]").onclick = function(){
    var n = qs(box, "#ctNew"), name = fv(n, "name").trim(); if(!name){ toast("A certificate needs a name"); return; }
    var mo = fv(n, "months").trim(), max = 0; d.types.forEach(function(t){ if((t.sort_order||0) > max) max = t.sort_order||0; });
    sb("cert_types", { method:"POST", prefer:"return=minimal", body:[{ name:name, valid_months: mo === "" ? null : parseInt(mo, 10), required: qs(n, '[data-f="req"]').checked, sort_order:max + 1 }] })
      .then(function(){ return after("Added"); }).catch(function(e){ toast("Failed: " + e.message); });
  };
}

MODULES.training = {
  render: render,
  refresh: refresh,
  badge: function(cb){
    loadData().then(function(r){
      var c = counts(build(r[0], r[1], []));
      cb(c.expired + c.soon + c.missing, true);
    }).catch(function(){});
  }
};
})();
