/* Checks Admin: compliance document library (folders, tags, versions, archive).
   Plugs in as MODULES.documents; the built-in renderDocuments() on the page stays as a fallback.
   ES5 only (old tablets): var, function, XMLHttpRequest through sb(). */
(function(){
"use strict";

var FOLDER_SUGGEST = ["Fire safety","Gas and electrical","Food safety","Insurance","Licensing","Health and safety","Policies","Other"];
var STATE_LBL = { expired:"Expired", soon:"Expires within 30 days", valid:"Valid", none:"No expiry date" };
var STATE_COL = { expired:"#b4452f", soon:"#c9822e", valid:"#2f6d3d", none:"#9a9a8a" };
var SM = "padding:4px 9px;font-size:12px;margin:2px 4px 2px 0";

var DS = { status:"", cat:"", q:"", folder:"all", fname:"", tag:"", showArch:false, docs:[], visible:[], box:null, token:0 };

/* ---------- small helpers ---------- */
function safeUrl(u){ return /^https?:\/\//i.test(u||"") ? u : "#"; }
function byId(id){ for(var i=0;i<DS.docs.length;i++){ if(DS.docs[i].id===id) return DS.docs[i]; } return null; }
function docState(d){ return expiryState(d.expiry_date, 30); }
function tagsOf(d){ return (d && d.tags && d.tags.length) ? d.tags : []; }
function trim(s){ return String(s==null?"":s).replace(/^\s+|\s+$/g,""); }
function parseTags(s){
  var out = [], seen = {};
  String(s||"").split(",").forEach(function(t){ t = trim(t); if(!t) return; var k = t.toLowerCase(); if(seen[k]) return; seen[k] = 1; out.push(t); });
  return out;
}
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
function tagChip(t, on){
  return '<span style="display:inline-block;border-radius:20px;padding:1px 8px;font-size:11px;font-weight:700;margin:2px 4px 0 0;'+(on?'background:#141414;color:#fff':'background:#ece9df;color:#444')+'">'+esc(t)+'</span>';
}
/* ---------- choosing the file: scan it with the camera (straightened, black and white, same scanner as the petty cash receipts) or upload one ---------- */
var PICK_HINT = "Take a photo of each page: the edges are found for you, and when you press Done you can check the whole document and fix any page. Several pages are joined into one PDF. Or upload a photo or file you already have.";
function pickerHtml(p){
  return '<input type="file" id="'+p+'Up" hidden><div id="'+p+'Box" style="display:flex;align-items:center;flex-wrap:wrap;gap:6px"></div>';
}
/* a photo from the library can be huge (or HEIC): redraw it as a JPEG no wider than 2000px; PDFs and other files go as they are, up to 20 MB */
function prepareUpload(file){
  return new Promise(function(resolve){
    var big = file.size > 20*1024*1024;
    function keep(){ if(big){ toast("That file is over 20 MB. Please use a smaller one."); resolve(null); } else resolve(file); }
    var isImg = /^image\//i.test(file.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name||"");
    if(!isImg || !window.FileReader){ keep(); return; }
    var r = new FileReader();
    r.onerror = function(){ keep(); };
    r.onload = function(){
      var im = new Image();
      im.onerror = function(){ keep(); };
      im.onload = function(){
        try{
          var k = Math.min(1, 2000/Math.max(im.width, im.height)), c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(im.width*k)); c.height = Math.max(1, Math.round(im.height*k));
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          if(!c.toBlob){ keep(); return; }
          c.toBlob(function(b){
            if(!b){ keep(); return; }
            var nm = String(file.name||"photo").replace(/\.[^.]*$/, "") + ".jpg";
            try{ resolve(new File([b], nm, { type:"image/jpeg" })); }catch(e){ keep(); }
          }, "image/jpeg", 0.85);
        }catch(e){ keep(); }
      };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  });
}
/* ---------- several pages become one PDF ---------- */
function strBytes(t){ var u = new Uint8Array(t.length); for(var i=0;i<t.length;i++) u[i] = t.charCodeAt(i) & 255; return u; }
function loadImg(file){
  return new Promise(function(resolve, reject){
    var url; try{ url = URL.createObjectURL(file); }catch(e){ reject(new Error("could not read a page")); return; }
    var im = new Image();
    im.onload = function(){ resolve({ im:im, url:url }); };
    im.onerror = function(){ try{ URL.revokeObjectURL(url); }catch(e){} reject(new Error("could not read a page")); };
    im.src = url;
  });
}
/* every page is redrawn as a JPEG (no wider than 2000px) and placed on its own page, A4 wide */
function pageJpeg(file){
  return loadImg(file).then(function(r){
    var im = r.im, k = Math.min(1, 2000/Math.max(im.width, im.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(im.width*k)); c.height = Math.max(1, Math.round(im.height*k));
    var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    try{ URL.revokeObjectURL(r.url); }catch(e){}
    return new Promise(function(resolve, reject){
      if(!c.toBlob){ reject(new Error("this browser can't join pages")); return; }
      c.toBlob(function(b){
        if(!b){ reject(new Error("could not read a page")); return; }
        var fr = new FileReader();
        fr.onload = function(){ resolve({ bytes:new Uint8Array(fr.result), w:c.width, h:c.height }); };
        fr.onerror = function(){ reject(new Error("could not read a page")); };
        fr.readAsArrayBuffer(b);
      }, "image/jpeg", 0.88);
    });
  });
}
function pagesToPdf(files){
  var chain = Promise.resolve(), pages = [];
  files.forEach(function(f){ chain = chain.then(function(){ return pageJpeg(f); }).then(function(pg){ pages.push(pg); }); });
  return chain.then(function(){
    var parts = [], pos = 0, offs = [];
    function put(x){ var u = typeof x==="string" ? strBytes(x) : x; parts.push(u); pos += u.length; }
    function obj(n, body){ offs[n] = pos; put(n+" 0 obj\n"+body+"\nendobj\n"); }
    put("%PDF-1.4\n");
    var n = pages.length, kids = [];
    for(var i=0;i<n;i++) kids.push((3+i*3)+" 0 R");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids ["+kids.join(" ")+"] /Count "+n+" >>");
    pages.forEach(function(pg, i){
      var pw = 595, ph = Math.round(595*pg.h/pg.w*100)/100, base = 3+i*3;
      obj(base, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im0 "+(base+2)+" 0 R >> >> /Contents "+(base+1)+" 0 R >>");
      var cs = "q "+pw+" 0 0 "+ph+" 0 0 cm /Im0 Do Q";
      obj(base+1, "<< /Length "+cs.length+" >>\nstream\n"+cs+"\nendstream");
      offs[base+2] = pos;
      put((base+2)+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+pg.w+" /Height "+pg.h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+pg.bytes.length+" >>\nstream\n");
      put(pg.bytes); put("\nendstream\nendobj\n");
    });
    var total = 3+n*3, xref = pos;
    var x = "xref\n0 "+total+"\n0000000000 65535 f \n";
    for(var j=1;j<total;j++){ var o = String(offs[j]); while(o.length<10) o = "0"+o; x += o+" 00000 n \n"; }
    put(x+"trailer\n<< /Size "+total+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
    return new Blob(parts, { type:"application/pdf" });
  });
}

/* The picker holds the pages scanned or photographed so far (one file, or several joined into one PDF), or a single PDF/other file that was uploaded. */
function makePicker(p){
  var st = { pages:[], single:null, urls:[] };      // pages: [{ file, scanned }]
  var upIn = $(p+"Up"), box = $(p+"Box");
  /* the batch scanner (docbatch.js): take all the photos, then check and fix them as one document */
  function openBatch(start){
    if(!window.DocBatch || !window.DocScan){ toast("The scanner could not load. Use Upload a photo or file instead"); return; }
    window.DocBatch.open(st.single ? [] : st.pages, { start:start }).then(function(res){
      if(res){ st.single = null; st.pages = res; draw(); }
    });
  }
  function revoke(){ st.urls.forEach(function(u){ try{ URL.revokeObjectURL(u); }catch(e){} }); st.urls = []; }
  function url(f){ try{ var u = URL.createObjectURL(f); st.urls.push(u); return u; }catch(e){ return ""; } }
  function btn(id, label){ return '<button type="button" id="'+p+id+'">'+label+'</button>'; }
  function draw(){
    revoke();
    if(!st.pages.length && !st.single){
      box.innerHTML = btn("ScanBtn","Scan the document") + btn("UpBtn","Upload a photo or file") + '<span class="muted" style="font-size:12px">'+PICK_HINT+'</span>';
      $(p+"ScanBtn").onclick = function(){ openBatch("capture"); };
      $(p+"UpBtn").onclick = function(){ upIn.click(); };
      return;
    }
    if(st.single){
      box.innerHTML = '<a href="'+escA(url(st.single))+'" target="_blank"><span class="pill none">'+esc(st.single.name||"file")+'</span></a><span class="pill valid">File attached</span>' + btn("Another","Replace it") + btn("Del","Remove");
      $(p+"Another").onclick = function(){ upIn.click(); };
      $(p+"Del").onclick = function(){ st.single = null; draw(); };
      return;
    }
    var n = st.pages.length, h = "";
    st.pages.forEach(function(pg, i){
      var u = url(pg.file);
      h += '<span style="display:inline-block;text-align:center;margin:0 6px 6px 0"><a href="'+escA(u)+'" target="_blank"><img src="'+escA(u)+'" alt="Page '+(i+1)+'" style="height:84px;border:1px solid #ccc;border-radius:6px;display:block"></a>' +
        '<span class="muted" style="font-size:11px">Page '+(i+1)+'</span><br>' +
        (i>0 ? '<button type="button" data-pg="'+i+'" data-mv="-1" style="padding:0 7px;font-size:12px" aria-label="Move earlier">&larr;</button>' : "") +
        (i<n-1 ? '<button type="button" data-pg="'+i+'" data-mv="1" style="padding:0 7px;font-size:12px" aria-label="Move later">&rarr;</button>' : "") +
        '<button type="button" data-pg="'+i+'" data-rm="1" style="padding:0 7px;font-size:12px" aria-label="Remove page">&times;</button></span>';
    });
    box.innerHTML = h + '<div style="flex-basis:100%"></div><span class="pill valid">'+(n===1 ? (st.pages[0].scanned ? "Document scanned" : "Photo attached") : n+" pages, saved as one PDF")+'</span>' +
      btn("Check","Check and fix pages") + btn("Again","Scan another page") + btn("Another","Add a photo or file") + btn("Del", n===1 ? "Remove" : "Start again");
    $(p+"Check").onclick = function(){ openBatch("review"); };
    $(p+"Again").onclick = function(){ openBatch("capture"); };
    $(p+"Another").onclick = function(){ upIn.click(); };
    $(p+"Del").onclick = function(){ st.pages = []; draw(); };
    Array.prototype.forEach.call(box.querySelectorAll("button[data-pg]"), function(b){
      b.onclick = function(){
        var i = +b.getAttribute("data-pg");
        if(b.getAttribute("data-rm")){ st.pages.splice(i, 1); }
        else { var j = i + (+b.getAttribute("data-mv")); var t = st.pages[i]; st.pages[i] = st.pages[j]; st.pages[j] = t; }
        draw();
      };
    });
  }
  upIn.addEventListener("change", function(){
    var f = upIn.files && upIn.files[0]; if(!f) return;
    prepareUpload(f).then(function(ready){
      upIn.value = ""; if(!ready) return;
      if(/^image\//i.test(ready.type)){ st.single = null; st.pages.push({ file:ready, scanned:false, orig:null }); }       // a photo is another page
      else { st.pages = []; st.single = ready; }                                                               // a PDF or other file goes up as it is
      draw();
    });
  });
  draw();
  return {
    count:function(){ return st.single ? 1 : st.pages.length; },
    clear:function(){ st.pages = []; st.single = null; upIn.value = ""; draw(); },
    /* Promise of the file to save: the file as it is, one scanned page named after the document, or all pages joined into a PDF named after the document */
    fileFor:function(title){
      var safe = String(title||"document").replace(/[^a-zA-Z0-9 ._()-]/g,"").slice(0,60) || "document";
      if(st.single) return Promise.resolve(st.single);
      if(!st.pages.length) return Promise.resolve(null);
      if(st.pages.length===1){
        var f = st.pages[0].file;
        if(!st.pages[0].scanned) return Promise.resolve(f);
        var ext = /png/i.test(f.type) ? "png" : /jpe?g/i.test(f.type) ? "jpg" : "png";
        try{ return Promise.resolve(new File([f], safe+"."+ext, { type:f.type||"image/png" })); }catch(e){ return Promise.resolve(f); }
      }
      return pagesToPdf(st.pages.map(function(x){ return x.file; })).then(function(blob){
        try{ return new File([blob], safe+".pdf", { type:"application/pdf" }); }catch(e){ blob.name = safe+".pdf"; return blob; }
      });
    }
  };
}
function uploadFile(f){
  return sbUpload("compliance", uid()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_"), f, f.type||"application/octet-stream");
}
/* the types of document are a list in the database (compliance_doc_types) that can be added to from this page; "Other" always stays last.
   If the table isn't there yet the built-in list in the page is used. DOC_CATS is changed in place because the page's own code reads it too. */
var TYPES = [];
/* a type marked "not needed here" is not chased under "Not uploaded yet" (required = false) */
function isRequired(name){
  var k = String(name||"").toLowerCase();
  for(var i=0;i<TYPES.length;i++){ if(String(TYPES[i].name).toLowerCase()===k) return TYPES[i].required !== false; }
  return true;
}
function monthsFor(cat){
  var k = String(cat||"").toLowerCase();
  for(var i=0;i<TYPES.length;i++){ if(String(TYPES[i].name).toLowerCase()===k) return Number(TYPES[i].valid_months) || 0; }
  return 0;
}
function pad2(n){ return (n<10?"0":"")+n; }
/* ymd + n months, keeping the day of the month (31 Aug + 6 months = 28 Feb, not 3 Mar) */
function addMonths(v, n){
  var p = String(v).split("-"); if(p.length!==3) return "";
  var m0 = (+p[1]-1)+n, y = +p[0]+Math.floor(m0/12), m = ((m0%12)+12)%12;
  var last = new Date(Date.UTC(y, m+1, 0)).getUTCDate();
  return y+"-"+pad2(m+1)+"-"+pad2(Math.min(+p[2], last));
}
function monthsWord(n){ return n+" month"+(n===1?"":"s"); }
/* Fills "Expires" from the issue date plus the type's months, until someone types a date into Expires by hand. Returns { refresh, reset, auto }. */
function wireAuto(getCat, issEl, expEl, hintEl){
  var st = { manual:false, set:false };
  function refresh(){
    var n = monthsFor(getCat());
    if(!n){ st.set = false; hintEl.textContent = ""; return; }
    var iss = issEl.value;
    if(!st.manual){ expEl.value = addMonths(iss || ymd(new Date()), n); st.set = true; }
    hintEl.textContent = st.manual ? "Expiry date set by hand. This type is normally "+monthsWord(n)+"." : "Expires automatically "+monthsWord(n)+" after "+(iss ? "the issue date" : "today (no issue date given)")+". It shows as due 30 days before. Change the date to override.";
  }
  issEl.onchange = issEl.oninput = function(){ refresh(); };
  expEl.onchange = expEl.oninput = function(){ st.manual = true; st.set = false; refresh(); };
  return { refresh:refresh, reset:function(){ st.manual = false; st.set = false; hintEl.textContent = ""; }, used:function(){ return st.set && !st.manual; } };
}
/* Categories (Fire Safety, Water Safety...) hold the types. compliance_documents.category stays the TYPE name, so the category of a document is found through its type. */
var CATS = [];
function catNameOfType(t){
  var k = String(t||"").toLowerCase();
  for(var i=0;i<TYPES.length;i++){
    if(String(TYPES[i].name).toLowerCase()!==k) continue;
    for(var j=0;j<CATS.length;j++){ if(CATS[j].id===TYPES[i].category_id) return CATS[j].name; }
    return "Other";
  }
  return "Other";
}
function groupNames(){
  if(!CATS.length) return [];
  var names = CATS.map(function(c){ return c.name; });
  if(names.indexOf("Other")<0) names.push("Other");
  return names;
}
function typesIn(group){
  var out = [];
  TYPES.forEach(function(t){ if(catNameOfType(t.name)===group && String(t.name).toLowerCase()!=="other") out.push(t.name); });
  TYPES.forEach(function(t){ if(String(t.name).toLowerCase()==="other" && catNameOfType(t.name)===group) out.push(t.name); });
  return out;
}
function applyTypes(rows){
  if(rows && rows.length) TYPES = rows;
  if(typeof DOC_CATS==="undefined" || !rows || !rows.length) return;
  var names = [], seen = {};
  function add(n){ var k = String(n).toLowerCase(); if(n && !seen[k]){ seen[k] = 1; names.push(n); } }
  if(CATS.length) groupNames().forEach(function(g){ typesIn(g).forEach(function(n){ if(n.toLowerCase()!=="other") add(n); }); });
  rows.forEach(function(r){ var n = trim(r.name); if(n.toLowerCase()!=="other") add(n); });
  names.push("Other");
  DOC_CATS.length = 0; names.forEach(function(n){ DOC_CATS.push(n); });
}
function loadTypes(){
  /* the newer columns/tables may not exist yet if their migrations haven't run: fall back step by step */
  return sbAll("compliance_doc_categories?select=id,name,sort_order&order=sort_order.asc,name.asc").catch(function(){ return []; }).then(function(c){
    CATS = c || [];
    return sbAll("compliance_doc_types?select=id,name,sort_order,valid_months,category_id,required&order=sort_order.asc,name.asc")
      .catch(function(){ return sbAll("compliance_doc_types?select=id,name,sort_order,valid_months,category_id&order=sort_order.asc,name.asc"); })
      .catch(function(){ return sbAll("compliance_doc_types?select=id,name,sort_order,valid_months&order=sort_order.asc,name.asc"); })
      .catch(function(){ return sbAll("compliance_doc_types?select=id,name,sort_order&order=sort_order.asc,name.asc"); });
  }).then(applyTypes).catch(function(){});
}
function optsHtml(list, sel){ return list.map(function(c){ return '<option value="'+escA(c)+'"'+(c===sel?" selected":"")+'>'+esc(c)+'</option>'; }).join(""); }
/* a Category select and the Type select under it; the type list follows the category. Without categories (table not there) only the type list is used. */
function fillPair(gEl, tEl, wantType, wantGroup){
  if(!tEl) return;
  var names = groupNames(), g = "";
  if(gEl){
    gEl.style.display = names.length ? "" : "none";
    var cur = wantGroup || (wantType ? catNameOfType(wantType) : "") || gEl.value;
    gEl.innerHTML = optsHtml(names, names.indexOf(cur)>=0 ? cur : names[0]);
    g = names.length ? gEl.value : "";
  }
  var list = g ? typesIn(g) : ((typeof DOC_CATS!=="undefined") ? DOC_CATS.slice() : []);
  if(wantType && list.indexOf(wantType)<0 && catNameOfType(wantType)===g || (wantType && !g && list.indexOf(wantType)<0)) list.push(wantType);
  tEl.innerHTML = list.length ? optsHtml(list, wantType) : '<option value="">(no types in this category yet: use + New type)</option>';
  if(wantType && list.indexOf(wantType)>=0) tEl.value = wantType;
}
function fillAddSelects(wantType, wantGroup){ fillPair($("dxGroup"), $("dxCat"), wantType, wantGroup); }
/* the filter above the table: every category, then its types under it */
function fillFilter(){
  var sel = $("dxfCat"); if(!sel) return;
  var groups = groupNames(), h = '<option value="">All categories and types</option>', inList = {};
  (typeof DOC_CATS!=="undefined" ? DOC_CATS : []).forEach(function(c){ inList[c] = 1; });
  if(groups.length){
    groups.forEach(function(g){
      var ts = typesIn(g);
      h += '<optgroup label="'+escA(g)+'"><option value="cat:'+escA(g)+'">Everything in '+esc(g)+'</option>' + ts.map(function(t){ return '<option value="'+escA(t)+'">'+esc(t)+'</option>'; }).join("") + '</optgroup>';
    });
  } else {
    h += optsHtml(typeof DOC_CATS!=="undefined" ? DOC_CATS : [], "");
  }
  var extra = [];
  DS.docs.forEach(function(d){ if(d.category && !inList[d.category] && extra.indexOf(d.category)<0) extra.push(d.category); });
  if(extra.length) h += '<optgroup label="Not in the list">'+extra.map(function(t){ return '<option value="'+escA(t)+'">'+esc(t)+'</option>'; }).join("")+'</optgroup>';
  if(sel._sig!==h){ sel._sig = h; sel.innerHTML = h; }
  sel.value = DS.cat; if(sel.value!==DS.cat){ DS.cat = ""; sel.value = ""; }
}
function docMatchesCat(d){
  if(!DS.cat) return true;
  if(DS.cat.indexOf("cat:")===0) return catNameOfType(d.category)===DS.cat.slice(4);
  return d.category===DS.cat;
}
function load(){
  return loadTypes().then(function(){ return sbAll("compliance_documents?select=*&order=title.asc"); }).then(function(rows){ DS.docs = rows || []; if($("dxCat")) fillAddSelects($("dxCat").value); });
}
function reloadAndDraw(){
  var tk = DS.token;
  return load().then(function(){ if(tk===DS.token) draw(); });
}
function kvRow(k, v){ return '<div class="kv"><span class="muted" style="font-size:13px">'+esc(k)+'</span><span style="text-align:right">'+v+'</span></div>'; }

/* ---------- page shell ---------- */
function render(box){
  DS.box = box; DS.token++;
  var tk = DS.token;
  box.innerHTML =
    '<h2 class="pagetitle">Compliance documents</h2>' +
    '<p class="muted" style="margin:0 0 12px">The certificates, service records and policies the venue has to keep. Click a tile to see only those; file them in folders and tag them to find them quickly.</p>' +
    '<div id="dxTiles"><div class="card muted">Loading…</div></div>' +
    '<div class="card"><h3 style="font-size:15px;margin-bottom:8px">Add a document</h3><div class="addbar">' +
      '<select id="dxGroup" title="Category" aria-label="Category"></select>' +
      '<select id="dxCat" title="Type of document" aria-label="Type of document"></select>' +
      '<button type="button" id="dxNewType" title="Add a type of document that is not in the list" style="'+SM+'">+ New type</button>' +
      '<button type="button" id="dxNewCat" title="Add a category such as Water Safety" style="'+SM+'">+ New category</button>' +
      '<button type="button" id="dxManage" title="Move types between categories and set how many months each lasts" style="'+SM+'">Manage types</button>' +
      '<input id="dxTitle" placeholder="Title (e.g. Annual fire alarm service)" style="min-width:220px">' +
      '<input id="dxFolder" list="dxFolderList" placeholder="Folder (optional)" style="min-width:150px">' +
      '<input id="dxTags" placeholder="Tags, separated by commas" style="min-width:180px">' +
      '<label class="muted">Issued <input id="dxIssued" type="date"></label>' +
      '<label class="muted">Expires <input id="dxExpiry" type="date"></label>' +
      '<span class="muted" id="dxAuto" style="font-size:12px;flex-basis:100%"></span>' +
      '<div style="flex-basis:100%">'+pickerHtml("dx")+'</div>' +
      '<button class="primary" id="dxUpload">Upload</button>' +
    '</div></div>' +
    '<datalist id="dxFolderList"></datalist>' +
    '<div class="card"><div class="muted" style="font-weight:700;margin-bottom:6px">Folders</div><div id="dxFolders"></div>' +
      '<div id="dxTagsWrap" class="hidden"><div class="muted" style="font-weight:700;margin:8px 0 6px">Tags</div><div id="dxTagRow"></div></div></div>' +
    '<div class="card"><div class="addbar">' +
      '<select id="dxfCat"><option value="">All categories and types</option></select>' +
      '<input id="dxfQ" placeholder="Search title, folder or tag…" style="min-width:200px">' +
      '<label class="muted" style="display:inline-flex;align-items:center"><input type="checkbox" id="dxArch" style="width:18px;height:18px;margin-right:6px"> Show archived</label>' +
      '<span class="muted" id="dxCount"></span>' +
      '<span id="dxClr"></span>' +
      '<button id="dxCsv">Download CSV</button>' +
    '</div></div>' +
    '<div class="tablewrap"><table><thead><tr><th>Type</th><th>Title</th><th>Status</th><th>Issued</th><th>Expires</th><th>File</th><th></th></tr></thead><tbody id="dxBody"></tbody></table></div>';

  $("dxfQ").value = DS.q; $("dxArch").checked = DS.showArch;
  $("dxUpload").onclick = addDocument;
  $("dxNewType").onclick = function(){ openNewType(); };
  $("dxNewCat").onclick = function(){ openNewCategory(); };
  fillAddSelects();
  $("dxGroup").onchange = function(){ fillAddSelects(); DS.addAuto.refresh(); };
  $("dxManage").onclick = function(){ openManageTypes(); };
  DS.addPick = makePicker("dx");
  DS.addAuto = wireAuto(function(){ return $("dxCat").value; }, $("dxIssued"), $("dxExpiry"), $("dxAuto"));
  $("dxCat").onchange = function(){ DS.addAuto.refresh(); };
  $("dxfCat").onchange = function(){ DS.cat = this.value; draw(); };
  $("dxfQ").oninput = function(){ DS.q = this.value; draw(); };
  $("dxArch").onchange = function(){ DS.showArch = this.checked; draw(); };
  $("dxCsv").onclick = exportCsv;
  box.onclick = function(e){
    var el = actEl(e, box); if(!el) return;
    var act = el.getAttribute("data-act"), id = el.getAttribute("data-id"), v = el.getAttribute("data-v");
    if(act==="tile"){ DS.status = (DS.status===v ? "" : v); draw(); }
    else if(act==="clr"){ DS.status = ""; draw(); }
    else if(act==="missopen") openOutstanding();
    else if(act==="miss"){ fillAddSelects(v); DS.addAuto.refresh(); $("dxTitle").focus(); }
    else if(act==="folder"){ DS.folder = v; DS.fname = el.getAttribute("data-n") || ""; draw(); }
    else if(act==="tag"){ DS.tag = (DS.tag===v ? "" : v); draw(); }
    else if(act==="open") openDetail(id);
    else if(act==="edit") openEdit(id);
    else if(act==="newver") openNewVersion(id);
    else if(act==="arch") setArchived(id, true);
    else if(act==="rest") setArchived(id, false);
    else if(act==="del") deleteDoc(id);
  };
  load().then(function(){ if(tk===DS.token) draw(); }).catch(function(e){
    if(tk!==DS.token) return;
    $("dxTiles").innerHTML = '<div class="card"><b>The documents could not be loaded.</b><br><span class="muted">'+esc(e.message)+'</span></div>';
  });
}
/* once a minute: pull fresh data and redraw the lists only (the add form and any open pop-up are left alone) */
function refresh(box){
  /* landing straight on this tab draws the page's built-in fallback before this file has loaded: take over from it on the first refresh */
  if(!DS.box || DS.box!==box || !$("dxBody")){ render(box); return; }
  reloadAndDraw().catch(function(){});
}

/* ---------- drawing the lists ---------- */
function draw(){
  if(!$("dxBody")) return;
  var active = DS.docs.filter(function(d){ return !d.archived; });
  var archivedCount = DS.docs.length - active.length;
  var pool = DS.showArch ? DS.docs : active;

  /* tiles use live (non-archived) documents only */
  var counts = { expired:0, soon:0, valid:0, none:0 }, have = {};
  active.forEach(function(d){ counts[docState(d)]++; have[d.category] = 1; });
  var cats = (typeof DOC_CATS!=="undefined") ? DOC_CATS : [];
  var tracked = cats.filter(function(c){ return c!=="Other" && isRequired(c); });
  var missing = tracked.filter(function(c){ return !have[c]; });
  var th = '<div class="tiles">';
  ["expired","soon","valid","none"].forEach(function(s){
    th += '<button class="tile'+(DS.status===s?" sel":"")+'" data-act="tile" data-v="'+s+'" style="border-top-color:'+STATE_COL[s]+'"><div class="n">'+counts[s]+'</div><div class="l">'+STATE_LBL[s]+'</div></button>';
  });
  th += '<button class="tile" data-act="missopen" title="See what is outstanding, and mark what you do not need" style="border-top-color:#9a7b3c"><div class="n">'+missing.length+'</div><div class="l">Not uploaded yet</div><div class="s">of the '+tracked.length+' usual certificates. Click to go through them</div></button></div>';
  if(missing.length) th += '<div class="card"><b>Not uploaded yet</b> <span class="muted">— click one to start an upload for it, or <button class="linkbtn" data-act="missopen">go through the list</button> to mark any you do not need</span><div class="chips" style="margin-top:8px">'+missing.map(function(c){ return '<span data-act="miss" data-v="'+escA(c)+'">'+esc(c)+'</span>'; }).join("")+'</div></div>';
  if(archivedCount && !DS.showArch) th += '<p class="muted" style="margin:0 0 8px">'+archivedCount+' archived document'+(archivedCount===1?"":"s")+' hidden. Tick "Show archived" to see '+(archivedCount===1?"it":"them")+'.</p>';
  $("dxTiles").innerHTML = th;

  /* folders */
  var fcount = {}, unfiled = 0;
  pool.forEach(function(d){ if(d.folder) fcount[d.folder] = (fcount[d.folder]||0)+1; else unfiled++; });
  var fnames = Object.keys(fcount).sort(function(a,b){ return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  if(DS.folder==="name" && !fcount[DS.fname]){ DS.folder = "all"; DS.fname = ""; }
  if(DS.folder==="none" && !unfiled){ DS.folder = "all"; }
  function fbtn(label, k, n, on){
    return '<button data-act="folder" data-v="'+k+'" data-n="'+escA(n||"")+'" class="'+(on?"primary":"")+'" style="'+SM+'">'+esc(label)+'</button>';
  }
  var fh = fbtn("All ("+pool.length+")", "all", "", DS.folder==="all") + fbtn("Unfiled ("+unfiled+")", "none", "", DS.folder==="none");
  fnames.forEach(function(n){ fh += fbtn(n+" ("+fcount[n]+")", "name", n, DS.folder==="name" && DS.fname===n); });
  $("dxFolders").innerHTML = fh;

  /* folder suggestions for the forms (suggestions only, nothing is created) */
  var seenF = {}, flist = [];
  fnames.concat(FOLDER_SUGGEST).forEach(function(n){ var k = n.toLowerCase(); if(!seenF[k]){ seenF[k] = 1; flist.push(n); } });
  var dl = $("dxFolderList"), sig = flist.join("|");
  if(dl && dl._sig!==sig){ dl._sig = sig; dl.innerHTML = flist.map(function(n){ return '<option value="'+escA(n)+'"></option>'; }).join(""); }

  /* tags */
  var tcount = {}, tkey = {};
  pool.forEach(function(d){ tagsOf(d).forEach(function(t){ var k = t.toLowerCase(); tkey[k] = tkey[k] || t; tcount[k] = (tcount[k]||0)+1; }); });
  var tkeys = Object.keys(tcount).sort();
  if(DS.tag && !tcount[DS.tag.toLowerCase()]) DS.tag = "";
  $("dxTagsWrap").classList.toggle("hidden", !tkeys.length);
  $("dxTagRow").innerHTML = tkeys.map(function(k){
    var on = DS.tag && DS.tag.toLowerCase()===k;
    return '<span data-act="tag" data-v="'+escA(tkey[k])+'" style="cursor:pointer">'+tagChip(tkey[k]+" ("+tcount[k]+")", on)+'</span>';
  }).join("");

  /* category filter: usual list plus any other category already in use */
  fillFilter();
  $("dxClr").innerHTML = DS.status ? '<button class="linkbtn" data-act="clr">show every status</button>' : "";

  /* rows */
  var q = (DS.q||"").toLowerCase(), rows = [];
  pool.forEach(function(d){
    if(DS.status && docState(d)!==DS.status) return;
    if(!docMatchesCat(d)) return;
    if(DS.folder==="none" && d.folder) return;
    if(DS.folder==="name" && d.folder!==DS.fname) return;
    if(DS.tag){ var ok = false; tagsOf(d).forEach(function(t){ if(t.toLowerCase()===DS.tag.toLowerCase()) ok = true; }); if(!ok) return; }
    if(q){
      var hay = ((d.title||"")+" "+(d.folder||"")+" "+(d.category||"")+" "+catNameOfType(d.category)+" "+tagsOf(d).join(" ")).toLowerCase();
      if(hay.indexOf(q) < 0) return;
    }
    rows.push(d);
  });
  DS.visible = rows;
  var h = "";
  rows.forEach(function(d){
    var s = docState(d);
    var pill = d.archived ? '<span class="pill none">Archived</span>' : (s==="expired" ? '<span class="pill expired">Expired</span>' : (s==="soon" ? '<span class="pill expiring">Expires soon</span>' : (s==="valid" ? '<span class="pill valid">Valid</span>' : '<span class="pill none">No expiry</span>')));
    var sub = "";
    if(d.folder) sub += '<div class="muted">Folder: '+esc(d.folder)+'</div>';
    var tg = tagsOf(d).map(function(t){ return tagChip(t, false); }).join("");
    if(tg) sub += '<div>'+tg+'</div>';
    h += '<tr'+(d.archived?' style="opacity:.65"':'')+'><td>'+esc(d.category)+(CATS.length ? '<div class="muted" style="font-size:12px">'+esc(catNameOfType(d.category))+'</div>' : "")+'</td>' +
      '<td style="min-width:170px"><button class="linkbtn" data-act="open" data-id="'+escA(d.id)+'">'+esc(d.title)+'</button>'+((d.version||1)>1?' <b>v'+esc(d.version)+'</b>':'')+sub+'</td>' +
      '<td>'+pill+'</td><td>'+esc(fmtDate(d.issued_date))+'</td><td>'+esc(fmtDate(d.expiry_date))+'</td>' +
      '<td>'+(d.file_url?'<a href="'+escA(safeUrl(d.file_url))+'" target="_blank">View</a>':'—')+'</td>' +
      '<td style="white-space:nowrap">' +
        '<button data-act="edit" data-id="'+escA(d.id)+'" style="'+SM+'">Edit</button>' +
        '<button data-act="newver" data-id="'+escA(d.id)+'" style="'+SM+'">New version</button>' +
        (d.archived ? '<button data-act="rest" data-id="'+escA(d.id)+'" style="'+SM+'">Restore</button>' : '<button data-act="arch" data-id="'+escA(d.id)+'" style="'+SM+'">Archive</button>') +
        '<button class="del" data-act="del" data-id="'+escA(d.id)+'" style="'+SM+'">Delete</button>' +
      '</td></tr>';
  });
  if(!rows.length){
    var msg = !DS.docs.length ? "No documents have been uploaded yet. Use Add a document above: pick the type, give it a title and choose the file." : (pool.length ? "No documents match these filters." : "Every document is archived. Tick Show archived to see them.");
    h = '<tr><td colspan="7" class="muted">'+msg+'</td></tr>';
  }
  $("dxBody").innerHTML = h;
  $("dxCount").textContent = rows.length + " document" + (rows.length===1?"":"s");
}

/* ---------- add a category, a type of document ---------- */
function openNewCategory(){
  var h = '<h2>Add a category</h2><div class="card" style="margin-top:10px"><p class="muted" style="margin:0 0 10px">A heading the types of document sit under, for example "Water Safety". You can add its types straight after.</p>' +
    '<div class="filters" style="display:block"><label>Name<input id="ncName" maxlength="40" placeholder="e.g. Water Safety" style="width:100%"></label></div>' +
    '<div class="addbar"><button class="primary" id="ncSave">Add category</button><button id="ncCancel">Cancel</button></div></div>';
  var m = showModal(h);
  $("ncName").focus();
  $("ncCancel").onclick = function(){ m.remove(); };
  var save = function(){
    var name = trim($("ncName").value).replace(/\s+/g, " ");
    if(!name){ toast("Type a name for it"); return; }
    var dup = null; groupNames().forEach(function(g){ if(g.toLowerCase()===name.toLowerCase()) dup = g; });
    if(dup){ m.remove(); fillAddSelects("", dup); toast('"'+dup+'" is already a category'); return; }
    var btn = $("ncSave"); btn.disabled = true; btn.textContent = "Adding…";
    sb("compliance_doc_categories?select=sort_order&sort_order=lt.9000&order=sort_order.desc&limit=1").then(function(r){
      var next = (r && r.length ? Number(r[0].sort_order) || 0 : 0) + 10;
      return sb("compliance_doc_categories", { method:"POST", prefer:"return=minimal", body:[{ name:name, sort_order:next, created_by:adminName() }] });
    }).then(function(){ return loadTypes(); }).then(function(){
      m.remove(); fillAddSelects("", name); draw(); toast('Added "'+name+'". Now add its first type');
      openNewType(name);
    }).catch(function(e){
      var t = String(e && e.message || e);
      toast(/duplicate|unique|409/i.test(t) ? "That category already exists" : "Couldn't add it: "+t);
      btn.disabled = false; btn.textContent = "Add category";
    });
  };
  $("ncSave").onclick = save;
  $("ncName").onkeydown = function(e){ if(e.key==="Enter" || e.keyCode===13) save(); };
}
function openNewType(group){
  var groups = groupNames(), g0 = group || ($("dxGroup") && $("dxGroup").value) || "";
  var h = '<h2>Add a type of document</h2><div class="card" style="margin-top:10px"><p class="muted" style="margin:0 0 10px">For a certificate or record that is not in the list, for example "Legionella risk assessment" or "Lift inspection (LOLER)". It joins the list for everyone and shows under "Not uploaded yet" until the first one is filed.</p>' +
    '<div class="filters" style="display:block">' +
    (groups.length ? '<label>Category<select id="ntGroup" style="width:100%">'+optsHtml(groups, g0)+'</select></label>' : "") +
    '<label>Name<input id="ntName" maxlength="60" placeholder="e.g. Legionella risk assessment" style="width:100%"></label>' +
    '<label>Expires automatically after (months, optional)<input id="ntMonths" type="number" min="1" max="120" step="1" placeholder="e.g. 6 for a fire drill" style="width:140px"></label>' +
    '<p class="muted" style="margin:0 0 6px;font-size:12px">When a document of this type is filed, its expiry date is set to the issue date plus this many months, and it is flagged as due 30 days before. Leave it blank if the date is different each time.</p></div>' +
    '<div class="addbar"><button class="primary" id="ntSave">Add to the list</button><button id="ntCancel">Cancel</button></div></div>';
  var m = showModal(h);
  $("ntName").focus();
  $("ntCancel").onclick = function(){ m.remove(); };
  var save = function(){
    var name = trim($("ntName").value).replace(/\s+/g, " ");
    if(!name){ toast("Type a name for it"); return; }
    if(name.length>60){ toast("Please keep the name under 60 characters"); return; }
    var cats = (typeof DOC_CATS!=="undefined") ? DOC_CATS : [], dup = null;
    cats.forEach(function(c){ if(c.toLowerCase()===name.toLowerCase()) dup = c; });
    if(dup){ m.remove(); fillAddSelects(dup); toast('"'+dup+'" is already in the list (under '+catNameOfType(dup)+')'); return; }
    var months = trim($("ntMonths").value), mn = months ? Number(months) : null;
    if(months && (!/^\d+$/.test(months) || mn<1 || mn>120)){ toast("Months must be a whole number from 1 to 120"); return; }
    var gname = $("ntGroup") ? $("ntGroup").value : "", gid = null;
    CATS.forEach(function(c){ if(c.name===gname) gid = c.id; });
    var btn = $("ntSave"); btn.disabled = true; btn.textContent = "Adding…";
    sb("compliance_doc_types?select=sort_order&sort_order=lt.9000&order=sort_order.desc&limit=1").then(function(r){
      var next = (r && r.length ? Number(r[0].sort_order) || 0 : 0) + 10;
      var row = { name:name, sort_order:next, valid_months:mn, created_by:adminName() };
      if(gid) row.category_id = gid;
      return sb("compliance_doc_types", { method:"POST", prefer:"return=minimal", body:[row] });
    }).then(function(){ return loadTypes(); }).then(function(){
      m.remove(); fillAddSelects(name, gname||undefined); if(DS.addAuto) DS.addAuto.refresh(); draw(); toast('Added "'+name+'". Now choose the file to upload');
    }).catch(function(e){
      var t = String(e && e.message || e);
      toast(/duplicate|unique|409/i.test(t) ? "That type is already in the list" : "Couldn't add it: "+t);
      btn.disabled = false; btn.textContent = "Add to the list";
    });
  };
  $("ntSave").onclick = save;
  $("ntName").onkeydown = function(e){ if(e.key==="Enter" || e.keyCode===13) save(); };
}

/* ---------- what is outstanding: add it, or say it is not needed here ---------- */
function openOutstanding(){
  var have = {};
  DS.docs.forEach(function(d){ if(!d.archived) have[d.category] = 1; });
  var cats = (typeof DOC_CATS!=="undefined") ? DOC_CATS : [];
  var out = cats.filter(function(c){ return c!=="Other" && isRequired(c) && !have[c]; });
  var off = cats.filter(function(c){ return c!=="Other" && !isRequired(c); });
  function typeId(n){ var k = String(n).toLowerCase(); for(var i=0;i<TYPES.length;i++){ if(String(TYPES[i].name).toLowerCase()===k) return TYPES[i].id; } return ""; }
  var can = TYPES.length > 0 && TYPES.some(function(t){ return t.required !== undefined; });
  function row(n, isOff){
    return '<div class="addbar" style="align-items:center"><span style="flex:1;min-width:200px"><b>'+esc(n)+'</b>'+(CATS.length ? ' <span class="muted" style="font-size:12px">'+esc(catNameOfType(n))+'</span>' : "")+'</span>' +
      (isOff ? '<button type="button" data-oa="need" data-n="'+escA(n)+'">Needed after all</button>' :
        '<button type="button" class="primary" data-oa="add" data-n="'+escA(n)+'">Add a document</button>' + (can ? '<button type="button" data-oa="skip" data-n="'+escA(n)+'">Not needed here</button>' : "")) + '</div>';
  }
  var h = '<h2>What is outstanding</h2><p class="muted" style="margin:4px 0 10px">The certificates and records the venue is expected to hold that have no document on file. Add the document, or mark it <b>Not needed here</b> to stop it showing as outstanding. Nothing already filed is touched, and you can bring a type back at any time.</p>' +
    '<div class="card">' + (out.length ? out.map(function(n){ return row(n, false); }).join("") : '<p class="muted" style="margin:0">Nothing is outstanding.</p>') + '</div>' +
    (off.length ? '<div class="card"><div class="muted" style="font-weight:700;margin-bottom:6px">Marked not needed here ('+off.length+')</div>' + off.map(function(n){ return row(n, true); }).join("") + '</div>' : "") +
    (can ? "" : '<p class="muted">Marking a type as not needed needs the latest database update, which has not been applied yet.</p>') +
    '<div class="addbar"><button id="oaClose">Close</button></div>';
  var m = showModal(h);
  $("oaClose").onclick = function(){ m.remove(); };
  Array.prototype.forEach.call(m.querySelectorAll("button[data-oa]"), function(b){
    b.onclick = function(){
      var act = b.getAttribute("data-oa"), n = b.getAttribute("data-n");
      if(act==="add"){ m.remove(); fillAddSelects(n); if(DS.addAuto) DS.addAuto.refresh(); if($("dxTitle")){ try{ $("dxTitle").scrollIntoView(); }catch(e){} $("dxTitle").focus(); } return; }
      var id = typeId(n); if(!id){ toast("Could not find that type"); return; }
      b.disabled = true;
      sb("compliance_doc_types?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ required: act==="need" } })
        .then(function(){ return loadTypes(); }).then(function(){ m.remove(); draw(); toast(act==="need" ? '"'+n+'" is back on the list' : '"'+n+'" will not be chased'); openOutstanding(); })
        .catch(function(e){ toast("Couldn't save: "+(e && e.message || e)); b.disabled = false; });
    };
  });
}

/* ---------- manage: category names, which category each type sits under, how long each type lasts ---------- */
function openManageTypes(){
  var groups = groupNames();
  var h = '<h2>Categories and types</h2><p class="muted" style="margin:4px 0 10px">Rename a category, move a type to a different category, and set the months a document of each type stays valid. When one is filed with an issue date its expiry date is filled in (issue date plus the months) and it is flagged as due 30 days before. Leave months blank if the date is different each time. Changes apply to documents filed or edited from now on; documents already on file keep their dates.</p>';
  if(!TYPES.length) h += '<div class="card"><p class="muted">The list of types could not be loaded.</p></div>';
  groups.forEach(function(g){
    var cat = null; CATS.forEach(function(c){ if(c.name===g) cat = c; });
    var ts = TYPES.filter(function(t){ return catNameOfType(t.name)===g && String(t.name).toLowerCase()!=="other"; });
    h += '<div class="card"><div class="addbar" style="align-items:center">' +
      (cat && g!=="Other" ? '<input class="mtCatName" data-id="'+escA(cat.id)+'" data-was="'+escA(cat.name)+'" value="'+escA(cat.name)+'" maxlength="40" style="font-weight:700;min-width:200px">' : '<b style="min-width:200px">'+esc(g)+'</b>') +
      (cat && g!=="Other" && !ts.length ? '<button type="button" class="del mtCatDel" data-id="'+escA(cat.id)+'" data-n="'+escA(cat.name)+'" style="'+SM+'">Delete empty category</button>' : "") + '</div>' +
      (ts.length ? ts.map(function(t){
        return '<div class="addbar" style="align-items:center"><span style="flex:1;min-width:200px">'+esc(t.name)+'</span>' +
          (groups.length ? '<select class="mtGroup" data-id="'+escA(t.id)+'" data-was="'+escA(g)+'">'+optsHtml(groups, g)+'</select>' : "") +
          '<label class="muted">Months <input class="mtMonths" data-id="'+escA(t.id)+'" data-was="'+escA(t.valid_months||"")+'" type="number" min="1" max="120" step="1" value="'+escA(t.valid_months||"")+'" style="width:80px"></label></div>';
      }).join("") : '<p class="muted" style="margin:0;font-size:13px">No types here yet.</p>') + '</div>';
  });
  h += '<div class="addbar"><button class="primary" id="mtSave">Save</button><button id="mtCancel">Cancel</button></div>';
  var m = showModal(h);
  $("mtCancel").onclick = function(){ m.remove(); };
  Array.prototype.forEach.call(m.querySelectorAll(".mtCatDel"), function(b){
    b.onclick = function(){
      if(!confirm('Delete the empty category "'+b.getAttribute("data-n")+'"?')) return;
      sb("compliance_doc_categories?id=eq."+b.getAttribute("data-id"), { method:"DELETE" })
        .then(function(){ return loadTypes(); }).then(function(){ m.remove(); fillAddSelects($("dxCat") && $("dxCat").value); draw(); toast("Deleted"); openManageTypes(); })
        .catch(function(e){ toast("Couldn't delete it: "+(e && e.message || e)); });
    };
  });
  $("mtSave").onclick = function(){
    var ops = [], bad = false, names = {};
    Array.prototype.forEach.call(m.querySelectorAll(".mtCatName"), function(el){
      var v = trim(el.value).replace(/\s+/g, " "), was = el.getAttribute("data-was");
      if(!v){ bad = "A category needs a name"; return; }
      if(names[v.toLowerCase()]){ bad = "Two categories have the same name"; return; } names[v.toLowerCase()] = 1;
      if(v!==was) ops.push({ path:"compliance_doc_categories?id=eq."+el.getAttribute("data-id"), body:{ name:v } });
    });
    var byId = {}; TYPES.forEach(function(t){ byId[t.id] = { months:null, gid:undefined }; });
    var typeChange = {};
    Array.prototype.forEach.call(m.querySelectorAll(".mtMonths"), function(el){
      var v = trim(el.value), was = el.getAttribute("data-was");
      if(v===was) return;
      if(v && (!/^\d+$/.test(v) || +v<1 || +v>120)){ bad = "Months must be a whole number from 1 to 120, or blank"; return; }
      (typeChange[el.getAttribute("data-id")] = typeChange[el.getAttribute("data-id")] || {}).valid_months = v ? Number(v) : null;
    });
    Array.prototype.forEach.call(m.querySelectorAll(".mtGroup"), function(el){
      if(el.value===el.getAttribute("data-was")) return;
      var gid = null; CATS.forEach(function(c){ if(c.name===el.value) gid = c.id; });
      (typeChange[el.getAttribute("data-id")] = typeChange[el.getAttribute("data-id")] || {}).category_id = gid;
    });
    if(bad){ toast(bad); return; }
    Object.keys(typeChange).forEach(function(id){ ops.push({ path:"compliance_doc_types?id=eq."+id, body:typeChange[id] }); });
    if(!ops.length){ m.remove(); return; }
    var btn = $("mtSave"); btn.disabled = true; btn.textContent = "Saving…";
    var chain = Promise.resolve();
    ops.forEach(function(o){ chain = chain.then(function(){ return sb(o.path, { method:"PATCH", prefer:"return=minimal", body:o.body }); }); });
    chain.then(function(){ return loadTypes(); }).then(function(){ m.remove(); fillAddSelects($("dxCat") && $("dxCat").value); if(DS.addAuto) DS.addAuto.refresh(); draw(); toast("Saved"); })
      .catch(function(e){ var t = String(e && e.message || e); toast(/duplicate|unique|409/i.test(t) ? "Two categories can't have the same name" : "Couldn't save: "+t); btn.disabled = false; btn.textContent = "Save"; });
  };
}

/* ---------- add ---------- */
function addDocument(){
  var title = trim($("dxTitle").value);
  if(!$("dxCat").value){ toast("Choose the type of document (add one with + New type)"); return; }
  if(!DS.addPick || !DS.addPick.count() || !title){ toast("Scan or choose a file and enter a title"); return; }
  var btn = $("dxUpload"); btn.disabled = true; btn.textContent = DS.addPick.count()>1 ? "Joining the pages…" : "Uploading…";
  var tags = parseTags($("dxTags").value), folder = trim($("dxFolder").value);
  var issued = $("dxIssued").value || (DS.addAuto && DS.addAuto.used() ? ymd(new Date()) : "");     // automatic expiry with no issue date counts from today, so record today as the issue date
  var row = { category:$("dxCat").value, title:title, folder:folder||null, tags:tags.length?tags:null,
    issued_date:issued||null, expiry_date:$("dxExpiry").value||null, uploaded_by:adminName(), version:1, archived:false };
  DS.addPick.fileFor(title).then(function(f){
    row.file_name = f.name; btn.textContent = "Uploading…";
    return uploadFile(f);
  }).then(function(url){
    row.file_url = url;
    return sb("compliance_documents", { method:"POST", prefer:"return=minimal", body:[row] });
  }).then(function(){
    toast("Document uploaded");
    if($("dxTitle")){ $("dxTitle").value = ""; $("dxFolder").value = ""; $("dxTags").value = ""; $("dxIssued").value = ""; $("dxExpiry").value = ""; DS.addPick.clear(); DS.addAuto.reset(); DS.addAuto.refresh(); }
    return reloadAndDraw();
  }).catch(function(e){ toast("Upload failed: "+e.message); }).then(function(){ var b = $("dxUpload"); if(b){ b.disabled = false; b.textContent = "Upload"; } });
}

/* ---------- archive / delete ---------- */
function setArchived(id, on){
  var d = byId(id); if(!d) return;
  sb("compliance_documents?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ archived:!!on } })
    .then(function(){ toast(on ? "Archived" : "Restored"); return reloadAndDraw(); })
    .catch(function(e){ toast("Failed: "+e.message); });
}
function deleteDoc(id){
  var d = byId(id); if(!d) return;
  if(!confirm('Delete "'+d.title+'"'+((d.version||1)>1?' (v'+d.version+')':'')+'? This cannot be undone. To keep it on file without it showing, use Archive instead.')) return;
  sb("compliance_documents?id=eq."+id, { method:"DELETE" })
    .then(function(){ toast("Deleted"); return reloadAndDraw(); })
    .catch(function(e){ toast("Failed: "+e.message); });
}

/* ---------- version history ---------- */
function chainFor(d){
  var root = d, guard = 0, nextOf = {};
  DS.docs.forEach(function(x){ if(x.replaces_id && !nextOf[x.replaces_id]) nextOf[x.replaces_id] = x; });
  while(root.replaces_id && byId(root.replaces_id) && guard++ < 100) root = byId(root.replaces_id);
  var list = [root], cur = root; guard = 0;
  while(nextOf[cur.id] && guard++ < 100){ cur = nextOf[cur.id]; list.push(cur); }
  return list;
}

/* ---------- pop-ups ---------- */
function openDetail(id){
  var d = byId(id); if(!d) return;
  var chain = chainFor(d).reverse();
  var s = docState(d);
  var h = '<h2>'+esc(d.title)+((d.version||1)>1?' <span class="muted" style="font-size:15px">v'+esc(d.version)+'</span>':'')+'</h2>' +
    '<div class="detail" style="margin-top:10px">' +
    (CATS.length ? kvRow("Category", esc(catNameOfType(d.category))) : "") + kvRow("Type", esc(d.category)) + kvRow("Folder", d.folder ? esc(d.folder) : "Unfiled") +
    kvRow("Tags", tagsOf(d).length ? tagsOf(d).map(function(t){ return tagChip(t,false); }).join("") : "None") +
    kvRow("Status", d.archived ? '<span class="pill none">Archived</span>' : '<span class="pill '+(s==="soon"?"expiring":s)+'">'+esc(STATE_LBL[s])+'</span>') +
    kvRow("Issued", esc(fmtDate(d.issued_date))) + kvRow("Expires", esc(fmtDate(d.expiry_date))) +
    kvRow("Uploaded", esc((d.uploaded_at||d.created_at) ? fmtDT(d.uploaded_at||d.created_at) : "—") + (d.uploaded_by ? " by "+esc(d.uploaded_by) : "")) +
    kvRow("File", d.file_url ? '<a href="'+escA(safeUrl(d.file_url))+'" target="_blank">'+esc(d.file_name||"View")+'</a>' : "—") +
    '</div>' +
    '<h3 style="margin:16px 0 8px;font-size:15px">Version history</h3>';
  if(chain.length < 2){
    h += '<p class="muted" style="margin:0">This is the only version so far. Use New version when the certificate is renewed: the old one is archived and kept here.</p>';
  } else {
    h += '<div class="tablewrap"><table><thead><tr><th>Version</th><th>Issued</th><th>Expires</th><th>Uploaded</th><th>File</th></tr></thead><tbody>';
    chain.forEach(function(x){
      var cur = (x.id===d.id);
      h += '<tr'+(cur?' style="background:#fff"':'')+'><td><b>v'+esc(x.version||1)+'</b> '+(x.archived?'<span class="pill none">Archived</span>':'<span class="pill valid">Current</span>')+(cur?' <span class="muted">(this one)</span>':'')+'</td>' +
        '<td>'+esc(fmtDate(x.issued_date))+'</td><td>'+esc(fmtDate(x.expiry_date))+'</td><td>'+esc((x.uploaded_at||x.created_at) ? fmtDate(x.uploaded_at||x.created_at) : "—")+'</td>' +
        '<td>'+(x.file_url?'<a href="'+escA(safeUrl(x.file_url))+'" target="_blank">'+esc(x.file_name||"View")+'</a>':'—')+'</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '<div class="addbar" style="margin-top:14px"><button data-m="edit">Edit</button><button data-m="newver">New version</button>' +
    '<button data-m="'+(d.archived?"rest":"arch")+'">'+(d.archived?"Restore":"Archive")+'</button><button class="del" data-m="del">Delete</button><button data-m="close">Close</button></div>';
  var m = showModal(h, true);
  Array.prototype.forEach.call(m.querySelectorAll("button[data-m]"), function(b){
    b.onclick = function(){
      var k = b.getAttribute("data-m");
      m.remove();
      if(k==="edit") openEdit(id);
      else if(k==="newver") openNewVersion(id);
      else if(k==="arch") setArchived(id, true);
      else if(k==="rest") setArchived(id, false);
      else if(k==="del") deleteDoc(id);
    };
  });
}

function openEdit(id){
  var d = byId(id); if(!d) return;
  var h = '<h2>Edit document</h2><div class="card" style="margin-top:10px">' +
    '<div class="filters" style="display:block">' +
    '<label>Title<input id="exTitle" value="'+escA(d.title)+'" style="width:100%"></label>' +
    '<label>Category<select id="exGroup" style="width:100%"></select></label>' +
    '<label>Type of document<select id="exCat" style="width:100%"></select></label>' +
    '<label>Folder<input id="exFolder" list="dxFolderList" value="'+escA(d.folder||"")+'" placeholder="Leave blank for Unfiled" style="width:100%"></label>' +
    '<label>Tags (separated by commas)<input id="exTags" value="'+escA(tagsOf(d).join(", "))+'" style="width:100%"></label>' +
    '<label>Issued<input id="exIssued" type="date" value="'+escA(d.issued_date||"")+'"></label>' +
    '<label>Expires<input id="exExpiry" type="date" value="'+escA(d.expiry_date||"")+'"></label>' +
    '<div class="muted" id="exAuto" style="font-size:12px;margin:-4px 0 8px"></div>' +
    '</div>' +
    '<p class="muted" style="margin:0 0 10px">To change the file itself, use New version so the old one is kept.</p>' +
    '<div class="addbar"><button class="primary" id="exSave">Save</button><button id="exCancel">Cancel</button></div></div>';
  var m = showModal(h);
  fillPair($("exGroup"), $("exCat"), d.category);
  /* nothing changes until the issue date or the type is changed: fixing a title must not move the expiry */
  var ea = wireAuto(function(){ return $("exCat").value; }, $("exIssued"), $("exExpiry"), $("exAuto"));
  var eaOn = function(){ ea.refresh(); };
  $("exIssued").addEventListener("change", eaOn); $("exCat").onchange = eaOn;
  $("exGroup").onchange = function(){ fillPair($("exGroup"), $("exCat"), ""); eaOn(); };
  $("exCancel").onclick = function(){ m.remove(); };
  $("exSave").onclick = function(){
    var title = trim($("exTitle").value);
    if(!title){ toast("Enter a title"); return; }
    var tags = parseTags($("exTags").value), folder = trim($("exFolder").value);
    var btn = $("exSave"); btn.disabled = true;
    sb("compliance_documents?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ title:title, category:$("exCat").value, folder:folder||null, tags:tags.length?tags:null, issued_date:$("exIssued").value||null, expiry_date:$("exExpiry").value||null } })
      .then(function(){ m.remove(); toast("Saved"); return reloadAndDraw(); })
      .catch(function(e){ toast("Failed: "+e.message); btn.disabled = false; });
  };
}

function openNewVersion(id){
  var d = byId(id); if(!d) return;
  var nv = (d.version||1) + 1;
  var h = '<h2>New version of "'+esc(d.title)+'"</h2>' +
    '<p class="muted" style="margin:4px 0 10px">This adds v'+nv+' with the same type, folder and tags, and archives v'+esc(d.version||1)+'. The old file stays in the version history.</p>' +
    '<div class="card"><div class="filters" style="display:block">' +
    '<label>New file</label>'+pickerHtml("nv") +
    '<label>Issued<input id="nvIssued" type="date"></label>' +
    '<label>Expires<input id="nvExpiry" type="date"></label>' +
    '<div class="muted" id="nvAuto" style="font-size:12px;margin:-4px 0 8px"></div></div>' +
    '<div class="addbar"><button class="primary" id="nvSave">Upload v'+nv+'</button><button id="nvCancel">Cancel</button></div></div>';
  var m = showModal(h);
  var npk = makePicker("nv");
  var na = wireAuto(function(){ return d.category; }, $("nvIssued"), $("nvExpiry"), $("nvAuto")); na.refresh();
  $("nvCancel").onclick = function(){ m.remove(); };
  $("nvSave").onclick = function(){
    if(!npk.count()){ toast("Scan or choose the new file"); return; }
    var btn = $("nvSave"); btn.disabled = true; btn.textContent = npk.count()>1 ? "Joining the pages…" : "Uploading…";
    var row = { category:d.category, title:d.title, folder:d.folder||null, tags:tagsOf(d).length?tagsOf(d):null, version:nv, replaces_id:d.id, archived:false,
      issued_date:$("nvIssued").value||(na.used() ? ymd(new Date()) : null), expiry_date:$("nvExpiry").value||null, uploaded_by:adminName() };
    npk.fileFor(d.title).then(function(f){
      row.file_name = f.name; btn.textContent = "Uploading…";
      return uploadFile(f);
    }).then(function(url){
      row.file_url = url;
      return sb("compliance_documents", { method:"POST", prefer:"return=representation", body:[row] });
    }).then(function(){
      return sb("compliance_documents?id=eq."+id, { method:"PATCH", prefer:"return=minimal", body:{ archived:true } });
    }).then(function(){
      m.remove(); toast("v"+nv+" uploaded; the old version is archived"); return reloadAndDraw();
    }).catch(function(e){ toast("Failed: "+e.message); btn.disabled = false; btn.textContent = "Upload v"+nv; });
  };
}

/* ---------- CSV ---------- */
function exportCsv(){
  var rows = [["Category","Type","Title","Version","Folder","Tags","Status","Archived","Issued","Expires","File"]];
  DS.visible.forEach(function(d){
    rows.push([catNameOfType(d.category), d.category, d.title, d.version||1, d.folder||"", tagsOf(d).join("; "), STATE_LBL[docState(d)], d.archived?"Yes":"No", d.issued_date||"", d.expiry_date||"", d.file_url||""]);
  });
  csvDownload("compliance-documents-"+ymd(new Date())+".csv", rows);
}

MODULES.documents = { render:render, refresh:refresh };
})();
