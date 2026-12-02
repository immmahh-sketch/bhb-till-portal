/* Checks Admin: Policies and who has read them (tables policies, policy_acks).
   Plugs in as MODULES.policies. ES5 only (old tablets): var, function, XMLHttpRequest through sb().
   An acknowledgement only counts while policy_acks.policy_version equals the policy's current version (compared as text). */
(function(){
"use strict";

var CAT_SUGGEST = ["Health and safety","Food safety","Allergens","Fire","Data protection","HR","Alcohol and licensing","Safeguarding"];
var SM = "padding:4px 9px;font-size:12px;margin:2px 4px 2px 0";
var TILE_COL = { all:"#141414", soon:"#c9822e", overdue:"#b4452f", unread:"#9a7b3c" };

var PL = { view:"policies", state:"", cat:"", q:"", showArch:false, policies:[], acks:[], extra:[], visible:[], box:null, token:0,
           people:[], validIdx:{}, anyIdx:{}, byPolicy:{} };

/* ---------- helpers ---------- */
function safeUrl(u){ return /^https?:\/\//i.test(u||"") ? u : "#"; }
function trim(s){ return String(s==null?"":s).replace(/^\s+|\s+$/g,""); }
function pKey(name){ return trim(name).replace(/\s+/g," ").toLowerCase(); }
function verOf(p){ return (p.version==null) ? "" : String(p.version); }
function byId(id){ for(var i=0;i<PL.policies.length;i++){ if(PL.policies[i].id===id) return PL.policies[i]; } return null; }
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
function uploadFile(f){ return sbUpload("compliance", uid()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_"), f, f.type||"application/octet-stream"); }
function kvRow(k, v){ return '<div class="kv"><span class="muted" style="font-size:13px">'+esc(k)+'</span><span style="text-align:right">'+v+'</span></div>'; }
function reviewState(p){ return expiryState(p.next_review, 30); }   // expired | soon | valid | none
function nextVersion(v){ return /^\d+$/.test(v) ? String(+v + 1) : ""; }

/* people, valid acknowledgements and the latest acknowledgement per person per policy */
function buildIndex(){
  var names = {}, order = [];
  PL.acks.forEach(function(a){ var k = pKey(a.person_name); if(!k) return; if(!names[k]){ names[k] = trim(a.person_name); order.push(k); } });
  PL.extra.forEach(function(n){ var k = pKey(n); if(k && !names[k]){ names[k] = trim(n); order.push(k); } });
  order.sort();
  PL.people = order.map(function(k){ return { key:k, name:names[k] }; });
  var policyVer = {};
  PL.policies.forEach(function(p){ policyVer[p.id] = verOf(p); });
  PL.validIdx = {}; PL.anyIdx = {}; PL.byPolicy = {};
  PL.acks.forEach(function(a){
    var k = pKey(a.person_name), id = a.policy_id + "|" + k;
    (PL.byPolicy[a.policy_id] = PL.byPolicy[a.policy_id] || []).push(a);
    if(!PL.anyIdx[id] || new Date(a.acknowledged_at) > new Date(PL.anyIdx[id].acknowledged_at)) PL.anyIdx[id] = a;
    if(policyVer.hasOwnProperty(a.policy_id) && String(a.policy_version==null?"":a.policy_version)===policyVer[a.policy_id]) PL.validIdx[id] = a;
  });
}
function hasValid(p, key){ return !!PL.validIdx[p.id+"|"+key]; }
function readCount(p){ var n = 0; PL.people.forEach(function(x){ if(hasValid(p, x.key)) n++; }); return n; }
function stillToRead(p){ return PL.people.filter(function(x){ return !hasValid(p, x.key); }); }
function needsReading(p){ return !p.archived && p.must_read && PL.people.length>0 && stillToRead(p).length>0; }

function load(){
  return Promise.all([ sbAll("policies?select=*&order=title.asc"), sbAll("policy_acks?select=*&order=acknowledged_at.desc") ]).then(function(r){
    PL.policies = r[0] || []; PL.acks = r[1] || []; buildIndex();
  });
}
function reloadAndDraw(){ var tk = PL.token; return load().then(function(){ if(tk===PL.token) draw(); }); }

/* ---------- page shell ---------- */
function render(box){
  PL.box = box; PL.token++;
  var tk = PL.token;
  drawShell();
  box.onclick = function(e){
    var el = actEl(e, box); if(!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id"), v = el.getAttribute("data-v");
    if(act==="view"){ if(PL.view!==v){ PL.view = v; drawShell(); draw(); } }
    else if(act==="tile"){ PL.state = (PL.state===v ? "" : v); draw(); }
    else if(act==="open") openPolicy(id);
    else if(act==="mark") markFromMatrix(el.getAttribute("data-p"), el.getAttribute("data-k"));
  };
  load().then(function(){ if(tk===PL.token) draw(); }).catch(function(e){
    if(tk!==PL.token) return;
    var t = $("plTiles") || $("plMatrix");
    if(t) t.innerHTML = '<div class="card"><b>The policies could not be loaded.</b><br><span class="muted">'+esc(e.message)+'</span></div>';
  });
}
function refresh(box){
  if(!PL.box || PL.box!==box || !$("plBody") && !$("plMatrix")) return;
  reloadAndDraw().catch(function(){});
}
function segHtml(){
  return '<div style="margin-bottom:12px"><div class="seg"><button data-act="view" data-v="policies" class="'+(PL.view==="policies"?"on":"")+'">Policies</button><button data-act="view" data-v="matrix" class="'+(PL.view==="matrix"?"on":"")+'">Who has read what</button></div></div>';
}
function drawShell(){
  var box = PL.box;
  var head = '<h2 class="pagetitle">Policies</h2><p class="muted" style="margin:0 0 12px">The venue\'s policies, when each is next due for review, and who has confirmed they have read the current version.</p>' + segHtml();
  if(PL.view==="policies"){
    box.innerHTML = head +
      '<div id="plTiles"><div class="card muted">Loading…</div></div>' +
      '<datalist id="plCatList"></datalist><datalist id="plPeopleList"></datalist>' +
      '<div class="card"><div class="addbar">' +
        '<select id="plCat"><option value="">All categories</option></select>' +
        '<input id="plQ" placeholder="Search title, owner or summary…" style="min-width:200px">' +
        '<label class="muted" style="display:inline-flex;align-items:center"><input type="checkbox" id="plArch" style="width:18px;height:18px;margin-right:6px"> Show archived</label>' +
        '<span class="muted" id="plCount"></span>' +
        '<button class="primary" id="plAdd">Add a policy</button>' +
        '<button id="plCsv">Download CSV</button>' +
      '</div></div>' +
      '<div class="tablewrap"><table><thead><tr><th>Policy</th><th>Category</th><th>Owner</th><th>Version</th><th>Issued</th><th>Next review</th><th>Read by</th><th>File</th></tr></thead><tbody id="plBody"></tbody></table></div>';
    $("plQ").value = PL.q; $("plArch").checked = PL.showArch;
    $("plCat").onchange = function(){ PL.cat = this.value; draw(); };
    $("plQ").oninput = function(){ PL.q = this.value; draw(); };
    $("plArch").onchange = function(){ PL.showArch = this.checked; draw(); };
    $("plAdd").onclick = openAdd;
    $("plCsv").onclick = exportPoliciesCsv;
  } else {
    box.innerHTML = head +
      '<div class="card"><div class="addbar"><input id="plNewPerson" placeholder="Add a person by name" style="min-width:200px"><button id="plAddPerson">Add person</button><button id="plMxCsv">Download CSV</button></div>' +
      '<p class="muted" style="margin:6px 0 0">People appear here once they tick "I have read this" in the staff app. A name added here is only kept until you leave or refresh this page. To keep it, click an empty box in their row to mark a policy as read for them, which saves it.</p></div>' +
      '<div id="plMatrix"><div class="card muted">Loading…</div></div>';
    $("plAddPerson").onclick = addPerson;
    $("plNewPerson").onkeydown = function(e){ if(e.keyCode===13) addPerson(); };
    $("plMxCsv").onclick = exportMatrixCsv;
  }
}

/* ---------- drawing ---------- */
function draw(){
  if(PL.view==="policies") drawPolicies(); else drawMatrix();
}
function drawPolicies(){
  if(!$("plBody")) return;
  var active = PL.policies.filter(function(p){ return !p.archived; });
  var archived = PL.policies.length - active.length;
  var nSoon = 0, nOver = 0, nUnread = 0;
  active.forEach(function(p){ var s = reviewState(p); if(s==="soon") nSoon++; else if(s==="expired") nOver++; if(needsReading(p)) nUnread++; });
  var mPeople = PL.people.length;
  function tile(k, n, label, sub, col){
    return '<button class="tile'+(PL.state===k?" sel":"")+'" data-act="tile" data-v="'+k+'" style="border-top-color:'+col+'"><div class="n">'+n+'</div><div class="l">'+label+'</div>'+(sub?'<div class="s">'+sub+'</div>':'')+'</button>';
  }
  var th = '<div class="tiles">' +
    tile("", active.length, "Policies", "in use", TILE_COL.all) +
    tile("soon", nSoon, "Review due within 30 days", "", TILE_COL.soon) +
    tile("overdue", nOver, "Review overdue", "", TILE_COL.overdue) +
    tile("unread", nUnread, "Must-read policies with people still to read", mPeople ? "out of "+mPeople+" people on the list" : "no people on the list yet", TILE_COL.unread) +
    '</div>' + (archived ? '<p class="muted" style="margin:0 0 8px">'+archived+' archived'+(PL.showArch?'.':'. Tick "Show archived" to see '+(archived===1?"it":"them")+'.')+'</p>' : '');
  $("plTiles").innerHTML = th;

  var cats = [], seenC = {};
  PL.policies.forEach(function(p){ if(p.category && !seenC[p.category.toLowerCase()]){ seenC[p.category.toLowerCase()] = 1; cats.push(p.category); } });
  cats.sort(function(a,b){ return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  setOptions($("plCat"), cats, PL.cat, "All categories");
  var cl = [], seenL = {};
  cats.concat(CAT_SUGGEST).forEach(function(c){ var k = c.toLowerCase(); if(!seenL[k]){ seenL[k] = 1; cl.push(c); } });
  var dl = $("plCatList"), sig = cl.join("|");
  if(dl && dl._sig!==sig){ dl._sig = sig; dl.innerHTML = cl.map(function(c){ return '<option value="'+escA(c)+'"></option>'; }).join(""); }
  var pl = $("plPeopleList"), psig = PL.people.map(function(x){ return x.name; }).join("|");
  if(pl && pl._sig!==psig){ pl._sig = psig; pl.innerHTML = PL.people.map(function(x){ return '<option value="'+escA(x.name)+'"></option>'; }).join(""); }

  var q = (PL.q||"").toLowerCase(), rows = [];
  PL.policies.forEach(function(p){
    if(p.archived && !PL.showArch) return;
    if(PL.cat && p.category!==PL.cat) return;
    var s = reviewState(p);
    if(PL.state==="soon" && s!=="soon") return;
    if(PL.state==="overdue" && s!=="expired") return;
    if(PL.state==="unread" && !needsReading(p)) return;
    if(q && ((p.title||"")+" "+(p.owner_name||"")+" "+(p.summary||"")+" "+(p.category||"")).toLowerCase().indexOf(q) < 0) return;
    rows.push(p);
  });
  PL.visible = rows;
  var h = "";
  rows.forEach(function(p){
    var s = reviewState(p), n = daysUntil(p.next_review), pill;
    if(s==="expired") pill = '<span class="pill overdue">Overdue by '+(-n)+' day'+(n===-1?"":"s")+'</span>';
    else if(s==="soon") pill = '<span class="pill expiring">'+(n===0?"Due today":"Due in "+n+" day"+(n===1?"":"s"))+'</span>';
    else if(s==="valid") pill = '<span class="pill valid">In date</span>';
    else pill = '<span class="pill none">No date</span>';
    var m = PL.people.length, r = readCount(p), readCell;
    if(!m) readCell = '<span class="muted">No one yet</span>';
    else readCell = '<span class="pill '+(r===m?"valid":(p.must_read?"expiring":"none"))+'">'+r+' of '+m+'</span>';
    h += '<tr class="clk"'+(p.archived?' style="opacity:.65"':'')+' data-act="open" data-id="'+escA(p.id)+'">' +
      '<td><b>'+esc(p.title)+'</b>'+(p.archived?' <span class="pill none">Archived</span>':'')+'<div class="muted">'+(p.must_read?'Must read':'Optional')+'</div></td>' +
      '<td>'+esc(p.category||"—")+'</td><td>'+esc(p.owner_name||"—")+'</td><td>'+(verOf(p)?esc(verOf(p)):'—')+'</td>' +
      '<td>'+esc(fmtDate(p.issued_on))+'</td><td>'+esc(fmtDate(p.next_review))+'<div style="margin-top:3px">'+pill+'</div></td>' +
      '<td>'+readCell+'</td>' +
      '<td>'+(p.file_url?'<a data-act="none" href="'+escA(safeUrl(p.file_url))+'" target="_blank">'+esc(p.file_name||"View")+'</a>':'—')+'</td></tr>';
  });
  if(!rows.length){
    var msg = !PL.policies.length ? "No policies recorded yet. Click Add a policy to record the first one, with its owner, version and next review date." : (PL.state||PL.cat||q ? "Nothing matches these filters." : "Every policy is archived. Tick Show archived to see them.");
    h = '<tr><td colspan="8" class="muted">'+msg+'</td></tr>';
  }
  $("plBody").innerHTML = h;
  $("plCount").textContent = rows.length + " polic" + (rows.length===1?"y":"ies");
}

function matrixPolicies(){
  return PL.policies.filter(function(p){ return !p.archived && p.must_read; });
}
function drawMatrix(){
  var box = $("plMatrix"); if(!box) return;
  var pols = matrixPolicies(), people = PL.people;
  if(!pols.length){
    box.innerHTML = '<div class="card muted">There are no must-read policies yet. Add a policy on the Policies page and leave "Staff must read this" ticked, and it will appear here as a column.</div>';
    return;
  }
  if(!people.length){
    box.innerHTML = '<div class="card muted">No one has confirmed reading a policy yet. Add a name above to start the list, or wait for staff to tick "I have read this" in the staff app.</div>';
    return;
  }
  var h = '<p class="muted" style="margin:0 0 8px">'+people.length+' '+(people.length===1?"person":"people")+' by '+pols.length+' must-read polic'+(pols.length===1?"y":"ies")+'. A tick means they have read the current version. <b style="color:#8a6d1e">Old</b> means they read an earlier version. Click an empty or old box to mark it as read for them.</p>';
  h += '<div class="tablewrap"><table><thead><tr><th>Person</th>';
  pols.forEach(function(p){ h += '<th style="min-width:110px">'+esc(p.title)+'<div class="muted" style="font-weight:400">'+(verOf(p)?"v"+esc(verOf(p)):"no version")+' · '+readCount(p)+' of '+people.length+'</div></th>'; });
  h += '<th>Read</th></tr></thead><tbody>';
  people.forEach(function(x){
    var n = 0, cells = "";
    pols.forEach(function(p){
      var id = p.id+"|"+x.key;
      if(PL.validIdx[id]){ n++; cells += '<td style="text-align:center"><b style="color:#2f6d3d;font-size:16px" title="Read the current version">&#10003;</b></td>'; }
      else if(PL.anyIdx[id]){ var ov = PL.anyIdx[id].policy_version; cells += '<td style="text-align:center;cursor:pointer" data-act="mark" data-p="'+escA(p.id)+'" data-k="'+escA(x.key)+'" title="Read an earlier version. Click to mark the current version as read."><span class="pill expiring">Old'+(ov?" v"+esc(ov):"")+'</span></td>'; }
      else cells += '<td style="text-align:center;cursor:pointer;color:rgba(0,0,0,.3)" data-act="mark" data-p="'+escA(p.id)+'" data-k="'+escA(x.key)+'" title="Not read. Click to mark as read.">&mdash;</td>';
    });
    h += '<tr><td><b>'+esc(x.name)+'</b></td>'+cells+'<td>'+n+' of '+pols.length+'</td></tr>';
  });
  h += '</tbody></table></div>';
  box.innerHTML = h;
}

/* ---------- people (matrix) ---------- */
function addPerson(){
  var inp = $("plNewPerson"), name = trim(inp.value);
  if(!name){ toast("Type a name first"); return; }
  var k = pKey(name);
  for(var i=0;i<PL.people.length;i++){ if(PL.people[i].key===k){ toast(PL.people[i].name+" is already on the list"); inp.value = ""; return; } }
  PL.extra.push(name); buildIndex(); inp.value = ""; draw(); toast(name+" added to this list");
}
function personName(key){ for(var i=0;i<PL.people.length;i++){ if(PL.people[i].key===key) return PL.people[i].name; } return key; }
function insertAck(p, name){
  var ver = verOf(p);
  return sb("policy_acks", { method:"POST", prefer:"return=minimal", body:[{ policy_id:p.id, person_name:name, policy_version:ver||null }] });
}
function markFromMatrix(pid, key){
  var p = byId(pid); if(!p) return;
  var name = personName(key);
  if(!confirm('Mark "'+p.title+'"'+(verOf(p)?' (version '+verOf(p)+')':'')+' as read by '+name+'?')) return;
  insertAck(p, name).then(function(){ toast("Marked as read for "+name); return reloadAndDraw(); }).catch(function(e){ toast("Failed: "+e.message); });
}

/* ---------- add a policy ---------- */
function openAdd(){
  var h = '<h2>Add a policy</h2><div class="card" style="margin-top:10px"><div class="filters" style="display:block">' +
    '<label>Title<input id="paTitle" style="width:100%" placeholder="e.g. Allergen policy"></label>' +
    '<label>Category<input id="paCat" list="plCatList" style="width:100%"></label>' +
    '<label>Owner (who keeps it up to date)<input id="paOwner" value="'+escA(adminName())+'" style="width:100%"></label>' +
    '<label>Version<input id="paVer" value="1" style="width:100px"></label>' +
    '<label>Issued<input id="paIssued" type="date" value="'+ymd(new Date())+'"></label>' +
    '<label>Next review<input id="paReview" type="date"></label>' +
    '<label>Summary<textarea id="paSum" rows="3" style="width:100%"></textarea></label>' +
    '<label>File<input id="paFile" type="file" style="width:100%"></label>' +
    '<label style="display:flex;align-items:center;text-transform:none;letter-spacing:0;font-size:13px"><input type="checkbox" id="paMust" checked style="width:20px;height:20px;margin-right:8px"> Staff must read this</label>' +
    '</div><div class="addbar"><button class="primary" id="paSave">Add policy</button><button id="paCancel">Cancel</button></div></div>';
  var m = showModal(h);
  $("paCancel").onclick = function(){ m.remove(); };
  $("paSave").onclick = function(){
    var title = trim($("paTitle").value);
    if(!title){ toast("Enter a title"); return; }
    var row = { title:title, category:trim($("paCat").value)||null, owner_name:trim($("paOwner").value)||null, version:trim($("paVer").value)||null,
      issued_on:$("paIssued").value||null, next_review:$("paReview").value||null, summary:trim($("paSum").value)||null, must_read:$("paMust").checked, archived:false };
    var f = $("paFile").files && $("paFile").files[0];
    var btn = $("paSave"); btn.disabled = true; btn.textContent = f ? "Uploading…" : "Saving…";
    (f ? uploadFile(f).then(function(url){ row.file_url = url; row.file_name = f.name; }) : Promise.resolve()).then(function(){
      return sb("policies", { method:"POST", prefer:"return=minimal", body:[row] });
    }).then(function(){ m.remove(); toast("Policy added"); return reloadAndDraw(); })
      .catch(function(e){ toast("Failed: "+e.message); btn.disabled = false; btn.textContent = "Add policy"; });
  };
}

/* ---------- one policy ---------- */
function openPolicy(id){
  var p = byId(id); if(!p) return;
  var m = showModal("", true);
  fillPolicy(m, id);
}
function fillPolicy(m, id){
  var p = byId(id);
  if(!p){ m.remove(); return; }
  var panel = m.firstChild, ver = verOf(p), mm = PL.people.length, n = readCount(p), todo = stillToRead(p);
  var acks = (PL.byPolicy[id] || []).slice().sort(function(a,b){ return new Date(b.acknowledged_at) - new Date(a.acknowledged_at); });
  var sug = nextVersion(ver);
  var h = '<h2>'+esc(p.title)+(p.archived?' <span class="pill none" style="vertical-align:middle">Archived</span>':'')+'</h2>' +
    '<div class="card" style="margin-top:10px"><h3 style="font-size:15px;margin-bottom:8px">Details</h3><div class="filters" style="display:block">' +
    '<label>Title<input id="pmTitle" value="'+escA(p.title)+'" style="width:100%"></label>' +
    '<label>Category<input id="pmCat" list="plCatList" value="'+escA(p.category||"")+'" style="width:100%"></label>' +
    '<label>Owner<input id="pmOwner" value="'+escA(p.owner_name||"")+'" style="width:100%"></label>' +
    '<label>Version<input id="pmVer" value="'+escA(ver)+'" disabled style="width:100px"> <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:400">changes through "Issue a new version" below</span></label>' +
    '<label>Issued<input id="pmIssued" type="date" value="'+escA(p.issued_on||"")+'"></label>' +
    '<label>Next review<input id="pmReview" type="date" value="'+escA(p.next_review||"")+'"></label>' +
    '<label>Summary<textarea id="pmSum" rows="3" style="width:100%">'+esc(p.summary||"")+'</textarea></label>' +
    '<label>File<input id="pmFile" type="file" style="width:100%"></label>' +
    (p.file_url ? '<p class="muted" style="margin:0 0 10px">Current file: <a href="'+escA(safeUrl(p.file_url))+'" target="_blank">'+esc(p.file_name||"View")+'</a>. Choose a file above to replace it.</p>' : '') +
    '<label style="display:flex;align-items:center;text-transform:none;letter-spacing:0;font-size:13px"><input type="checkbox" id="pmMust"'+(p.must_read?" checked":"")+' style="width:20px;height:20px;margin-right:8px"> Staff must read this</label>' +
    '</div><div class="addbar"><button class="primary" id="pmSave">Save</button>' +
    '<button id="pmArch">'+(p.archived?"Restore":"Archive")+'</button><button class="del" id="pmDel">Delete</button><button id="pmClose">Close</button></div></div>' +

    '<div class="card"><h3 style="font-size:15px;margin-bottom:4px">Issue a new version</h3>' +
    '<p class="muted" style="margin:0 0 8px">Use this when the policy has changed. Anyone who has read version '+(ver?esc(ver):"the current one")+' will need to read it again; their old confirmations stay in the list below.</p>' +
    '<div class="addbar"><label class="muted">New version <input id="nvVer" value="'+escA(sug)+'" style="width:90px"></label>' +
    '<label class="muted">Issued <input id="nvIssued" type="date" value="'+ymd(new Date())+'"></label>' +
    '<label class="muted">Next review <input id="nvReview" type="date"></label>' +
    '<input id="nvFile" type="file"><button id="nvGo">Issue new version</button></div></div>' +

    '<div class="card"><h3 style="font-size:15px;margin-bottom:4px">Who has read it</h3>' +
    '<p class="muted" style="margin:0 0 8px">'+(mm ? 'Read by <b>'+n+' of '+mm+'</b> on the current version'+(ver?' ('+esc(ver)+')':'')+'.' : 'No one is on the list yet.') +
    (todo.length && mm ? ' Still to read: '+todo.map(function(x){ return esc(x.name); }).join(", ")+'.' : '')+'</p>' +
    '<div class="addbar"><input id="mkName" list="plPeopleList" placeholder="Name" style="min-width:200px"><button id="mkGo">Mark read for someone</button></div>' +
    '<p class="muted" style="margin:0 0 8px">This records that they have read the current version'+(ver?' ('+esc(ver)+')':'')+', for example if they read the paper copy.</p>';
  if(acks.length){
    h += '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Version read</th><th>When</th><th></th></tr></thead><tbody>';
    acks.forEach(function(a){
      var ok = String(a.policy_version==null?"":a.policy_version)===ver;
      h += '<tr><td>'+esc(a.person_name)+'</td><td>'+(a.policy_version?esc(a.policy_version):'—')+'</td><td>'+esc(fmtDT(a.acknowledged_at))+'</td><td>'+(ok?'<span class="pill valid">Counts</span>':'<span class="pill none">Old version</span>')+'</td></tr>';
    });
    h += '</tbody></table></div>';
  } else h += '<p class="muted" style="margin:0">Nobody has confirmed reading this policy yet.</p>';
  h += '</div>';
  panel.innerHTML = h;

  function busy(btn, on, label){ btn.disabled = on; if(label) btn.textContent = label; }
  $("pmClose").onclick = function(){ m.remove(); };
  $("pmSave").onclick = function(){
    var title = trim($("pmTitle").value);
    if(!title){ toast("Enter a title"); return; }
    var row = { title:title, category:trim($("pmCat").value)||null, owner_name:trim($("pmOwner").value)||null, issued_on:$("pmIssued").value||null,
      next_review:$("pmReview").value||null, summary:trim($("pmSum").value)||null, must_read:$("pmMust").checked };
    var f = $("pmFile").files && $("pmFile").files[0], btn = $("pmSave");
    busy(btn, true, f ? "Uploading…" : "Saving…");
    (f ? uploadFile(f).then(function(url){ row.file_url = url; row.file_name = f.name; }) : Promise.resolve()).then(function(){
      return sb("policies?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:row });
    }).then(function(){ toast("Saved"); return load().then(function(){ draw(); fillPolicy(m, id); }); })
      .catch(function(e){ toast("Failed: "+e.message); busy(btn, false, "Save"); });
  };
  $("pmArch").onclick = function(){
    sb("policies?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ archived:!p.archived } })
      .then(function(){ toast(p.archived ? "Restored" : "Archived"); return load().then(function(){ draw(); fillPolicy(m, id); }); })
      .catch(function(e){ toast("Failed: "+e.message); });
  };
  $("pmDel").onclick = function(){
    if(!confirm('Delete "'+p.title+'"? The '+acks.length+' confirmation'+(acks.length===1?"":"s")+' of reading go with it. This cannot be undone. To keep it on file, use Archive instead.')) return;
    sb("policies?id=eq."+id, { method:"DELETE" })
      .then(function(){ m.remove(); toast("Deleted"); return reloadAndDraw(); })
      .catch(function(e){ toast("Failed: "+e.message); });
  };
  $("nvGo").onclick = function(){
    var nv = trim($("nvVer").value);
    if(!nv){ toast("Enter the new version"); return; }
    if(nv===ver){ toast("That is the current version. Enter a different one."); return; }
    if(!confirm('Issue version '+nv+' of "'+p.title+'"? Everyone will need to read it again.')) return;
    var row = { version:nv, issued_on:$("nvIssued").value||null };
    if($("nvReview").value) row.next_review = $("nvReview").value;
    var f = $("nvFile").files && $("nvFile").files[0], btn = $("nvGo");
    busy(btn, true, f ? "Uploading…" : "Saving…");
    (f ? uploadFile(f).then(function(url){ row.file_url = url; row.file_name = f.name; }) : Promise.resolve()).then(function(){
      return sb("policies?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:row });
    }).then(function(){ toast("Version "+nv+" issued"); return load().then(function(){ draw(); fillPolicy(m, id); }); })
      .catch(function(e){ toast("Failed: "+e.message); busy(btn, false, "Issue new version"); });
  };
  $("mkGo").onclick = function(){
    var name = trim($("mkName").value);
    if(!name){ toast("Type a name first"); return; }
    if(hasValid(p, pKey(name))){ toast(name+" is already marked as read"); return; }
    var btn = $("mkGo"); busy(btn, true);
    insertAck(p, name).then(function(){ toast("Marked as read for "+name); return load().then(function(){ draw(); fillPolicy(m, id); }); })
      .catch(function(e){ toast("Failed: "+e.message); busy(btn, false); });
  };
}

/* ---------- CSV ---------- */
function exportPoliciesCsv(){
  var rows = [["Policy","Category","Owner","Version","Issued","Next review","Review state","Must read","Read by","Of people","Archived","File"]];
  var lbl = { expired:"Overdue", soon:"Due within 30 days", valid:"In date", none:"No date" };
  PL.visible.forEach(function(p){
    rows.push([p.title, p.category||"", p.owner_name||"", verOf(p), p.issued_on||"", p.next_review||"", lbl[reviewState(p)], p.must_read?"Yes":"No", readCount(p), PL.people.length, p.archived?"Yes":"No", p.file_url||""]);
  });
  csvDownload("policies-"+ymd(new Date())+".csv", rows);
}
function exportMatrixCsv(){
  var pols = matrixPolicies();
  var head = ["Person"];
  pols.forEach(function(p){ head.push(p.title + (verOf(p) ? " (v"+verOf(p)+")" : "")); });
  head.push("Read");
  var rows = [head];
  PL.people.forEach(function(x){
    var r = [x.name], n = 0;
    pols.forEach(function(p){
      var id = p.id+"|"+x.key;
      if(PL.validIdx[id]){ n++; r.push("Read"); }
      else if(PL.anyIdx[id]) r.push("Out of date" + (PL.anyIdx[id].policy_version ? " (v"+PL.anyIdx[id].policy_version+")" : ""));
      else r.push("Not read");
    });
    r.push(n+" of "+pols.length);
    rows.push(r);
  });
  csvDownload("who-has-read-what-"+ymd(new Date())+".csv", rows);
}

/* ---------- side-panel badge: reviews overdue or due within 30 days ---------- */
function badge(cb){
  sb("policies?select=archived,next_review").then(function(rows){
    var n = 0;
    (rows||[]).forEach(function(p){ if(p.archived) return; var s = expiryState(p.next_review, 30); if(s==="expired" || s==="soon") n++; });
    cb(n, true);
  }).catch(function(){ cb(0, true); });
}

MODULES.policies = { render:render, refresh:refresh, badge:badge };
})();
