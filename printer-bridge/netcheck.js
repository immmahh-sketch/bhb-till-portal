// Does the printer we think is at this address still answer, and is it the same printer?
//
// Our printer addresses drift when the router hands out a different one. Before this, that meant checks
// stopped arriving until someone noticed and edited a text file. Now the bridge looks every few minutes,
// and if a printer has moved it follows it.
//
// A printer is recognised by its MAC ADDRESS, which never changes, and never by "something answered on
// port 9100" - one receipt printer looks much like another, and the kitchen's check must never be sent to
// the bar. So the rule is simple: we only move a printer's address when the MAC we already recorded for it
// turns up somewhere else. A printer we have never recorded a MAC for is learned once, at the address the
// tile says it is at, and only when it actually answers there.
//
// This never changes anything by itself. It reports what it found, and the Printer Settings tile decides.

const net = require("net");
const { execFile } = require("child_process");
const settings = require("./settings.js");

const PORT = 9100;
const CONNECT_MS = 2500;

function log(msg) { console.log(`[netcheck] ${msg}`); }

/** Does something answer on the printer port here? Resolves true/false, never rejects. */
function answers(ip) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; try { s.destroy(); } catch (e) {} resolve(v); };
    const s = net.createConnection(PORT, ip, () => finish(true));
    s.on("error", () => finish(false));
    s.setTimeout(CONNECT_MS, () => finish(false));
  });
}

/** Nudge the address so Windows puts it in the ARP table, whether or not the printer replies to ping. */
function nudge(ip) {
  return new Promise((resolve) => {
    execFile("ping", ["-n", "1", "-w", "700", ip], { windowsHide: true }, () => resolve());
  });
}

/** The whole ARP table as { ip: mac }, lower case and colon-separated. Empty if arp cannot be run. */
function arpTable() {
  return new Promise((resolve) => {
    execFile("arp", ["-a"], { windowsHide: true, maxBuffer: 4 << 20 }, (err, out) => {
      if (err) { log(`could not read the address table (${err.message})`); return resolve({}); }
      const map = {};
      for (const line of String(out).split(/\r?\n/)) {
        const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-f]{2}(?:[-:][0-9a-f]{2}){5})\s/i.exec(line);
        if (!m) continue;
        const mac = m[2].toLowerCase().replace(/-/g, ":");
        if (mac === "ff:ff:ff:ff:ff:ff" || mac === "00:00:00:00:00:00") continue;   // broadcast and empty entries
        map[m[1]] = mac;
      }
      resolve(map);
    });
  });
}

/**
 * Look at every printer the tile knows about and work out, for each, where it actually is.
 * Returns the list to send back: [{ key, ip, mac, ok, why }].
 */
async function check(opts = {}) {
  // `opts` lets the tests supply a pretend address table instead of the machine's own. In normal running
  // nothing passes it, and the real ping and arp are used.
  const readArp = opts.arp || arpTable;
  const poke = opts.nudge || nudge;
  const printers = settings.printers();
  if (!printers.length) return [];

  // Nudge every address we expect first, so they are all in the table when we read it once.
  await Promise.all(printers.map((p) => (p.ip ? poke(p.ip) : null)).filter(Boolean));
  const table = await readArp();
  const macToIps = {};
  for (const [ip, mac] of Object.entries(table)) (macToIps[mac] = macToIps[mac] || []).push(ip);

  const out = [];
  for (const p of printers) {
    if (p.off) continue;                                  // switched off on purpose: nothing to find
    const atExpected = p.ip ? table[p.ip] || null : null;

    // Still where it should be, and the right printer.
    if (p.mac && atExpected === p.mac) { out.push({ key: p.key, ip: p.ip, mac: p.mac, ok: await answers(p.ip) }); continue; }

    // We have never recorded what this printer is. Learn it, but only if it really answers there,
    // so we do not pin the wrong MAC onto it from a stale table entry.
    if (!p.mac) {
      const alive = p.ip ? await answers(p.ip) : false;
      out.push({ key: p.key, ip: p.ip, mac: alive ? atExpected : null, ok: alive,
        why: alive ? null : `nothing answered at ${p.ip}` });
      continue;
    }

    // It is not at the address we expect. Is its MAC anywhere else?
    const elsewhere = (macToIps[p.mac] || []).filter((ip) => ip !== p.ip);
    let found = null;
    for (const ip of elsewhere) { if (await answers(ip)) { found = ip; break; } }
    if (found) {
      log(`${p.label || p.key} has moved from ${p.ip} to ${found}`);
      out.push({ key: p.key, ip: found, mac: p.mac, ok: true });
    } else {
      out.push({ key: p.key, ip: p.ip, mac: null, ok: false,
        why: `${p.label || p.key} did not answer at ${p.ip}, and its address was not found anywhere else` });
    }
  }
  return out;
}

/** Tell the tile what we found, so it can move an address and show the trail. */
async function report(seen) {
  const t = settings.token();
  if (!t || !seen.length) return null;
  try {
    const r = await fetch(settings.API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.SUPABASE_KEY}`, apikey: settings.SUPABASE_KEY },
      body: JSON.stringify({ action: "bridge.report", bridge_token: t, host: settings.HOST, seen }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) { log(`could not report what we found: ${d.error || r.status}`); return null; }
    if (d.moved) log(`${d.note} - reading the settings again`);
    return d;
  } catch (e) { log(`could not report what we found (${e.message})`); return null; }
}

/** One pass: look, report, and pick up any address that was moved as a result. */
async function once() {
  if (!settings.haveLive()) return;
  const seen = await check();
  const r = await report(seen);
  if (r && r.moved) await settings.refresh();
}

let timer = null;
function start(everySeconds = 300) {
  if (timer) return;
  const tick = async () => {
    try { await once(); } catch (e) { log(`check failed (${e.message})`); }
    timer = setTimeout(tick, everySeconds * 1000);
    if (timer.unref) timer.unref();
  };
  setTimeout(tick, 20000).unref?.();      // let the bridge settle and read its settings first
}

module.exports = { check, report, once, start, arpTable, answers };
