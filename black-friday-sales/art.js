/* Gift voucher artwork (Black Horse Beamish).
 *
 * A voucher is 210 x 99 mm, front and back. This draws both at 300 dpi, lays two on a portrait A4 sheet with a border and cutting lines (that is all that fits),
 * and writes the PDF. Everything is drawn in the browser, so what is on screen is what prints.
 *
 * Brand: Orpheus Pro headings are pictures (art/*.png, the font itself is licensed and never goes on the web); Raleway for everything else.
 * Black Horse Beamish logo in white on the dark front and the Dark Green back, never the emblem on a dark background.
 *
 * Sheet layout (mm, portrait A4 210 x 297): two vouchers side by side, each turned on its side:  5..104 and 106..205 across, 43.5..253.5 down.
 * Back sheets: the back of a card sits behind its front. "long" = you turn the sheet over like a page (side to side), "short" = like a calendar (top to bottom).
 */
(function (root) {
  "use strict";
  var DPI = 300, MM = DPI / 25.4;
  var VW = Math.round(210 * MM), VH = Math.round(99 * MM);           // a voucher: 2480 x 1169
  var PW = Math.round(210 * MM), PH = Math.round(297 * MM);          // a portrait A4 sheet: 2480 x 3508
  var GREEN = "#4D604F", OLIVE = "#CCCDB4";
  var PHONE = "01207 232 569", SITE = "blackhorsebeamish.co.uk";
  var LOGO = "../menu-brochure/img/logo-white.png", PHOTOS = "../black-friday/img/";
  // the picture behind each voucher; anything not listed uses the first picture the voucher already has on the Black Friday page
  var PHOTO = {
    stay:    { f: "stay.jpg",    fy: 0.55 },
    hottub:  { f: "hottub2.jpg", fy: 0.45 },
    tea:     { f: "tea.jpg",     fy: 0.42 },
    steak:   { f: "steak.jpg",   fy: 0.62 },
    sunday:  { f: "sunday.jpg",  fy: 0.72 },
    money50: { f: "house.jpg",   fy: 0.5 },
    money:   { f: "gift.jpg",    fy: 0.5 }
  };
  var ENT = {
    stay:   "an overnight stay for two in a Red Row Deluxe Double room, with dinner for two and breakfast for two",
    hottub: "a night in our hot tub suite with breakfast, prosecco and a romantic upgrade",
    tea:    "afternoon tea for two people",
    steak:  "a steak for two: one steak each, with two sides and one sauce each",
    sunday: "Sunday lunch for two people, with a bottle of wine to share"
  };

  var cache = {};
  function img(src) {
    return cache[src] || (cache[src] = new Promise(function (res, rej) {
      var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { delete cache[src]; rej(new Error("Could not load " + src)); }; i.src = src;
    }));
  }
  var fontsReady = null;
  function ready() {
    if (!fontsReady) fontsReady = Promise.all(["400", "500", "600", "700"].map(function (w) { return document.fonts.load(w + " 40px Raleway"); })).then(function () { return document.fonts.ready; });
    return fontsReady;
  }
  function font(weight, mm) { return weight + " " + Math.round(mm * MM) + "px Raleway, 'Helvetica Neue', Arial, sans-serif"; }
  function newCanvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; c.style.fontVariantNumeric = "lining-nums"; c.style.fontFeatureSettings = '"lnum"'; return c; }   // Raleway's own figures are old-style (the 7 and 9 drop below the line): lining ones read better in a code and a phone number
  function cover(ctx, im, x, y, w, h, fx, fy) {
    var s = Math.max(w / im.width, h / im.height), dw = im.width * s, dh = im.height * s;
    ctx.drawImage(im, x - (dw - w) * fx, y - (dh - h) * fy, dw, dh);
  }
  /** Capitals with space between the letters, drawn one at a time (canvas has no reliable letter-spacing). Returns the width. */
  function tracked(ctx, text, x, y, space, align) {
    var i, w = 0, ws = [];
    for (i = 0; i < text.length; i++) { ws[i] = ctx.measureText(text[i]).width; w += ws[i] + (i < text.length - 1 ? space : 0); }
    var cx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    for (i = 0; i < text.length; i++) { ctx.fillText(text[i], cx, y); cx += ws[i] + space; }
    return w;
  }
  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/).filter(Boolean), lines = [], line = "";
    words.forEach(function (w) { var t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line); return lines;
  }
  function lowerFirst(s) { s = String(s || ""); return s.charAt(0).toLowerCase() + s.slice(1); }
  function niceDate(ymd) { return ymd ? new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }) : ""; }
  function gbp(n) { n = Number(n || 0); return "£" + n.toLocaleString("en-GB", { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function photoFor(p) {
    var o = PHOTO[p.key]; if (o) return { src: PHOTOS + o.f, fy: o.fy };
    var first = String(p.photo || "").split(",")[0].trim();
    return { src: PHOTOS + (first || (p.kind === "money" ? "gift.jpg" : "hero.jpg")), fy: 0.5 };
  }

  // ------------------------------------------------------------------ the front: the picture, the logo, "Gift Voucher"
  async function drawFront(p) {
    await ready();
    var c = newCanvas(VW, VH), x = c.getContext("2d"), ph = photoFor(p);
    var photo = await img(ph.src), logo = await img(LOGO), title = await img("art/gift-voucher.png");
    x.fillStyle = "#1c1c1c"; x.fillRect(0, 0, VW, VH);
    cover(x, photo, 0, 0, VW, VH, 0.5, ph.fy);
    var g = x.createLinearGradient(0, 0, VW, 0);                                    // a dark panel down the left, as on the menu brochure cover
    g.addColorStop(0, "rgba(0,0,0,.80)"); g.addColorStop(0.34, "rgba(0,0,0,.58)"); g.addColorStop(0.72, "rgba(0,0,0,.06)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, VW, VH);
    var g2 = x.createLinearGradient(0, VH * 0.6, 0, VH); g2.addColorStop(0, "rgba(0,0,0,0)"); g2.addColorStop(1, "rgba(0,0,0,.42)"); x.fillStyle = g2; x.fillRect(0, VH * 0.6, VW, VH * 0.4);
    var lw = 50 * MM, lh = logo.height / logo.width * lw;
    x.drawImage(logo, 12 * MM, 10 * MM, lw, lh);
    x.fillStyle = "rgba(255,255,255,.75)"; x.fillRect(12 * MM, 10 * MM + lh + 4 * MM, 88 * MM, 0.3 * MM);
    x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(600, 2.9); x.textBaseline = "alphabetic";
    tracked(x, "BEAMISH  |  RED ROW ESTATE", 12 * MM, 44 * MM, 0.75 * MM, "left");
    var th = 20 * MM, tw = title.width / title.height * th;
    x.drawImage(title, 12 * MM, 48 * MM, tw, th);
    if (p.kind === "money" && p.face_value) {
      var amt = null; try { amt = await img("art/amt-" + Math.round(Number(p.face_value)) + ".png"); } catch (e) { amt = null; }
      var ah = 13 * MM, ay = 74 * MM;
      if (amt) { var aw = amt.width / amt.height * ah; x.drawImage(amt, 12 * MM, ay, aw, ah); x.fillStyle = "#fff"; x.font = font(500, 3.5); x.fillText("to spend on anything at Black Horse Beamish", 12 * MM + aw + 7 * MM, ay + ah - 3.2 * MM); }
      else { x.fillStyle = "#fff"; x.font = font(600, 8); x.fillText(gbp(p.face_value), 12 * MM, ay + ah - 1 * MM); x.font = font(500, 3.5); x.fillText("to spend on anything at Black Horse Beamish", 12 * MM + 40 * MM, ay + ah - 3.2 * MM); }
    } else {
      x.fillStyle = "#fff"; x.font = font(600, 4.5);
      var lines = wrap(x, p.title, 134 * MM); if (lines.length > 2) { x.font = font(600, 3.9); lines = wrap(x, p.title, 134 * MM); }
      var y = 79 * MM; lines.slice(0, 3).forEach(function (l) { x.fillText(l, 12 * MM, y); y += 6 * MM; });
      if (p.subtitle) { x.fillStyle = "rgba(255,255,255,.9)"; x.font = font(400, 3.3); x.fillText(p.subtitle, 12 * MM, Math.min(y + 0.5 * MM, 93 * MM)); }
    }
    x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(600, 2.6);
    tracked(x, SITE.toUpperCase(), VW - 12 * MM, VH - 8 * MM, 0.55 * MM, "right");
    return c;
  }

  // ------------------------------------------------------------------ the back: code, how to book, terms
  function termsFor(p, S) {
    var t = [];
    t.push(p.kind === "stay" ? "Valid for stays until " + niceDate(S.stay_book_by) + ". The stay itself must be on or before this date, so please book a date that falls within it." : "Valid for " + S.expiry_months + " months from the date of purchase.");
    if (p.kind === "money") t.push("Gift vouchers must be used in one transaction.");
    t.push("Vouchers can only be used at Black Horse Beamish.");
    t.push("All vouchers are for new bookings only.");
    String(S.terms_extra || "").split(/\n+/).forEach(function (l) { l = l.trim(); if (l) t.push(l); });
    return t;
  }
  function leadFor(p) {
    if (p.kind === "money" && p.face_value) return "This Gift Voucher is worth " + gbp(p.face_value) + " to spend on anything at Black Horse Beamish. It must be used in one transaction.";
    return "This Gift Voucher entitles the bearer to " + (ENT[p.key] || lowerFirst(p.title)) + " at Black Horse Beamish.";
  }
  async function drawBack(p, code, S) {
    await ready();
    var c = newCanvas(VW, VH), x = c.getContext("2d"), logo = await img(LOGO);
    x.fillStyle = GREEN; x.fillRect(0, 0, VW, VH);
    var lw = 50 * MM, lh = logo.height / logo.width * lw;
    x.drawImage(logo, 12 * MM, 10 * MM, lw, lh);
    x.textBaseline = "alphabetic";
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "VOUCHER CODE", VW - 12 * MM, 12.5 * MM, 0.7 * MM, "right");
    x.fillStyle = "#fff"; x.font = font(700, 8); tracked(x, String(code || "GV-XXXX-XXXX"), VW - 12 * MM, 25.5 * MM, 0.75 * MM, "right");
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 31 * MM, VW - 24 * MM, 0.25 * MM);
    // left: what it is for, and how to book (shrinks a little if the wording is long)
    var colW = 116 * MM, size = 3.3, ly, lead = leadFor(p), book = "To book, please phone us on " + PHONE + " and quote your voucher code. Bookings are made by phone only: we will arrange the date and time with you on the phone.";
    for (var tries = 0; tries < 12; tries++) {
      x.font = font(500, size); var a = wrap(x, lead, colW), b = wrap(x, book, colW), lh2 = size * 1.5;
      ly = 40 + a.length * lh2 + 3 + b.length * lh2; if (ly <= 71) break; size *= 0.95;
    }
    x.fillStyle = "#fff"; x.font = font(500, size);
    var y = 40 * MM, lh3 = size * 1.5 * MM;
    wrap(x, lead, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    y += 3 * MM; wrap(x, book, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    // right: contact
    var rx = 142 * MM;
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "TO BOOK, PLEASE CALL", rx, 40 * MM, 0.6 * MM, "left");
    x.fillStyle = "#fff"; x.font = font(700, 6.2); x.fillText(PHONE, rx, 49.5 * MM);
    x.font = font(400, 2.9); x.fillStyle = "rgba(255,255,255,.92)";
    x.fillText("Red Row Estate, Beamish,", rx, 57 * MM); x.fillText("County Durham, DH9 0RW", rx, 61 * MM); x.fillText(SITE, rx, 65.5 * MM);
    // terms across the bottom, in two columns
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 72 * MM, VW - 24 * MM, 0.25 * MM);
    x.fillStyle = OLIVE; x.font = font(700, 2.5); tracked(x, "TERMS AND CONDITIONS", 12 * MM, 77.5 * MM, 0.6 * MM, "left");
    var terms = termsFor(p, S), cw2 = 89 * MM, fs = 2.7, cols;
    for (var k = 0; k < 10; k++) {
      x.font = font(400, fs); var items = terms.map(function (t) { return wrap(x, "• " + t, cw2); }), total = items.reduce(function (n, l) { return n + l.length; }, 0), half = 0, acc = 0;
      cols = [[], []]; items.forEach(function (it, i) { if (acc >= total / 2 && cols[1].length === 0 && i > 0) half = 1; cols[half].push(it); acc += it.length; });
      var rows = Math.max(cols[0].reduce(function (n, l) { return n + l.length; }, 0), cols[1].reduce(function (n, l) { return n + l.length; }, 0));
      if (80.8 + rows * fs * 1.4 <= 95.5) break; fs *= 0.95;
    }
    x.fillStyle = "rgba(255,255,255,.95)"; x.font = font(400, fs);
    [12 * MM, 12 * MM + 97 * MM].forEach(function (cx, ci) { var yy = 82 * MM; cols[ci].forEach(function (it) { it.forEach(function (l, li) { x.fillText(li ? "  " + l : l, cx, yy); yy += fs * 1.4 * MM; }); }); });
    return c;
  }

  // ------------------------------------------------------------------ a sheet: two vouchers on an A4 page with cutting lines
  function sheet(side, slots, o) {
    o = o || {};
    var c = newCanvas(PW, PH), x = c.getContext("2d"), flip = o.flip === "short" ? "short" : "long", backLong = side === "back" && flip === "long";
    x.fillStyle = "#fff"; x.fillRect(0, 0, PW, PH);
    [0, 1].forEach(function (i) {
      var src = slots[i]; if (!src) return;
      var col = backLong ? 1 - i : i, cx = (5 + col * 101 + 49.5) * MM, cy = 148.5 * MM;
      x.save(); x.translate(cx, cy); x.rotate(backLong ? Math.PI / 2 : -Math.PI / 2); x.drawImage(src, -VW / 2, -VH / 2); x.restore();
    });
    // faint dashed lines to cut along, in the margins, in line with the edges of the cards
    x.save(); x.strokeStyle = "#B4B4B4"; x.lineWidth = Math.max(1, 0.2 * MM); x.setLineDash([1.6 * MM, 1.2 * MM]);
    function line(x1, y1, x2, y2) { x.beginPath(); x.moveTo(x1 * MM, y1 * MM); x.lineTo(x2 * MM, y2 * MM); x.stroke(); }
    [5, 104, 106, 205].forEach(function (vx) { line(vx, 30, vx, 43.5); line(vx, 253.5, vx, 267); });
    [43.5, 253.5].forEach(function (hy) { line(0, hy, 4, hy); line(206, hy, 210, hy); line(104, hy, 106, hy); });
    x.restore();
    x.fillStyle = "#555"; x.textBaseline = "alphabetic"; x.font = font(700, 2.8); tracked(x, "BLACK HORSE BEAMISH  |  GIFT VOUCHERS", PW / 2, 14 * MM, 0.5 * MM, "center");
    x.fillStyle = "#777"; x.font = font(500, 2.7);
    var l1 = (o.info || "") + (o.info ? "  ·  " : "") + (side === "front" ? "FRONT" : "BACK"), l2 = side === "front" ? "Cut along the dashed lines. Print the backs on the other side." : (flip === "long" ? "Turn the sheet over like a page, then print. Cut along the dashed lines." : "Turn the sheet over top to bottom, then print. Cut along the dashed lines.");
    x.textAlign = "center"; x.fillText(l1, PW / 2, 20.5 * MM); x.fillText(l2, PW / 2, 25 * MM); x.textAlign = "left";
    return c;
  }
  function toBlob(canvas, q) { return new Promise(function (res, rej) { canvas.toBlob(function (b) { b ? res(b) : rej(new Error("Could not make the picture.")); }, "image/jpeg", q || 0.92); }); }
  function thumb(canvas, w) { var t = newCanvas(w, Math.round(canvas.height * w / canvas.width)); t.getContext("2d").drawImage(canvas, 0, 0, t.width, t.height); return t; }
  function blobToB64(b) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(",")[1]); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(b); }); }

  // ------------------------------------------------------------------ a PDF of A4 pages, each a JPEG (identical pictures are stored once)
  function pdf(pages, title) {
    var enc = new TextEncoder(), parts = [], off = 0, offsets = [];
    function put(d) { var b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); off += b.length; }
    function begin(n) { offsets[n] = off; put(n + " 0 obj\n"); }
    var uniq = [], idxOf = new Map();
    pages.forEach(function (p) { if (!idxOf.has(p)) { idxOf.set(p, uniq.length); uniq.push(p); } });
    var nImg = uniq.length, firstImg = 3, firstPage = firstImg + nImg, total = 2 + nImg + pages.length * 2;
    put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    begin(1); put("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    begin(2); put("<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map(function (_, i) { return (firstPage + i * 2) + " 0 R"; }).join(" ") + "] >>\nendobj\n");
    uniq.forEach(function (u, i) {
      begin(firstImg + i); put("<< /Type /XObject /Subtype /Image /Width " + u.w + " /Height " + u.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + u.bytes.length + " >>\nstream\n"); put(u.bytes); put("\nendstream\nendobj\n");
    });
    pages.forEach(function (p, i) {
      var pn = firstPage + i * 2, cn = pn + 1, content = "q 595.276 0 0 841.89 0 0 cm /Im Do Q";
      begin(pn); put("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Resources << /XObject << /Im " + (firstImg + idxOf.get(p)) + " 0 R >> >> /Contents " + cn + " 0 R >>\nendobj\n");
      begin(cn); put("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream\nendobj\n");
    });
    var xref = off; put("xref\n0 " + (total + 1) + "\n0000000000 65535 f \n");
    for (var n = 1; n <= total; n++) put(("0000000000" + offsets[n]).slice(-10) + " 00000 n \n");
    put("trailer\n<< /Size " + (total + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
  }

  root.GVArt = { MM: MM, VW: VW, VH: VH, PW: PW, PH: PH, ready: ready, drawFront: drawFront, drawBack: drawBack, sheet: sheet, toBlob: toBlob, blobToB64: blobToB64, thumb: thumb, pdf: pdf, leadFor: leadFor, termsFor: termsFor };
})(window);
