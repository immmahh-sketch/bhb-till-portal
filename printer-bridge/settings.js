// The bridge's live settings: which printer is at which address, which are switched off, and which
// printer gets a copy of which ticket.
//
// Until 30 December 2026 all of this was read out of text files once, when the bridge started. Changing
// a printer's address meant downloading files from the Printer Settings tile, copying them onto this PC
// and restarting the bridge. Now the bridge asks for its settings every few minutes instead, so a change
// made in the tile reaches the next ticket.
//
// NOTHING HERE CAN STOP THE BRIDGE PRINTING. Every lookup falls back, in order, to:
//   1. what the tile last told us (fetched, and kept in printer-settings-cache.json so a restart with no
//      internet still has it),
//   2. the text files that were always there (pass-printer-ip.txt and the rest),
//   3. the hard-coded defaults in ticket.js.
// A bridge with no token, no internet and no cache behaves exactly as it did before this file existed.

const fs = require("fs");
const path = require("path");

const SUPABASE_URL = "https://safcrtrfdzsnftghibot.supabase.co";
const SUPABASE_KEY = "sb_publishable_RGaIB8W145BFCWzOxamQvA_7VIkTHMU";
const API = `${SUPABASE_URL}/functions/v1/printer-settings-api`;
const CACHE = path.join(__dirname, "printer-settings-cache.json");
const TOKEN_FILE = path.join(__dirname, "bridge-token.txt");

const HOST = (() => { try { return require("os").hostname(); } catch (e) { return null; } })();

function readToken() {
  try {
    const t = fs.readFileSync(TOKEN_FILE, "utf8").split(/\r?\n/)[0].trim();
    return /^[0-9a-f]{16,}$/i.test(t) ? t : null;
  } catch (e) { return null; }       // no token file: the bridge works from its text files, as before
}

let LIVE = null;          // what the tile last told us: { printers: [...], routing: {...}, at }
let pollTimer = null;
let onChange = null;      // called with a short description whenever something actually changed

// What we had last time the bridge ran, so a restart without internet is no worse off.
try {
  const c = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  if (c && Array.isArray(c.printers)) { LIVE = c; log(`settings: using the copy saved at ${c.at || "an earlier run"}`); }
} catch (e) { /* no cache yet */ }

function log(msg) { console.log(`[settings] ${msg}`); }

/** The address this printer is at now, or null if we have not been told. */
function ip(key) {
  const p = LIVE && LIVE.printers.find((x) => x.key === key);
  return p && p.ip ? p.ip : null;
}
/** True if this address belongs to a printer that has been switched off on purpose. */
function offIps() {
  return LIVE ? LIVE.printers.filter((p) => p.off).map((p) => p.ip) : null;
}
/** The addresses that should get a copy of this kind of ticket, or null if we have not been told. */
function targets(copyType, ipsByKey) {
  const keys = LIVE && LIVE.routing && Array.isArray(LIVE.routing[copyType]) ? LIVE.routing[copyType] : null;
  if (!keys) return null;
  const ips = [...new Set(keys.map((k) => ipsByKey[k]).filter(Boolean))];
  return ips.length ? ips : null;    // an empty list falls back rather than printing nowhere
}
/** Everything we know, for the drift check to work from. */
const printers = () => (LIVE ? LIVE.printers.slice() : []);
const haveLive = () => !!LIVE;
const token = readToken;

/** Ask the tile what the settings are. Quiet about failure: the bridge keeps working either way. */
async function refresh() {
  const t = readToken();
  if (!t) return false;
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_KEY}`, apikey: SUPABASE_KEY },
      body: JSON.stringify({ action: "bridge.get", bridge_token: t, host: HOST }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) { log(`could not read the settings: ${d.error || r.status}`); return false; }

    const next = { printers: d.printers || [], routing: d.routing || {}, poll_seconds: d.poll_seconds || 300,
      follow_ips: d.follow_ips !== false, at: new Date().toISOString() };
    const before = LIVE ? describe(LIVE) : null;
    const after = describe(next);
    LIVE = next;
    try { fs.writeFileSync(CACHE, JSON.stringify(next, null, 2)); } catch (e) { /* read-only folder: still fine in memory */ }
    if (before !== after) {
      log(`settings changed: ${after}`);
      if (onChange) { try { onChange(after); } catch (e) { /* never let a listener stop the poll */ } }
    }
    return true;
  } catch (e) {
    log(`could not reach the settings (${e.message}) - carrying on with what we have`);
    return false;
  }
}

function describe(s) {
  const ips = (s.printers || []).map((p) => `${p.key}=${p.ip}${p.off ? " (off)" : ""}`).join(" ");
  const rt = Object.keys(s.routing || {}).sort().map((k) => `${k}:${(s.routing[k] || []).join("+")}`).join(" ");
  return `${ips} | ${rt}`;
}

/** Start asking every few minutes. Safe to call more than once. */
function start(opts = {}) {
  if (pollTimer) return;
  onChange = opts.onChange || null;
  const tick = async () => {
    await refresh();
    const every = ((LIVE && LIVE.poll_seconds) || 300) * 1000;
    pollTimer = setTimeout(tick, every);
    if (pollTimer.unref) pollTimer.unref();
  };
  if (!readToken()) { log("no bridge-token.txt: settings stay as they are in the text files"); return; }
  tick();
}

module.exports = { ip, offIps, targets, printers, haveLive, refresh, start, token, API, SUPABASE_KEY, HOST };
