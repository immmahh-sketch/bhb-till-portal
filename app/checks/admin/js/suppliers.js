/* Checks Admin: Suppliers & contractors (tables suppliers, supplier_certs).
   Plain ES5: no arrow functions, let/const, template literals or fetch. */
(function(){
"use strict";

var S = { sups:[], certs:[], kind:"", inactive:false, q:"", sel:"", loaded:false, drawn:false };
var CERT_TYPES = ["Public liability insurance","Employers' liability insurance","Food safety / hygiene certificate","Allergen declaration","Gas Safe registration","NICEIC / electrical","Fire equipment servicing","Waste carrier licence","Pest control contract","Risk assessment and method statement"];
var STAT = {
  full:   { lbl:"Fully compliant",     cls:"valid",    col:"#2f6d3d", sub:"every certificate in date" },
  partial:{ lbl:"Partially compliant", cls:"expiring", col:"#c9822e", sub:"a certificate expires within 30 days" },
  non:    { lbl:"Non-compliant",       cls:"expired",  col:"#b4452f", sub:"expired, or no certificates" }
};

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
function ci(s){ return String(s||"").replace(/\s+/g," ").trim().toLowerCase(); }

function loadData(){
  return Promise.all([ sbAll("suppliers?select=*&order=name"), sbAll("supplier_certs?select=*&order=expires_on.asc.nullslast") ]);
}
function reload(){
  return loadData().then(function(r){ S.sups = r[0]; S.certs = r[1]; S.loaded = true; });
}

/* The certificate that counts for each type is the one that runs longest (no expiry = longest), so
   renewing a certificate replaces the old one without the old one still showing as expired. */
function farKey(c){ return (c.expires_on || "9999-12-31") + "|" + String(c.created_at||""); }
function analyse(certs){
  var cur = {};
  certs.forEach(function(c){
    var k = ci(c.cert_type);
    if(!cur[k] || farKey(c) > farKey(cur[k])) cur[k] = c;
  });
  var list = [], i;
  for(i in cur) if(cur.hasOwnProperty(i)) list.push(cur[i]);
  var a = { current:list, expired:0, soon:0, valid:0, nextExpiry:null, lastExpired:null, total:certs.length, currentIds:{} };
  list.forEach(function(c){
    a.currentIds[c.id] = 1;
    var st = c.expires_on ? expiryState(c.expires_on, 30) : "valid";
    if(st === "expired"){ a.expired++; if(!a.lastExpired || c.expires_on > a.lastExpired) a.lastExpired = c.expires_on; }
    else {
      if(st === "soon") a.soon++; else a.valid++;
      if(c.expires_on && (!a.nextExpiry || c.expires_on < a.nextExpiry)) a.nextExpiry = c.expires_on;
    }
  });
  a.status = !list.length ? "non" : (a.expired ? "non" : (a.soon ? "partial" : "full"));
  return a;
}
function certsOf(id){ return S.certs.filter(function(c){ return c.supplier_id === id; }); }
function allInfo(){
  var by = {};
  S.certs.forEach(function(c){ (by[c.supplier_id] = by[c.supplier_id] || []).push(c); });
  return S.sups.map(function(s){ var a = analyse(by[s.id] || []); a.s = s; return a; });
}
function statusPill(a){
  if(!a.total) return '<span class="pill none">No certificates</span>';
  var st = STAT[a.status];
  return '<span class="pill ' + st.cls + '">' + st.lbl + '</span>';
}

/* ---------------- page ---------------- */
function render(box){
  injectStyle();
  S.drawn = true;
  box.innerHTML =
    '<h2 class="pagetitle">Suppliers &amp; contractors</h2>' +
    '<p class="muted" style="margin:0 0 12px">Who supplies or works for us, and whether their insurance and certificates are in date. Click a tile to see only those, or click a row to open it.</p>' +
    '<div id="spTiles"></div>' +
    '<div class="card"><div class="filters">' +
      '<label>Show<span class="seg" style="display:-webkit-flex;display:flex;margin-top:4px" id="spKind"></span></label>' +
      '<label>Search<input id="spQ" placeholder="Name, contact or email" value="'+escA(S.q)+'"></label>' +
      '<label style="text-transform:none;letter-spacing:0;font-weight:600"><input type="checkbox" id="spInact" style="min-width:0;width:18px;height:18px;display:inline-block;margin:0 6px 0 0;vertical-align:middle"'+(S.inactive?" checked":"")+'>Show inactive</label>' +
      '<label><button class="primary" id="spAdd" style="margin-top:4px">Add a supplier or contractor</button></label>' +
      '<label><button id="spCsv" style="margin-top:4px">Download CSV</button></label>' +
    '</div></div>' +
    '<div id="spBody"><div class="card muted">Loading…</div></div>';
  $("spQ").oninput = function(){ S.q = this.value; drawBody(); };
  $("spInact").onchange = function(){ S.inactive = this.checked; drawTiles(); drawBody(); };
  $("spAdd").onclick = function(){ openSupplier(null); };
  $("spCsv").onclick = doCsv;
  drawKind();
  reload().then(drawAll).catch(function(e){
    var b = $("spBody"); if(b) b.innerHTML = '<div class="card"><b>The suppliers could not be loaded.</b><br><span class="muted">'+escA(e.message)+'</span></div>';
  });
}
function refresh(){
  if(!S.drawn || !$("spBody")) return;
  reload().then(drawAll).catch(function(){});
}
function drawKind(){
  var el = $("spKind"); if(!el) return;
  var o = [["","All"],["supplier","Suppliers"],["contractor","Contractors"]];
  el.innerHTML = o.map(function(x){ return '<button data-k="'+x[0]+'" class="'+(S.kind===x[0]?"on":"")+'">'+x[1]+'</button>'; }).join("");
  each(el, "button", function(b){ b.onclick = function(){ S.kind = b.getAttribute("data-k"); drawKind(); drawBody(); }; });
}
function drawAll(){ drawTiles(); drawBody(); }
function drawTiles(){
  var el = $("spTiles"); if(!el) return;
  var info = allInfo().filter(function(a){ return a.s.active !== false; });
  var c = { full:0, partial:0, non:0 };
  info.forEach(function(a){ c[a.status]++; });
  var pct = info.length ? Math.round(c.full * 100 / info.length) : null;
  var h = '<div class="tiles">';
  ["full","partial","non"].forEach(function(k){
    h += '<button class="tile'+(S.sel===k?" sel":"")+'" data-s="'+k+'" style="border-top-color:'+STAT[k].col+'"><div class="n">'+c[k]+'</div><div class="l">'+STAT[k].lbl+'</div><div class="s">'+STAT[k].sub+'</div></button>';
  });
  h += '<div class="tile static" style="border-top-color:#5c6b52"><div class="n">'+(pct===null?"&ndash;":pct+"%")+'</div><div class="l">Compliance</div><div class="s">'+(info.length ? c.full+" of "+info.length+" active fully compliant" : "no active suppliers yet")+'</div></div></div>';
  el.innerHTML = h;
  each(el, "button.tile", function(b){ b.onclick = function(){ var k = b.getAttribute("data-s"); S.sel = (S.sel === k ? "" : k); drawTiles(); drawBody(); }; });
}
function visible(){
  var q = ci(S.q);
  return allInfo().filter(function(a){
    var s = a.s;
    if(!S.inactive && s.active === false) return false;
    if(S.kind && s.kind !== S.kind) return false;
    if(S.sel && a.status !== S.sel) return false;
    if(q && (ci(s.name) + " " + ci(s.contact) + " " + ci(s.email) + " " + ci(s.phone)).indexOf(q) < 0) return false;
    return true;
  });
}
function drawBody(){
  var body = $("spBody"); if(!body) return;
  if(!S.sups.length){
    body.innerHTML = '<div class="card"><b>No suppliers or contractors yet.</b><br><span class="muted">Use "Add a supplier or contractor" to record the first one, then add their insurance and certificates so you can see when they run out.</span></div>';
    return;
  }
  var rows = visible();
  var h = '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Contact</th><th>Status</th><th>Certificates</th><th></th></tr></thead><tbody>';
  if(!rows.length) h += '<tr><td colspan="5" class="muted">Nothing matches the filters.</td></tr>';
  rows.forEach(function(a, i){
    var s = a.s, nx = "";
    if(a.total){
      nx = a.total + ' certificate' + (a.total===1?"":"s");
      if(a.nextExpiry) nx += '<div class="muted">next expiry ' + esc(fmtDate(a.nextExpiry)) + '</div>';
      if(a.expired) nx += '<div class="muted" style="color:#96402f;font-weight:700">' + a.expired + ' expired' + (a.lastExpired ? ' (' + esc(fmtDate(a.lastExpired)) + ')' : '') + '</div>';
    } else nx = '<span class="muted">none</span>';
    h += '<tr class="clk" data-i="'+i+'"'+(s.active===false?' style="opacity:.6"':'')+'><td><b>'+esc(s.name)+'</b><div class="muted">'+(s.kind==="contractor"?"Contractor":"Supplier")+(s.active===false?" &middot; inactive":"")+'</div></td>' +
      '<td>'+esc(s.contact||"")+(s.phone?'<div class="muted">'+esc(s.phone)+'</div>':'')+(s.email?'<div class="muted">'+esc(s.email)+'</div>':'')+'</td>' +
      '<td>'+statusPill(a)+'</td><td>'+nx+'</td>' +
      '<td><button class="del" data-del="'+i+'">Delete</button></td></tr>';
  });
  h += '</tbody></table></div>';
  body.innerHTML = h;
  each(body, "tr.clk", function(tr){ tr.onclick = function(){ openSupplier(rows[+tr.getAttribute("data-i")].s.id); }; });
  each(body, "button[data-del]", function(b){ b.onclick = function(e){
    e.stopPropagation();
    var s = rows[+b.getAttribute("data-del")].s;
    if(!confirm('Delete "' + s.name + '" and all of its certificates? This cannot be undone.')) return;
    sb("suppliers?id=eq." + s.id, { method:"DELETE" }).then(function(){ toast("Deleted"); return reload(); }).then(drawAll).catch(function(er){ toast("Failed: " + er.message); });
  }; });
}

function doCsv(){
  var rows = [["Name","Type","Active","Contact","Phone","Email","Status","Certificates","Next expiry","Certificate details","Notes"]];
  visible().forEach(function(a){
    var s = a.s;
    var det = certsOf(s.id).map(function(c){ return c.cert_type + (c.expires_on ? " (expires " + fmtDate(c.expires_on) + ")" : " (no expiry)") + (a.currentIds[c.id] ? "" : " [replaced]"); }).join("; ");
    rows.push([s.name, s.kind==="contractor"?"Contractor":"Supplier", s.active===false?"No":"Yes", s.contact||"", s.phone||"", s.email||"",
      a.total ? STAT[a.status].lbl : "No certificates", a.total, a.nextExpiry ? fmtDate(a.nextExpiry) : "", det, s.notes||""]);
  });
  csvDownload("suppliers-contractors-" + today() + ".csv", rows);
}

/* ---------------- one supplier ---------------- */
function openSupplier(id){
  var m = showModal('<div></div>', true);
  drawSupplier(m, id, "");
}
function drawSupplier(m, id, prefillType){
  var box = m.firstChild.firstChild;
  var s = id ? S.sups.filter(function(x){ return x.id === id; })[0] : null;
  if(id && !s){ m.remove(); return; }
  s = s || { name:"", kind:"supplier", contact:"", phone:"", email:"", notes:"", active:true };
  var h = '<div class="zhead"><div><h2 style="font-size:20px">'+(id ? esc(s.name) : "Add a supplier or contractor")+'</h2></div><button data-x="close">Close</button></div>';
  h += '<div class="card"><div class="zf">' +
    '<label>Name<input data-f="name" value="'+escA(s.name)+'"></label>' +
    '<label>Type<select data-f="kind"><option value="supplier"'+(s.kind!=="contractor"?" selected":"")+'>Supplier</option><option value="contractor"'+(s.kind==="contractor"?" selected":"")+'>Contractor</option></select></label>' +
    '<label>Contact name<input data-f="contact" value="'+escA(s.contact||"")+'"></label>' +
    '<label>Phone<input data-f="phone" value="'+escA(s.phone||"")+'"></label>' +
    '<label>Email<input data-f="email" value="'+escA(s.email||"")+'"></label>' +
    '<label class="full">Notes<textarea data-f="notes">'+esc(s.notes||"")+'</textarea></label>' +
    '<label class="full" style="font-weight:600"><input type="checkbox" data-f="active"'+(s.active!==false?" checked":"")+' style="width:18px;height:18px;margin-right:6px;vertical-align:middle">Active (untick when we no longer use them)</label></div>' +
    '<div class="zbtns"><button class="primary" data-x="save">'+(id ? "Save details" : "Add")+'</button>' + (id ? '<button class="del" data-x="del">Delete</button>' : '') + '</div></div>';
  if(id){
    var certs = certsOf(id).slice().sort(function(a, b){ return farKey(a) < farKey(b) ? 1 : -1; });
    var a = analyse(certs);
    h += '<h3 style="font-size:15px;margin:14px 0 8px">Certificates and insurance '+statusPill(a)+'</h3>';
    if(!certs.length) h += '<div class="card muted" style="margin-bottom:12px">No certificates yet. Add them below: until there is at least one, this supplier counts as non-compliant.</div>';
    else {
      h += '<div class="tablewrap"><table><thead><tr><th>Certificate</th><th>Issued</th><th>Expires</th><th>File</th><th></th></tr></thead><tbody>';
      certs.forEach(function(c){
        var cur = !!a.currentIds[c.id], st = c.expires_on ? expiryState(c.expires_on, 30) : "none";
        var pill = !cur ? '<span class="pill none">Replaced</span>' : (st==="expired" ? '<span class="pill expired">Expired</span>' : (st==="soon" ? '<span class="pill expiring">Expires soon</span>' : (st==="valid" ? '<span class="pill valid">Valid</span>' : '<span class="pill valid">No expiry</span>')));
        h += '<tr><td>'+esc(c.cert_type)+(c.notes?'<div class="muted">'+esc(c.notes)+'</div>':'')+'</td><td>'+(c.issued_on?esc(fmtDate(c.issued_on)):'&mdash;')+'</td>' +
          '<td>'+(c.expires_on?esc(fmtDate(c.expires_on)):'&mdash;')+'<div style="margin-top:3px">'+pill+'</div></td>' +
          '<td>'+(c.file_url?'<a href="'+escA(c.file_url)+'" target="_blank" rel="noopener">'+esc(c.file_name||"View")+'</a>':'&mdash;')+'</td>' +
          '<td>'+(cur?'<button data-renew="'+escA(c.cert_type)+'">Renew</button> ':'')+'<button class="del" data-cdel="'+escA(c.id)+'">Delete</button></td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '<div class="card" style="margin-top:14px" id="spCertForm"><h3 style="font-size:14px;margin-bottom:8px">Add or renew a certificate</h3><div class="zf">' +
      '<label>Certificate<input data-f="ctype" list="spCertList" placeholder="Choose or type" value="'+escA(prefillType)+'"><datalist id="spCertList">'+CERT_TYPES.map(function(t){ return '<option value="'+escA(t)+'">'; }).join("")+'</datalist></label>' +
      '<label>Issued on<input type="date" data-f="issued"></label>' +
      '<label>Expires on<input type="date" data-f="expires"></label>' +
      '<label>File (optional)<input type="file" data-f="file"></label>' +
      '<label class="full">Notes<input data-f="cnotes"></label></div>' +
      '<p class="muted" style="margin:0 0 8px">Renewing means adding the new certificate with the same name. The newest one counts and the old one shows as replaced.</p>' +
      '<div class="zbtns"><button class="primary" data-x="addcert">Add certificate</button></div></div>';
  } else {
    h += '<p class="muted">Add the supplier first, then you can attach their certificates.</p>';
  }
  box.innerHTML = h;
  qs(box, '[data-x="close"]').onclick = function(){ m.remove(); };

  var saveBtn = qs(box, '[data-x="save"]');
  saveBtn.onclick = function(){
    var name = fv(box, "name").trim();
    if(!name){ toast("Enter a name"); return; }
    var body = { name:name, kind:fv(box, "kind"), contact:fv(box, "contact").trim()||null, phone:fv(box, "phone").trim()||null, email:fv(box, "email").trim()||null,
      notes:fv(box, "notes").trim()||null, active:qs(box, '[data-f="active"]').checked };
    saveBtn.disabled = true;
    var p = id ? sb("suppliers?id=eq." + id, { method:"PATCH", prefer:"return=minimal", body:body }).then(function(){ return id; })
               : sb("suppliers", { method:"POST", prefer:"return=representation", body:[body] }).then(function(r){ return r[0].id; });
    p.then(function(nid){ toast(id ? "Saved" : "Added"); return reload().then(function(){ drawAll(); drawSupplier(m, nid, ""); }); })
     .catch(function(e){ toast("Failed: " + e.message); saveBtn.disabled = false; });
  };
  var delBtn = qs(box, '[data-x="del"]');
  if(delBtn) delBtn.onclick = function(){
    if(!confirm('Delete "' + s.name + '" and all of its certificates? This cannot be undone.')) return;
    sb("suppliers?id=eq." + id, { method:"DELETE" }).then(function(){ toast("Deleted"); m.remove(); return reload(); }).then(drawAll).catch(function(e){ toast("Failed: " + e.message); });
  };
  if(!id) return;
  each(box, "button[data-renew]", function(b){ b.onclick = function(){
    var f = qs(box, '[data-f="ctype"]'); f.value = b.getAttribute("data-renew");
    qs(box, "#spCertForm").scrollIntoView(); qs(box, '[data-f="issued"]').value = today(); qs(box, '[data-f="expires"]').focus();
  }; });
  each(box, "button[data-cdel]", function(b){ b.onclick = function(){
    if(!confirm("Delete this certificate? This cannot be undone.")) return;
    sb("supplier_certs?id=eq." + b.getAttribute("data-cdel"), { method:"DELETE" }).then(function(){ toast("Deleted"); return reload(); }).then(function(){ drawAll(); drawSupplier(m, id, ""); }).catch(function(e){ toast("Failed: " + e.message); });
  }; });
  var addBtn = qs(box, '[data-x="addcert"]');
  addBtn.onclick = function(){
    var ct = fv(box, "ctype").trim();
    if(!ct){ toast("Choose or type the certificate name"); return; }
    var iss = fv(box, "issued"), exp = fv(box, "expires");
    if(iss && exp && exp < iss){ toast("The expiry date is before the issue date"); return; }
    var fi = qs(box, '[data-f="file"]'), file = fi.files && fi.files[0];
    var row = { supplier_id:id, cert_type:ct, issued_on:iss||null, expires_on:exp||null, notes:fv(box, "cnotes").trim()||null, file_url:null, file_name:null };
    addBtn.disabled = true; addBtn.textContent = "Saving…";
    var step = file ? sbUpload("compliance", uid() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, file.type || "application/octet-stream").then(function(url){ row.file_url = url; row.file_name = file.name; }) : Promise.resolve();
    step.then(function(){ return sb("supplier_certs", { method:"POST", prefer:"return=minimal", body:[row] }); })
      .then(function(){ toast("Certificate added"); return reload(); })
      .then(function(){ drawAll(); drawSupplier(m, id, ""); })
      .catch(function(e){ toast("Failed: " + e.message); addBtn.disabled = false; addBtn.textContent = "Add certificate"; });
  };
}

MODULES.suppliers = {
  render: render,
  refresh: refresh,
  badge: function(cb){
    loadData().then(function(r){
      var by = {}, n = 0;
      r[1].forEach(function(c){ (by[c.supplier_id] = by[c.supplier_id] || []).push(c); });
      r[0].forEach(function(s){ if(s.active !== false && analyse(by[s.id] || []).status === "non") n++; });
      cb(n, true);
    }).catch(function(){});
  }
};
})();
