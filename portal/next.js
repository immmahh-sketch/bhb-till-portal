/* The new portal. It is a new front door onto the same portal: the same sign-in, the same people, apps, access, tabs, favourites, notices and
   badges (portal-gateway-api), and the same app screens, shown inside it. Only its layout is its own (next_config_get / next_config_save),
   and that is all edited inside it, under Settings. Signing in happens on app.html, so every rule there (passkeys and so on) applies here too. */
"use strict";

const FN   = "https://safcrtrfdzsnftghibot.supabase.co/functions/v1/portal-gateway-api";
const ANON = "sb_publishable_RGaIB8W145BFCWzOxamQvA_7VIkTHMU";
const LS_TOKEN = "bhb_portal_token";
const CLASSIC = "app.html";

const S = { token: "", user: null, portals: [], groups: [], layout: null, badges: {}, saved: {}, cfg: null, canEdit: false, tabs: [], newKeys: new Set(), open: [], secOn: false };

const $  = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const store = { get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };

/* ================================================================ icons */
const ICONS = {
  home:"M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  check:"M9 4h6v3H9z M7 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1 M9 14l2 2 4-4",
  team:"M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1 M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M21 20v-1a4 4 0 0 0-3-3.9 M16 4.1a3.5 3.5 0 0 1 0 6.8",
  pound:"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M15 8.5a3 3 0 0 0-5.500 1.500c0 2 1 3 0 6h6 M8 12.500h5",
  events:"M7 3v4 M17 3v4 M4 9h16 M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  admin:"M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M16 4v4 M10 10v4 M18 16v4",
  clock:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2",
  grid:"M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  suitcase:"M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3 M8 8v12 M16 8v12",
  bed:"M3 18v-8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8 M3 15h18 M7 8V6h4v2",
  cart:"M5 6h15l-2 9H8z M5 6L4 3H2 M9 20h.01 M17 20h.01",
  book:"M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z M5 18a2 2 0 0 1 2-2h12",
  chat:"M4 5h16v11H9l-5 4z",
  star:"M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.500l6.1-.9z",
  file:"M6 3h8l4 4v14H6z M14 3v4h4 M9 13h6 M9 17h6",
  user:"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
  print:"M7 9V3h10v6 M6 17H4v-6h16v6h-2 M7 14h10v7H7z",
  chart:"M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  tasks:"M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2",
  search:"M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.300-4.300",
  bell:"M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8 M10.300 21a1.900 1.900 0 0 0 3.400 0",
  plus:"M12 5v14 M5 12h14", chevron:"M9 6l6 6-6 6", left:"M15 6l-6 6 6 6", up:"M6 15l6-6 6 6", down:"M6 9l6 6 6-6", close:"M6 6l12 12 M18 6L6 18",
  gear:"M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.400 15a1.700 1.700 0 0 0 .3 1.800l.1.100a2 2 0 1 1-2.800 2.800l-.1-.100a1.700 1.700 0 0 0-1.800-.300 1.700 1.700 0 0 0-1 1.500V21a2 2 0 1 1-4 0v-.100a1.700 1.700 0 0 0-1.100-1.500 1.700 1.700 0 0 0-1.800.300l-.1.100a2 2 0 1 1-2.800-2.800l.1-.100a1.700 1.700 0 0 0 .3-1.800 1.700 1.700 0 0 0-1.500-1H3a2 2 0 1 1 0-4h.1a1.700 1.700 0 0 0 1.500-1.100 1.700 1.700 0 0 0-.3-1.800l-.1-.100a2 2 0 1 1 2.800-2.800l.1.100a1.700 1.700 0 0 0 1.800.300H9a1.700 1.700 0 0 0 1-1.500V3a2 2 0 1 1 4 0v.100a1.700 1.700 0 0 0 1 1.500 1.700 1.700 0 0 0 1.800-.300l.1-.100a2 2 0 1 1 2.800 2.800l-.1.100a1.700 1.700 0 0 0-.3 1.800V9a1.700 1.700 0 0 0 1.500 1H21a2 2 0 1 1 0 4h-.100a1.700 1.700 0 0 0-1.500 1z",
  eye:"M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeoff:"M3 3l18 18 M10.600 6.100A9.800 9.800 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.200 4 M6.600 6.700C3.700 8.600 2 12 2 12s4 7 10 7a9.700 9.700 0 0 0 4-.9",
  heart:"M12 20s-7.500-4.600-9.200-9.200C1.700 7.600 4 4.500 7.200 4.500c2 0 3.600 1.100 4.800 3 1.200-1.900 2.800-3 4.800-3 3.200 0 5.500 3.100 4.400 6.300C19.500 15.400 12 20 12 20z",
  wrench:"M14.700 6.300a4 4 0 0 0-5.300 5.300L3 18l3 3 6.400-6.400a4 4 0 0 0 5.300-5.300l-2.500 2.500-2.800-.7-.7-2.800z",
  megaphone:"M3 10v4h4l9 5V5l-9 5z M19 9a4 4 0 0 1 0 6 M7 14l1 6h3",
  transfer:"M7 8h13l-4-4 M17 16H4l4 4",
  pin:"M9 3h6l-1 7 4 4H6l4-4z M12 14v7",
  sun:"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M19 5l-1.5 1.5 M6.5 17.5L5 19",
  moon:"M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  cloud:"M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5 3.75 3.75 0 0 1 17.5 18z",
  rain:"M7 15a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5 3.75 3.75 0 0 1 17.5 15z M8 18l-1 3 M13 18l-1 3 M18 18l-1 3",
  snow:"M7 15a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5 3.75 3.75 0 0 1 17.5 15z M8 19h.01 M12 21h.01 M16 19h.01",
  fog:"M4 8h13 M7 12h13 M4 16h13",
  shield:"M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z M9 12l2 2 4-4",
  logout:"M9 4H5v16h4 M16 8l4 4-4 4 M20 12H10",
  back:"M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3",
  till:"M4 10h16v10H4z M7 10V4h7v6 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h8",
  safe:"M4 4h16v15H4z M9 19v2 M17 19v2 M12 11.500a2.500 2.500 0 1 0 .01 0 M8 9v5",
  trophy:"M8 4h8v6a4 4 0 0 1-8 0z M8 6H4v1a4 4 0 0 0 4 4 M16 6h4v1a4 4 0 0 1-4 4 M12 14v4 M8 20h8",
  gift:"M4 11h16v10H4z M3 7h18v4H3z M12 7v14 M12 7c-2-5-7-3-5 0 M12 7c2-5 7-3 5 0",
  tree:"M12 3l5 7h-3l4 6H6l4-6H7z M12 16v5",
  bottle:"M10 2h4v5l2 3v12H8V10l2-3z M8 14h8",
  survey:"M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3",
  phone:"M5 3h4l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z",
  alert:"M12 3l10 18H2z M12 10v5 M12 18h.01",
  menu:"M4 7h16 M4 12h16 M4 17h16", sidebar:"M4 4h16v16H4z M9 4v16", external:"M14 4h6v6 M20 4l-9 9 M19 14v6H4V5h6",
  plate:"M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z",
  refresh:"M20 6v5h-5 M4 18v-5h5 M6 9a7 7 0 0 1 12-2l2 4 M18 15a7 7 0 0 1-12 2l-2-4"
};
const icon = (n, s) => `<svg class="ic" width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[n] || ICONS.grid}"/></svg>`;
/* the names tiles carry in portal_apps.icon */
const TILE_ICON = { heart:"heart", chart:"chart", calendar:"events", receipt:"file", till:"till", ledger:"book", safe:"safe", checks:"check", wrench:"wrench", pound:"pound",
  notice:"megaphone", clipboard:"survey", tasks:"tasks", cart:"cart", megaphone:"megaphone", transfer:"transfer", alert:"alert", faq:"chat", training:"book", onboarding:"user",
  bed:"bed", suitcase:"suitcase", trophy:"trophy", prosecco:"bottle", gift:"gift", tree:"tree", feedback:"chat", survey:"survey", menu:"plate", plate:"plate", phone:"phone", printer:"print" };
const tileIcon = p => TILE_ICON[p && p.icon] || "grid";

/* ================================================================ how it is laid out (everything here can be changed under Settings) */
const DEFAULTS = {
  spaces: [
    { id:"ops",    name:"Operations",       icon:"check",  blurb:"Checks, jobs, rooms, service and stock" },
    { id:"team",   name:"Team",             icon:"team",   blurb:"Notices, rota, lunch, training and your say" },
    { id:"money",  name:"Money",            icon:"pound",  blurb:"Cash, tills, forecasts, pay and deposits" },
    { id:"events", name:"Events and sales", icon:"events", blurb:"Weddings, Christmas, guests and vouchers" },
    { id:"admin",  name:"Admin",            icon:"admin",  blurb:"Hiring, onboarding and equipment" }
  ],
  /* apps made of several tiles. keys are portal tile keys. */
  groups: [
    { id:"g-checks",   space:"ops",    icon:"check",  name:"Checks",             blurb:"Daily checks, log books, documents and accidents", keys:["checks-log","checks-admin"] },
    { id:"g-jobs",     space:"ops",    icon:"tasks",  name:"Jobs",               blurb:"To-do lists, maintenance and actions",             keys:["fb-todo","maintenance","hod-actions"] },
    { id:"g-hk",       space:"ops",    icon:"bed",    name:"Housekeeping",       blurb:"Room boards and set up",                           keys:["hk-board","hk-config"] },
    { id:"g-service",  space:"ops",    icon:"plate",  name:"Service",            blurb:"The Pass, arrivals calls, tills on the day and fire list", keys:["the-pass","gr-till","prearrival","fire-report"] },
    { id:"g-shifts",   space:"ops",    icon:"clock",  name:"Shift plan",         blurb:"Who is doing what today",                          keys:["shift-plan","shift-plan-create"] },
    { id:"g-stock",    space:"ops",    icon:"cart",   name:"Stock and ordering", blurb:"Order list, stocktakes and wastage",               keys:["to-order","stock-control","function-stock-take"] },
    { id:"g-menus",    space:"ops",    icon:"plate",  name:"Menus",              blurb:"Print menus and help guests choose",               keys:["menus","menu-decider"] },
    { id:"g-notices",  space:"team",   icon:"megaphone", name:"Notices and files", blurb:"Staff notices and file transfer",                keys:["notices","file-transfer"] },
    { id:"g-rota",     space:"team",   icon:"events", name:"Rota and week",      blurb:"Shifts, time off and what is on this week",        keys:["rota","this-week","this-week-managers"] },
    { id:"g-voice",    space:"team",   icon:"chat",   name:"Team voice",         blurb:"Surveys, socials and suggestions",                 keys:["team-survey","staff-socials"] },
    { id:"g-cash",     space:"money",  icon:"till",   name:"Cash and tills",     blurb:"Cash up, floats, safe, petty cash and till reports", keys:["financial-reporting","financial-reporting-floats-tills","financial-reporting-petty","financial-reporting-safe","financial-reporting-cashup-history","financial-reporting-cashup","financial-reporting-float","till-reports"] },
    { id:"g-perf",     space:"money",  icon:"chart",  name:"Performance",        blurb:"Forecast, wages, GPs, P&L and room rates",         keys:["forecast","forecast-dashboard","hod-dashboard","labour","gps","pl-review","rate-shopper"] },
    { id:"g-wed",      space:"events", icon:"heart",  name:"Weddings",           blurb:"Couples, quotes, appointments and labels",         keys:["wedding-admin","wedding-quote","wedding-quote-config","appointments","prosecco-label"] },
    { id:"g-guests",   space:"events", icon:"megaphone", name:"Guests and marketing", blurb:"Marketing actions, feedback and upsells",     keys:["marketing-actions","guest-feedback","postcode-offer"] },
    { id:"g-sales",    space:"events", icon:"gift",   name:"Vouchers and quiz",  blurb:"Gift vouchers and quiz night teams",               keys:["black-friday","quiznight"] },
    { id:"g-hiring",   space:"admin",  icon:"user",   name:"Hiring",             blurb:"Authority to recruit, jobs and new starters",      keys:["atr","recruitment","onboarding"] }
  ],
  /* where a tile on its own goes: first by tile, else by its heading in Settings > Tiles */
  appSpace: { "po-tracker":"ops", "restaurant-ordering":"ops", "staff-lunch":"team", "team-training":"team", "tripadvisor":"team", "venue-faq":"team",
    "payroll":"money", "deposit-ledger":"money", "botanicals":"money", "christmas":"events", "printer-settings":"admin" },
  spaceForTile: { "Team":"team", "Accounts":"money", "FOH":"ops", "Office":"admin", "Weddings, Events & Marketing":"events", "Tools":"admin", "Housekeeping":"ops",
    "Daily Checks & Comms":"ops", "Safes, Floats, Tills & Cash up":"money", "Maintenance":"ops", "F&B Management":"ops", "HOD":"team", "Botanicals":"money" },
  order: {},
  hidden: [],
  home: { blocks:[ { id:"flash", on:true }, { id:"revenue", on:true }, { id:"needs", on:true }, { id:"favs", on:true }, { id:"recent", on:true }, { id:"spaces", on:true } ], greeting:"Good {time}, {first}", message:"", weather:true, place:"Beamish", lat:"54.88", lon:"-1.66" },
  quick: [
    { label:"Write a hand over", key:"handover", tab:"new" }, { label:"Log a maintenance job", key:"maintenance", tab:"log" }, { label:"Log a daily check", key:"checks-log", tab:"" },
    { label:"Raise a purchase order", key:"po-tracker", tab:"" }, { label:"Order staff lunch", key:"staff-lunch", tab:"order" }, { label:"Sell a gift voucher", key:"black-friday", tab:"record" },
    { label:"Add to the order list", key:"to-order", tab:"list" }, { label:"Send a file", key:"file-transfer", tab:"" }, { label:"Raise an ATR", key:"atr", tab:"request" }
  ],
  look: { density:"comfortable", motion:true, skin:true, maxTabs:8 },
  revenue: { "head-of-department":"all", "fb-supervisor":"fb" },      // who sees yesterday's revenue, by job profile (the server enforces it)
  release: "testers"
};
const BLOCK_NAMES = { flash:"Today’s flash: rooms, covers, events and show-rounds", revenue:"Yesterday’s revenue", needs:"Needs you", favs:"Favourites", recent:"Recently opened", spaces:"Your spaces" };

function mergeCfg(saved){
  const c = Object.assign(clone(DEFAULTS), clone(saved || {}));
  c.home = Object.assign(clone(DEFAULTS.home), (saved && saved.home) || {});
  c.look = Object.assign(clone(DEFAULTS.look), (saved && saved.look) || {});
  c.revenue = Object.assign(clone(DEFAULTS.revenue), (saved && saved.revenue) || {});
  DEFAULTS.home.blocks.forEach((b, i) => { if (!c.home.blocks.some(x => x.id === b.id)) c.home.blocks.splice(i, 0, clone(b)); });      // a new block takes its usual place
  return c;
}

/* ================================================================ talking to the server */
async function api(action, params){
  const r = await fetch(FN, { method:"POST", headers:{ "apikey":ANON, "Content-Type":"application/json" }, body: JSON.stringify({ action, token:S.token, ...(params || {}) }) });
  let d = {};
  try { d = await r.json(); } catch(e){}
  if (!r.ok) {
    if (r.status === 401 && /Session expired/i.test(d.error || "")) setTimeout(() => sessionEnded(), 0);
    throw new Error(d.error || `Request failed (${r.status})`);
  }
  if (d.error) throw new Error(d.error);
  return d;
}
function toast(msg, bad){
  const t = $("#toast"); t.textContent = msg; t.className = "on" + (bad ? " bad" : "");
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ""; }, bad ? 5200 : 2600);
}
const toSignIn = () => location.replace(CLASSIC + "?next=new");
function sessionEnded(){
  if (!S.token) return;
  const t = S.token; S.token = ""; flashForget();
  fetch(FN, { method:"POST", headers:{ "apikey":ANON, "Content-Type":"application/json" }, body: JSON.stringify({ action:"logout", token:t }) }).catch(() => {});
  try { localStorage.removeItem(LS_TOKEN); } catch(e){}
  clearInterval(IDLE.t); toSignIn();
}
function signOut(){ try { if (navigator.clearAppBadge) navigator.clearAppBadge(); sessionStorage.removeItem(tabsKey()); } catch(e){} sessionEnded(); }

/* ================================================================ idle sign-out: the same rules as the current portal */
const IDLE = { min: 0, last: 0, sent: 0, t: null, warn: null };
function startIdle(min){ clearInterval(IDLE.t); IDLE.min = Number(min) || 0; if (!IDLE.min) return; IDLE.last = IDLE.sent = Date.now(); IDLE.t = setInterval(idleCheck, 10000); }
function sendTouch(){ IDLE.sent = Date.now(); api("touch").catch(() => { IDLE.sent = Date.now() - 50000; }); }
function activity(){
  if (!IDLE.min || !S.token) return;
  const n = Date.now(); IDLE.last = n;
  if (IDLE.warn) hideWarn();
  if (n - IDLE.sent > 60000) sendTouch();
}
function hideWarn(){ if (IDLE.warn) { IDLE.warn.remove(); IDLE.warn = null; } }
function idleCheck(){
  if (!IDLE.min || !S.token) return;
  const n = Date.now(), limit = IDLE.min * 60000, idleFor = n - IDLE.last;
  watchFrames(document, 0);
  if (idleFor >= limit) { sessionEnded(); return; }
  if (idleFor < 60000 && n - IDLE.sent > 60000) sendTouch();
  if (limit - idleFor > 120000) { hideWarn(); return; }
  if (!IDLE.warn) {
    const d = document.createElement("div"); d.className = "idlewarn"; d.setAttribute("role", "alert");
    d.innerHTML = `<span>You will be signed out in <b></b> because the portal has not been used.</span><button type="button" class="btn light">Stay signed in</button>`;
    d.querySelector("button").onclick = () => { activity(); sendTouch(); };
    document.body.appendChild(d); IDLE.warn = d;
  }
  const secs = Math.max(1, Math.ceil((limit - idleFor) / 1000));
  IDLE.warn.querySelector("b").textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}
const ACT_EVENTS = ["pointerdown","pointermove","keydown","keyup","touchstart","touchmove","wheel","scroll","mousemove","click","input","focusin","dragover","drop","paste"];
const WATCHED = new WeakSet();
function watchActivity(doc){ try { if (!doc || WATCHED.has(doc)) return; WATCHED.add(doc); ACT_EVENTS.forEach(ev => doc.addEventListener(ev, activity, { capture:true, passive:true })); } catch(e){} }
function watchFrames(doc, depth){ try { if (depth > 3) return; doc.querySelectorAll("iframe").forEach(f => { try { const d = f.contentDocument; if (d) { watchActivity(d); watchFrames(d, depth + 1); } } catch(e){} }); } catch(e){} }

/* ================================================================ the model: apps and spaces, built from the person's own tiles */
const byKey = k => S.portals.find(p => p.key === k);
let MODEL = { apps: [], spaces: [] };
function buildModel(){
  const c = S.cfg, have = new Map(S.portals.map(p => [p.key, p])), hidden = new Set(c.hidden), used = new Set(), apps = [];
  const spaceIds = c.spaces.map(s => s.id), lastSpace = spaceIds[spaceIds.length - 1];
  const inSpace = id => spaceIds.includes(id) ? id : lastSpace;
  c.groups.forEach((g, i) => {
    const mine = g.keys.filter(k => have.has(k) && !used.has(k) && !hidden.has(k));
    g.keys.forEach(k => used.add(k));
    if (!mine.length) return;
    const one = mine.length === 1 ? have.get(mine[0]) : null;       // someone with only one part of a group sees that part by its own name
    apps.push({ id:g.id, name: one ? one.label : g.name, icon: one ? tileIcon(one) : (g.icon || "grid"), blurb: (one ? one.description : g.blurb) || "", space: inSpace(g.space), keys: mine, rank: i });
  });
  S.portals.forEach((p, i) => {
    if (used.has(p.key) || hidden.has(p.key)) return;
    apps.push({ id:p.key, name:p.label, icon:tileIcon(p), blurb:p.description || "", space: inSpace(c.appSpace[p.key] || c.spaceForTile[p.tile_group]), keys:[p.key], rank: 1000 + i });
  });
  const spaces = c.spaces.filter(s => !s.hidden).map(s => {
    const order = c.order[s.id] || [], at = a => { const i = order.indexOf(a.id); return i < 0 ? 10000 + a.rank : i; };
    return Object.assign({}, s, { apps: apps.filter(a => a.space === s.id).sort((x, y) => at(x) - at(y)) });
  }).filter(s => s.apps.length);
  MODEL = { apps: spaces.flatMap(s => s.apps), spaces };
}
const appById = id => MODEL.apps.find(a => a.id === id);
const appOfKey = key => MODEL.apps.find(a => a.keys.includes(key));
const spaceById = id => MODEL.spaces.find(s => s.id === id);
const spaceName = id => (spaceById(id) || {}).name || "";
const badgeOf = keys => keys.reduce((n, k) => n + (S.badges[k] || 0), 0);
const badge = n => n ? `<span class="bdg">${n > 99 ? "99+" : n}</span>` : "";
const hrefApp = (key, tab, ref) => { const a = appOfKey(key); if (!a) return "#/"; const q = new URLSearchParams(); if (tab) q.set("tab", tab); if (ref) q.set("ref", ref); return `#/app/${a.id}/${key}${q.toString() ? "?" + q : ""}`; };
const tabsFor = key => { const p = byKey(key); if (!p) return []; return S.tabs.filter(t => t.app_key === key && (!Array.isArray(p.allowed_tabs) || p.allowed_tabs.includes(t.tab_key))); };
function go(hash){ if (location.hash === hash) render(); else location.hash = hash; }
function openKey(key, tab, ref){
  if (!byKey(key)) { toast("You don't have access to that app. Ask your manager or the GM for it.", true); return; }
  if (!appOfKey(key)) { toast("That app is hidden in the new portal. Turn it back on under Settings.", true); return; }
  closeLayer(); go(hrefApp(key, tab, ref));
}

/* ================================================================ favourites (shared with the current portal) and recents */
const favs = () => (S.layout && S.layout.favs) || [];
/* The person's own layout, saved on the server so it follows them to other devices. Pins and hidden blocks are only sent when they are what changed. */
async function saveLayout(patch, failed){
  const before = S.layout, next = Object.assign({ order:[], hidden:[], favs:[], pins:[] }, S.layout, patch);
  const show = () => { if (S.ready) { syncTabs(); paintChrome(); if (ROUTE.name !== "app") renderView(); } };
  S.layout = next; show();
  const send = { order: next.order || [], hidden: next.hidden || [], favs: next.favs || [] };
  ["pins", "off"].forEach(k => { if (k in patch) send[k] = next[k]; });
  try { await api("save_layout", { layout: send }); } catch(e){ S.layout = before; show(); toast(failed + e.message, true); }
}
const favList = () => favs().filter(k => byKey(k) && appOfKey(k)).sort((a, b) => byKey(a).label.localeCompare(byKey(b).label, "en-GB", { sensitivity:"base" }));
const toggleFav = key => saveLayout({ favs: favs().includes(key) ? favs().filter(k => k !== key) : favs().concat(key) }, "Could not save that favourite: ");

/* ---- pinned apps: always there as tabs, first in the strip, on every device the person signs in on */
const pins = () => (S.layout && S.layout.pins) || [];
function pinnedApps(){                                  // one per app, in pinned order, leaving out anything they cannot open now
  const out = [];
  pins().forEach(k => { const a = byKey(k) && appOfKey(k); if (a && !out.some(x => x.id === a.id)) out.push({ id:a.id, key:k }); });
  return out;
}
const isPinned = id => pinnedApps().some(p => p.id === id);
function savePins(list){                                // list: the pinned apps as they should now be; pins for apps they cannot open now are kept
  const unseen = pins().filter(k => !(byKey(k) && appOfKey(k)));
  return saveLayout({ pins: list.concat(unseen) }, "Could not save your pinned apps: ");
}
function togglePin(key){
  const a = byKey(key) && appOfKey(key); if (!a) return;
  const list = pinnedApps();
  if (list.some(p => p.id === a.id)) {
    const inUse = a.keys.some(k => FR.has(k)) || (ROUTE.name === "app" && ROUTE.parts[1] === a.id);
    if (!inUse) S.open = S.open.filter(t => t.id !== a.id);          // unpinned and never looked at today: the tab goes too
    savePins(list.filter(p => p.id !== a.id).map(p => p.key));
    toast(`${tabName({ id:a.id, key })} unpinned.`);
  } else {
    if (list.length >= maxTabs()) { toast(`You can pin up to ${maxTabs()} apps.`, true); return; }
    savePins(list.map(p => p.key).concat(key));
    toast(`${tabName({ id:a.id, key })} pinned. It will be there every time.`);
  }
}
function movePin(i, dir){
  const list = pinnedApps().map(p => p.key), j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  savePins(list);
}
const recentKey = () => "bhbn_recent_" + String((S.user && S.user.email) || "").toLowerCase();
const recents = () => (store.get(recentKey()) || []).filter(k => byKey(k) && appOfKey(k));
function noteRecent(key){ store.set(recentKey(), [key].concat((store.get(recentKey()) || []).filter(k => k !== key)).slice(0, 8)); }

/* ================================================================ chrome: sidebar, top bar, phone dock */
let ROUTE = { name:"home", parts:[], q:new URLSearchParams() };
function parseRoute(){
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  return { name: parts[0] || "home", parts, q: new URLSearchParams(query || "") };
}
const sideOpen = () => new Set(store.get("bhbn_open_spaces") || []);
function paintSide(){
  const open = sideOpen(), cur = ROUTE.name === "app" ? appById(ROUTE.parts[1]) : null;
  if (cur) open.add(cur.space);
  if (ROUTE.name === "space") open.add(ROUTE.parts[1]);
  const needs = badgeOf(S.portals.map(p => p.key));
  const item = (href, ic, label, n, on, cls) => `<a class="si ${cls || ""}${on ? " on" : ""}" href="${href}" title="${esc(label)}">${icon(ic, 19)}<span>${esc(label)}</span>${badge(n)}</a>`;
  let h = `<div class="s-brand"><a href="#/" class="mk">BH</a><div><b>Black Horse</b><small>Staff portal</small></div><button class="s-fold" data-act="fold" title="Hide or show the menu">${icon("sidebar", 18)}</button></div>
    <button class="s-search" data-act="search" title="Search (Ctrl K)">${icon("search", 17)}<span>Search</span><kbd>Ctrl K</kbd></button>
    <div class="s-scroll">`;
  h += item("#/", "home", "Home", 0, ROUTE.name === "home") + item("#/needs", "bell", "Needs you", needs, ROUTE.name === "needs");
  const f = favList();
  if (f.length) h += `<div class="s-h">Favourites</div>` + f.map(k => item(hrefApp(k), tileIcon(byKey(k)), byKey(k).label, S.badges[k] || 0, ROUTE.name === "app" && ROUTE.parts[2] === k, "sub")).join("");
  h += `<div class="s-h">Spaces</div>`;
  h += MODEL.spaces.map(s => `<div class="s-space${open.has(s.id) ? " open" : ""}">
      <div class="s-row"><a class="si${ROUTE.name === "space" && ROUTE.parts[1] === s.id ? " on" : ""}" href="#/space/${s.id}" title="${esc(s.name)}">${icon(s.icon, 19)}<span>${esc(s.name)}</span>${open.has(s.id) ? "" : badge(badgeOf(s.apps.flatMap(a => a.keys)))}</a>
      <button class="s-tw" data-act="twist" data-id="${s.id}" aria-label="Show ${esc(s.name)} apps" aria-expanded="${open.has(s.id)}">${icon("chevron", 15)}</button></div>
      <div class="s-kids">${s.apps.map(a => `<a class="si kid${cur && cur.id === a.id ? " on" : ""}" href="${hrefApp(a.keys[0])}"><span>${esc(a.name)}</span>${badge(badgeOf(a.keys))}</a>`).join("")}</div></div>`).join("");
  h += `</div><div class="s-foot">`;
  if (S.canEdit) h += item("#/settings", "gear", "Settings", 0, ROUTE.name === "settings");
  h += item("#/me", "user", (S.user && S.user.name) || "Me", 0, ROUTE.name === "me") + `</div>`;
  const sc = $("#side .s-scroll"), top = sc ? sc.scrollTop : 0;
  $("#side").innerHTML = h;
  $("#side .s-scroll").scrollTop = top;
}
function paintDock(){
  const needs = badgeOf(S.portals.map(p => p.key)), on = n => ROUTE.name === n ? " on" : "";
  const inSpaces = ["spaces","space","app"].includes(ROUTE.name) ? " on" : "";
  $("#dock").innerHTML = `<a class="dk${on("home")}" href="#/">${icon("home", 22)}<span>Home</span></a>
    <a class="dk${on("needs")}" href="#/needs">${icon("bell", 22)}<span>Needs you</span>${badge(needs)}</a>
    <button class="dk add" data-act="quick" aria-label="Quick add">${icon("plus", 26)}</button>
    <a class="dk${inSpaces}" href="#/spaces">${icon("grid", 22)}<span>Spaces</span></a>
    <a class="dk${on("me")}${on("settings")}" href="#/me">${icon("user", 22)}<span>Me</span></a>`;
}
function paintBar(){
  const bar = $("#bar"), r = ROUTE;
  const crumbs = [["Home", "#/"]];
  let title = "", right = "", segs = "";
  if (r.name === "app") {
    const a = appById(r.parts[1]), key = r.parts[2], p = byKey(key);
    if (!a || !p) { bar.innerHTML = ""; return; }
    crumbs.push([spaceName(a.space), "#/space/" + a.space]);
    title = a.keys.length > 1 ? a.name : p.label;
    if (a.keys.length > 1) segs = `<div class="segs" role="tablist" aria-label="Parts of ${esc(a.name)}">${a.keys.map(k => `<a role="tab" aria-selected="${k === key}" href="${hrefApp(k)}">${esc(byKey(k).label)}${badge(S.badges[k] || 0)}</a>`).join("")}</div>`;
    const isFav = favs().includes(key);
    const pinned = isPinned(a.id);
    right = `<button class="ib${pinned ? " pinned" : ""}" data-act="pin" data-key="${esc(key)}" aria-pressed="${pinned}" title="${pinned ? "Unpin this app" : "Pin this app: it is there as a tab every time you sign in"}">${icon("pin", 19)}</button>
      <button class="ib${isFav ? " loved" : ""}" data-act="fav" data-key="${esc(key)}" aria-pressed="${isFav}" title="${isFav ? "Remove from favourites" : "Add to favourites"}">${icon("heart", 19)}</button>
      <button class="ib" data-act="reload" title="Reload this app">${icon("refresh", 18)}</button>`;
  } else if (r.name === "space") { const s = spaceById(r.parts[1]); title = s ? s.name : "Spaces"; }
  else if (r.name === "spaces") title = "Spaces";
  else if (r.name === "needs") title = "Needs you";
  else if (r.name === "me") title = "Me";
  else if (r.name === "settings") { title = "Settings"; if (r.parts[1]) crumbs.push(["Settings", "#/settings"]); if (r.parts[1]) title = (SETTINGS.find(x => x[0] === r.parts[1]) || [0, "Settings"])[1]; }
  bar.className = r.name === "home" ? "over" : (r.name === "app" ? "app" : "");
  if (r.name === "home") { bar.innerHTML = ""; return; }
  bar.innerHTML = `<div class="bar-row">
      <button class="ib back" data-act="back" title="Back">${icon("left", 20)}</button>
      <div class="bar-title"><div class="crumbs">${crumbs.map(c => `<a href="${c[1]}">${esc(c[0])}</a>`).join(`<i>${icon("chevron", 12)}</i>`)}</div><h1>${esc(title)}</h1></div>
      ${segs}<span class="grow"></span>${S.open.length ? `<button class="ib opencount" data-act="switcher" aria-label="Open apps"><b>${S.open.length}</b></button>` : ""}${right}
      <button class="ib bar-search" data-act="search" title="Search (Ctrl K)">${icon("search", 19)}</button></div>`;
  const sel = bar.querySelector('.segs [aria-selected="true"]'); if (sel && sel.scrollIntoView) sel.parentNode.scrollLeft = sel.offsetLeft - 16;
}
function paintChrome(){ paintSide(); paintDock(); paintTabs(); paintBar(); }

/* ================================================================ pages */
const greetingText = () => {
  const h = Number(new Date().toLocaleString("en-GB", { timeZone:"Europe/London", hour:"2-digit", hour12:false })) % 24;
  const time = h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
  return String(S.cfg.home.greeting || DEFAULTS.home.greeting).split("{time}").join(time).split("{first}").join(String((S.user && S.user.name) || "").split(" ")[0] || "there");
};
const needsList = () => S.portals.filter(p => S.badges[p.key] && appOfKey(p.key)).map(p => ({ p, n: S.badges[p.key], a: appOfKey(p.key) })).sort((x, y) => y.n - x.n);
const NEEDS_WORDS = { notices:["notice to read","notices to read"], "fb-todo":["job for you","jobs for you"], "hod-actions":["action for you","actions for you"], maintenance:["job outstanding","jobs outstanding"],
  "team-training":["training to do","training to do"], "checks-log":["check overdue","checks overdue"], "checks-admin":["check overdue","checks overdue"], "marketing-actions":["thing to look at","things to look at"],
  "file-transfer":["file to open","files to open"], "wedding-admin":["message from a couple","messages from couples"], "po-tracker":["purchase order waiting","purchase orders waiting"],
  christmas:["action due","actions due"], "team-survey":["survey to complete","surveys to complete"], "staff-lunch":["dish change to answer","dish changes to answer"] };
const needsRows = list => list.map(x => `<a class="need" href="${hrefApp(x.p.key)}"><span class="chip">${icon(tileIcon(x.p), 20)}</span><span class="t"><b>${esc(x.p.label)}</b><small>${x.n} ${esc((NEEDS_WORDS[x.p.key] || ["item","items"])[x.n === 1 ? 0 : 1])}</small></span>${badge(x.n)}${icon("chevron", 16)}</a>`).join("");
const tileCard = k => { const p = byKey(k); return `<a class="tile" href="${hrefApp(k)}"><span class="chip">${icon(tileIcon(p), 22)}</span><b>${esc(p.label)}</b>${badge(S.badges[k] || 0)}${S.newKeys.has(k) ? `<em>New</em>` : ""}</a>`; };
const spaceCards = () => `<div class="spaces">${MODEL.spaces.map(s => `<a class="sp" href="#/space/${s.id}"><span class="chip">${icon(s.icon, 24)}</span><b>${esc(s.name)}</b><small>${esc(s.blurb || "")}</small><span class="n">${s.apps.length} app${s.apps.length === 1 ? "" : "s"}${badge(badgeOf(s.apps.flatMap(a => a.keys)))}</span></a>`).join("")}</div>`;

function pageHome(){
  const list = needsList(), c = S.cfg.home, f = favList(), r = recents().slice(0, 6);
  const today = new Date().toLocaleDateString("en-GB", { weekday:"long", day:"numeric", month:"long", timeZone:"Europe/London" });
  const waiting = list.reduce((n, x) => n + x.n, 0);
  let h = `<section class="hero"><div class="wrap"><div class="hero-top"><div class="hero-hello"><small>${esc(today)}</small><h1>${esc(greetingText())}</h1>
    <p>${waiting ? (waiting === 1 ? "One thing needs" : waiting + " things need") + " your attention." : "You are all caught up."}</p>
    ${c.message ? `<p class="msg">${esc(c.message)}</p>` : ""}</div>${nowPanel()}</div>
    <div class="hero-actions"><button class="hsearch" data-act="search">${icon("search", 18)}<span>Search apps, tabs and actions</span></button><button class="btn light" data-act="quick">${icon("plus", 17)} Quick add</button></div></div></section><div class="wrap body">`;
  let first = true;
  if (S.open.length) h += `<section class="opennow"><h2>Open now</h2><div class="chips">${S.open.map(t => `<a href="${hrefApp(t.key)}">${icon(tabIcon(t), 16)}${esc(tabName(t))}</a>`).join("")}</div></section>`;
  for (const b of c.blocks) {
    if (!b.on) continue;
    let block = "";
    if (b.id === "flash") { const f = flashHtml(); if (f) block = `<div id="flash">${f}</div>`; }
    if (b.id === "revenue") { const v = revenueHtml(); if (v) block = `<div id="revenue">${v}</div>`; }
    if (b.id === "needs") block = `<div class="card needs"><h2>Needs you</h2>${list.length ? needsRows(list.slice(0, 6)) + (list.length > 6 ? `<a class="more" href="#/needs">See all ${list.length}</a>` : "") : `<p class="quiet">Nothing is waiting for you.</p>`}</div>`;
    if (b.id === "favs") block = `<section><h2>Favourites</h2>${f.length ? `<div class="tiles">${f.map(tileCard).join("")}</div>` : `<p class="quiet">Tap the heart at the top of any app and it appears here, and in the current portal too.</p>`}</section>`;
    if (b.id === "recent" && r.length) block = `<section><h2>Recently opened</h2><div class="chips">${r.map(k => `<a href="${hrefApp(k)}">${icon(tileIcon(byKey(k)), 16)}${esc(byKey(k).label)}</a>`).join("")}</div></section>`;
    if (b.id === "spaces") block = `<section><h2>Your spaces</h2>${spaceCards()}</section>`;
    if (!block) continue;
    const card = b.id === "needs" || b.id === "flash" || b.id === "revenue";
    h += first && card ? `<div class="lift">${block}</div>` : card ? `<section>${block}</section>` : block;
    first = false;
  }
  return h + `</div>`;
}
function pageSpace(id){
  const s = spaceById(id);
  if (!s) return pageSpaces();
  return `<div class="wrap body"><p class="quiet lead">${esc(s.blurb || "")}</p><div class="apps">${s.apps.map(a => `<div class="card app">
      <a class="app-head" href="${hrefApp(a.keys[0])}"><span class="chip">${icon(a.icon, 24)}</span><span class="t"><b>${esc(a.name)}</b><small>${esc(a.blurb)}</small></span>${badge(badgeOf(a.keys))}</a>
      ${a.keys.length > 1 ? `<div class="parts">${a.keys.map(k => `<a href="${hrefApp(k)}">${esc(byKey(k).label)}${badge(S.badges[k] || 0)}</a>`).join("")}</div>` : ""}</div>`).join("")}</div></div>`;
}
const pageSpaces = () => `<div class="wrap body">${spaceCards()}</div>`;
const pageNeeds = () => { const l = needsList(); return `<div class="wrap body narrow"><div class="card needs">${l.length ? needsRows(l) : `<p class="quiet">Nothing is waiting for you.</p>`}</div></div>`; };
function pinCard(){
  const list = pinnedApps();
  const choices = MODEL.spaces.map(s => {
    const opts = s.apps.filter(a => !list.some(p => p.id === a.id)).flatMap(a => a.keys.map(k => `<option value="${esc(k)}">${esc(a.keys.length > 1 ? a.name + " · " + byKey(k).label : byKey(k).label)}</option>`)).join("");
    return opts ? `<optgroup label="${esc(s.name)}">${opts}</optgroup>` : "";
  }).join("");
  return `<div class="card pins" id="pins"><h2>Pinned apps</h2><p class="quiet">These are there as tabs every time you use the new portal, on any device.</p>
    ${list.map((p, i) => { const name = tabName(p), a = appById(p.id), part = a.keys.length > 1 ? byKey(p.key).label : "";
      return `<div class="pinrow"><span class="chip">${icon(tabIcon(p), 18)}</span><a href="${hrefApp(p.key)}"><b>${esc(name)}</b>${part ? `<small>Opens on ${esc(part)}</small>` : ""}</a>
        <button class="ib sm" data-act="pinmove" data-i="${i}" data-dir="-1" aria-label="Move ${esc(name)} up" title="Move up"${i ? "" : " disabled"}>${icon("up", 15)}</button>
        <button class="ib sm" data-act="pinmove" data-i="${i}" data-dir="1" aria-label="Move ${esc(name)} down" title="Move down"${i < list.length - 1 ? "" : " disabled"}>${icon("down", 15)}</button>
        <button class="ib sm" data-act="pin" data-key="${esc(p.key)}" aria-label="Unpin ${esc(name)}" title="Unpin">${icon("close", 15)}</button></div>`; }).join("")}
    <select data-pinadd aria-label="Pin an app"><option value="">Pin an app…</option>${choices}</select></div>`;
}
const offList = () => (S.layout && S.layout.off) || [];
const toggleBlock = (id, on) => saveLayout({ off: on ? offList().filter(x => x !== id) : offList().concat(id) }, "Could not save your front page: ");
function frontCard(){                                   // only the parts a person can choose, and only if their job lets them see them
  if (!REV.data || !REV.data.level || !(S.cfg.home.blocks.find(b => b.id === "revenue") || {}).on) return "";
  return `<div class="card front"><h2>Your front page</h2><label class="sw"><input type="checkbox" data-front="revenue"${offList().includes("revenue") ? "" : " checked"}><span>Show yesterday’s revenue</span></label></div>`;
}
function pageMe(){
  return `<div class="wrap body narrow"><div class="card me"><div class="who"><span class="avatar">${esc(String(S.user.name || "?").split(/\s+/).map(x => x[0]).slice(0, 2).join(""))}</span><div><b>${esc(S.user.name)}</b><small>${esc(S.user.email)}</small></div></div>
    <div class="list">
      ${S.secOn ? `<button data-act="security">${icon("shield")}<span>Security and passkeys</span>${icon("chevron", 16)}</button>` : ""}
      ${S.canEdit ? `<a href="#/settings">${icon("gear")}<span>Settings</span>${icon("chevron", 16)}</a>` : ""}
      <a href="${CLASSIC}">${icon("back")}<span>Back to the current portal</span>${icon("chevron", 16)}</a>
      <button data-act="signout">${icon("logout")}<span>Sign out</span>${icon("chevron", 16)}</button>
    </div></div>${frontCard()}${pinCard()}</div>`;
}

function renderView(){
  const r = ROUTE, v = $("#view");
  if (r.name === "app") return;
  if (r.name === "settings") { renderSettings(); return; }
  v.innerHTML = r.name === "home" ? pageHome() : r.name === "space" ? pageSpace(r.parts[1]) : r.name === "spaces" ? pageSpaces() : r.name === "needs" ? pageNeeds() : r.name === "me" ? pageMe() : pageHome();
  if (r.name === "home") flashStart();
  if (r.name === "home" || r.name === "me") loadRevenue();
}
let lastHash = "";
function render(){
  const prev = ROUTE; ROUTE = parseRoute();
  const same = location.hash === lastHash; lastHash = location.hash;
  if (ROUTE.name === "settings" && !S.canEdit) { location.replace("#/"); return; }
  if (ROUTE.name === "app") {
    const a = appById(ROUTE.parts[1]), key = ROUTE.parts[2];
    const app = a && a.keys.includes(key) ? a : appOfKey(key);
    if (!app || !byKey(key)) { location.replace("#/"); return; }
    ROUTE.parts[1] = app.id;
  }
  document.body.dataset.route = ROUTE.name;
  paintChrome();
  if (ROUTE.name === "app") {
    $("#view").hidden = true; $("#frames").classList.add("on");
    mountApp(ROUTE.parts[2], ROUTE.q.get("tab"), ROUTE.q.get("ref"));
  } else {
    $("#frames").classList.remove("on"); $("#view").hidden = false;
    renderView();
    if (!same) $("#view").scrollTop = 0;
  }
  if (prev.name === "app" && !same) setTimeout(refreshBadges, 600);          // what was just dealt with comes off the numbers
}

/* ================================================================ apps, shown inside: the same screens the current portal shows.
   Several can be open at once. Each has a tab (one per app; an app with several parts keeps each part you have looked at), and stays exactly
   as you left it until you close its tab. */
const FR = new Map();                       // tile key -> { el, frame, tab, ref, key }
const tabsKey = () => "bhbn_tabs_" + String((S.user && S.user.email) || "").toLowerCase();
function saveTabs(){ try { sessionStorage.setItem(tabsKey(), JSON.stringify(S.open.map(t => ({ key:t.key, used:t.used })))); } catch(e){} }
/* after a reload (or a change of layout) the tabs are rebuilt from the tiles they were showing; each loads again when you go to it */
function syncTabs(list){
  const now = list || S.open, out = [];
  pinnedApps().forEach(p => {
    const t = now.find(x => byKey(x.key) && (appOfKey(x.key) || {}).id === p.id);
    out.push({ id:p.id, key: t ? t.key : p.key, used: t ? t.used || 0 : 0 });
  });
  now.forEach(t => { const a = byKey(t.key) && appOfKey(t.key); if (a && !out.some(x => x.id === a.id)) out.push({ id:a.id, key:t.key, used:t.used || 0 }); });
  S.open = out; saveTabs();
}
function restoreTabs(){ let l = []; try { l = JSON.parse(sessionStorage.getItem(tabsKey()) || "[]"); } catch(e){} syncTabs(l); }
const maxTabs = () => Math.max(2, Math.min(20, Number(S.cfg.look.maxTabs) || 8));
const liveKey = () => ROUTE.name === "app" ? ROUTE.parts[2] : "";
function dropFrame(key){ const f = FR.get(key); if (!f) return; f.el.remove(); FR.delete(key); }
function dropApp(id){ const a = appById(id); Array.from(FR.keys()).forEach(k => { if (a ? a.keys.includes(k) : k === id) dropFrame(k); }); }
function showFrame(key){ FR.forEach((f, k) => f.el.classList.toggle("on", k === key)); }
function noteTab(key){
  const a = appOfKey(key);
  let t = S.open.find(x => x.id === a.id);
  if (!t) {
    t = { id:a.id, key, used:Date.now() }; S.open.push(t);
    while (S.open.length > maxTabs()) {                                // make room: the one looked at longest ago goes
      const old = S.open.filter(x => x !== t && !isPinned(x.id)).sort((x, y) => x.used - y.used)[0];
      if (!old) break;
      dropApp(old.id); S.open = S.open.filter(x => x !== old);
      toast(`Closed ${tabName(old)} to make room. ${maxTabs()} apps can be open at once.`);
    }
  }
  t.key = key; t.used = Date.now(); saveTabs();
}
function closeTab(id){
  const i = S.open.findIndex(t => t.id === id); if (i < 0) return;
  if (isPinned(id)) { toast("That one is pinned. Unpin it to close it."); return; }
  const active = ROUTE.name === "app" && ROUTE.parts[1] === id;
  dropApp(id); S.open.splice(i, 1); saveTabs();
  if (active) { const n = S.open[Math.min(i, S.open.length - 1)]; location.replace(n ? hrefApp(n.key) : "#/"); }
  else { paintTabs(); paintBar(); if (ROUTE.name !== "app") renderView(); }
}
function closeAllTabs(){                                  // pinned apps stay
  S.open.filter(t => !isPinned(t.id)).forEach(t => dropApp(t.id));
  S.open = S.open.filter(t => isPinned(t.id)); saveTabs();
  if (ROUTE.name === "app" && !isPinned(ROUTE.parts[1])) location.replace("#/"); else { paintTabs(); paintBar(); if (ROUTE.name !== "app") renderView(); }
}
const tabName = t => { const a = appById(t.id), p = byKey(t.key); return !a ? (p ? p.label : "") : a.keys.length > 1 ? a.name : (p || {}).label || a.name; };
const tabIcon = t => { const a = appById(t.id); return a ? a.icon : tileIcon(byKey(t.key)); };
function paintTabs(){
  const el = $("#tabs");
  el.hidden = !S.open.length;
  const sc = el.querySelector(".t-scroll"), left = sc ? sc.scrollLeft : 0;
  el.innerHTML = `<div class="t-scroll" role="tablist" aria-label="Open apps">${S.open.map(t => {
      const on = ROUTE.name === "app" && ROUTE.parts[1] === t.id, a = appById(t.id), p = byKey(t.key);
      const part = a && a.keys.length > 1 && p ? p.label : "";
      const pinned = isPinned(t.id);
      return `<div class="tab${on ? " on" : ""}${pinned ? " pinned" : ""}" data-tabid="${esc(t.id)}"><button role="tab" aria-selected="${on}" data-act="tab" data-id="${esc(t.id)}" title="${esc(tabName(t) + (part ? " · " + part : ""))}">${icon(tabIcon(t), 16)}<span>${esc(tabName(t))}</span>${badge(a ? badgeOf(a.keys) : 0)}</button>${pinned ? `<button class="tx pinmark" data-act="pin" data-key="${esc(t.key)}" aria-label="Unpin ${esc(tabName(t))}" title="Pinned. Click to unpin">${icon("pin", 13)}</button>` : `<button class="tx" data-act="tabx" data-id="${esc(t.id)}" aria-label="Close ${esc(tabName(t))}" title="Close">${icon("close", 13)}</button>`}</div>`;
    }).join("")}<button class="t-add" data-act="search" title="Open another app" aria-label="Open another app">${icon("plus", 17)}</button></div>`;
  const now = el.querySelector(".t-scroll"); now.scrollLeft = left;
  const sel = now.querySelector(".tab.on");
  if (sel) { if (sel.offsetLeft < now.scrollLeft) now.scrollLeft = sel.offsetLeft; else if (sel.offsetLeft + sel.offsetWidth > now.scrollLeft + now.clientWidth) now.scrollLeft = sel.offsetLeft + sel.offsetWidth - now.clientWidth + 40; }
}
/* phones have no room for a strip: a button with the number of open apps brings up the list */
function openSwitcher(){
  openLayer(`<div class="shade" data-act="close"></div><div class="sheet" role="dialog" aria-label="Open apps"><div class="grab"></div><h2>Open apps</h2>
    ${S.open.length ? `<div class="list">${S.open.map(t => `<div class="openrow${ROUTE.name === "app" && ROUTE.parts[1] === t.id ? " on" : ""}"><button data-act="tab" data-id="${esc(t.id)}"><span class="chip">${icon(tabIcon(t), 20)}</span><span>${esc(tabName(t))}</span></button><button class="ib${isPinned(t.id) ? " pinned" : ""}" data-act="pin" data-key="${esc(t.key)}" data-stay="1" aria-pressed="${isPinned(t.id)}" aria-label="Pin ${esc(tabName(t))}">${icon("pin", 16)}</button>${isPinned(t.id) ? `<span class="ib gap" aria-hidden="true"></span>` : `<button class="ib" data-act="tabx" data-id="${esc(t.id)}" data-stay="1" aria-label="Close ${esc(tabName(t))}">${icon("close", 16)}</button>`}</div>`).join("")}</div>
      <div class="row"><button class="btn ghost" data-act="closeall">Close all</button><button class="btn" data-act="search">${icon("plus", 16)} Open another</button></div>` : `<p class="quiet">Nothing is open.</p>`}
  </div>`, "sheeted");
}

async function mountApp(key, tab, ref){
  const p = byKey(key);
  noteTab(key); paintTabs(); paintBar();
  let f = FR.get(key);
  if (f && ref && f.ref !== ref) { dropFrame(key); f = null; }
  if (f) { showFrame(key); if (tab && tab !== f.tab) { f.tab = tab; jumpTab(f, tab); } return; }
  const el = document.createElement("div"); el.className = "fr";
  el.innerHTML = `<div class="loading"><div class="sk h"></div><div class="sk row"></div><div class="sk block"></div><div class="sk block"></div></div>`;
  f = { el, frame:null, key, tab: tab || "", ref: ref || "" };
  FR.set(key, f); $("#frames").appendChild(el); showFrame(key);
  const alive = () => FR.get(key) === f;
  if (S.newKeys.has(key)) { S.newKeys.delete(key); api("new_access_done", { keys:[key] }).catch(() => {}); }
  if (p.requires_2fa && !(await ensureStepup())) { if (alive()) { const a = appOfKey(key); dropFrame(key); if (a && !a.keys.some(k => FR.has(k))) closeTab(a.id); else history.back(); } return; }
  if (!alive()) return;
  noteRecent(key);
  const frame = document.createElement("iframe");
  frame.title = p.label; frame.allow = "clipboard-read; clipboard-write";
  frame.dataset.key = key; f.frame = frame;
  let url;
  if (key === "po-tracker") {
    try { url = (await api("po_sso")).url; } catch(e){ if (alive()) el.innerHTML = `<div class="fail"><h2>${esc(p.label)}</h2><p>${esc(e.message)}</p><button class="btn" data-act="reload">Try again</button></div>`; return; }
    if (!alive()) return;
    frame.dataset.injected = "1";
  } else {
    const cfg = AUTOLOGIN[key];
    if (cfg && cfg.store === "local") { try { localStorage.setItem(cfg.key, cfg.value(p)); } catch(e){} }
    if (cfg && cfg.extra) { try { localStorage.setItem(cfg.extra.key, cfg.extra.value(p)); } catch(e){} }
    url = ref ? `${p.url}${p.url.includes("?") ? "&" : "?"}ref=${encodeURIComponent(ref)}` : p.url;
    frame.dataset.injected = "0";
  }
  frame.addEventListener("load", () => onFrameLoad(f));
  frame.src = url;
  el.appendChild(frame);
  setTimeout(() => el.querySelector(".loading")?.remove(), 12000);      // never leave the placeholder over a slow app
}
function onFrameLoad(f){
  if (FR.get(f.key) !== f) return;
  const frame = f.frame, cfg = AUTOLOGIN[f.key], p = byKey(f.key);
  try { frame.contentWindow.sessionStorage.setItem("bhb_staff_email", S.user.email || ""); frame.contentWindow.sessionStorage.setItem("bhb_staff_token", S.token || ""); } catch(e){}
  try { watchActivity(frame.contentWindow.document); } catch(e){}
  /* the app booted before it could see who is signed in: one reload, exactly as the current portal does */
  if (frame.dataset.injected !== "1") {
    frame.dataset.injected = "1";
    try {
      if (cfg && cfg.store === "session") frame.contentWindow.sessionStorage.setItem(cfg.key, cfg.value(p));
      frame.contentWindow.location.reload();
      return;
    } catch(e){}
  }
  let doc = null;
  try { doc = frame.contentDocument; } catch(e){}
  if (doc && doc.head) {
    if (p) applyRestrictions(doc, p);
    if (S.cfg.look.skin) applySkin(doc);
    try { doc.addEventListener("keydown", onKey); } catch(e){}
  }
  f.el.querySelector(".loading")?.remove();
  if (f.tab) jumpTab(f, f.tab);
}
function reloadLive(){ const key = liveKey(), f = FR.get(key); if (!f) return; const tab = f.tab, ref = f.ref; dropFrame(key); mountApp(key, tab, ref); }
/* make the app's own screen sit inside the new portal: its title bar goes (the new portal shows the title), its tabs are restyled */
function applySkin(doc){
  try {
    if (!doc.getElementById("bhbnSkin")) {
      const l = doc.createElement("link"); l.id = "bhbnSkin"; l.rel = "stylesheet"; l.href = new URL("next-skin.css", location.href).href;
      doc.head.appendChild(l);
    }
    const tidy = () => {
      const h = doc.querySelector("header.top"); if (!h) return;
      const useful = Array.from(h.querySelectorAll("button,select,input,a[href]")).some(e => !e.closest(".brand") && e.id !== "signout" && !/^\s*(sign|log) ?out\s*$/i.test(e.textContent) && !e.hidden && e.style.display !== "none" && !e.closest("[hidden]"));
      h.classList.toggle("bhbn-empty", !useful);
    };
    tidy(); setTimeout(tidy, 700); setTimeout(tidy, 2500);
  } catch(e){}
}
/* press the app's own tab button (some apps draw their tabs only after their data has loaded, so keep trying for a while) */
function jumpTab(f, tab){
  if (!/^[a-z0-9_-]{1,40}$/i.test(tab)) return;
  let tries = 0, pressed = 0;
  const step = () => {
    if (FR.get(f.key) !== f || ++tries > 32) return;
    let b = null;
    try { b = f.frame.contentDocument.querySelector(`button[data-view="${tab}"],button[data-tab="${tab}"],button[data-page="${tab}"]`); } catch(e){ return; }
    if (b && !b.hidden && b.getAttribute("aria-current") !== "page" && pressed < 3) { b.click(); pressed++; }
    if (pressed < 2) setTimeout(step, pressed ? 900 : 250);
  };
  step();
}

/* ================================================================ layers: search, quick add, pop-ups */
let closeFn = null;
function closeLayer(){ const l = $("#layer"); l.innerHTML = ""; l.className = ""; const f = closeFn; closeFn = null; if (f) f(); }
function openLayer(html, cls, onClose){
  closeFn = null;
  const l = $("#layer"); l.className = "on " + (cls || ""); l.innerHTML = html; closeFn = onClose || null;
}

function searchItems(){
  const items = [];
  MODEL.apps.forEach(a => {
    if (a.keys.length > 1) items.push({ t:a.name, s:spaceName(a.space), ic:a.icon, go:() => openKey(a.keys[0]), w:3 });
    a.keys.forEach(k => {
      const p = byKey(k);
      items.push({ t:p.label, s:spaceName(a.space) + (a.keys.length > 1 ? " · " + a.name : ""), ic:tileIcon(p), go:() => openKey(k), w:3 });
      tabsFor(k).forEach(t => items.push({ t:t.label, s:p.label, ic:tileIcon(p), go:() => openKey(k, t.tab_key), w:1 }));
    });
  });
  quickList().forEach(q => items.push({ t:q.label, s:"Quick action", ic:"plus", go:() => openKey(q.key, q.tab), w:2 }));
  if (S.canEdit) SETTINGS.forEach(x => items.push({ t:x[1], s:"Settings", ic:"gear", go:() => { closeLayer(); go("#/settings/" + x[0]); }, w:1 }));
  return items;
}
function openSearch(){
  const items = searchItems();
  let hits = [], at = 0;
  openLayer(`<div class="shade" data-act="close"></div><div class="palette" role="dialog" aria-label="Search">
    <div class="pin">${icon("search", 19)}<input id="q" type="search" placeholder="Search apps, tabs and actions" autocomplete="off" enterkeyhint="go"><button class="ib" data-act="close" aria-label="Close">${icon("close", 18)}</button></div>
    <div id="hits" role="listbox"></div></div>`, "search");
  const box = $("#hits"), q = $("#q");
  const paint = () => {
    box.innerHTML = hits.length ? hits.map((x, i) => `<button role="option" aria-selected="${i === at}" data-i="${i}"><span class="chip">${icon(x.ic, 18)}</span><span class="t"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span></button>`).join("") : `<p class="quiet">Nothing matches that.</p>`;
    const sel = box.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block:"nearest" });
  };
  const find = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits = items.map(x => {
      const t = x.t.toLowerCase(), all = t + " " + x.s.toLowerCase();
      if (!words.every(w => all.includes(w))) return null;
      return { x, score: x.w + (words.length && t.startsWith(words[0]) ? 6 : 0) + words.filter(w => t.includes(w)).length * 3 };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(h => h.x);
    if (!words.length) hits = recents().map(k => items.find(x => x.t === byKey(k).label && x.w === 3)).filter(Boolean).concat(items.filter(x => x.w === 2));
    hits = hits.slice(0, 14); at = 0; paint();
  };
  q.addEventListener("input", find);
  q.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { at = Math.min(hits.length - 1, at + 1); paint(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { at = Math.max(0, at - 1); paint(); e.preventDefault(); }
    else if (e.key === "Enter" && hits[at]) { e.preventDefault(); const h = hits[at]; closeLayer(); h.go(); }
  });
  box.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) { const h = hits[b.dataset.i]; closeLayer(); h.go(); } });
  find(); setTimeout(() => q.focus(), 30);
}
const quickList = () => (S.cfg.quick || []).filter(q => { const p = byKey(q.key); if (!p || !appOfKey(q.key)) return false; return !q.tab || !Array.isArray(p.allowed_tabs) || p.allowed_tabs.includes(q.tab); });
function openQuick(){
  const l = quickList();
  openLayer(`<div class="shade" data-act="close"></div><div class="sheet" role="dialog" aria-label="Quick add"><div class="grab"></div><h2>Quick add</h2>
    ${l.length ? `<div class="list">${l.map((q, i) => `<button data-q="${i}"><span class="chip">${icon(tileIcon(byKey(q.key)), 20)}</span><span>${esc(q.label)}</span>${icon("chevron", 16)}</button>`).join("")}</div>` : `<p class="quiet">There is nothing to quick add for your apps.</p>`}
    <button class="btn ghost wide" data-act="close">Close</button></div>`, "sheeted");
  $$("#layer [data-q]").forEach(b => b.onclick = () => { const q = l[b.dataset.q]; closeLayer(); openKey(q.key, q.tab); });
}
function modal(html, onClose){ openLayer(`<div class="shade"></div><div class="modal" role="dialog" aria-modal="true">${html}</div>`, "popup", onClose); }

/* ----- the pop-ups the current portal shows, from the same server actions ----- */
const paras = t => String(t || "").split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)}</p>`).join("");
const popupBusy = () => $("#layer").classList.contains("on");
async function popups(welcome){
  if (welcome && welcome.show) {
    const m = welcome.msg || {}, first = String(S.user.name || "").split(" ")[0] || "there";
    modal(`<small>The Black Horse Beamish</small><h2>${esc(String(m.heading || "Welcome, {first}").split("{first}").join(first))}</h2>${paras(m.body)}${m.sign_name ? `<p class="sign">${esc(m.sign_name)}<br><small>${esc(m.sign_role || "")}</small></p>` : ""}<div class="acts"><button class="btn" id="ok">${esc(m.button || "Let's get started")}</button></div>`);
    $("#ok").onclick = () => { closeLayer(); api("welcome_seen").catch(() => {}); noticePopups(); };
    return;
  }
  noticePopups();
}
async function noticePopups(){
  let list = [];
  try { list = (await api("notice_popups")).notices || []; } catch(e){}
  let i = 0;
  const show = () => {
    const n = list[i];
    if (!n) { newAccessPopup(); return; }
    if (popupBusy()) return;
    const ack = n.requires_ack && !n.already_acked;
    modal(`<small>Staff notice${list.length > 1 ? ` · ${i + 1} of ${list.length}` : ""}</small><h2>${esc(n.title)}</h2>${paras(n.body)}${n.doc_name ? `<p class="quiet">${esc(n.doc_name)} is attached: open the notice to read it.</p>` : ""}
      <div class="acts"><button class="btn" id="ok">${ack ? "I've read and understood this" : "Got it"}</button>${ack ? `<button class="btn ghost" id="later">Close for now</button>` : ""}<button class="link" id="open">Open in Staff Notices</button></div>`);
    const done = async (doAck, open) => { closeLayer(); try { await api("notice_popup_done", { id:n.id, ack:doAck }); } catch(e){} i++; if (open) openKey("notices"); else show(); };
    $("#ok").onclick = () => done(ack, false); if ($("#later")) $("#later").onclick = () => done(false, false); $("#open").onclick = () => done(false, true);
  };
  show();
}
async function newAccessPopup(){
  let list = [];
  try { list = (await api("new_access")).apps || []; } catch(e){}
  if (!list.length) { surveyPopup(); return; }
  S.newKeys = new Set(list.map(a => a.key)); if (ROUTE.name !== "app") renderView();
  if (popupBusy() || ROUTE.name === "app") return;
  const one = list.length === 1;
  modal(`<small>New on your portal</small><h2>${one ? "You now have access to " + esc(list[0].label) : "You now have access to " + list.length + " new apps"}</h2>${list.map(a => `<p><b>${esc(a.label)}</b>${a.description ? "<br>" + esc(a.description) : ""}</p>`).join("")}
    <div class="acts"><button class="btn" id="ok">Got it</button>${one ? `<button class="link" id="open">Open ${esc(list[0].label)}</button>` : ""}</div>`);
  const done = open => { closeLayer(); api("new_access_done", { keys: list.map(a => a.key) }).catch(() => {}); if (open) openKey(list[0].key); else surveyPopup(); };
  $("#ok").onclick = () => done(false); if ($("#open")) $("#open").onclick = () => done(true);
}
async function surveyPopup(){
  try { if (sessionStorage.getItem("bhb_survey_prompted")) return; } catch(e){}
  let d; try { d = await api("survey_prompt"); } catch(e){ return; }
  if (!d || !d.open || popupBusy() || ROUTE.name === "app") return;
  try { sessionStorage.setItem("bhb_survey_prompted", "1"); } catch(e){}
  const by = d.closes_on ? new Date(d.closes_on + "T12:00:00Z").toLocaleDateString("en-GB", { day:"numeric", month:"long", timeZone:"UTC" }) : "";
  modal(`<small>Team Survey</small><h2>${esc(d.title || "Please take the team survey")}</h2>${paras(d.body || "It is completely anonymous: your answers are saved without your name, and nobody can see who said what. It takes about ten minutes.")}${by ? `<p class="quiet">Open until ${esc(by)}.</p>` : ""}
    <div class="acts"><button class="btn" id="ok">${esc(d.button || "Take the survey now")}</button><button class="btn ghost" id="later">${esc(d.later || "Remind me later")}</button></div>`);
  $("#ok").onclick = () => { closeLayer(); openKey("team-survey"); }; $("#later").onclick = closeLayer;
}

/* ----- the emailed code that opens the sensitive apps (the same as the current portal) ----- */
async function ensureStepup(){
  try { if ((await api("stepup_status")).verified) return true; } catch(e){ toast(e.message, true); return false; }
  return new Promise(resolve => {
    let done = false;
    const finish = ok => { if (done) return; done = true; closeLayer(); resolve(ok); };
    modal(`<small>Confirm it is you</small><h2>Enter your code</h2><p id="stepmsg">Sending a six-digit code to your email…</p>
      <input id="stepcode" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="Six-digit code"><p class="err" id="steperr"></p>
      <div class="acts"><button class="btn" id="ok">Confirm</button><button class="btn ghost" id="again">Email me a new code</button><button class="link" id="cancel">Cancel</button></div>`, () => { if (!done) { done = true; resolve(false); } });
    const send = async () => { try { const r = await api("stepup_send"); $("#stepmsg") && ($("#stepmsg").textContent = `This part of the portal holds personal information. We have emailed a six-digit code to ${r.sent_to}. It works for 10 minutes.`); } catch(e){ $("#steperr") && ($("#steperr").textContent = e.message); } };
    const verify = async () => {
      const code = $("#stepcode").value.replace(/\D/g, "");
      if (code.length !== 6) { $("#steperr").textContent = "Enter the six digits from the email."; return; }
      try { await api("stepup_verify", { code }); finish(true); } catch(e){ $("#steperr").textContent = e.message; }
    };
    $("#ok").onclick = verify; $("#again").onclick = send; $("#cancel").onclick = () => finish(false);
    $("#stepcode").addEventListener("keydown", e => { if (e.key === "Enter") verify(); });
    send(); setTimeout(() => $("#stepcode")?.focus(), 30);
  });
}

/* Settings and Security live in the current portal's page, shown here, so there is only one copy of them */
function openClassicPanel(query, title){
  openLayer(`<div class="shade" data-act="close"></div><div class="panel" role="dialog" aria-label="${esc(title)}"><div class="panel-head"><h2>${esc(title)}</h2><button class="ib" data-act="close" aria-label="Close">${icon("close", 19)}</button></div><iframe id="embed" src="${CLASSIC}?${query}" title="${esc(title)}" allow="publickey-credentials-get *; publickey-credentials-create *; clipboard-write"></iframe></div>`, "paneled", () => refreshMe());
}

/* ================================================================ settings (the GM's controls for the new portal) */
const SETTINGS = [["apps","Apps and spaces"], ["home","Home page"], ["quick","Quick add"], ["look","Look"], ["who","Who can use it"], ["people","People and access"]];
const CLASSIC_TABS = [["users","Users and profiles","Add people, give or remove apps and tabs, reset sign-ins"], ["matrix","Access matrix","Everyone against every app, on one screen"], ["view","View as","See what another person sees"],
  ["welcome","Welcome message","The message new starters see first"], ["tiles","Tile headings","The headings used by the current portal"], ["po","PO Tracker","Roles, departments, nominal codes and reminders"], ["log","Changes log","Who changed what, and when (includes changes made here)"]];
const ED = { draft:null, tiles:null, catalogue:null, dirty:false, open:new Set() };
async function ensureCatalogue(){
  if (ED.catalogue) return;
  const d = await api("list_users");
  ED.catalogue = (d.apps || []).filter(a => a.active !== false);
}
function startDraft(){ if (ED.draft) return; ED.draft = clone(S.cfg); ED.tiles = {}; ED.dirty = false; }
function dropDraft(){ ED.draft = null; ED.tiles = null; ED.dirty = false; }
const tileOf = k => (ED.catalogue || []).find(a => a.key === k);
const tileName = k => (ED.tiles[k] && ED.tiles[k].label != null) ? ED.tiles[k].label : ((tileOf(k) || {}).label || k);
const tileDesc = k => (ED.tiles[k] && ED.tiles[k].description != null) ? ED.tiles[k].description : ((tileOf(k) || {}).description || "");
function draftApps(spaceId){
  const d = ED.draft, live = new Set(ED.catalogue.map(a => a.key)), used = new Set(), out = [];
  const ids = d.spaces.map(s => s.id), inSpace = id => ids.includes(id) ? id : ids[ids.length - 1];
  d.groups.forEach((g, i) => { const keys = g.keys.filter(k => live.has(k) && !used.has(k)); g.keys.forEach(k => used.add(k)); out.push({ id:g.id, group:g, keys, space:inSpace(g.space), rank:i }); });
  ED.catalogue.forEach((a, i) => { if (!used.has(a.key)) out.push({ id:a.key, keys:[a.key], space:inSpace(d.appSpace[a.key] || d.spaceForTile[a.tile_group]), rank:1000 + i }); });
  const order = d.order[spaceId] || [], at = a => { const i = order.indexOf(a.id); return i < 0 ? 10000 + a.rank : i; };
  return out.filter(a => a.space === spaceId).sort((x, y) => at(x) - at(y));
}
const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
const arrows = (act, data) => `<span class="arrows"><button class="ib sm" data-ed="${act}" ${data} data-dir="-1" title="Move up">${icon("up", 15)}</button><button class="ib sm" data-ed="${act}" ${data} data-dir="1" title="Move down">${icon("down", 15)}</button></span>`;
const swap = (arr, i, dir) => { const j = i + dir; if (i < 0 || j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; };

function edApps(){
  const d = ED.draft;
  const groupOfKey = k => d.groups.find(g => g.keys.includes(k));
  const tileRow = k => {
    const g = groupOfKey(k), off = d.hidden.includes(k);
    return `<div class="tilerow">
      <label>Name<input data-tile="${esc(k)}" data-f="label" value="${esc(tileName(k))}" maxlength="60"></label>
      <label>Description<input data-tile="${esc(k)}" data-f="description" value="${esc(tileDesc(k))}" maxlength="160"></label>
      <label>Part of<select data-part="${esc(k)}">${opt("", "On its own", g ? g.id : "")}${d.groups.map(x => opt(x.id, x.name, g ? g.id : "")).join("")}</select></label>
      <label class="sw"><input type="checkbox" data-show="${esc(k)}"${off ? "" : " checked"}><span>Show in the new portal</span></label></div>`;
  };
  return `<p class="quiet lead">Tile names and descriptions change in both portals. Spaces, grouping, order and hiding only change the new one. Who can open each app is set under People and access, and applies to both.</p>
    ${d.spaces.map((s, si) => `<div class="card ed-space">
      <div class="ed-head">${arrows("space", `data-i="${si}"`)}<input class="name" data-space="${si}" data-f="name" value="${esc(s.name)}" maxlength="30" aria-label="Space name">
        <input class="blurb" data-space="${si}" data-f="blurb" value="${esc(s.blurb || "")}" maxlength="90" aria-label="Space description" placeholder="What is in it">
        <select data-space="${si}" data-f="icon" aria-label="Icon">${["check","team","pound","events","admin","plate","bed","chart","gift","heart","cart","wrench","star","grid"].map(n => opt(n, n, s.icon)).join("")}</select>
        <button class="ib sm" data-ed="spacehide" data-i="${si}" title="${s.hidden ? "Show this space" : "Hide this space"}">${icon(s.hidden ? "eyeoff" : "eye", 16)}</button></div>
      ${draftApps(s.id).map(a => {
        const open = ED.open.has(a.id), name = a.group ? a.group.name : tileName(a.id);
        return `<div class="ed-app${open ? " open" : ""}">
          <div class="ed-row">${arrows("app", `data-space-id="${s.id}" data-id="${esc(a.id)}"`)}
            <button class="ed-name" data-ed="open" data-id="${esc(a.id)}">${icon("chevron", 14)}<b>${esc(name)}</b><small>${a.group ? (a.keys.length + " parts") : (d.hidden.includes(a.id) ? "hidden" : "")}</small></button>
            <select data-move="${esc(a.id)}" data-group="${a.group ? 1 : 0}" aria-label="Space">${d.spaces.map(x => opt(x.id, x.name, s.id)).join("")}</select></div>
          ${open ? `<div class="ed-more">${a.group ? `<div class="tilerow"><label>App name<input data-grp="${esc(a.id)}" data-f="name" value="${esc(a.group.name)}" maxlength="40"></label><label>Description<input data-grp="${esc(a.id)}" data-f="blurb" value="${esc(a.group.blurb || "")}" maxlength="120"></label>
              <button class="btn ghost sm" data-ed="ungroup" data-id="${esc(a.id)}">Split into separate apps</button></div><div class="ed-sub">Parts, in the order they show</div>
              ${a.keys.map(k => `<div class="ed-part">${arrows("part", `data-id="${esc(a.id)}" data-key="${esc(k)}"`)}<div>${tileRow(k)}</div></div>`).join("") || `<p class="quiet">No parts yet. Choose this app under “Part of” on another app.</p>`}` : tileRow(a.id)}</div>` : ""}</div>`;
      }).join("") || `<p class="quiet">Nothing in this space yet.</p>`}
    </div>`).join("")}
    <div class="row"><button class="btn ghost" data-ed="addspace">${icon("plus", 16)} New space</button><button class="btn ghost" data-ed="addgroup">${icon("plus", 16)} New combined app</button></div>`;
}
function edHome(){
  const h = ED.draft.home;
  return `<div class="card form"><label>Greeting<input data-home="greeting" value="${esc(h.greeting)}" maxlength="80"><small>{time} becomes morning, afternoon or evening. {first} becomes the person's first name.</small></label>
    <label>Message under the greeting<textarea data-home="message" rows="2" maxlength="240" placeholder="Optional, for example: Christmas party nights start Friday">${esc(h.message || "")}</textarea></label></div>
    <div class="card form"><h3>Clock and weather</h3><label class="sw"><input type="checkbox" data-home="weather"${h.weather !== false ? " checked" : ""}><span>Show today’s weather next to the clock</span></label>
      <label>Place name<input data-home="place" value="${esc(h.place || "")}" maxlength="40"></label>
      <label>Latitude<input data-home="lat" value="${esc(h.lat)}" inputmode="decimal" maxlength="12"></label>
      <label>Longitude<input data-home="lon" value="${esc(h.lon)}" inputmode="text" maxlength="12"><small>Where the weather is for. West of London is a minus number.</small></label>
      <p class="quiet">Today’s flash (room sales, restaurant covers, events and show-rounds) is shown to people who have the This week app.</p></div>
    <div class="card form"><h3>Who sees yesterday’s revenue</h3><p class="quiet">By job profile. Administrators always see everything.</p>
      ${(S.profiles || []).map(p => `<label>${esc(p.label)}<select data-revfor="${esc(p.key)}">${[["", "Does not see it"], ["fb", "Food and drink only"], ["all", "Everything"]].map(o => opt(o[0], o[1], (ED.draft.revenue || {})[p.key] || "")).join("")}</select></label>`).join("")}</div>
    <div class="card form"><h3>What the home page shows, in order</h3>${h.blocks.map((b, i) => `<div class="ed-row">${arrows("block", `data-i="${i}"`)}<label class="sw"><input type="checkbox" data-block="${i}"${b.on ? " checked" : ""}><span>${esc(BLOCK_NAMES[b.id] || b.id)}</span></label></div>`).join("")}</div>`;
}
function edQuick(){
  const q = ED.draft.quick;
  const tabs = k => S.tabs.filter(t => t.app_key === k);
  return `<p class="quiet lead">These are the shortcuts behind the round + button. People only see the ones for apps they can open.</p><div class="card form">
    ${q.map((x, i) => `<div class="ed-row quickrow">${arrows("quick", `data-i="${i}"`)}<input data-quick="${i}" data-f="label" value="${esc(x.label)}" maxlength="50" aria-label="Button wording">
      <select data-quick="${i}" data-f="key" aria-label="App">${ED.catalogue.map(a => opt(a.key, a.label, x.key)).join("")}</select>
      <select data-quick="${i}" data-f="tab" aria-label="Tab">${opt("", "Front page", x.tab || "")}${tabs(x.key).map(t => opt(t.tab_key, t.label, x.tab || "")).join("")}</select>
      <button class="ib sm" data-ed="delquick" data-i="${i}" title="Remove">${icon("close", 15)}</button></div>`).join("")}
    <button class="btn ghost" data-ed="addquick">${icon("plus", 16)} New shortcut</button></div>`;
}
function edLook(){
  const l = ED.draft.look;
  return `<div class="card form"><label>How many apps can stay open at once<select data-look="maxTabs">${[3,5,8,12,20].map(n => opt(String(n), String(n), String(l.maxTabs || 8))).join("")}</select><small>When one more is opened, the one you looked at longest ago closes. More open apps use more memory, mainly on phones.</small></label>
    <label>Spacing<select data-look="density">${opt("comfortable", "Comfortable", l.density)}${opt("compact", "Compact", l.density)}</select></label>
    <label class="sw"><input type="checkbox" data-look="motion"${l.motion ? " checked" : ""}><span>Movement and transitions</span></label>
    <label class="sw"><input type="checkbox" data-look="skin"${l.skin ? " checked" : ""}><span>Restyle the app screens to match the new portal</span></label>
    <p class="quiet">Turn the last one off if any app screen looks wrong: it then shows exactly as it does in the current portal.</p></div>`;
}
function edWho(){
  const d = ED.draft;
  return `<div class="card form"><label>Who can use the new portal<select data-release>${opt("testers", "Only the people listed below", d.release)}${opt("everyone", "Everyone who has a portal sign-in", d.release)}</select></label>
    <label>People testing it, one email or username per line<textarea data-testers rows="6">${esc((d.testers || []).join("\n"))}</textarea><small>They get a “New portal” button at the top of the current portal. Only administrators on this list can change these settings.</small></label></div>`;
}
const edPeople = () => `<p class="quiet lead">These are the current portal's own screens, so a change here is a change there.</p><div class="apps">${CLASSIC_TABS.map(t => `<button class="card app linkcard" data-classic="${t[0]}"><span class="chip">${icon("gear", 20)}</span><span class="t"><b>${esc(t[1])}</b><small>${esc(t[2])}</small></span>${icon("chevron", 16)}</button>`).join("")}</div>`;

async function renderSettings(){
  const v = $("#view"), sec = SETTINGS.some(x => x[0] === ROUTE.parts[1]) ? ROUTE.parts[1] : "apps";
  const top = v.scrollTop;
  try { await ensureCatalogue(); } catch(e){ v.innerHTML = `<div class="wrap body"><p class="err">${esc(e.message)}</p></div>`; return; }
  if (ROUTE.name !== "settings") return;
  startDraft();
  const body = { apps:edApps, home:edHome, quick:edQuick, look:edLook, who:edWho, people:edPeople }[sec]();
  v.innerHTML = `<div class="wrap body settings"><nav class="subnav">${SETTINGS.map(x => `<a href="#/settings/${x[0]}"${x[0] === sec ? ' aria-current="page"' : ""}>${esc(x[1])}</a>`).join("")}</nav>${body}
    <div class="savebar${ED.dirty ? " on" : ""}"><span>You have changes that are not saved.</span><button class="btn ghost" data-ed="discard">Discard</button><button class="btn" data-ed="save">Save changes</button></div></div>`;
  v.scrollTop = top;
}
const dirty = () => { ED.dirty = true; $(".savebar")?.classList.add("on"); };
function settingsInput(el){
  const d = ED.draft; if (!d || ROUTE.name !== "settings") return false;
  const t = el.dataset;
  if (t.tile) { (ED.tiles[t.tile] = ED.tiles[t.tile] || {})[t.f] = el.value; }
  else if (t.space !== undefined && t.f) d.spaces[t.space][t.f] = el.value;
  else if (t.grp) d.groups.find(g => g.id === t.grp)[t.f] = el.value;
  else if (t.home) d.home[t.home] = el.type === "checkbox" ? el.checked : el.value;
  else if (t.quick !== undefined) { d.quick[t.quick][t.f] = el.value; if (t.f === "key") d.quick[t.quick].tab = ""; }
  else if (t.look) d.look[t.look] = el.type === "checkbox" ? el.checked : el.value;
  else if (t.block !== undefined) d.home.blocks[t.block].on = el.checked;
  else if (t.revfor !== undefined) d.revenue[t.revfor] = el.value;
  else if (t.release !== undefined) d.release = el.value;
  else if (t.testers !== undefined) d.testers = el.value.split(/[\n,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  else return false;
  dirty(); return true;
}
function settingsChange(el){
  const d = ED.draft; if (!d || ROUTE.name !== "settings") return;
  const t = el.dataset;
  if (t.part !== undefined) {
    d.groups.forEach(g => { if (g.keys.includes(t.part) && !el.value) d.appSpace[t.part] = g.space; g.keys = g.keys.filter(k => k !== t.part); });
    if (el.value) d.groups.find(g => g.id === el.value).keys.push(t.part);
    dirty(); renderSettings(); return;
  }
  if (t.move !== undefined) {
    if (t.group === "1") d.groups.find(g => g.id === t.move).space = el.value; else d.appSpace[t.move] = el.value;
    dirty(); renderSettings(); return;
  }
  if (t.show !== undefined) { d.hidden = d.hidden.filter(k => k !== t.show); if (!el.checked) d.hidden.push(t.show); dirty(); renderSettings(); return; }
  if (t.quick !== undefined && t.f === "key") renderSettings();
}
async function settingsAction(b){
  const d = ED.draft, act = b.dataset.ed, i = Number(b.dataset.i), dir = Number(b.dataset.dir), id = b.dataset.id;
  if (act === "open") { ED.open.has(id) ? ED.open.delete(id) : ED.open.add(id); renderSettings(); return; }
  if (act === "discard") { dropDraft(); renderSettings(); return; }
  if (act === "save") { await saveSettings(b); return; }
  let changed = true;
  if (act === "space") changed = swap(d.spaces, i, dir);
  else if (act === "spacehide") d.spaces[i].hidden = !d.spaces[i].hidden;
  else if (act === "app") { const list = draftApps(b.dataset.spaceId).map(a => a.id); changed = swap(list, list.indexOf(id), dir); if (changed) d.order[b.dataset.spaceId] = list; }
  else if (act === "part") { const g = d.groups.find(x => x.id === id); changed = swap(g.keys, g.keys.indexOf(b.dataset.key), dir); }
  else if (act === "ungroup") { const g = d.groups.find(x => x.id === id); g.keys.forEach(k => { d.appSpace[k] = g.space; }); d.groups = d.groups.filter(x => x !== g); }
  else if (act === "addspace") d.spaces.push({ id:"s-" + Date.now().toString(36), name:"New space", icon:"grid", blurb:"" });
  else if (act === "addgroup") { const g = { id:"g-" + Date.now().toString(36), space:d.spaces[0].id, icon:"grid", name:"New combined app", blurb:"", keys:[] }; d.groups.unshift(g); d.order[g.space] = [g.id].concat(draftApps(g.space).map(a => a.id).filter(x => x !== g.id)); ED.open.add(g.id); }
  else if (act === "block") changed = swap(d.home.blocks, i, dir);
  else if (act === "quick") changed = swap(d.quick, i, dir);
  else if (act === "delquick") d.quick.splice(i, 1);
  else if (act === "addquick") d.quick.push({ label:"New shortcut", key:ED.catalogue[0].key, tab:"" });
  else return;
  if (changed) { dirty(); renderSettings(); }
}
async function saveSettings(btn){
  btn.disabled = true; btn.textContent = "Saving…";
  try {
    const d = ED.draft;
    if (d.spaces.some(s => !String(s.name).trim())) throw new Error("Every space needs a name.");
    d.groups.forEach(g => { if (!String(g.name).trim()) g.name = "Combined app"; });
    d.groups = d.groups.filter(g => g.keys.length);
    const renamed = [];
    for (const [key, patch] of Object.entries(ED.tiles)) {
      const now = tileOf(key); if (!now) continue;
      const send = {};
      if (patch.label != null && patch.label.trim() && patch.label.trim() !== now.label) send.label = patch.label.trim();
      if (patch.description != null && patch.description.trim() !== (now.description || "")) send.description = patch.description.trim();
      if (Object.keys(send).length) { await api("update_app", { key, ...send }); Object.assign(now, send); renamed.push(send.label || now.label); }
    }
    const r = await api("next_config_save", { config: d, summary: "Layout saved" + (renamed.length ? "; tiles edited: " + renamed.join(", ") : "") });
    S.saved = r.config; dropDraft(); await refreshMe(); renderSettings(); toast("Saved.");
  } catch(e){ toast("Not saved: " + e.message, true); btn.disabled = false; btn.textContent = "Save changes"; }
}

/* ================================================================ events */
function onKey(e){
  if (!S.ready) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); return; }
  if (e.altKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) { const t = S.open[Number(e.code.slice(5)) - 1]; if (t) { e.preventDefault(); closeLayer(); go(hrefApp(t.key)); } return; }
  if (e.altKey && !e.ctrlKey && e.code === "KeyW" && ROUTE.name === "app") { e.preventDefault(); closeTab(ROUTE.parts[1]); return; }
  if (e.key === "Escape" && $("#layer").classList.contains("on") && !$("#layer").classList.contains("popup")) closeLayer();
}
document.addEventListener("keydown", onKey);
document.addEventListener("auxclick", e => { const t = e.button === 1 && e.target.closest("[data-tabid]"); if (t) { e.preventDefault(); closeTab(t.dataset.tabid); } });
document.addEventListener("click", e => {
  const ed = e.target.closest("[data-ed]"); if (ed) { e.preventDefault(); settingsAction(ed); return; }
  const c = e.target.closest("[data-classic]"); if (c) { openClassicPanel("embed=settings&tab=" + c.dataset.classic, (CLASSIC_TABS.find(t => t[0] === c.dataset.classic) || [])[1] || "Settings"); return; }
  const a = e.target.closest("[data-act]");
  if (!a) { if (e.target.closest("#layer a")) closeLayer(); return; }
  const act = a.dataset.act;
  if (act === "flashrefresh") { loadFlash(true); return; }
  if (act === "revrefresh") { loadRevenue(true); return; }
  if (act === "search") openSearch();
  else if (act === "quick") openQuick();
  else if (act === "close") closeLayer();
  else if (act === "fav") toggleFav(a.dataset.key);
  else if (act === "pin") { togglePin(a.dataset.key); if (a.dataset.stay) openSwitcher(); }
  else if (act === "pinmove") movePin(Number(a.dataset.i), Number(a.dataset.dir));
  else if (act === "reload") reloadLive();
  else if (act === "tab") { const t = S.open.find(x => x.id === a.dataset.id); closeLayer(); if (t) go(hrefApp(t.key)); }
  else if (act === "tabx") { closeTab(a.dataset.id); if (a.dataset.stay) { if (S.open.length) openSwitcher(); else closeLayer(); } }
  else if (act === "switcher") openSwitcher();
  else if (act === "closeall") { closeLayer(); closeAllTabs(); }
  else if (act === "back") { const x = ROUTE.name === "app" ? appById(ROUTE.parts[1]) : null; go(x ? "#/space/" + x.space : ROUTE.name === "settings" && ROUTE.parts[1] ? "#/me" : ROUTE.name === "space" ? "#/spaces" : "#/"); }
  else if (act === "signout") signOut();
  else if (act === "security") openClassicPanel("embed=security", "Security and passkeys");
  else if (act === "fold") { document.body.classList.toggle("folded"); store.set("bhbn_folded", document.body.classList.contains("folded")); }
  else if (act === "twist") { const s = sideOpen(); s.has(a.dataset.id) ? s.delete(a.dataset.id) : s.add(a.dataset.id); store.set("bhbn_open_spaces", [...s]); paintSide(); }
});
document.addEventListener("input", e => { if (e.target.closest("#view")) settingsInput(e.target); });
document.addEventListener("change", e => {
  if (e.target.dataset.front) { toggleBlock(e.target.dataset.front, e.target.checked); return; }
  if (e.target.dataset.pinadd !== undefined) { if (e.target.value) togglePin(e.target.value); return; }
  if (e.target.closest("#view")) settingsChange(e.target);
});
window.addEventListener("hashchange", () => { if (!S.ready) return; closeLayer(); render(); });
window.addEventListener("beforeunload", e => { if (ED.dirty) { e.preventDefault(); e.returnValue = ""; } });
window.addEventListener("message", async e => {
  const d = e.data; if (!d || typeof d !== "object") return;
  const from = Array.from(FR.values()).find(f => f.frame && e.source === f.frame.contentWindow), fromApp = !!from;
  if (d.bhb === "activity") { activity(); return; }
  if (e.origin !== location.origin) return;
  if (d.type === "bhb-open-portal" && fromApp && d.key) openKey(d.key, "", d.ref);
  else if (d.type === "bhb-stepup" && fromApp) { if (await ensureStepup()) { try { from.frame.contentWindow.location.reload(); } catch(err){} } }
  else if (d.bhbNext && $("#embed") && e.source === $("#embed").contentWindow) { if (d.bhbNext === "signin") sessionEnded(); else closeLayer(); }
});

/* ================================================================ badges and start */
async function refreshBadges(){
  if (!S.token) return;
  try {
    const d = await api("badges");
    S.badges = d.counts || {};
    try { if (navigator.setAppBadge) { d.total ? navigator.setAppBadge(d.total) : navigator.clearAppBadge(); } } catch(e){}
    paintSide(); paintDock(); paintTabs(); if (ROUTE.name === "app") paintBar(); else if (ROUTE.name !== "settings") renderView();
  } catch(e){}
}
function applyLook(){
  document.body.classList.toggle("compact", S.cfg.look.density === "compact");
  document.body.classList.toggle("still", !S.cfg.look.motion);
}
async function refreshMe(){
  try {
    const me = await api("me");
    S.user = me.user; S.portals = me.portals || []; S.groups = me.groups || []; S.layout = me.layout || null;
    S.cfg = mergeCfg(S.saved); applyLook(); buildModel();
    Array.from(FR.keys()).forEach(k => { if (!byKey(k) || !appOfKey(k)) dropFrame(k); });      // an app taken away or hidden closes
    syncTabs(); paintChrome(); if (ROUTE.name !== "app" && ROUTE.name !== "settings") renderView();
  } catch(e){}
}
function blocked(title, text){
  $("#boot").remove(); $("#shell").hidden = true;
  openLayer(`<div class="shade"></div><div class="modal" role="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><a class="btn" href="${CLASSIC}">Go to the current portal</a></div></div>`, "popup");
}
async function boot(){
  try { S.token = localStorage.getItem(LS_TOKEN) || ""; } catch(e){}
  if (!S.token) { toSignIn(); return; }
  let me, nx;
  try { [me, nx] = await Promise.all([api("me"), api("next_config_get").catch(e => ({ error: e.message }))]); }
  catch(e){
    if (/Session expired/i.test(e.message)) return;
    blocked("The portal could not load", e.message + ". Check the connection and try again, or use the current portal."); return;
  }
  if (me.hk) { location.replace(CLASSIC); return; }        // a housekeeping-only sign-in belongs on the current portal
  if (nx.error) { blocked("The new portal is not ready", nx.error); return; }
  if (!nx.tester) { blocked("The new portal is still being tested", "It is not open to everyone yet. Everything you need is on the current portal."); return; }
  S.user = me.user; S.portals = me.portals || []; S.groups = me.groups || []; S.layout = me.layout || null;
  S.secOn = me.idle_minutes !== undefined;
  S.saved = nx.config || {}; S.canEdit = !!nx.can_edit; S.tabs = nx.tabs || []; S.profiles = nx.profiles || [];
  S.cfg = mergeCfg(S.saved);
  // the email is needed by apps that read it from this page's storage
  try { sessionStorage.setItem("bhb_staff_email", S.user.email || ""); sessionStorage.setItem("bhb_staff_token", S.token); } catch(e){}
  if (store.get("bhbn_folded")) document.body.classList.add("folded");
  applyLook(); buildModel(); restoreTabs(); startIdle(me.idle_minutes); watchActivity(document);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { idleCheck(); refreshBadges(); } });
  $("#shell").hidden = false;
  S.ready = true;
  const qs = new URLSearchParams(location.search), deep = qs.get("open");
  if (deep) history.replaceState(null, "", location.pathname + location.hash);
  render();
  $("#boot").classList.add("out"); setTimeout(() => $("#boot")?.remove(), 700);
  refreshBadges(); setInterval(refreshBadges, 4 * 60 * 1000);
  if (deep) openKey(deep, "", qs.get("ref") || "");
  else popups({ show: me.welcome, msg: me.welcome_msg });
}
boot();
