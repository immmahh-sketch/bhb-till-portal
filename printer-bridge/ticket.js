// Shared ESC/POS ticket builder + raw-socket printing for the Black Horse
// Beamish room-service/outside-table system.
//
// Kitchen tickets fan out to four physical printers (see kitchen-printer.js):
//   kitchen -> printers 1-4: the full food check (every food line, no price,
//              no logo, no sign-off) - identical copy to all four, per the
//              Head Chef's request. Printer 4 (desserts) is the one
//              exception: kitchen-printer.js skips it entirely if the order
//              has no dessert item, using roomservice_menu_items.
//              kitchen_station (set per item in the portal's menu editor) to
//              tell whether a line is a dessert.
//
// Bar printer ticket (see bar-printer.js):
//   bar-check -> the FULL order, food and drinks together, no price/logo/
//                sign-off - headed "BAR" instead of "KITCHEN". Bar staff
//                need to see if food is on the order too, so they don't
//                make the drinks until the food's nearly ready.
//
// staff-copy (full priced "ROOM SERVICE"/"STAFF COPY" ticket, with guest
// sign-off for room service) and guest-copy (VAT receipt) print at Kitchen
// Printer 1 instead - see kitchen-printer.js. Comp orders (payload.is_comp,
// "Bob" / ?comp=1 in order/index.html) never show pricing on any ticket
// kind, since nothing is actually being charged.
//
// Used by kitchen-printer.js and bar-printer.js (the live pollers) and the
// one-off print-bar-test.js script.

const net = require("net");
const settings = require("./settings.js");   // the live printer settings (30 Dec 2026); everything here falls back without it
const fs = require("fs");
const path = require("path");

const LINE_WIDTH = 32; // characters per line at the printer's default font/column setting
const VAT_RATE = 0.20; // matches CFG.DEFAULT_VAT in the till portal
const COMPANY_VAT_NO = "GB113205865"; // matches send-vat-receipt/index.ts

// This printer's command set has no GS v 0 (raster image) support, and its
// FS q/FS p NV bit image commands produced corrupted output on this unit
// (byte layout didn't match the documented spec closely enough to trust) —
// see manual_extract.txt for the command reference. ESC * (classic 8-dot
// band bit image mode) worked reliably instead, so the logo is pre-rendered
// as a ready-to-send ESC * byte sequence (see generate-logo-assets.py) and
// just inlined into each ticket that needs it.
const LOGO = (() => {
  try {
    return fs.readFileSync(path.join(__dirname, "assets", "bar-logo-escstar.bin"));
  } catch (e) {
    return null; // logo asset missing - tickets still print, just without it
  }
})();

const KIND = {
  kitchen: { heading: "KITCHEN", tag: null, category: "food", prices: false, logo: false, signoff: false, vat: false, allergyAlways: false },
  "bar-check": { heading: "BAR", tag: null, category: "all", prices: false, logo: false, signoff: false, vat: false, allergyAlways: false },
  "staff-copy": { heading: null, tag: "ROOM SERVICE COPY", category: "all", prices: true, logo: true, signoff: true, vat: false, allergyAlways: true },
  "guest-copy": { heading: null, tag: "GUEST COPY", category: "all", prices: true, logo: true, signoff: false, vat: true, allergyAlways: false },
};

// £ sent as a raw byte (0xA3) prints as the wrong glyph on this printer's
// default USA code table. ESC R 3 (UK international char set, set in
// buildTicket) remaps '#' (0x23) to £ instead, so amounts use '#' here and
// the printer does the substitution.
function money(n) {
  const neg = n < 0;
  const abs = (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100).toFixed(2);
  return (neg ? "-" : "") + "#" + abs;
}
function escBytes(bytes) { return Buffer.from(bytes); }
function rule() { return "-".repeat(LINE_WIDTH) + "\n"; }
function dottedLine(label) {
  const dots = Math.max(3, LINE_WIDTH - label.length);
  return label + ".".repeat(dots) + "\n";
}
function wrapText(text, width) {
  const words = text.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
// Left-aligned label, right-aligned amount, wraps to a second line if the
// label's too long to leave room for the amount on one line.
function priceRow(label, amount) {
  const amt = money(amount);
  if (label.length + 1 + amt.length > LINE_WIDTH) {
    return label + "\n" + amt.padStart(LINE_WIDTH) + "\n";
  }
  return label + amt.padStart(LINE_WIDTH - label.length) + "\n";
}

function plain(t, max) {
  return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/#/g, "").replace(/[^\x20-\x7e]/g, "?").trim().slice(0, max || 200);
}

function buildTicket(job, opts = {}) {
  const kindKey = opts.kind || "kitchen";
  const cfg = KIND[kindKey];
  if (!cfg) throw new Error(`unknown ticket kind "${kindKey}"`);

  const p = job.payload || {};
  // Comp orders ("Bob" / ?comp=1 in order/index.html) are never paid for -
  // no pricing anywhere on the ticket, regardless of ticket kind.
  const showPrices = cfg.prices && !p.is_comp;
  const allLines = p.lines || [];
  const lines = cfg.category === "all" ? allLines : allLines.filter((l) =>
    cfg.category === "food" ? l.category === "food" : l.category !== "food"
  );
  const isOutside = p.channel === "outside";
  const isStaffFood = p.channel === "staff_food";
  // Camper vans: the guest's vehicle registration travels in room_number, and
  // the order is carried out to the vehicle in takeaway packaging - the ticket
  // has to make both impossible to miss, whichever strip of paper is torn off.
  const isCamper = p.channel === "camper";
  // A check from the bar and restaurant till (30 Dec 2026): it carries the room and table, and never the room-service wording or sign-off.
  const isTill = !!p.till;
  const tillWhere = isTill ? (p.table_no ? "Table " + String(p.table_no) : p.kind === "bar" ? "BAR TAB" : "AD HOC SALE") : "";
  const camperReg = String(p.room_number ?? "-").toUpperCase().replace(/[^\x20-\x7e]/g, "").replace(/#/g, "").trim() || "-";
  const created = job.created_at ? new Date(job.created_at) : null;
  const date = created ? created.toLocaleDateString("en-GB") : "";
  const time = created ? created.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";

  const chunks = [];
  const push = (s) => chunks.push(Buffer.from(s, "ascii"));
  // The chefs asked for bigger text (27 Oct 2026): the item lines, notes and allergy text on the kitchen, bar and staff tickets print in double height and bold; the guest receipt stays as it was.
  const big = kindKey !== "guest-copy";
  const bigOn = () => { if (big) chunks.push(escBytes([0x1d, 0x21, 0x01, 0x1b, 0x45, 0x01])); };
  const bigOff = () => { if (big) chunks.push(escBytes([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00])); };
  const lineNoPrice = (l) => push(`${l.qty} x ${l.name}\n`);
  const linePrice = (l) => push(priceRow(`${l.qty} x ${l.name}`, (Number(l.unit_price) || 0) * (Number(l.qty) || 0)));

  chunks.push(escBytes([0x1b, 0x40])); // initialize
  chunks.push(escBytes([0x1b, 0x52, 0x03])); // international char set: UK ('#' prints as £)
  chunks.push(escBytes([0x1b, 0x61, 0x01])); // center

  // Test orders (the Test purchase password in order/index.html) say so loudly at the top and bottom of every ticket,
  // so nobody makes the food or drinks.
  const isTest = !!(p.is_test || job.is_test);
  const testBanner = () => {
    chunks.push(escBytes([0x1b, 0x45, 0x01, 0x1d, 0x21, 0x11]));
    push("*** TEST ***\n");
    chunks.push(escBytes([0x1d, 0x21, 0x00]));
    push("DO NOT MAKE - TEST ORDER\n");
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
    push(rule());
  };
  if (isTest) testBanner();

  if (cfg.logo && LOGO) {
    chunks.push(LOGO);
    chunks.push(escBytes([0x0a]));
  }

  const tag = kindKey === "staff-copy" && (isOutside || isCamper || isStaffFood) ? "STAFF COPY" : cfg.tag;
  if (tag) {
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push(`${tag}\n`);
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
  }

  chunks.push(escBytes([0x1b, 0x45, 0x01])); // bold on
  if (cfg.heading) {
    chunks.push(escBytes([0x1d, 0x21, 0x11])); // double height + width
    push(`${cfg.heading}\n`);
    chunks.push(escBytes([0x1d, 0x21, 0x00])); // back to normal size
  }
  chunks.push(escBytes([0x1d, 0x21, 0x11])); // double height + width
  // a till check in a room says which room; a bar tab or an ad hoc sale has no room, and the line below it says which it is
  if (!isTill || p.area) push(`${isTill ? plain(p.area, 16).toUpperCase() : isStaffFood ? "STAFF FOOD" : isCamper ? "CAMPER VAN" : isOutside ? "OUTSIDE" : "ROOM SERVICE"}\n`);
  chunks.push(escBytes([0x1d, 0x21, 0x00])); // back to normal size
  if (isCamper) {
    // Registration in triple size (10 chars/line); double if it's longer than that.
    chunks.push(escBytes([0x1d, 0x21, camperReg.length <= 10 ? 0x22 : 0x11]));
    push(`${camperReg}\n`);
    chunks.push(escBytes([0x1d, 0x21, 0x01])); // double height, normal width (32 chars/line)
    push("*** TAKEAWAY PACKAGING ***\n");
    push("DELIVER TO CAMPER VAN\n");
    chunks.push(escBytes([0x1d, 0x21, 0x00]));
  } else {
    if (big) chunks.push(escBytes([0x1d, 0x21, 0x11])); // the room or table number in double size too (27 Oct 2026: bigger text for the chefs)
    push(isTill ? tillWhere + "\n" : isStaffFood ? "COLLECTING AT 12:30PM\n" : `${isOutside ? "Table " : "Room "}${p.room_number ?? "-"}\n`);
    if (big) chunks.push(escBytes([0x1d, 0x21, 0x00]));
    if (isTill && (p.covers || p.served_by)) {
      chunks.push(escBytes([0x1b, 0x45, 0x00]));
      push(`${p.covers ? p.covers + " covers" : ""}${p.covers && p.served_by ? "  " : ""}${p.served_by ? plain(p.served_by, 20) : ""}\n`);
      chunks.push(escBytes([0x1b, 0x45, 0x01]));
    }
  }
  chunks.push(escBytes([0x1b, 0x45, 0x00])); // bold off
  push(rule());

  chunks.push(escBytes([0x1b, 0x61, 0x00])); // left align
  // "#" (0x23) is remapped to £ by the UK international char set above (see
  // money()), so it can't be used literally anywhere else on the ticket -
  // "Order No." instead of "Order #".
  push(`Order No. ${p.order_no ?? "-"}   ${date} ${time}\n`);
  if (p.guest_name) { bigOn(); push(`${p.guest_name}\n`); bigOff(); }
  push(rule());

  const food = lines.filter((l) => l.category === "food");
  const drink = lines.filter((l) => l.category !== "food");
  const printGroup = (label, items) => {
    if (!items.length) return;
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push(`${label}\n`);
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
    bigOn();
    items.forEach(showPrices ? linePrice : lineNoPrice);
    bigOff();
  };
  printGroup("FOOD", food);
  printGroup("DRINKS", drink);
  if (!food.length && !drink.length) push("(no lines)\n");

  if (p.notes) {
    push(rule());
    bigOn(); push(`Note: ${p.notes}\n`); bigOff();
  }
  if (p.allergy_notes || cfg.allergyAlways) {
    push(rule());
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push("ALLERGY / DIETARY\n");
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
    bigOn(); push(`${p.allergy_notes || "N/A"}\n`); bigOff();
  }

  if (showPrices) {
    const total = Number(p.subtotal) || 0;
    const charge = Number(p.tray_charge) || 0;
    const discountAmt = Number(p.discount_amount) || 0;
    const bundleAmt = Number(p.bundle_amount) || 0;
    push(rule());
    push(priceRow(isOutside || isCamper ? "Service charge (10%)" : "Tray charge", charge));
    if (bundleAmt > 0) {
      push(priceRow(p.bundle_label || "Deal savings", -bundleAmt));
    }
    if (discountAmt > 0) {
      push(priceRow(p.discount_label || "Discount", -discountAmt));
    }
    if (cfg.vat) {
      const net = total / (1 + VAT_RATE);
      const vat = total - net;
      push(priceRow("Subtotal (net)", net));
      push(priceRow(`VAT @ ${(VAT_RATE * 100).toFixed(0)}%`, vat));
    }
    push(rule());
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push(priceRow("Total charged", total));
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
    if (cfg.vat) {
      push("Payment: Paid online\n");
      push(rule());
      chunks.push(escBytes([0x1b, 0x61, 0x01])); // center
      push("Black Horse Beamish Ltd\n");
      push(`VAT reg. ${COMPANY_VAT_NO}\n`);
      chunks.push(escBytes([0x1b, 0x61, 0x00])); // left align
    }
  }

  if (cfg.signoff && !isOutside && !isCamper && !isStaffFood && !isTill) {
    push(rule());
    chunks.push(escBytes([0x0a, 0x0a, 0x0a])); // gap before sign-off, further down the check
    chunks.push(escBytes([0x1b, 0x61, 0x00])); // left align
    wrapText("Please complete below to confirm you have received your full order", LINE_WIDTH)
      .forEach((l) => push(`${l}\n`));
    chunks.push(escBytes([0x0a]));
    push(dottedLine("Room Number "));
    chunks.push(escBytes([0x0a])); // increased spacing between fields
    push(dottedLine("Name "));
    chunks.push(escBytes([0x0a]));
    push(dottedLine("Signed "));
  }

  if (isCamper) {
    push(rule());
    chunks.push(escBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01])); // center + bold
    push("CAMPER VAN - TAKEAWAY\n");
    push(`REG: ${camperReg}\n`);
    chunks.push(escBytes([0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00]));
  }

  if (isTest) {
    chunks.push(escBytes([0x1b, 0x61, 0x01]));
    push(rule());
    testBanner();
  }

  chunks.push(escBytes([0x0a, 0x0a, 0x0a, 0x0a])); // feed
  chunks.push(escBytes([0x1d, 0x56, 0x42, 0x00])); // feed + partial cut

  return Buffer.concat(chunks);
}

// Black Horse Botanicals receipt (a separate business that sells in the pub: its own name, no VAT details, nothing about the pub's tills).
// The payload is the receipt JSON the Botanicals tablet sends: { business_name, address_lines[], footer, ts, receipt_no, team_member, is_refund, test, lines:[{name,qty,unit_price,line_total}], total }.
function buildBotanicalsReceipt(job) {
  const p = job.payload || {};
  const refund = !!p.is_refund, sign = refund ? -1 : 1;
  const when = p.ts ? new Date(p.ts) : (job.created_at ? new Date(job.created_at) : new Date());
  const date = when.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const time = when.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
  const chunks = [];
  const push = (t) => chunks.push(Buffer.from(t, "ascii"));
  chunks.push(escBytes([0x1b, 0x40])); // initialize
  chunks.push(escBytes([0x1b, 0x52, 0x03])); // UK character set ('#' prints as the pound sign)
  chunks.push(escBytes([0x1b, 0x61, 0x01])); // centre
  if (p.test) {
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push("*** TEST RECEIPT ***\n");
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
    push(rule());
  }
  chunks.push(escBytes([0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01])); // bold, double height
  wrapText(plain(p.business_name || "Black Horse Botanicals", 80).toUpperCase(), LINE_WIDTH).forEach((l) => push(l + "\n"));
  chunks.push(escBytes([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00]));
  (Array.isArray(p.address_lines) ? p.address_lines : []).slice(0, 6).forEach((l) => wrapText(plain(l, 120), LINE_WIDTH).forEach((x) => push(x + "\n")));
  push(rule());
  chunks.push(escBytes([0x1b, 0x61, 0x00])); // left
  push(`Receipt No. ${plain(p.receipt_no, 12) || "-"}   ${date} ${time}\n`);
  if (p.team_member) push(`Served by ${plain(p.team_member, 24)}\n`);
  if (refund) {
    chunks.push(escBytes([0x1b, 0x45, 0x01]));
    push("REFUND\n");
    chunks.push(escBytes([0x1b, 0x45, 0x00]));
  }
  push(rule());
  const lines = Array.isArray(p.lines) ? p.lines : [];
  lines.forEach((l) => {
    const qty = Math.abs(Number(l.qty) || 0), each = Number(l.unit_price) || 0;
    const value = sign * Math.abs(l.line_total != null ? Number(l.line_total) || 0 : qty * each);
    wrapText(`${qty} x ${plain(l.name, 60)}`, LINE_WIDTH - 9).forEach((x, i, all) => push(i === all.length - 1 ? priceRow(x, value) : x + "\n"));
  });
  if (!lines.length) push("(no items)\n");
  push(rule());
  chunks.push(escBytes([0x1b, 0x45, 0x01]));
  push(priceRow(refund ? "Total refunded" : "Total", sign * Math.abs(Number(p.total) || 0)));
  chunks.push(escBytes([0x1b, 0x45, 0x00]));
  if (p.payment_method === "cash") {
    push(refund ? "Refunded in cash\n" : "Paid in cash\n");
    if (!refund && p.cash_given != null) { push(priceRow("Cash given", Number(p.cash_given) || 0)); push(priceRow("Change", Number(p.change) || 0)); }
  } else {
    push(refund ? "Refunded to card\n" : "Paid by card\n");
  }
  if (p.footer) {
    push(rule());
    chunks.push(escBytes([0x1b, 0x61, 0x01]));
    wrapText(plain(p.footer, 200), LINE_WIDTH).forEach((x) => push(x + "\n"));
  }
  chunks.push(escBytes([0x0a, 0x0a, 0x0a, 0x0a])); // feed
  chunks.push(escBytes([0x1d, 0x56, 0x42, 0x00])); // feed + partial cut
  return Buffer.concat(chunks);
}

// Christmas pre-order ticket (27 Oct 2026). Three copies of each go to the kitchen printer, marked KITCHEN, THE PASS and HOST.
// payload: { copy, venue, time, name, ref, table, adults, children, infants, courses:[{label, lines[]}], diet, standard_note, seq, total }
// Everything that matters is in double height or double size, because the chefs said the ordinary text was too small.
function buildPreorderTicket(job) {
  const p = job.payload || {};
  const chunks = [];
  const push = (t) => chunks.push(Buffer.from(String(t), "ascii"));
  const size = (n) => chunks.push(escBytes([0x1d, 0x21, n]));
  const bold = (on) => chunks.push(escBytes([0x1b, 0x45, on ? 1 : 0]));
  const align = (n) => chunks.push(escBytes([0x1b, 0x61, n]));
  const inverse = (on) => chunks.push(escBytes([0x1d, 0x42, on ? 1 : 0]));
  const big = (t, width) => wrapText(plain(t, 300), width).forEach((l) => push(l + "\n"));   // double size = 16 characters a line, double height = 32
  chunks.push(escBytes([0x1b, 0x40])); // initialize
  chunks.push(escBytes([0x1b, 0x52, 0x03])); // UK character set
  const testBanner = () => { align(1); bold(true); size(0x11); push("*** TEST ***\n"); size(0x01); push("DO NOT MAKE - TEST PRINT\n"); size(0); bold(false); push(rule()); };
  if (p.is_test) testBanner();
  align(1); bold(true);
  size(0x11); push(plain(p.venue || "", 16).toUpperCase() + "\n");
  inverse(true); push(" " + plain(p.copy || "", 14).toUpperCase() + " \n"); inverse(false);
  size(0); bold(false); push(rule());
  align(0); bold(true);
  size(0x11); push("ARRIVE " + plain(p.time || "", 8) + "\n");
  big(p.name || "", 16);
  push("TABLE " + plain(p.table || "-", 10) + "\n");
  size(0x01);
  const parts = [];
  if (p.adults) parts.push(`${p.adults} adult${p.adults === 1 ? "" : "s"}`);
  if (p.children) parts.push(`${p.children} child${p.children === 1 ? "" : "ren"}`);
  if (p.infants) parts.push(`${p.infants} under 3`);
  big(`${(p.adults || 0) + (p.children || 0) + (p.infants || 0)} guests (${parts.join(", ")})`, 32);
  size(0); bold(false); push(rule());
  for (const c of Array.isArray(p.courses) ? p.courses : []) {
    bold(true); size(0x11); push(plain(c.label, 16) + "\n"); size(0x01);
    for (const l of Array.isArray(c.lines) ? c.lines : []) big(l, 32);
    size(0); bold(false); push("\n");
  }
  if (!Array.isArray(p.courses) || !p.courses.length) { size(0x01); bold(true); push("NO CHOICES\n"); size(0); bold(false); }
  if (p.standard_note) { size(0x01); big("* " + p.standard_note, 32); size(0); }
  if (p.diet) {
    push(rule()); bold(true); size(0x11); push("DIETARY\n"); size(0x01); big(p.diet, 32); size(0); bold(false);
  }
  push(rule());
  align(1); push(`Ref ${plain(p.ref, 12)}   ${p.seq || ""}/${p.total || ""}\n`);
  if (p.is_test) { push(rule()); testBanner(); }
  chunks.push(escBytes([0x0a, 0x0a, 0x0a, 0x0a])); // feed
  chunks.push(escBytes([0x1d, 0x56, 0x42, 0x00])); // feed + partial cut
  return Buffer.concat(chunks);
}

// Staff lunch ticket (3 Nov 2026). One per order, printed on Kitchen Printer 1 (the main printer).
// payload: { order_no, name, date, choice: main|soup|sandwich, item, message, requested_time: "11:45" | null, is_test }
// Name, time and dish are in double height or double size, because the chefs said the ordinary text was too small.
function buildLunchTicket(job) {
  const p = job.payload || {};
  const chunks = [];
  const push = (t) => chunks.push(Buffer.from(String(t), "ascii"));
  const size = (n) => chunks.push(escBytes([0x1d, 0x21, n]));
  const bold = (on) => chunks.push(escBytes([0x1b, 0x45, on ? 1 : 0]));
  const align = (n) => chunks.push(escBytes([0x1b, 0x61, n]));
  const big = (t, width) => wrapText(plain(t, 300), width).forEach((l) => push(l + "\n"));   // double size = 16 characters a line, double height = 32
  const clock12 = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")}${h >= 12 ? "pm" : "am"}`; };
  chunks.push(escBytes([0x1b, 0x40])); // initialize
  chunks.push(escBytes([0x1b, 0x52, 0x03])); // UK character set
  const testBanner = () => { align(1); bold(true); size(0x11); push("*** TEST ***\n"); size(0x01); push("DO NOT MAKE - TEST ORDER\n"); size(0); bold(false); push(rule()); };
  if (p.is_test) testBanner();
  if (p.late) { align(1); bold(true); size(0x11); push("LATE ORDER\n"); size(0x01); push(plain("Put through by " + (p.ordered_by || "a manager"), 40) + "\n"); size(0); bold(false); push(rule()); }
  align(1); bold(true);
  size(0x11); push("STAFF LUNCH\n");
  size(0); bold(false);
  const day = p.date ? new Date(p.date + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) : "";
  push(plain(day, 40) + (p.order_no ? `   #${plain(p.order_no, 8)}` : "") + "\n");
  push(rule());
  align(0); bold(true);
  size(0x11); big(p.name || "", 16);
  size(0); bold(false); push("\n");
  bold(true); size(0x01);
  push(p.requested_time ? "TIME REQUESTED\n" : "TIME\n");
  size(0x11);
  if (p.requested_time === "asap") big("AS SOON AS POSSIBLE", 16);
  else push(p.requested_time ? clock12(p.requested_time) + "\n" : "ANY TIME\n");
  size(0x01);
  if (!p.requested_time) push("11:30am - 12:30pm\n");
  size(0); bold(false); push(rule());
  const label = p.choice === "soup" ? "SOUP" : p.choice === "sandwich" ? "SANDWICH" : "MAIN DISH";
  bold(true); size(0x01); push(label + "\n");
  size(0x11); big(p.item || "", 16);
  size(0); bold(false);
  if (p.message) {
    push(rule()); bold(true); size(0x01); push("MESSAGE TO THE KITCHEN\n"); size(0); bold(false);
    size(0x01); big(p.message, 32); size(0);
  }
  push(rule());
  if (p.is_test) testBanner();
  chunks.push(escBytes([0x0a, 0x0a, 0x0a, 0x0a])); // feed
  chunks.push(escBytes([0x1d, 0x56, 0x42, 0x00])); // feed + partial cut
  return Buffer.concat(chunks);
}

function printToDevice(buffer, ip, port) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(hard);
      if (err) { try { socket.destroy(); } catch (e) {} reject(err); } else resolve();
    };
    const socket = net.createConnection(port, ip, () => {
      socket.write(buffer, () => {
        setTimeout(() => {
          socket.end();
          finish();
        }, 300);
      });
    });
    socket.setTimeout(5000, () => finish(new Error("printer connection timed out")));
    socket.on("error", finish);
    // Whatever the socket does (an unreachable printer can sit in SYN retries far longer than the idle timeout), give up after 10 seconds
    // so the caller can put the job back to pending instead of waiting forever.
    const hard = setTimeout(() => finish(new Error(`no answer from printer ${ip} in 10 seconds`)), 10000);
  });
}


// ---- Printer fail-over (9 Dec 2026) --------------------------------------------------------------------------------
// If the pass printer (Kitchen Printer 1) cannot print a ticket it goes to the bar printer instead, and the other way
// round, with a banner on top saying which printer was skipped. "Cannot print" = not answering, or answering but
// offline, cover open, out of paper or in error (asked with the standard ESC/POS status request, DLE EOT, which does not
// print anything and which these Bixolons answer). A printer that gave no answer to the status request is trusted as
// before. A printer found not working is not tried again for 60 seconds, so a dead printer does not add 5-10 seconds to
// every ticket. To point at a printer that has a new address, put the IP on the first line of pass-printer-ip.txt /
// bar-printer-ip.txt in this folder and restart the bridge.
function readIpFile(file, fallback) {
  try {
    const t = fs.readFileSync(path.join(__dirname, file), "utf8").split(/\r?\n/)[0].trim();
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t)) return t;
    console.error(`${file} does not hold an IP address (${JSON.stringify(t)}), using ${fallback}`);
  } catch (e) { /* no file: use the default */ }
  return fallback;
}
const PASS_IP = readIpFile("pass-printer-ip.txt", "192.168.100.10"); // Kitchen Printer 1
const BAR_IP = readIpFile("bar-printer-ip.txt", "192.168.100.130");
// Kitchen Printers 2, 3 and 4 (15 Dec 2026): same idea as pass/bar above, but these only ever carry extra copies, never fail over -
// put the new IP on the first line of kitchen2/3/4-printer-ip.txt (the Printer Settings portal tile writes these) and restart the bridge.
const KITCHEN2_IP = readIpFile("kitchen2-printer-ip.txt", "192.168.100.11");
const KITCHEN3_IP = readIpFile("kitchen3-printer-ip.txt", "192.168.100.12");
const KITCHEN4_IP = readIpFile("kitchen4-printer-ip.txt", "192.168.100.20");
const PRINTER_NAMES = { [PASS_IP]: "PASS PRINTER", [BAR_IP]: "BAR PRINTER", [KITCHEN2_IP]: "KITCHEN PRINTER 2", [KITCHEN3_IP]: "KITCHEN PRINTER 3", [KITCHEN4_IP]: "KITCHEN PRINTER 4" };
const PRINTER_IPS = { pass: PASS_IP, bar: BAR_IP, kitchen2: KITCHEN2_IP, kitchen3: KITCHEN3_IP, kitchen4: KITCHEN4_IP };

// Which printer(s) get a copy of each ticket kind (15 Dec 2026, Printer Settings portal tile): routing.json in this folder, read once at
// start-up, same as the IP files above. { "food_check": ["pass","kitchen2","kitchen3"], "desserts_check": ["kitchen4"], ... } - printer keys
// not in PRINTER_IPS are ignored. Missing/unreadable/invalid file (or no key for a given copy type) falls back to `fallback`, so a bridge that
// has never had the file dropped in behaves exactly as it always did.
let ROUTING = null;
try {
  ROUTING = JSON.parse(fs.readFileSync(path.join(__dirname, "routing.json"), "utf8")).routing || null;
} catch (e) { /* no file, or not valid JSON: every copy type falls back */ }
function routingTargets(copyType, fallbackIps) {
  const keys = ROUTING && Array.isArray(ROUTING[copyType]) ? ROUTING[copyType] : null;
  if (!keys) return fallbackIps;
  const ips = [...new Set(keys.map((k) => PRINTER_IPS[k]).filter(Boolean))];
  return ips.length ? ips : fallbackIps; // an empty/unrecognised list still falls back, rather than silently printing nowhere
}

// ---------------------------------------------------------------- the live versions (30 Dec 2026)
// The same two questions, but answered from what the Printer Settings tile says right now rather than
// from what the text files said when the bridge started. Both fall back to exactly the old answer, so a
// bridge with no token, no internet and no cache prints precisely where it always did.

/** Where this printer is now. `key` is pass | bar | kitchen2 | kitchen3 | kitchen4. */
function ipOf(key) { return settings.ip(key) || PRINTER_IPS[key] || null; }
/** Every printer's current address, by key. */
function ipsNow() {
  const out = {};
  for (const k of Object.keys(PRINTER_IPS)) out[k] = ipOf(k);
  return out;
}
/** Which addresses get a copy of this kind of ticket, worked out fresh each time it is asked. */
function targetsNow(copyType, fallbackKeys) {
  const ips = ipsNow();
  const live = settings.targets(copyType, ips);
  if (live) return live;
  const keys = ROUTING && Array.isArray(ROUTING[copyType]) ? ROUTING[copyType] : fallbackKeys;
  const out = [...new Set((keys || []).map((k) => ips[k]).filter(Boolean))];
  return out.length ? out : [ips.pass].filter(Boolean);   // never nowhere: the pass printer is the backstop
}
/** What to call a printer in a message, by its address now. */
function nameOfIp(ip) {
  const ips = ipsNow();
  for (const [k, v] of Object.entries(ips)) if (v === ip) return LIVE_NAMES[k];
  return PRINTER_NAMES[ip] || `PRINTER ${ip}`;
}
const LIVE_NAMES = { pass: "PASS PRINTER", bar: "BAR PRINTER", kitchen2: "KITCHEN PRINTER 2", kitchen3: "KITCHEN PRINTER 3", kitchen4: "KITCHEN PRINTER 4" };
const RETRY_DOWN_MS = 60000;
const downSince = new Map(); // ip -> when it was last found not working

// Printers switched off ON PURPOSE (10 Dec 2026: the pass, Kitchen 2, 3 and 4 printers are being replaced): list their IPs, one per line, in
// printers-off.txt in this folder (text after # is ignored) and restart the bridge. Nothing is ever sent to them and nothing waits for them:
// what was for the pass printer goes straight to the bar printer (no "not working" banner, it is not a fault), and the extra Kitchen 2/3/4
// copies of the food check are simply not printed. Delete the line (or the file) when the new printer is in.
function readIpList(file) {
  try {
    return fs.readFileSync(path.join(__dirname, file), "utf8").split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter((l) => /^\d{1,3}(\.\d{1,3}){3}$/.test(l));
  } catch (e) { return []; }
}
const OFF_IPS = new Set(readIpList("printers-off.txt"));
// Switched off: what the Printer Settings tile says now, or the text file if we have not heard from it.
const isOff = (ip) => { const live = settings.offIps(); return live ? live.includes(ip) : OFF_IPS.has(ip); };
const isRecentlyDown = (ip) => { const t = downSince.get(ip); return !!t && Date.now() - t < RETRY_DOWN_MS; };
const markDown = (ip) => downSince.set(ip, Date.now());

// Asks the printer how it is. Resolves null when it is fine or does not say, or a short reason when it is not.
function printerProblem(ip, port) {
  return new Promise((resolve) => {
    const got = [];
    let done = false;
    let t = null;
    const finish = (v) => { if (done) return; done = true; clearTimeout(t); try { socket.destroy(); } catch (e) {} resolve(v); };
    const socket = net.createConnection(port, ip, () => {
      socket.write(Buffer.from([0x10, 0x04, 0x01, 0x10, 0x04, 0x02, 0x10, 0x04, 0x04]));
      t = setTimeout(() => finish(null), 2500); // connected but no status reply: trust it, as before
    });
    socket.on("data", (d) => {
      got.push(...d);
      if (got.length < 3) return;
      const [s1, s2, s4] = got;
      if (s1 & 0x08) finish(s2 & 0x04 ? "cover open" : s2 & 0x20 ? "out of paper" : "offline");
      else if (s2 & 0x40) finish("printer error");
      else if (s4 & 0x60) finish("out of paper");
      else finish(null);
    });
    socket.on("error", (e) => finish(`not reachable (${e.code || e.message})`));
    socket.setTimeout(4000, () => finish(`no answer from ${ip}`));
  });
}

function redirectBanner(fromName, reason) {
  const out = [Buffer.from([0x1b, 0x40, 0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]), Buffer.from(`${"*".repeat(LINE_WIDTH)}\n${fromName} NOT WORKING\n${String(reason || "").toUpperCase().slice(0, LINE_WIDTH)}\nPRINTED HERE INSTEAD\n${"*".repeat(LINE_WIDTH)}\n\n`, "ascii"), Buffer.from([0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00])];
  return Buffer.concat(out);
}

// Prints on `primaryIp`, or on `fallbackIp` (with the banner) if the primary is not working. Resolves to
// { ip, redirected, why }; rejects only when both failed. Without a fallbackIp it is just printToDevice.
async function printWithFallback(buffer, primaryIp, fallbackIp, port) {
  const nameOf = (ip) => nameOfIp(ip);
  if (fallbackIp && isOff(fallbackIp)) fallbackIp = null;      // never fall back onto a printer that is switched off
  if (isOff(primaryIp)) {
    if (!fallbackIp || fallbackIp === primaryIp) throw new Error(`${nameOf(primaryIp)} is switched off (printers-off.txt) and there is no other printer to use`);
    try { await printToDevice(buffer, fallbackIp, port); return { ip: fallbackIp, redirected: false, why: null, off: true }; }
    catch (e) { markDown(fallbackIp); throw new Error(`${nameOf(primaryIp)} is switched off and ${nameOf(fallbackIp)} failed (${e.message})`); }
  }
  let why = null;
  const recently = downSince.get(primaryIp);
  if (fallbackIp && fallbackIp !== primaryIp && recently && Date.now() - recently < RETRY_DOWN_MS) {
    why = "was not working a moment ago";
  } else {
    why = fallbackIp && fallbackIp !== primaryIp ? await printerProblem(primaryIp, port) : null;
    if (!why) {
      try { await printToDevice(buffer, primaryIp, port); downSince.delete(primaryIp); return { ip: primaryIp, redirected: false, why: null }; }
      catch (e) { if (!fallbackIp || fallbackIp === primaryIp) throw e; why = e.message; }
    }
    downSince.set(primaryIp, Date.now());
  }
  try {
    await printToDevice(Buffer.concat([redirectBanner(nameOf(primaryIp), why), buffer]), fallbackIp, port);
    return { ip: fallbackIp, redirected: true, why };
  } catch (e2) {
    downSince.set(fallbackIp, Date.now());
    throw new Error(`${nameOf(primaryIp)} (${why}) and ${nameOf(fallbackIp)} (${e2.message}) both failed`);
  }
}

// Prints one ticket to the first printer in `targets` (going through its own fail-over partner via printWithFallback,
// exactly as if it were the only target), then every other target in the list best-effort: a switched-off or recently-down
// one is skipped, and a failure there is only logged, never fails the job or retries it. Used wherever the Printer Settings
// portal tile may have added extra copies of a ticket that, until 15 Dec 2026, only ever went to one printer.
async function printToAll(buffer, targets, primaryIp, fallbackIp, port) {
  const ordered = targets.includes(primaryIp) ? [primaryIp, ...targets.filter((ip) => ip !== primaryIp)] : targets;
  if (!ordered.length) throw new Error("no printer is configured for this ticket (Printer Settings tile)");
  const [first, ...extra] = ordered;
  let result;
  if (first === primaryIp) result = await printWithFallback(buffer, primaryIp, fallbackIp, port);
  else { await printToDevice(buffer, first, port); result = { ip: first, redirected: false, why: null }; }
  for (const ip of extra) {
    if (ip === primaryIp) { await printWithFallback(buffer, primaryIp, fallbackIp, port).catch((e) => console.error(`extra ${PRINTER_NAMES[primaryIp] || primaryIp} copy failed: ${e.message}`)); continue; }
    if (isOff(ip) || isRecentlyDown(ip)) continue;
    try { await printToDevice(buffer, ip, port); } catch (e) { markDown(ip); console.error(`extra copy to ${PRINTER_NAMES[ip] || ip} did not print (${e.message})`); }
  }
  return result;
}

module.exports = { buildTicket, buildBotanicalsReceipt, buildPreorderTicket, buildLunchTicket, printToDevice, printWithFallback, printToAll, isOff, isRecentlyDown, markDown, routingTargets, PASS_IP, BAR_IP, KITCHEN2_IP, KITCHEN3_IP, KITCHEN4_IP, PRINTER_IPS, LINE_WIDTH, ipOf, ipsNow, targetsNow, nameOfIp };
