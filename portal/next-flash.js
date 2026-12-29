/* The daily flash at the top of the new portal's home page: the time, today's weather, and today's rooms, restaurant covers, events and
   show-rounds. The hotel figures come from the same service as the This week app (week-api), which only answers people who hold that app, so
   the flash shows them to exactly the same people. Weather is from MET Norway. Uses the helpers in next.js. */
"use strict";
const FLASH = { data:null, at:0, err:"", busy:false, wx:null, wxTried:0, wxBusy:false, stamp:"" };
const FLASH_AGE = 10 * 60e3, WX_AGE = 30 * 60e3, WX_KEY = "bhbn_wx";

const ukDay = d => (d || new Date()).toLocaleDateString("en-CA", { timeZone:"Europe/London" });
const ukTime = d => (d || new Date()).toLocaleTimeString("en-GB", { timeZone:"Europe/London", hour:"2-digit", minute:"2-digit", hourCycle:"h23" });
const isoDay = (iso, opts) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone:"UTC", ...opts });
const whenText = iso => { const d = new Date(iso); if (!iso || isNaN(d)) return ""; return ukDay(d) === ukDay() ? ukTime(d) + " today" : d.toLocaleDateString("en-GB", { timeZone:"Europe/London", weekday:"short", day:"numeric", month:"short" }) + " " + ukTime(d); };
const flashKey = () => "bhbn_flash_" + String((S.user && S.user.email) || "").toLowerCase();
const flashAllowed = () => S.portals.some(p => p.key === "this-week" || p.key === "this-week-managers");
const flashTile = () => ["this-week", "this-week-managers"].find(k => byKey(k) && appOfKey(k));
function flashForget(){ REV.data = null; REV.at = 0; REV.err = ""; FLASH.data = null; FLASH.at = 0; FLASH.err = ""; try { sessionStorage.removeItem(flashKey()); } catch(e){} }

/* ---------------------------------------------------------------- the figures */
/* only what the flash shows is kept: no contact details or booking notes */
function slimFlash(d){
  const named = list => (list || []).map(s => ({ name:s.name, time:s.time, drink:s.drink || "" }));
  return { today:d.today, capacity:d.capacity || 18, rooms_updated:d.rooms_updated, forecast_updated:d.forecast_updated,
    days:d.days.map(x => ({ date:x.date, rooms_sold:x.rooms_sold, rooms_to_clean:x.rooms_to_clean, breakfast:x.breakfast, lunch:x.lunch, dinner:x.dinner,
      tea:x.afternoon_tea ? x.afternoon_tea.covers : null,
      events:(x.events || []).map(e => ({ name:e.name, venue:e.venue, guests:e.guests, evening:e.evening_guests })),
      wed:named(x.showrounds), evt:named(x.event_showrounds), meet:named(x.meetings) })) };
}
async function loadFlash(force){
  if (!flashAllowed() || FLASH.busy) return;
  if (!FLASH.data) { try { const k = JSON.parse(sessionStorage.getItem(flashKey()) || "null"); if (k) { FLASH.data = k.data; FLASH.at = k.at; paintFlash(); } } catch(e){} }
  const current = !FLASH.data || FLASH.data.today === ukDay();
  if (!force && current && Date.now() - FLASH.at < FLASH_AGE) return;
  FLASH.busy = true; paintFlash();
  try {
    const r = await fetch(FN.replace("portal-gateway-api", "week-api"), { method:"POST", headers:{ "apikey":ANON, "Authorization":"Bearer " + ANON, "Content-Type":"application/json" },
      body: JSON.stringify({ action:"week", staff_email:S.user.email, staff_token:S.token }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(d.days) || !d.days.length) throw new Error(d.error || "Today’s figures could not be loaded.");
    FLASH.data = slimFlash(d); FLASH.err = "";
    FLASH.at = Date.now();
    try { sessionStorage.setItem(flashKey(), JSON.stringify({ at:FLASH.at, data:FLASH.data })); } catch(e){}
  } catch(e){ FLASH.err = e.message || "Today’s figures could not be loaded."; FLASH.at = Date.now(); }
  FLASH.busy = false; paintFlash();
}

/* ---------------------------------------------------------------- yesterday's revenue */
/* The server decides what this person may see (by job profile) and sends only that. Kept in memory only, never stored on the device. */
const REV = { data:null, at:0, err:"", busy:false, day:"" };
async function loadRevenue(force){
  if (REV.busy || !S.token) return;
  if (!force && REV.day === ukDay() && Date.now() - REV.at < FLASH_AGE) return;
  REV.busy = true; paintRevenue();
  const had = !!(REV.data && REV.data.level);
  try { REV.data = await api("yesterday_revenue"); REV.err = ""; }
  catch(e){ REV.err = e.message || "could not refresh"; }
  REV.at = Date.now(); REV.day = ukDay(); REV.busy = false;
  const has = !!(REV.data && REV.data.level);
  if (had !== has && (ROUTE.name === "home" || ROUTE.name === "me")) renderView(); else paintRevenue();
}
const pounds = v => Number(v).toLocaleString("en-GB", { style:"currency", currency:"GBP", maximumFractionDigits:0 });
/* "" for anyone who may not see it, or who has chosen not to: the block is then left off their home page */
function revenueHtml(){
  const d = REV.data;
  if (!d || !d.level || offList().includes("revenue")) return "";
  const fresh = d.date === d.expected, day = d.date ? isoDay(d.date, { weekday:"long", day:"numeric", month:"long" }) : "";
  const tile = d.level === "all" ? ["forecast", "forecast-dashboard"].find(k => byKey(k) && appOfKey(k)) : "";
  const diff = d.forecast ? Math.round(d.total) - Math.round(d.forecast) : null;
  const against = diff === null ? "" : diff === 0 ? "on forecast" : `${pounds(Math.abs(diff))} ${diff > 0 ? "above" : "below"} the ${pounds(d.forecast)} forecast`;
  const note = !d.date ? "No figures yet." : [fresh ? day : "Yesterday’s figures are not in yet. These are for " + day, REV.err && !REV.busy ? "could not refresh just now" : ""].filter(Boolean).join(" · ");
  return `<div class="card rev"><div class="fl-top"><div><h2>${fresh ? "Yesterday’s revenue" : "Latest revenue"}</h2><small>${esc(note)}</small></div>
      <div class="fl-do">${tile ? `<a class="btn ghost" href="${hrefApp(tile)}">Forecast</a>` : ""}<button class="ib sm" data-act="revrefresh" title="Refresh the revenue" aria-label="Refresh the revenue"${REV.busy ? " disabled" : ""}>${icon("refresh", 15)}</button></div></div>
    ${d.date ? `<div class="rev-total"><b class="fl-big">${pounds(d.total)}</b><span>${d.level === "fb" ? "food and drink" : "total"}${against ? `<br><em class="${diff < 0 ? "down" : "up"}">${esc(against)}</em>` : ""}</span></div>
    <div class="rev-lines">${d.lines.map(l => `<div><b>${pounds(l.value)}</b><span>${esc(l.label)}</span></div>`).join("")}</div>` : ""}</div>`;
}
function paintRevenue(){ const el = $("#revenue"); if (el) el.innerHTML = revenueHtml(); }

/* ---------------------------------------------------------------- the weather */
const wxPlace = () => { const h = S.cfg.home, lat = Number(h.lat), lon = Number(h.lon); return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? lat.toFixed(4) + "," + lon.toFixed(4) : ""; };
async function loadWeather(){
  if (S.cfg.home.weather === false || FLASH.wxBusy) return;
  const where = wxPlace(); if (!where) return;
  const kept = store.get(WX_KEY);
  if (kept && kept.where === where) { FLASH.wx = kept; if (Date.now() - kept.at < WX_AGE) { paintWeather(); return; } }
  else FLASH.wx = null;
  if (Date.now() - FLASH.wxTried < 5 * 60e3) { paintWeather(); return; }
  FLASH.wxBusy = true; FLASH.wxTried = Date.now();
  try {
    const [lat, lon] = where.split(",");
    const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`);       // no extra headers: their terms ask for a plain request
    if (!r.ok) throw new Error("weather " + r.status);
    const j = await r.json();
    const series = j.properties.timeseries.slice(0, 36).map(x => ({ t:x.time, c:x.data.instant.details.air_temperature, w:x.data.instant.details.wind_speed,
      s:((x.data.next_1_hours || x.data.next_6_hours || {}).summary || {}).symbol_code || "", r:((x.data.next_1_hours || {}).details || {}).precipitation_amount || 0 }));
    FLASH.wx = { at:Date.now(), where, series }; FLASH.wxTried = 0; store.set(WX_KEY, FLASH.wx);
  } catch(e){ /* keep what there was; try again in a few minutes */ }
  FLASH.wxBusy = false; paintWeather();
}
function wxWords(code){
  const c = String(code || "").replace(/_(day|night|polartwilight)$/, ""), night = /_night$/.test(code);
  const how = /heavy/.test(c) ? "Heavy " : /light/.test(c) ? "Light " : "";
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  if (/thunder/.test(c)) return ["Thunder", "rain"];
  if (/sleet/.test(c)) return [cap((how + "sleet").toLowerCase()), "snow"];
  if (/snow/.test(c)) return [cap((how + (/showers/.test(c) ? "snow showers" : "snow")).toLowerCase()), "snow"];
  if (/rain/.test(c)) return [cap((how + (/showers/.test(c) ? "showers" : "rain")).toLowerCase()), "rain"];
  if (c === "fog") return ["Fog", "fog"];
  if (c === "cloudy") return ["Cloudy", "cloud"];
  if (c === "partlycloudy") return ["Partly cloudy", "cloud"];
  if (c === "fair") return ["Mostly clear", night ? "moon" : "sun"];
  if (c === "clearsky") return ["Clear", night ? "moon" : "sun"];
  return ["", "cloud"];
}
function wxHtml(){
  if (S.cfg.home.weather === false) return "";
  const from = Date.now() - 3600e3, list = ((FLASH.wx && FLASH.wx.where === wxPlace() && FLASH.wx.series) || []).filter(x => Date.parse(x.t) > from);
  if (!list.length) return `<small>${FLASH.wxBusy || !FLASH.wxTried ? "Getting the weather…" : "The weather is not available just now."}</small>`;
  const now = list[0], rest = list.filter(x => ukDay(new Date(x.t)) === ukDay()), today = rest.length ? rest : [now];
  const temps = today.map(x => x.c), rain = today.reduce((n, x) => n + (x.r || 0), 0), [words, ic] = wxWords(now.s);
  return `<div class="wx-now">${icon(ic, 30)}<b>${Math.round(now.c)}°</b><span>${esc(words)}</span></div>
    <small>${esc(S.cfg.home.place || "")}${S.cfg.home.place ? " · " : ""}rest of today ${Math.round(Math.min(...temps))}° to ${Math.round(Math.max(...temps))}° · ${rain >= 0.2 ? "rain " + rain.toFixed(1) + " mm" : "dry"} · wind ${Math.round(now.w * 2.237)} mph</small>
    <a class="wx-by" href="https://www.met.no/en" target="_blank" rel="noopener">Weather from MET Norway</a>`;
}
const nowPanel = () => `<div class="hero-now"><div class="clock" id="clock">${ukTime()}</div><div class="wx" id="wx">${wxHtml()}</div></div>`;
function paintWeather(){ const el = $("#wx"); if (el) el.innerHTML = wxHtml(); }

/* ---------------------------------------------------------------- the card */
const num = v => v === null || v === undefined ? "–" : String(v);
function roomsBox(d){
  const t = d.days[0], cap = d.capacity, pct = v => v === null || v === undefined ? 0 : Math.min(100, Math.round(v / cap * 100));
  const ahead = d.days.slice(1).filter(x => x.rooms_sold !== null && x.rooms_sold !== undefined), sum = ahead.reduce((n, x) => n + x.rooms_sold, 0);
  return `<div class="fl"><h3>${icon("bed", 16)}Room sales</h3>
    <div class="fl-head2"><b class="fl-big">${num(t.rooms_sold)}<i> of ${cap}</i></b><span>sold tonight${t.rooms_sold === null ? "" : " · " + pct(t.rooms_sold) + "% full"}<br>${num(t.rooms_to_clean)} to clean today</span></div>
    <div class="bars">${d.days.map((x, i) => `<div class="bar${i ? "" : " on"}" title="${esc(isoDay(x.date, { weekday:"long", day:"numeric", month:"long" }))}: ${num(x.rooms_sold)} of ${cap}"><em>${num(x.rooms_sold)}</em><span><u style="height:${pct(x.rooms_sold)}%"></u></span>${esc(isoDay(x.date, { weekday:"short" }).slice(0, 2))}</div>`).join("")}</div>
    ${ahead.length ? `<p class="fl-foot">Next ${ahead.length} nights: ${sum} rooms sold, ${Math.round(sum / (cap * ahead.length) * 100)}% full</p>` : ""}</div>`;
}
function coversBox(d){
  const t = d.days[0];
  const one = (label, v, sub) => `<div><b>${num(v)}</b><span>${label}</span><small>${sub}</small></div>`;
  return `<div class="fl"><h3>${icon("plate", 16)}Restaurant covers</h3>
    <div class="covers">${one("Breakfast", t.breakfast, "expected")}${one("Lunch", t.lunch, "booked")}${one("Dinner", t.dinner, "booked")}${one("Afternoon tea", t.tea, "booked")}</div>
    ${d.days[1] ? `<p class="fl-foot">Tomorrow: breakfast ${num(d.days[1].breakfast)}, lunch ${num(d.days[1].lunch)}, dinner ${num(d.days[1].dinner)}, afternoon tea ${num(d.days[1].tea)}</p>` : ""}</div>`;
}
const flRow = (lead, title, sub) => `<div class="fl-row">${lead}<div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div></div>`;
const eventSub = e => [e.venue && e.venue !== "Other" ? e.venue : "", e.guests ? e.guests + " guests" : "", e.evening ? e.evening + " in the evening" : ""].filter(Boolean).join(" · ");
function eventsBox(d){
  const t = d.days[0], next = d.days.slice(1).find(x => x.events.length);
  return `<div class="fl"><h3>${icon("events", 16)}Events today</h3>
    ${t.events.length ? t.events.map(e => flRow("", e.name, eventSub(e))).join("") : `<p class="quiet">No events today.</p>`}
    ${next ? `<p class="fl-foot">Next: ${esc(isoDay(next.date, { weekday:"short", day:"numeric", month:"short" }))}, ${esc(next.events[0].name)}${next.events.length > 1 ? ` and ${next.events.length - 1} more` : ""}</p>` : `<p class="fl-foot">Nothing else in the next 7 days.</p>`}</div>`;
}
const visitsOf = x => [["Wedding show-round", x.wed], ["Event show-round", x.evt], ["Wedding meeting", x.meet]].flatMap(([kind, list]) => list.map(s => ({ ...s, kind }))).sort((a, b) => a.time.localeCompare(b.time));
function visitsBox(d){
  const today = visitsOf(d.days[0]), next = d.days.slice(1).find(x => visitsOf(x).length), first = next && visitsOf(next)[0];
  return `<div class="fl"><h3>${icon("clock", 16)}Show-rounds and meetings</h3>
    ${today.length ? today.map(s => flRow(`<span class="fl-time">${esc(s.time)}</span>`, s.name, s.kind + (s.drink ? " · drink: " + s.drink : ""))).join("") : `<p class="quiet">None today.</p>`}
    ${first ? `<p class="fl-foot">Next: ${esc(isoDay(next.date, { weekday:"short", day:"numeric", month:"short" }))} at ${esc(first.time)}, ${esc(first.name)}</p>` : `<p class="fl-foot">Nothing else in the next 7 days.</p>`}</div>`;
}
/* "" for anyone without the This week app: the block is then left off their home page */
function flashHtml(){
  if (!flashAllowed()) return "";
  const d = FLASH.data && FLASH.data.today === ukDay() ? FLASH.data : null, tile = flashTile();
  const stale = FLASH.err && !FLASH.busy;
  const sub = !d ? (stale ? FLASH.err : "Getting today’s figures…")
    : [d.rooms_updated ? "Rooms as of " + whenText(d.rooms_updated) : "", d.forecast_updated ? "lunch and dinner bookings as of " + whenText(d.forecast_updated) : "", stale ? "could not refresh just now" : ""].filter(Boolean).join(" · ");
  return `<div class="card flash"><div class="fl-top"><div><h2>Today’s flash</h2><small>${esc(sub)}</small></div>
      <div class="fl-do">${tile ? `<a class="btn ghost" href="${hrefApp(tile)}">Full week</a>` : ""}<button class="ib sm" data-act="flashrefresh" title="Refresh the figures" aria-label="Refresh the figures"${FLASH.busy ? " disabled" : ""}>${icon("refresh", 15)}</button></div></div>
    ${d ? `<div class="fl-grid">${roomsBox(d)}${coversBox(d)}${eventsBox(d)}${visitsBox(d)}</div>` : stale ? "" : `<div class="fl-grid">${`<div class="sk block"></div>`.repeat(4)}</div>`}</div>`;
}
function paintFlash(){ const el = $("#flash"); if (el) el.innerHTML = flashHtml(); }

/* ---------------------------------------------------------------- keeping it current */
const flashStamp = () => ukDay() + greetingText();
function flashStart(){ FLASH.stamp = flashStamp(); loadWeather(); loadFlash(); }
setInterval(() => {
  if (document.hidden || !S.ready || ROUTE.name !== "home") return;
  if (flashStamp() !== FLASH.stamp) { renderView(); return; }          // a new day, or morning has become afternoon
  const c = $("#clock"); if (c) c.textContent = ukTime();
  loadWeather(); loadFlash(); loadRevenue();
}, 10000);
