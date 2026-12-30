// Kitchen printer bridge for the Black Horse Beamish room-service system.
//
// Runs on any machine on the same LAN as the kitchen printers (this is
// necessary because the guest app and portal run in a browser, which can't
// open a raw TCP socket to a printer). Polls Supabase for print_jobs rows
// with destination "kitchen" and status "pending", plus (separately) for
// on-request guest receipts.
//
// Per the Head Chef: every kitchen printer gets an identical copy of the
// full food check (every food item, no drinks/price/logo) - no splitting by
// starter/main/dessert. The one exception is Kitchen Printer 4, which only
// prints if the order actually has a dessert on it (checked via
// roomservice_menu_items.kitchen_station, set per item in the portal's menu
// editor - not otherwise used for routing any more).
//
// Kitchen Printer 1 additionally acts as the hub for two more things:
//   - the full "ROOM SERVICE" check (everything, prices, logo, guest
//     sign-off for room service orders - see ticket.js "staff-copy")
//   - guest receipts, whenever one's requested (guest app's "Need a
//     receipt?" prompt, or the portal's reprint/email buttons)
//
// Each job/order is atomically claimed (pending -> printing, or a
// timestamp comparison for receipts) before it's actually printed, and a
// poll never overlaps a still-running one — printing several tickets
// involves real mechanical feed/cut time that can exceed the poll interval,
// and without this a job could get grabbed twice and printed twice (this
// happened once - see git history).
//
// Run with: node kitchen-printer.js   (needs Node 18+ for built-in fetch)

const { buildTicket, buildPreorderTicket, buildLunchTicket, printToDevice, printWithFallback, printToAll, isOff, isRecentlyDown, markDown, routingTargets, PASS_IP, BAR_IP, KITCHEN2_IP, KITCHEN3_IP, KITCHEN4_IP } = require("./ticket.js");
const wake = require("./wake.js");

const SUPABASE_URL = "https://safcrtrfdzsnftghibot.supabase.co";
const SUPABASE_KEY = "sb_publishable_RGaIB8W145BFCWzOxamQvA_7VIkTHMU";

const PRINTER_PORT = 9100;
const POLL_MS = 4000;     // how often to check when live updates aren't working
const SAFETY_MS = 60000;  // a safety check once a minute even when they are (see wake.js)

const PRINTER1_IP = PASS_IP; // the pass printer (192.168.100.10 unless pass-printer-ip.txt says otherwise): full food check + full ROOM SERVICE check + guest receipts
const PRINTER2_IP = KITCHEN2_IP; // full food check
const PRINTER3_IP = KITCHEN3_IP; // full food check
const PRINTER4_IP = KITCHEN4_IP; // full food check, only when the order has a dessert

// Which printer(s) actually get each kind of ticket (15 Dec 2026: Printer Settings portal tile, routing.json in this folder) - falls back
// to exactly what each always printed to before that tile existed if the file is missing or doesn't mention a given kind.
const FOOD_PRINTERS = routingTargets("food_check", [PRINTER1_IP, PRINTER2_IP, PRINTER3_IP]); // always get the identical full food check
const DESSERT_PRINTERS = routingTargets("desserts_check", [PRINTER4_IP]);
const STAFF_COPY_PRINTERS = routingTargets("staff_copy", [PRINTER1_IP]);
const GUEST_RECEIPT_PRINTERS = routingTargets("guest_receipt", [PRINTER1_IP]);
const XMAS_PRINTERS = routingTargets("xmas_preorder", [PRINTER1_IP]);
const LUNCH_PRINTERS = routingTargets("staff_lunch", [PRINTER1_IP]);
// Fail-over (9 Dec 2026): anything for the pass printer that it cannot print goes to the bar printer instead (see printWithFallback in ticket.js).
const toPass = (buffer) => printWithFallback(buffer, PRINTER1_IP, BAR_IP, PRINTER_PORT);
const toPassAll = (buffer, targets) => printToAll(buffer, targets, PRINTER1_IP, BAR_IP, PRINTER_PORT);
const whereNote = (r) => (r.redirected ? ` [PASS PRINTER NOT WORKING: printed on the bar printer, ${r.why}]` : r.off ? " [pass printer switched off: printed on the bar printer]" : "");

async function rest(path, init = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(15000), // a dropped connection must not leave a job half-done and the bridge waiting for ever
    ...init,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// The payload on a print job doesn't say whether the order was a test (Test purchase password), but the order does.
async function withTestFlag(job) {
  if (job.order_id && !(job.payload && job.payload.is_test)) {
    const o = await rest(`roomservice_orders?id=eq.${job.order_id}&select=is_test`);
    if (Array.isArray(o) && o[0] && o[0].is_test) job.payload = { ...(job.payload || {}), is_test: true };
  }
  return job;
}

function orderAsJob(order) {
  return {
    created_at: order.created_at,
    payload: {
      order_no: order.order_no,
      guest_name: order.guest_name,
      room_number: order.room_number,
      channel: order.channel,
      notes: order.notes,
      allergy_notes: order.allergy_notes,
      subtotal: order.subtotal,
      tray_charge: order.tray_charge,
      lines: order.lines,
      is_test: order.is_test,
    },
  };
}

function hasFood(payload) {
  return (payload.lines || []).some((l) => l.category === "food");
}
function hasDessert(payload) {
  return (payload.lines || []).some((l) => l.category === "food" && l.station === "desserts");
}

// Tickets already delivered for a job that is being retried, so a retry never prints the same ticket twice.
const deliveredFor = new Map(); // job id -> Set of ticket keys

async function printAutoTickets() {
  const jobs = await rest(
    "print_jobs?destination=eq.kitchen&status=eq.pending&order=created_at.asc&select=*"
  );
  for (const job of jobs) {
    const label = `order #${job.payload?.order_no ?? "?"}`;
    try {
      const claimed = await rest(`print_jobs?id=eq.${job.id}&status=eq.pending`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status: "printing" }),
      });
      if (!Array.isArray(claimed) || claimed.length === 0) continue; // another poller already got it

      await withTestFlag(job);
      const printed = [];
      const payload = job.payload || {};
      const done = deliveredFor.get(job.id) || new Set();
      deliveredFor.set(job.id, done);
      const failures = [];
      // One ticket on one printer. The pass printer's tickets (and its copy of the food check) fail over to the bar; the
      // other kitchen printers just carry extra copies of the food check, so if one is down it is skipped and the job
      // still counts as printed, as the pass printer has the full check.
      const send = async (key, what, buffer, ip, mustPrint) => {
        if (done.has(key)) return;
        try {
          let note = "";
          if (ip === PRINTER1_IP) note = whereNote(await toPass(buffer));
          else if (isOff(ip) || isRecentlyDown(ip)) { done.add(key); return; }      // switched off on purpose (printers-off.txt), or found dead a moment ago: skip it without waiting
          else await printToDevice(buffer, ip, PRINTER_PORT);
          done.add(key);
          printed.push(what + note);
        } catch (e) {
          if (ip !== PRINTER1_IP) markDown(ip);
          if (mustPrint) failures.push(`${what}: ${e.message}`);
          else console.error(`[${new Date().toLocaleTimeString()}] ${label}: ${what} did not print (${e.message}); the pass printer has the full check`);
        }
      };

      if (hasFood(payload)) {
        const foodTicket = buildTicket(job, { kind: "kitchen" });
        for (const ip of FOOD_PRINTERS) await send(`food-${ip}`, `food check ${ip === PRINTER1_IP ? "pass" : ip}`, foodTicket, ip, ip === PRINTER1_IP);
        if (hasDessert(payload)) for (const ip of DESSERT_PRINTERS) await send(`desserts-${ip}`, "desserts", foodTicket, ip, false);
      }

      // Full ROOM SERVICE / FOH check always prints - it covers drinks and
      // pricing too, so it's needed even for a drinks-only order.
      // A check from the bar and restaurant till (payload.till, 30 Dec 2026) is not a room-service order: the guest's bill prints at the till
      // itself, so the priced staff copy would only be a second, wrongly-worded copy of the food check.
      if (!payload.till) for (const ip of STAFF_COPY_PRINTERS) await send(`staff-copy-${ip}`, "staff-copy", buildTicket(job, { kind: "staff-copy" }), ip, ip === STAFF_COPY_PRINTERS[0]);

      if (failures.length) throw new Error(failures.join("; "));
      deliveredFor.delete(job.id);
      await rest(`print_jobs?id=eq.${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "printed", printed_at: new Date().toISOString() }),
      });
      console.log(`[${new Date().toLocaleTimeString()}] printed ${label} (${printed.join(" + ")})`);
    } catch (e) {
      console.error(`[${new Date().toLocaleTimeString()}] FAILED to print ${label}: ${e.message}`);
      await rest(`print_jobs?id=eq.${job.id}&status=eq.printing`, {
        method: "PATCH",
        body: JSON.stringify({ status: "pending" }),
      }).catch(() => {});
    }
  }
}

// Christmas pre-order tickets (27 Oct 2026): their own print destination "xmas-kitchen", so a bridge that has not been updated ignores them. One job per ticket, in the order they were queued
// (every Kitchen copy, then every Pass copy, then every Host copy). A ticket that fails goes back to pending and is tried again.
async function printXmasTickets() {
  const jobs = await rest("print_jobs?destination=eq.xmas-kitchen&status=eq.pending&order=created_at.asc&limit=400&select=*");
  for (const job of jobs) {
    const p = job.payload || {}, label = `pre-order ${p.seq}/${p.total} ${p.copy} ${p.venue} ${p.time} ${p.name}`;
    try {
      const claimed = await rest(`print_jobs?id=eq.${job.id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "printing" }) });
      if (!Array.isArray(claimed) || claimed.length === 0) continue;
      const r = await toPassAll(buildPreorderTicket(job), XMAS_PRINTERS);
      await rest(`print_jobs?id=eq.${job.id}`, { method: "PATCH", body: JSON.stringify({ status: "printed", printed_at: new Date().toISOString() }) });
      console.log(`[${new Date().toLocaleTimeString()}] printed ${label}${whereNote(r)}`);
    } catch (e) {
      console.error(`[${new Date().toLocaleTimeString()}] FAILED to print ${label}: ${e.message}`);
      await rest(`print_jobs?id=eq.${job.id}&status=eq.printing`, { method: "PATCH", body: JSON.stringify({ status: "pending" }) }).catch(() => {});
      return;      // the printer is probably off or out of paper: stop here, try again next time, keep the order
    }
  }
}

// Staff lunch orders (3 Nov 2026): destination "staff-lunch", one ticket each on Kitchen Printer 1 (the main printer, which also prints guest receipts).
async function printLunchTickets() {
  const jobs = await rest("print_jobs?destination=eq.staff-lunch&status=eq.pending&order=created_at.asc&limit=100&select=*");
  for (const job of jobs) {
    const p = job.payload || {}, label = `staff lunch #${p.order_no ?? "?"} ${p.name || ""}`;
    try {
      const claimed = await rest(`print_jobs?id=eq.${job.id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "printing" }) });
      if (!Array.isArray(claimed) || claimed.length === 0) continue;
      const r = await toPassAll(buildLunchTicket(job), LUNCH_PRINTERS);
      await rest(`print_jobs?id=eq.${job.id}`, { method: "PATCH", body: JSON.stringify({ status: "printed", printed_at: new Date().toISOString() }) });
      console.log(`[${new Date().toLocaleTimeString()}] printed ${label}${whereNote(r)}`);
    } catch (e) {
      console.error(`[${new Date().toLocaleTimeString()}] FAILED to print ${label}: ${e.message}`);
      await rest(`print_jobs?id=eq.${job.id}&status=eq.printing`, { method: "PATCH", body: JSON.stringify({ status: "pending" }) }).catch(() => {});
      return;      // the printer is probably off or out of paper: stop here, try again next time, keep the order
    }
  }
}

async function printRequestedReceipts() {
  const orders = await rest(
    `roomservice_orders?select=*&receipt_requested_at=gte.${encodeURIComponent(new Date(Date.now() - 2 * 86400000).toISOString())}&order=receipt_requested_at.asc`
  );
  for (const order of orders) {
    const needsPrint = !order.receipt_printed_at || order.receipt_printed_at < order.receipt_requested_at;
    if (!needsPrint) continue;
    const label = `order #${order.order_no}`;
    try {
      // Atomic-ish claim: only proceed if still not printed-up-to-date by the time we PATCH.
      const requestedAt = encodeURIComponent(order.receipt_requested_at);
      const claimed = await rest(
        `roomservice_orders?id=eq.${order.id}&or=(receipt_printed_at.is.null,receipt_printed_at.lt.${requestedAt})`,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ receipt_printed_at: new Date().toISOString() }),
        }
      );
      if (!Array.isArray(claimed) || claimed.length === 0) continue;

      const ticket = buildTicket(orderAsJob(order), { kind: "guest-copy" });
      const r = await toPassAll(ticket, GUEST_RECEIPT_PRINTERS);
      console.log(`[${new Date().toLocaleTimeString()}] printed guest-copy for ${label} (requested)${whereNote(r)}`);
    } catch (e) {
      console.error(`[${new Date().toLocaleTimeString()}] FAILED to print requested receipt for ${label}: ${e.message}`);
    }
  }
}

let busy = false, again = false;
async function pollOnce() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    await printAutoTickets();
    await printXmasTickets();
    await printLunchTickets();
    await printRequestedReceipts();
  } finally {
    busy = false;
    if (again) { again = false; setImmediate(() => pollOnce().catch((e) => console.error("poll error:", e.message))); }
  }
}

console.log(`Kitchen printer bridge running — woken by live updates (checking every ${SAFETY_MS / 1000}s anyway, every ${POLL_MS / 1000}s without them). Routing: food check -> ${FOOD_PRINTERS.join(", ")}; desserts -> ${DESSERT_PRINTERS.join(", ")}; staff-copy -> ${STAFF_COPY_PRINTERS.join(", ")}; guest receipt -> ${GUEST_RECEIPT_PRINTERS.join(", ")}; Christmas pre-order -> ${XMAS_PRINTERS.join(", ")}; staff lunch -> ${LUNCH_PRINTERS.join(", ")}`);
// Checks when Supabase says something changed (wake.js), plus a safety check every minute; every 4 seconds
// whenever live updates aren't working (old Node, network blip), as it always used to.
// A job left "printing" can only mean this program stopped mid-print (it is the only thing that prints "kitchen" jobs), so on
// start-up put them back to pending and they print again, rather than sitting there for ever with nothing to retry them.
rest("print_jobs?destination=in.(kitchen,xmas-kitchen,staff-lunch)&status=eq.printing", { method: "PATCH", body: JSON.stringify({ status: "pending" }) })
  .then(() => console.log("start-up: released any jobs left half-printed"))
  .catch((e) => console.error("start-up release failed:", e.message));
let live = false, timer = null;
function schedule() { clearTimeout(timer); timer = setTimeout(tick, live ? SAFETY_MS : POLL_MS); }
function tick() { pollOnce().catch((e) => console.error("poll error:", e.message)).finally(schedule); }
wake.watch({ name: "kitchen", changes: [{ table: "print_jobs", filter: "destination=eq.kitchen" }, { table: "print_jobs", filter: "destination=eq.xmas-kitchen" }, { table: "print_jobs", filter: "destination=eq.staff-lunch" }, { table: "roomservice_orders" }], onChange: () => pollOnce().catch((e) => console.error("poll error:", e.message)), onStatus: (v) => { live = v; schedule(); } });
tick();
