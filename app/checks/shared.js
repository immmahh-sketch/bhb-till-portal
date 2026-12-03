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
