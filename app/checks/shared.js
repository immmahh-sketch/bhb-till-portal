/* Shared helpers for the Checks app + Checks admin portal.
   Plain ES5 + XMLHttpRequest (not fetch) and no IndexedDB — same
   compatibility rules as the till: some tablets run a stock Android 5.1
   WebView (~Chromium 39): no fetch(), no CSS var()/inset/gap/#rgba hex. */
"use strict";
if (typeof Object.assign !== "function") {
  Object.assign = function (target) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i]; if (!s) continue;
      for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) target[k] = s[k];
    }
    return target;
  };
}

var CFG = {
  SUPABASE_URL: "https://safcrtrfdzsnftghibot.supabase.co",
  SUPABASE_KEY: "sb_publishable_RGaIB8W145BFCWzOxamQvA_7VIkTHMU",
  PASSWORD_LOG: ["01207", "BlackH0rse#"],
  PASSWORD_PORTAL: "BlackH0rse#",
  COMPANY_NAME: "Black Horse Beamish Ltd"
};

function sb(path, opts) {
  opts = opts || {};
  var url = CFG.SUPABASE_URL + "/rest/v1/" + path;
  var body = opts.body != null ? JSON.stringify(opts.body) : null;
  return new Promise(function (resolve, reject) {
    var xhr = new XMLHttpRequest();
    var done = false;
    function settle(fn, arg) { if (done) return; done = true; clearTimeout(killer); try { xhr.onreadystatechange = null; } catch (e) {} fn(arg); }
    var killer = setTimeout(function () { try { xhr.abort(); } catch (e) {} settle(reject, new Error("timed out")); }, 15000);
    try { xhr.open(opts.method || "GET", url, true); } catch (e) { settle(reject, new Error("bad request")); return; }
    try { xhr.timeout = 15000; } catch (e) {}
    xhr.setRequestHeader("apikey", CFG.SUPABASE_KEY);
    xhr.setRequestHeader("Authorization", "Bearer " + CFG.SUPABASE_KEY);
    if (opts.prefer) xhr.setRequestHeader("Prefer", opts.prefer);
    if (body != null) xhr.setRequestHeader("Content-Type", "application/json");
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status === 0) { settle(reject, new Error("no connection")); return; }
      if (xhr.status < 200 || xhr.status >= 300) { settle(reject, new Error("HTTP " + xhr.status + " " + String(xhr.responseText || "").slice(0, 200))); return; }
      var txt = xhr.responseText || "";
      if (xhr.status === 204 || !txt) { settle(resolve, null); return; }
      try { settle(resolve, JSON.parse(txt)); } catch (e) { settle(reject, new Error("bad JSON")); }
    };
    xhr.ontimeout = function () { settle(reject, new Error("timed out")); };
    xhr.onerror = function () { settle(reject, new Error("no connection")); };
    try { xhr.send(body); } catch (e) { settle(reject, new Error("send failed")); }
  });
}

/* A request returns at most 1000 rows, so page through bigger tables. `path` must have a stable order (add id as the last sort key). */
function sbAll(path) {
  var out = [];
  function page(off) { return sb(path + "&limit=1000&offset=" + off).then(function (r) { r = r || []; out = out.concat(r); return r.length === 1000 ? page(off + 1000) : out; }); }
  return page(0);
}

/* Upload a Blob/File to a public bucket. Returns the public URL. */
function sbUpload(bucket, path, blob, contentType) {
  return new Promise(function (resolve, reject) {
    var xhr = new XMLHttpRequest();
    var url = CFG.SUPABASE_URL + "/storage/v1/object/" + bucket + "/" + path;
    xhr.open("POST", url, true);
    xhr.timeout = 30000;
    xhr.setRequestHeader("apikey", CFG.SUPABASE_KEY);
    xhr.setRequestHeader("Authorization", "Bearer " + CFG.SUPABASE_KEY);
    xhr.setRequestHeader("Content-Type", contentType || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "true");
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(CFG.SUPABASE_URL + "/storage/v1/object/public/" + bucket + "/" + path);
      } else reject(new Error("upload failed: HTTP " + xhr.status));
    };
    xhr.ontimeout = function () { reject(new Error("upload timed out")); };
    xhr.onerror = function () { reject(new Error("upload failed")); };
    xhr.send(blob);
  });
}

/* canvas.toBlob is Chrome 50+ / Safari 11+ — fall back to toDataURL on anything older. */
function canvasToBlob(canvas, cb) {
  if (canvas.toBlob) { canvas.toBlob(cb, "image/png"); return; }
  var data = canvas.toDataURL("image/png").split(",")[1];
  var bin = atob(data), arr = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  cb(new Blob([arr], { type: "image/png" }));
}

function uid() {
  if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = (Math.random() * 16) | 0, v = c === "x" ? r : (r & 0x3) | 0x8; return v.toString(16);
  });
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function pad(n) { return (n < 10 ? "0" : "") + n; }
function fmtDT(d) { d = new Date(d); return d.toLocaleDateString("en-GB") + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); }

/* ---- period key / due-date maths (shared by staff app + portal) ---- */
function isoWeek(d) {
  var dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  var day = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - day + 3);
  var firstThu = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  var week = 1 + Math.round(((dt - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return dt.getUTCFullYear() + "-W" + pad(week);
}
function periodKey(freq, d) {
  d = d || new Date();
  if (freq === "daily") return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  if (freq === "weekly") return isoWeek(d);
  if (freq === "monthly") return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  if (freq === "six_monthly") return d.getFullYear() + "-H" + (d.getMonth() < 6 ? 1 : 2);
  return String(d.getFullYear());
}
function periodDueAt(freq, dueTimeStr, d) {
  d = d || new Date();
  var end;
  if (freq === "daily") end = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  else if (freq === "weekly") { var day = (d.getDay() + 6) % 7; end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (6 - day)); }
  else if (freq === "monthly") end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  else if (freq === "six_monthly") end = d.getMonth() < 6 ? new Date(d.getFullYear(), 5, 30) : new Date(d.getFullYear(), 11, 31);
  else end = new Date(d.getFullYear(), 11, 31);
  var parts = (dueTimeStr || "23:59:00").split(":");
  var hh = +parts[0], mm = +parts[1];
  if (isNaN(hh)) hh = 23;
  if (isNaN(mm)) mm = 59;
  end.setHours(hh, mm, 0, 0);
  return end;
}
function periodLabel(freq, key) {
  if (freq === "daily") return new Date(key).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (freq === "weekly") return "Week " + key.split("-W")[1] + ", " + key.split("-W")[0];
  if (freq === "monthly") { var p = key.split("-"); return new Date(p[0], p[1] - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }
  if (freq === "six_monthly") { var h = key.split("-H"); return (h[1] === "1" ? "Jan–Jun " : "Jul–Dec ") + h[0]; }
  return key;
}
var FREQ_LABEL = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", six_monthly: "6-monthly", annual: "Annual" };
var CAT_LABEL = { guest_journey: "Guest Journey", shift: "Shift Checks", health_safety: "Health & Safety" };

/* ---- weekday schedules, "opens at" times and reopened periods (added 3 Dec 2026) ---- */
/* ISO weekday of a date: 1 = Monday .. 7 = Sunday */
function isoDow(d) { return ((d.getDay() + 6) % 7) + 1; }
/* A daily checklist can be limited to certain weekdays (t.weekdays, ISO numbers); null/empty = every day. */
function runsOnDay(t, d) {
  /* function checklists (t.venue) only run on days with a function in that space, once the days have been loaded (loadEventDays) */
  if (t.venue && typeof CHK_EV !== "undefined" && CHK_EV) {
    var k = ymdOf(d);
    if (k >= CHK_EV.from && k <= CHK_EV.to) { var ev = CHK_EV.days[k]; if (!(ev && ev[t.venue] && ev[t.venue].length)) return false; }
  }
  if (t.frequency !== "daily" || !t.weekdays || !t.weekdays.length) return true;
  return t.weekdays.indexOf(isoDow(d)) >= 0;
}
/* The time on day d from which the checklist shows on the checks app (t.visible_from, HH:MM:SS); null = all day. */
function visibleFromAt(t, d) {
  if (!t.visible_from) return null;
  var p = String(t.visible_from).split(":");
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), +p[0] || 0, +p[1] || 0, 0, 0);
}
/* A date inside the period named by key (the reverse of periodKey) */
function refDateFromKey(freq, key) {
  var p;
  if (freq === "daily") { p = key.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  if (freq === "monthly") { p = key.split("-"); return new Date(+p[0], +p[1] - 1, 1); }
  if (freq === "six_monthly") { p = key.split("-H"); return new Date(+p[0], p[1] === "1" ? 0 : 6, 1); }
  if (freq === "weekly") {
    p = key.split("-W"); var jan4 = new Date(+p[0], 0, 4);
    var mon = new Date(jan4.getFullYear(), 0, 4 - ((jan4.getDay() + 6) % 7));
    return new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + (+p[1] - 1) * 7);
  }
  return new Date(+String(key).slice(0, 4), 0, 1);
}

/* ---- sections that only apply on certain weekdays / weeks of the month (added 3 Dec 2026) ---- */
/* Week of the month, 1 to 5: days 1-7 are week 1, 8-14 week 2, and so on. */
function weekOfMonth(d){ return Math.ceil(d.getDate() / 7); }
/* Does section s apply to the period being filled in? ref is a date inside the period (refDateFromKey).
   s.weekdays (ISO 1-7) is used by daily checklists; s.month_weeks (1-5) by daily and weekly ones.
   A weekly period counts as the month of its Thursday, so each month has exactly one "week 1". */
function sectionApplies(t, s, ref){
  if(!s) return true;
  var wd = s.weekdays && s.weekdays.length ? s.weekdays : null;
  var mw = s.month_weeks && s.month_weeks.length ? s.month_weeks : null;
  if(!wd && !mw) return true;
  if(t.frequency !== "daily" && t.frequency !== "weekly") return true;
  var d = ref;
  if(t.frequency === "weekly"){
    d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + (4 - isoDow(ref)));
    wd = null;
  }
  if(wd && wd.indexOf(isoDow(d)) < 0) return false;
  if(mw && mw.indexOf(weekOfMonth(d)) < 0) return false;
  return true;
}

/* A date guaranteed to fall in the period immediately before the one containing d. */
function previousPeriodRefDate(freq, d) {
  d = new Date(d || new Date());
  if (freq === "daily") d.setDate(d.getDate() - 1);
  else if (freq === "weekly") d.setDate(d.getDate() - 7);
  else if (freq === "monthly") d.setMonth(d.getMonth() - 1);
  else if (freq === "six_monthly") d.setMonth(d.getMonth() - 6);
  else d.setFullYear(d.getFullYear() - 1);
  return d;
}
/* Current + previous period key/due for a template, with the previous period's
   late-submission grace deadline (due_at + late_cutoff_hours). */
function templatePeriods(t, now) {
  now = now || new Date();
  var current = { key: periodKey(t.frequency, now), due: periodDueAt(t.frequency, t.due_time, now) };
  var prevRef = previousPeriodRefDate(t.frequency, now);
  var prevDue = periodDueAt(t.frequency, t.due_time, prevRef);
  var graceMs = (t.late_cutoff_hours || 0) * 3600000;
  var previous = { key: periodKey(t.frequency, prevRef), due: prevDue, graceDeadline: new Date(prevDue.getTime() + graceMs) };
  return { current: current, previous: previous };
}

/* ---- function days: which spaces have a function on which day (added 8 Dec 2026) ----
   Sources: the wedding and events tracker (booked, with a venue), functions added by hand in the Checks app (chk_manual_events),
   and the Rezlynx event list in the forecast (fc_event, no venue: shown as "?" so staff say which space it is). */
var CHK_EV = null;
function ymdOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function addDaysYmd(ymd, n) { var p = ymd.split("-"); return ymdOf(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
function venueBucket(v) {
  var s = String(v || "").toLowerCase();
  if (s.indexOf("george") >= 0 || s.indexOf("ridley") >= 0) return "George Ridley";
  if (s.indexOf("marquee") >= 0) return "Marquee";
  return "";
}
function loadEventDays(from, to) {
  var days = {};
  function add(day, venue, name) { var k = String(day).slice(0, 10); days[k] = days[k] || {}; (days[k][venue] = days[k][venue] || []).push(name || "Function"); }
  var soft = function () { return []; };
  return Promise.all([
    sb("wedding_enquiries?select=name,event_type,venue,event_date,status&event_date=gte." + from + "&event_date=lte." + to + "T23:59:59&or=(status.ilike.booked*,status.ilike.waiting%20for%20the%20event*,status.ilike.past*)&order=event_date&limit=1000").catch(soft),
    sb("chk_manual_events?select=day,venue,name&day=gte." + from + "&day=lte." + to + "&limit=1000").catch(soft),
    sb("fc_event?select=day,name,status&day=gte." + from + "&day=lte." + to + "&status=ilike.confirmed*&limit=1000").catch(soft)
  ]).then(function (r) {
    (r[0] || []).forEach(function (e) { add(e.event_date, venueBucket(e.venue) || "?", e.name); });
    (r[1] || []).forEach(function (e) { add(e.day, e.venue, e.name || "Function added by hand"); });
    /* a Rezlynx event on a day with no venue known for it: staff are asked which space */
    (r[2] || []).forEach(function (e) { var k = String(e.day).slice(0, 10); var d = days[k]; if (!d || (!d["Marquee"] && !d["George Ridley"] && !d["None"] && !d["?"])) add(e.day, "?", e.name); });
    CHK_EV = { days: days, from: from, to: to };
    return CHK_EV;
  });
}
/* is there a function in this space on this day? (a ymd string) */
function functionOn(ymd, venue) { var e = CHK_EV && CHK_EV.days[ymd]; return !!(e && e[venue] && e[venue].length); }
/* Marquee kitchen sets: needed the day before, the day of and the day after a Marquee function */
function marqueeWindow(ymd) { return functionOn(addDaysYmd(ymd, -1), "Marquee") || functionOn(ymd, "Marquee") || functionOn(addDaysYmd(ymd, 1), "Marquee"); }

/* ---- log books (8 Dec 2026): the registers and the record of every check ---- */
var LB_BOOKS = {
  water: { title: "Water temperatures", noun: "outlet", every: 60, kind: "temp", sort: 1,
    sub: "Hot and cold outlets, room by room", help: "Run the tap for the time shown, then take the temperature at the outlet. Hot should reach 50°C or above within a minute, cold should be 20°C or below within two minutes.",
    outlets: [["sink_hot", "Hot water sink tap", 50, null], ["sink_cold", "Cold water sink tap", null, 20], ["bath_hot", "Hot water bath tap", 50, null], ["bath_cold", "Cold water bath tap", null, 20], ["shower_hot", "Hot water shower", 50, null], ["other", "Other outlet", null, null]] },
  fire_alarm: { title: "Fire alarm call points", noun: "call point", every: 182, kind: "pf", sort: 2,
    sub: "Where every call point is, and when each was last tested", help: "Operate the call point with the test key, check the panel shows the right zone and the sounders work, then reset it. Test a different one each week so all are covered in turn." },
  extinguisher: { title: "Fire extinguishers", noun: "extinguisher", every: 31, kind: "pf", sort: 3,
    sub: "Every extinguisher, its type and serial number, and the monthly check", help: "In position and signed, pin and tamper seal intact, gauge in the green, no damage or corrosion, and the service label is in date." },
  fire_door: { title: "Fire doors", noun: "fire door", every: 31, kind: "pf", sort: 4,
    sub: "Every fire door and its monthly inspection", help: "Closes fully and latches from any angle, gaps no more than 4 mm, seals and hinges intact, closer working, no wedge or prop, glass and signs undamaged." },
  emergency_light: { title: "Emergency lighting", noun: "light", every: 31, kind: "pf", sort: 5,
    sub: "Every emergency and exit light and its monthly flash test", help: "Switch off the supply with the test key: the light must come on and stay on, and the unit's charge lamp must be lit when the supply is back." }
};
LB_BOOKS.water_flush = { title: "Water flushing", noun: "room", every: 7, kind: "flush", sort: 1,
  sub: "Rooms nobody has slept in for a week, the toilets, Marquee taps and outside taps", help: "Guest rooms are only listed when there has been no guest for the last 7 nights, worked out from the reservations. The toilets and the five outside taps are flushed every week, and the Marquee kitchen and bar taps every week unless a function was held there. In each room run every hot and cold tap and the shower for at least two minutes (until the hot is hot and the cold is cold), run the bath taps, and flush the toilet. A room drops off the list when it is flushed, and comes back if it is still empty a week later." };
var LB_ORDER = ["water", "water_flush", "fire_alarm", "extinguisher", "fire_door", "emergency_light"];
/* ---- flushing: which rooms have had nobody in for a week (from the reservations the Deposit Ledger holds) ---- */
var LB_FLUSH = { loaded: false, rooms: {}, updated: null, today: null };
function lbFlushLoad() {
  var today = ymdOf(new Date());
  LB_FLUSH.error = null;
  /* the reservations come through a function that returns only room number, dates and status (see migration 20261208120000) */
  return sb("rpc/chk_room_stays", { method: "POST", body: { p_from: addDaysYmd(today, -90), p_to: addDaysYmd(today, 30) } }).then(function (res) {
    var r = [res && res.rows, [{ updated_at: res && res.updated }]];
    if (!r[0] || !r[0].length) throw new Error("no reservations came back");
    var rooms = {};
    (r[0] || []).forEach(function (s) {
      var no = String(s.room_no).replace(/^\s+|\s+$/g, ""), rm = rooms[no] || (rooms[no] = { lastNight: null, next: null });
      var arr = String(s.arrival).slice(0, 10), dep = String(s.departure).slice(0, 10);
      if (arr < today) {
        var ln = addDaysYmd(dep, -1), y = addDaysYmd(today, -1);
        if (ln > y) ln = y;
        if (ln >= arr && (!rm.lastNight || ln > rm.lastNight)) rm.lastNight = ln;
      } else if (!rm.next || arr < rm.next) rm.next = arr;
    });
    LB_FLUSH.rooms = rooms; LB_FLUSH.today = today; LB_FLUSH.loaded = true;
    LB_FLUSH.updated = (r[1] && r[1][0]) ? r[1][0].updated_at : null;
    return LB_FLUSH;
  }).catch(function (e) {
    /* without the reservations the guest rooms cannot be judged, so they are left off the list rather than all listed */
    LB_FLUSH.loaded = false; LB_FLUSH.rooms = {}; LB_FLUSH.error = e.message || "could not read the reservations";
    return LB_FLUSH;
  });
}
function lbDaysBetween(a, b) { var p = a.split("-"), q = b.split("-"); return Math.round((Date.UTC(+q[0], +q[1] - 1, +q[2]) - Date.UTC(+p[0], +p[1] - 1, +p[2])) / 86400000); }
/* nights with nobody in, up to last night. null = no stay found in the last 90 days */
function lbFlushIdle(a) {
  var no = String(a.serial || "").replace(/^\s+|\s+$/g, ""), r = LB_FLUSH.rooms[no];
  var today = LB_FLUSH.today || ymdOf(new Date());
  if (!r || !r.lastNight) return { idle: 999, last: null, next: r ? r.next : null, none: true };
  return { idle: lbDaysBetween(r.lastNight, today) - 1, last: r.lastNight, next: r.next, none: false };
}
/* outlets that are not guest rooms: toilets and outside taps are flushed every week; the Marquee taps only when no function
   was held there in the last 7 days. Returns the number of days "unused": 0 = in use, 999 = flush it */
function lbFlushFixedIdle(a) {
  if (a.outlet_type === "marquee" && typeof CHK_EV !== "undefined" && CHK_EV && CHK_EV.days) {
    var t = ymdOf(new Date());
    for (var i = 1; i <= 7; i++) { if (functionOn(addDaysYmd(t, -i), "Marquee")) return 0; }
  }
  return 999;
}
function lbEvery(a) { var b = LB_BOOKS[a.book]; return a.test_every_days || (b ? b.every : 31); }
/* last = the newest lb_checks row for the asset (or null). state: never | ok | due | overdue | fail */
function lbState(a, last, now) {
  now = now || new Date();
  if (a.book === "water_flush") {
    var fixed = a.outlet_type === "weekly" || a.outlet_type === "marquee";
    if (!fixed && !LB_FLUSH.loaded) return { state: "ok", days: null, label: "Can't tell" };
    var fl = fixed ? { idle: lbFlushFixedIdle(a), last: null, next: null, none: false, fixed: true } : lbFlushIdle(a), fd = last ? Math.floor((now - new Date(last.checked_at)) / 86400000) : null;
    if (fl.idle < 7) return { state: "ok", days: fd, label: "In use" };
    if (last && fd < 7) return { state: "ok", days: fd, label: "Flushed" };
    return { state: "overdue", days: fd, label: "Needs flushing" };
  }
  if (!last) return { state: "never", days: null, label: "Never checked" };
  var days = Math.floor((now - new Date(last.checked_at)) / 86400000);
  if (last.result === "fail") return { state: "fail", days: days, label: "Failed" };
  var ev = lbEvery(a);
  if (days > ev) return { state: "overdue", days: days, label: "Overdue" };
  if (days >= ev * 0.8) return { state: "due", days: days, label: "Due soon" };
  return { state: "ok", days: days, label: "In date" };
}
/* newest check for every asset, from a list of lb_checks rows (any order) */
function lbLatest(checks) {
  var m = {};
  (checks || []).forEach(function (c) { if (!m[c.asset_id] || c.checked_at > m[c.asset_id].checked_at) m[c.asset_id] = c; });
  return m;
}
function lbGroupOf(a) { return a.group_name || "Other"; }
function lbPass(a, v) { return !((a.min_c != null && v < a.min_c) || (a.max_c != null && v > a.max_c)); }