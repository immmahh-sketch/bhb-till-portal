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
  /** A short message on the front, in a dark panel to the right of the "Gift Voucher" heading (clear of the logo, the heading, the for/from tag and the amount line). */
  function frontMessage(x, text) {
    var t = String(text || "").replace(/\s+/g, " ").trim(); if (!t) return;
    var bx = 146 * MM, bw = 52 * MM, by = 36 * MM, bh = 34 * MM, pad = 3.4 * MM, size = 3.6, lines = [], lh = 1.42;
    for (var i = 0; i < 14; i++) { x.font = font(500, size); lines = wrap(x, t, bw - 2 * pad); if (lines.length * size * lh * MM <= bh - 2 * pad || size <= 2.3) break; size *= 0.93; }
    x.fillStyle = "rgba(0,0,0,.48)"; x.fillRect(bx, by, bw, bh);
    x.fillStyle = OLIVE; x.fillRect(bx, by, 0.7 * MM, bh);
    x.fillStyle = "#fff"; x.textBaseline = "alphabetic"; x.font = font(500, size);
    var ty = by + (bh - (lines.length - 1) * size * lh * MM) / 2 + size * 0.35 * MM;
    lines.slice(0, 8).forEach(function (l) { x.fillText(l, bx + pad, ty); ty += size * lh * MM; });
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
  /** The part of every front that is the same: the picture, the dark panel, the logo, "Gift Voucher". */
  function frontTop(x, photo, fy, logo, title) {
    x.fillStyle = "#1c1c1c"; x.fillRect(0, 0, VW, VH);
    cover(x, photo, 0, 0, VW, VH, 0.5, fy);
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
  }
  async function drawFront(p) {
    await ready();
    var c = newCanvas(VW, VH), x = c.getContext("2d"), ph = photoFor(p);
    var photo = await img(ph.src), logo = await img(LOGO), title = await img("art/gift-voucher.png");
    frontTop(x, photo, ph.fy, logo, title);
    if (p.variable) {
      var by = 77.5 * MM, bh = 12 * MM, bw = 50 * MM;
      x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(700, 2.5); tracked(x, "VALUE", 12 * MM, by - 2.4 * MM, 0.6 * MM, "left");
      x.fillStyle = "#F8F8F8"; x.fillRect(12 * MM, by, bw, bh); x.strokeStyle = OLIVE; x.lineWidth = 0.3 * MM; x.strokeRect(12 * MM, by, bw, bh);
      if (p.sold_amount) { x.fillStyle = "#262626"; x.font = font(700, 6.2); x.fillText(gbp(p.sold_amount), 15 * MM, by + bh - 3 * MM); }
      else { x.fillStyle = "#9A9A9A"; x.font = font(600, 6.2); x.fillText("\u00a3", 15 * MM, by + bh - 3 * MM); }
      x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(500, 3.3); x.fillText("to spend on anything at Black Horse Beamish", 12 * MM + bw + 7 * MM, by + bh - 3.6 * MM);
    } else if (p.kind === "money" && p.face_value) {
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
    if (p.message) frontMessage(x, p.message);
    x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(600, 2.6);
    tracked(x, SITE.toUpperCase(), VW - 12 * MM, VH - 8 * MM, 0.55 * MM, "right");
    return c;
  }

  // ------------------------------------------------------------------ the back: code, how to book, expiry box, terms
  function termsFor(p, S) {
    var t = [];
    if (p.kind === "stay" && p.channel !== "gift") t.push("Valid for stays until " + niceDate(S.stay_book_by) + ". The stay itself must be on or before this date, so please book a date that falls within it.");
    (p.conditions || []).forEach(function (c) { t.push(String(c)); });
    if (p.kind === "money") t.push("Gift vouchers must be used in one transaction.");
    t.push("Vouchers can only be used at Black Horse Beamish.");
    t.push("All vouchers are for new bookings only.");
    String(S.terms_extra || "").split(/\n+/).forEach(function (l) { l = l.trim(); if (l) t.push(l); });
    return t;
  }
  function leadFor(p) {
    if (p.variable) return "This Gift Voucher can be spent on anything at Black Horse Beamish, up to the value written on the front. It must be used in one transaction.";
    if (p.kind === "money" && p.face_value) return "This Gift Voucher is worth " + gbp(p.face_value) + " to spend on anything at Black Horse Beamish. It must be used in one transaction.";
    if (p.entitlement) return "This Gift Voucher entitles the bearer to " + p.entitlement + (/Black Horse Beamish/.test(p.entitlement) ? "." : " at Black Horse Beamish.");
    return "This Gift Voucher entitles the bearer to " + (ENT[p.key] || lowerFirst(p.title)) + " at Black Horse Beamish.";
  }
  /** The two columns of terms: whole conditions kept together, split where the columns come out most even. */
  function splitCols(items) {
    var n = items.length, best = 0, bestCost = 1e9, i, a, b, j;
    for (i = 0; i <= n; i++) { a = 0; b = 0; for (j = 0; j < n; j++) { if (j < i) a += items[j].length; else b += items[j].length; } if (Math.max(a, b) < bestCost) { bestCost = Math.max(a, b); best = i; } }
    return [items.slice(0, best), items.slice(best)];
  }
  async function drawBack(p, code, S, exp) {
    await ready();
    var c = newCanvas(VW, VH), x = c.getContext("2d"), logo = await img(LOGO);
    x.fillStyle = GREEN; x.fillRect(0, 0, VW, VH);
    var lw = 50 * MM, lh = logo.height / logo.width * lw;
    x.drawImage(logo, 12 * MM, 10 * MM, lw, lh);
    x.textBaseline = "alphabetic";
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "VOUCHER CODE", VW - 12 * MM, 12.5 * MM, 0.7 * MM, "right");
    x.fillStyle = "#fff"; x.font = font(700, 8); tracked(x, String(code || "GV-XXXX-XXXX"), VW - 12 * MM, 25.5 * MM, 0.75 * MM, "right");
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 29 * MM, VW - 24 * MM, 0.25 * MM);
    // left: what it is for, and how to book (shrinks a little if the wording is long)
    var colW = 116 * MM, size = 3.3, lead = leadFor(p), book = "To book, please phone us on " + PHONE + " and quote your voucher code. Bookings are made by phone only: we will arrange the date and time with you on the phone.";
    for (var tries = 0; tries < 14; tries++) {
      x.font = font(500, size); var a = wrap(x, lead, colW), b = wrap(x, book, colW), lh2 = size * 1.5;
      if (36.5 + (a.length - 1) * lh2 + 3 + b.length * lh2 <= 63) break; size *= 0.95;
    }
    x.fillStyle = "#fff"; x.font = font(500, size);
    var y = 36.5 * MM, lh3 = size * 1.5 * MM;
    wrap(x, lead, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    y += 3 * MM; wrap(x, book, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    // right: contact
    var rx = 142 * MM;
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "TO BOOK, PLEASE CALL", rx, 36.5 * MM, 0.6 * MM, "left");
    x.fillStyle = "#fff"; x.font = font(700, 6.2); x.fillText(PHONE, rx, 46 * MM);
    x.font = font(400, 2.9); x.fillStyle = "rgba(255,255,255,.92)";
    x.fillText("Red Row Estate, Beamish,", rx, 53 * MM); x.fillText("County Durham, DH9 0RW", rx, 57 * MM); x.fillText(SITE, rx, 61.5 * MM);
    // bottom: the expiry date box (written in by hand when the voucher is bought), and the terms
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 66 * MM, VW - 24 * MM, 0.25 * MM);
    x.fillStyle = OLIVE; x.font = font(700, 2.5); tracked(x, exp ? "VALID UNTIL" : "EXPIRY DATE", 12 * MM, 71.8 * MM, 0.6 * MM, "left");
    x.fillStyle = "#F8F8F8"; x.fillRect(12 * MM, 74.5 * MM, 40 * MM, 12 * MM); x.strokeStyle = OLIVE; x.lineWidth = 0.3 * MM; x.strokeRect(12 * MM, 74.5 * MM, 40 * MM, 12 * MM);
    if (exp) {
      var ds0 = niceDate(exp), dsz0 = 4.3; x.fillStyle = "#262626"; for (var d0 = 0; d0 < 10; d0++) { x.font = font(700, dsz0); if (x.measureText(ds0).width <= 36 * MM) break; dsz0 *= 0.93; }
      x.fillText(ds0, 14 * MM, 82.3 * MM);
      x.fillStyle = "rgba(255,255,255,.85)"; x.font = font(400, 2.4); x.fillText("Please use it by this date", 12 * MM, 90.6 * MM);
    } else {
      x.fillStyle = "#B4B4B4"; x.font = font(500, 2.6); x.fillText("dd / mm / yyyy", 15 * MM, 82.2 * MM);
      x.fillStyle = "rgba(255,255,255,.85)"; x.font = font(400, 2.4); x.fillText("Write the date it expires in the box", 12 * MM, 90.6 * MM);
    }
    x.fillStyle = OLIVE; x.font = font(700, 2.5); tracked(x, "TERMS AND CONDITIONS", 60 * MM, 71.8 * MM, 0.6 * MM, "left");
    var terms = termsFor(p, S), cw2 = 66 * MM, fs = 2.7, cols = [[], []];
    for (var k = 0; k < 14; k++) {
      x.font = font(400, fs); var items = terms.map(function (t) { return wrap(x, "\u2022 " + t, cw2); }); cols = splitCols(items);
      var rows = Math.max(cols[0].reduce(function (n, l) { return n + l.length; }, 0), cols[1].reduce(function (n, l) { return n + l.length; }, 0));
      if (76.8 + (rows - 1) * fs * 1.4 <= 95.8 || fs <= 2.15) break; fs *= 0.96;
    }
    x.fillStyle = "rgba(255,255,255,.95)"; x.font = font(400, fs);
    [60 * MM, 130 * MM].forEach(function (cx, ci) { var yy = 76.8 * MM; cols[ci].forEach(function (it) { it.forEach(function (l, li) { x.fillText(li ? "  " + l : l, cx, yy); yy += fs * 1.4 * MM; }); }); });
    return c;
  }

  // ------------------------------------------------------------------ in-house vouchers: the picture, the wording and the dates are staff's own
  /** c = { kind: "money" | "meal", title, subtitle, value, show_value, for_name, from_name, photo: { src, fy }, lead, how, conditions[], expires_on } */
  function autoTitle(c) { return c.kind === "money" ? gbp(c.value) + " gift voucher" : ""; }
  async function drawCustomFront(c) {
    await ready();
    var cv = newCanvas(VW, VH), x = cv.getContext("2d"), ph = c.photo || { src: PHOTOS + "gift.jpg", fy: 0.5 };
    var photo = await img(ph.src), logo = await img(LOGO), head = await img("art/gift-voucher.png");
    frontTop(x, photo, ph.fy == null ? 0.5 : ph.fy, logo, head);
    var title = String(c.title || "").trim(), own = title && title !== autoTitle(c), sub = String(c.subtitle || "").trim();
    x.textBaseline = "alphabetic";
    if (c.kind === "money") {
      var ay = 72 * MM, amt = gbp(c.value);
      x.fillStyle = "#fff"; x.font = font(700, 10); x.fillText(amt, 12 * MM, ay + 11 * MM);
      var aw = x.measureText(amt).width; x.font = font(500, 3.4); x.fillText("to spend on anything at Black Horse Beamish", 12 * MM + aw + 6 * MM, ay + 9.6 * MM);
      x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(500, 3.3);
      var small = [own ? title : "", sub].filter(Boolean), yy = small.length > 1 ? 90.4 : 92.6;
      small.slice(0, 2).forEach(function (l) { x.fillText(l, 12 * MM, yy * MM); yy += 4.2; });
    } else {
      x.fillStyle = "#fff"; x.font = font(600, 4.5);
      var lines = wrap(x, title || "Gift voucher", 134 * MM); if (lines.length > 2) { x.font = font(600, 3.9); lines = wrap(x, title, 134 * MM); }
      var y = 79 * MM; lines.slice(0, 3).forEach(function (l) { x.fillText(l, 12 * MM, y); y += 6 * MM; });
      var subl = [sub, c.show_value && Number(c.value) > 0 ? "Worth " + gbp(c.value) : ""].filter(Boolean).join("   |   ");
      if (subl) { x.fillStyle = "rgba(255,255,255,.9)"; x.font = font(400, 3.3); x.fillText(subl, 12 * MM, Math.min(y + 0.5 * MM, 94 * MM)); }
    }
    // who it is for (and from), as a small tag at the top right
    var forN = String(c.for_name || "").trim(), fromN = String(c.from_name || "").trim();
    if (forN) {
      var rows = [["FOR", forN]]; if (fromN && !/^black horse beamish$/i.test(fromN)) rows.push(["FROM", fromN]);
      var fs = 3.9, w = 0, pad = 4 * MM, rh = 9 * MM;
      for (var k = 0; k < 8; k++) { x.font = font(700, fs); w = Math.max.apply(null, rows.map(function (r) { return x.measureText(r[1]).width; })); if (w <= 78 * MM) break; fs *= 0.92; }
      var bw = Math.max(w, 28 * MM) + pad * 2, bx = VW - 12 * MM - bw, by = 10 * MM;
      x.fillStyle = "rgba(0,0,0,.46)"; x.fillRect(bx, by, bw, rows.length * rh + 2.5 * MM);
      rows.forEach(function (r, i) { var ry = by + 5.2 * MM + i * rh; x.fillStyle = OLIVE; x.font = font(700, 2.2); tracked(x, r[0], bx + pad, ry, 0.5 * MM, "left"); x.fillStyle = "#fff"; x.font = font(700, fs); x.fillText(r[1], bx + pad, ry + 4.4 * MM); });
    }
    if (c.front_message) frontMessage(x, c.front_message);
    x.fillStyle = "rgba(255,255,255,.92)"; x.font = font(600, 2.6);
    tracked(x, SITE.toUpperCase(), VW - 12 * MM, VH - 8 * MM, 0.55 * MM, "right");
    return cv;
  }
  function customLead(c) {
    if (c.lead && String(c.lead).trim()) return String(c.lead).trim();
    if (c.kind === "money") return "This Gift Voucher is worth " + gbp(c.value) + " to spend on anything at Black Horse Beamish. It must be used in one transaction.";
    return "This Gift Voucher entitles the bearer to " + lowerFirst(c.title || "a treat") + " at Black Horse Beamish.";
  }
  function customHow(c) { return c.how && String(c.how).trim() ? String(c.how).trim() : "To book, please phone us on " + PHONE + " and quote your voucher code. Bookings are made by phone only: we will arrange the date and time with you on the phone."; }
  function customTerms(c) { var t = (c.conditions || []).map(function (s) { return String(s).trim(); }).filter(Boolean); return t.length ? t : ["Vouchers can only be used at Black Horse Beamish.", "All vouchers are for new bookings only."]; }
  async function drawCustomBack(c, code) {
    await ready();
    var cv = newCanvas(VW, VH), x = cv.getContext("2d"), logo = await img(LOGO);
    x.fillStyle = GREEN; x.fillRect(0, 0, VW, VH);
    var lw = 50 * MM, lh = logo.height / logo.width * lw;
    x.drawImage(logo, 12 * MM, 10 * MM, lw, lh);
    x.textBaseline = "alphabetic";
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "VOUCHER CODE", VW - 12 * MM, 12.5 * MM, 0.7 * MM, "right");
    x.fillStyle = "#fff"; x.font = font(700, 8); tracked(x, String(code || "GV-XXXX-XXXX"), VW - 12 * MM, 25.5 * MM, 0.75 * MM, "right");
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 29 * MM, VW - 24 * MM, 0.25 * MM);
    var colW = 116 * MM, size = 3.3, lead = customLead(c), book = customHow(c);
    for (var tries = 0; tries < 16; tries++) {
      x.font = font(500, size); var a = wrap(x, lead, colW), b = wrap(x, book, colW), lh2 = size * 1.5;
      if (36.5 + (a.length - 1) * lh2 + 3 + b.length * lh2 <= 63) break; size *= 0.95;
    }
    x.fillStyle = "#fff"; x.font = font(500, size);
    var y = 36.5 * MM, lh3 = size * 1.5 * MM;
    wrap(x, lead, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    y += 3 * MM; wrap(x, book, colW).forEach(function (l) { x.fillText(l, 12 * MM, y); y += lh3; });
    var rx = 142 * MM;
    x.fillStyle = OLIVE; x.font = font(700, 2.6); tracked(x, "TO BOOK, PLEASE CALL", rx, 36.5 * MM, 0.6 * MM, "left");
    x.fillStyle = "#fff"; x.font = font(700, 6.2); x.fillText(PHONE, rx, 46 * MM);
    x.font = font(400, 2.9); x.fillStyle = "rgba(255,255,255,.92)";
    x.fillText("Red Row Estate, Beamish,", rx, 53 * MM); x.fillText("County Durham, DH9 0RW", rx, 57 * MM); x.fillText(SITE, rx, 61.5 * MM);
    // the expiry date is printed (not written in)
    x.fillStyle = "rgba(204,205,180,.55)"; x.fillRect(12 * MM, 66 * MM, VW - 24 * MM, 0.25 * MM);
    x.fillStyle = OLIVE; x.font = font(700, 2.5); tracked(x, "VALID UNTIL", 12 * MM, 71.8 * MM, 0.6 * MM, "left");
    x.fillStyle = "#F8F8F8"; x.fillRect(12 * MM, 74.5 * MM, 40 * MM, 12 * MM); x.strokeStyle = OLIVE; x.lineWidth = 0.3 * MM; x.strokeRect(12 * MM, 74.5 * MM, 40 * MM, 12 * MM);
    var ds = c.expires_on ? niceDate(c.expires_on) : "dd / mm / yyyy", dsz = 4.3;
    x.fillStyle = c.expires_on ? "#262626" : "#B4B4B4"; for (var d = 0; d < 10; d++) { x.font = font(700, dsz); if (x.measureText(ds).width <= 36 * MM) break; dsz *= 0.93; }
    x.fillText(ds, 14 * MM, 82.3 * MM);
    x.fillStyle = "rgba(255,255,255,.85)"; x.font = font(400, 2.4); x.fillText("Please use it by this date", 12 * MM, 90.6 * MM);
    x.fillStyle = OLIVE; x.font = font(700, 2.5); tracked(x, "TERMS AND CONDITIONS", 60 * MM, 71.8 * MM, 0.6 * MM, "left");
    var terms = customTerms(c), cw2 = 66 * MM, fs = 2.7, cols = [[], []];
    for (var k = 0; k < 16; k++) {
      x.font = font(400, fs); var items = terms.map(function (t) { return wrap(x, "• " + t, cw2); }); cols = splitCols(items);
      var rows = Math.max(cols[0].reduce(function (n, l) { return n + l.length; }, 0), cols[1].reduce(function (n, l) { return n + l.length; }, 0));
      if (76.8 + (rows - 1) * fs * 1.4 <= 95.8 || fs <= 2.0) break; fs *= 0.96;
    }
    x.fillStyle = "rgba(255,255,255,.95)"; x.font = font(400, fs);
    [60 * MM, 130 * MM].forEach(function (cx, ci) { var yy = 76.8 * MM; cols[ci].forEach(function (it) { it.forEach(function (l, li) { x.fillText(li ? "  " + l : l, cx, yy); yy += fs * 1.4 * MM; }); }); });
    return cv;
  }
  /** One A4 page with the front above the back, for emailing, keeping and printing (the cards sit inside the printer's margins). */
  function voucherPage(front, back) {
    var c = newCanvas(PW, PH), x = c.getContext("2d"), dw = 190 * MM, dh = dw * VH / VW, px = 10 * MM, y1 = 34 * MM, y2 = y1 + dh + 14 * MM;
    x.fillStyle = "#fff"; x.fillRect(0, 0, PW, PH); x.textBaseline = "alphabetic";
    x.fillStyle = "#555"; x.font = font(700, 2.8); tracked(x, "BLACK HORSE BEAMISH  |  GIFT VOUCHER", PW / 2, 17 * MM, 0.5 * MM, "center");
    x.fillStyle = "#777"; x.font = font(500, 2.6); x.textAlign = "center"; x.fillText("Keep this page, or print it and bring it with you.", PW / 2, 22.5 * MM); x.textAlign = "left";
    [[front, y1, "FRONT"], [back, y2, "BACK"]].forEach(function (p) {
      x.fillStyle = "#888"; x.font = font(700, 2.2); tracked(x, p[2], px, p[1] - 2.4 * MM, 0.5 * MM, "left");
      x.drawImage(p[0], px, p[1], dw, dh); x.strokeStyle = "#CFCFCF"; x.lineWidth = Math.max(1, 0.2 * MM); x.strokeRect(px, p[1], dw, dh);
    });
    x.fillStyle = "#777"; x.font = font(500, 2.6); x.textAlign = "center";
    x.fillText("Black Horse Beamish, Red Row Estate, Beamish, Co. Durham DH9 0RW", PW / 2, 276 * MM); x.fillText(PHONE + "   |   " + SITE, PW / 2, 281 * MM); x.textAlign = "left";
    return c;
  }

  // ------------------------------------------------------------------ a sheet: two vouchers on an A4 page with cutting lines
  function sheet(side, slots, o) {
    o = o || {};
    var c0 = sheetRaw(side, slots, o), dx = side === "back" ? Number(o.dx || 0) : 0, dy = side === "back" ? Number(o.dy || 0) : 0;
    if (!dx && !dy) return c0;
    var c = newCanvas(PW, PH), x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, PW, PH); x.drawImage(c0, Math.round(dx * MM), Math.round(dy * MM)); return c;      // shifted in the picture the person sees when they look at that side
  }
  function sheetRaw(side, slots, o) {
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
    var l1 = (o.info || "") + (o.info ? "  ·  " : "") + (side === "front" ? "FRONT" : "BACK"), l2 = o.note || (side === "front" ? "Cut along the dashed lines. The back is printed on the other side of the sheet." : "Cut along the dashed lines.");
    x.textAlign = "center"; x.fillText(l1, PW / 2, 20.5 * MM); x.fillText(l2, PW / 2, 25 * MM); x.textAlign = "left";
    return c;
  }
  function testCard(side) {
    var c = newCanvas(VW, VH), x = c.getContext("2d"), m = 0.25 * MM;
    x.fillStyle = "#fff"; x.fillRect(0, 0, VW, VH); x.strokeStyle = "#000"; x.lineWidth = 0.4 * MM; x.strokeRect(m, m, VW - 2 * m, VH - 2 * m);
    x.lineWidth = 0.2 * MM; x.beginPath(); x.moveTo(0, 0); x.lineTo(VW, VH); x.moveTo(VW, 0); x.lineTo(0, VH); x.moveTo(VW / 2, 0); x.lineTo(VW / 2, VH); x.moveTo(0, VH / 2); x.lineTo(VW, VH / 2); x.stroke();
    x.fillStyle = "#000"; x.beginPath(); x.moveTo(VW / 2 - 6 * MM, 12 * MM); x.lineTo(VW / 2 + 6 * MM, 12 * MM); x.lineTo(VW / 2, 2 * MM); x.fill();      // the top edge of the card
    x.fillStyle = "#fff"; x.fillRect(VW / 2 - 40 * MM, VH / 2 - 9 * MM, 80 * MM, 18 * MM);
    x.fillStyle = "#000"; x.textBaseline = "alphabetic"; x.textAlign = "center"; x.font = font(700, 7); x.fillText(side === "front" ? "FRONT" : "BACK", VW / 2, VH / 2 + 2.6 * MM);
    x.font = font(500, 2.8); x.fillText("top of the card is the arrow", VW / 2, VH / 2 + 7.4 * MM); x.textAlign = "left";
    return c;
  }
  function testSheet(side, o) {
    o = o || {};
    return sheet(side, [testCard(side), testCard(side)], { flip: o.flip, dx: o.dx, dy: o.dy, info: "ALIGNMENT TEST", note: "Hold this sheet up to the light: the boxes on the front and the back must sit exactly on top of each other." });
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

  root.GVArt = { MM: MM, VW: VW, VH: VH, PW: PW, PH: PH, ready: ready, drawFront: drawFront, drawBack: drawBack, drawCustomFront: drawCustomFront, drawCustomBack: drawCustomBack, voucherPage: voucherPage, customLead: customLead, customHow: customHow, customTerms: customTerms, autoTitle: autoTitle, gbp: gbp, sheet: sheet, testSheet: testSheet, toBlob: toBlob, blobToB64: blobToB64, thumb: thumb, pdf: pdf, leadFor: leadFor, termsFor: termsFor };
})(window);
