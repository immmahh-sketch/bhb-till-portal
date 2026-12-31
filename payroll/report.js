// The hours report download: the figures on the Hours log (month by month, week by week) and the Planday shifts and leave behind them (day by day).
// log = the hours log rows, detail = the payroll service's "hours.detail" answer. No page or network code here, so it can be tested on its own.
import { addDays, mondayOf, r2 } from "./calc.js";

const variance = (r) => r2(Number(r.worked_hours) + Number(r.leave_hours) - Number(r.contract_hours) - Number(r.paid_hours || 0));
const monthOf = (wk) => addDays(wk, 6).slice(0, 7);   // the month the week ends in, as on the page
const monthName = (m) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const dayName = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const serial = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000);   // Excel's date number
const clock = (s) => (/T(\d\d:\d\d)/.exec(String(s || "")) || [])[1] || String(s || "").slice(0, 5);

// Planday leave turned into hours the same way the hours log does it.
export function leaveHours(l, contract) {
  const account = String(l.account || "").toLowerCase();
  if (account.includes("toil")) return Number(l.hours) > 0 ? 0 : r2(Math.abs(Number(l.hours) || 0));   // TOIL earned is not leave taken
  if (Number(l.days) > 0) return r2(Number(l.days) * contract / 5);
  return r2(Math.abs(Number(l.hours) || 0));
}

export function buildHoursReport({ log, detail, keys, from, to }) {
  const first = mondayOf(from), last = addDays(mondayOf(to), 6);   // whole weeks, so the weekly and daily sheets agree
  const byKey = new Map((detail.people || []).map((p) => [p.key, p]));
  const months = [["Person", "Month", "Weeks", "Contract h", "Worked h", "Leave h", "Paid adj. h", "Variance h", "Running h"]];
  const weeks = [["Person", "Week from", "Week to", "Month", "Contract h", "Worked h", "Leave h", "Paid adj. h", "Variance h", "Running h", "Note", "Paid adj. note", "Logged from", "Planday days total h", "Logged less days h"]];
  const days = [["Person", "Date", "Day", "Week from", "Start", "End", "Unpaid break h", "Worked h", "Department", "Shift status", "Leave", "Leave h"]];

  const chosen = keys.map((key) => ({ key, rows: log.filter((r) => r.key === key).sort((a, b) => (a.week_start < b.week_start ? -1 : 1)) }))
    .filter((c) => c.rows.length).sort((a, b) => a.rows[0].name.localeCompare(b.rows[0].name));

  for (const { key, rows } of chosen) {
    const name = rows[0].name, plan = byKey.get(key) || { shifts: [], leave: [], hired: "" };
    const contractOn = (date) => { const wk = mondayOf(date); const r = rows.find((x) => x.week_start === wk) || rows[rows.length - 1]; return Number(r.contract_hours); };

    let running = 0; const byMonth = new Map(); const total = { n: 0, c: 0, w: 0, l: 0, p: 0, v: 0 };
    for (const r of rows) {
      const v = variance(r); running = r2(running + v);   // running from the first week logged, so it matches the page
      if (r.week_start < first || r.week_start > last) continue;
      const end = addDays(r.week_start, 6);
      const fromDays = r2(plan.shifts.filter((s) => s.date >= r.week_start && s.date <= end).reduce((t, s) => t + Number(s.hours), 0));
      weeks.push([name, serial(r.week_start), serial(end), monthName(monthOf(r.week_start)), Number(r.contract_hours), Number(r.worked_hours), Number(r.leave_hours), Number(r.paid_hours || 0), v, running, r.note || "", r.paid_note || "", r.source || "", fromDays, r2(Number(r.worked_hours) - fromDays)]);
      const m = monthOf(r.week_start), a = byMonth.get(m) || { n: 0, c: 0, w: 0, l: 0, p: 0, v: 0, run: 0 };
      for (const t of [a, total]) { t.n += 1; t.c = r2(t.c + Number(r.contract_hours)); t.w = r2(t.w + Number(r.worked_hours)); t.l = r2(t.l + Number(r.leave_hours)); t.p = r2(t.p + Number(r.paid_hours || 0)); t.v = r2(t.v + v); }
      a.run = running; byMonth.set(m, a);
    }
    for (const [m, a] of byMonth) months.push([name, monthName(m), a.n, a.c, a.w, a.l, a.p, a.v, a.run]);
    if (byMonth.size) months.push([name, "Total", total.n, total.c, total.w, total.l, total.p, total.v, ""]);

    for (let d = first; d <= last && d <= to; d = addDays(d, 1)) {
      if (plan.hired && d < plan.hired) continue;
      const shifts = plan.shifts.filter((s) => s.date === d).sort((a, b) => (a.start < b.start ? -1 : 1)), leave = plan.leave.filter((l) => l.date === d);
      for (let i = 0; i < Math.max(shifts.length, leave.length, 1); i++) {
        const s = shifts[i], l = leave[i];
        days.push([name, serial(d), dayName(d), serial(mondayOf(d)), s ? clock(s.start) : "", s ? clock(s.end) : "", s ? Number(s.unpaid_break) : "", s ? Number(s.hours) : "", s ? s.department : "", s ? (s.approved ? "Approved" : "Not approved") : "",
          l ? String(l.account).replace(/ - Salaried employee| \(hourly.*$/i, "") : "", l ? leaveHours(l, contractOn(d)) : ""]);
      }
    }
  }

  return [
    { name: "Month by month", rows: months, widths: [20, 11, 7, 11, 10, 9, 11, 11, 10], dates: [], hours: [3, 4, 5, 6, 7, 8] },
    { name: "Week by week", rows: weeks, widths: [20, 12, 12, 10, 11, 10, 9, 11, 11, 10, 40, 24, 12, 20, 18], dates: [1, 2], hours: [4, 5, 6, 7, 8, 9, 13, 14] },
    { name: "Day by day", rows: days, widths: [20, 12, 5, 12, 6, 6, 14, 9, 16, 12, 26, 8], dates: [1, 3], hours: [6, 7, 11] },
  ];
}

export function toWorkbook(XLSX, sheets) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    for (let r = 1; r < s.rows.length; r++) {
      for (const [cols, format] of [[s.dates, "dd mmm yyyy"], [s.hours, "0.00"]]) {
        for (const c of cols) { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === "n") cell.z = format; }
      }
    }
    ws["!cols"] = s.widths.map((wch) => ({ wch }));
    ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, s.rows.length - 1), c: s.rows[0].length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return wb;
}
