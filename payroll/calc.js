// Payroll Calculator rules, rebuilt from "Payroll Calculator v31.xlsm" (Calculated, Planday Pull, Payment Reminders, Sickness, TripAdvisor, Wedding Bonus).
// Pure functions, no network, no DOM: the page uses it to recalculate as you type, and the payroll-api service runs the same file when a week is saved.
// Keep payroll/calc.js (portal repo) and supabase/functions/_shared/payroll_calc.js (Till App) identical.

export const r2 = (n) => Math.round((Number(n) || 0) * 100 + (Number(n) >= 0 ? 1e-9 : -1e-9)) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Name used for matching: lower case, single spaces, and the 1 or 2 Planday adds to tell two people apart removed from the end. */
export function nameKey(s) {
  s = String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  while (s && /[0-9]$/.test(s)) s = s.slice(0, -1);
  return s.trim();
}
/** Planday first name + surname, the surname without a trailing digit (the workbook's "Name key"). */
export function personKey(first, last) {
  const l = String(last ?? "").trim();
  return nameKey(`${String(first ?? "").trim()} ${/[0-9]$/.test(l) ? l.slice(0, -1) : l}`);
}
export function tidyName(first, last) {
  const l = String(last ?? "").trim();
  return `${String(first ?? "").trim()} ${/[0-9]$/.test(l) ? l.slice(0, -1) : l}`.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- dates (all plain yyyy-mm-dd strings, UK days, no time zones)
export const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const mondayOf = (iso) => { const dow = (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7; return addDays(iso, -dow); };
/** The Friday on or after the day after the week ends: pay day for a Monday-to-Sunday week. */
export const payFriday = (weekStart) => addDays(weekStart, 11);
/** Wedding / show-round bonuses go through on the first Friday of the month (the pay Friday whose month differs from the Friday before). */
export const isBonusPayWeek = (weekStart) => { const f = payFriday(weekStart); return f.slice(0, 7) !== addDays(f, -7).slice(0, 7); };
/** Paul Riley's 1/12 salary goes through on the last Friday of the month. */
export const isLastFridayWeek = (weekStart) => { const f = payFriday(weekStart); return f.slice(0, 7) !== addDays(f, 7).slice(0, 7); };
/** The month the bonuses are for: the month before the pay Friday's month. */
export const bonusMonth = (weekStart) => { const f = payFriday(weekStart); const y = Number(f.slice(0, 4)), m = Number(f.slice(5, 7)); const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; return `${py}-${String(pm).padStart(2, "0")}`; };

export const DEFAULT_CONFIG = {
  holiday_rate: 0.1207,
  ta_bonus_each: 10,
  sick_weekly_rate: 123.25,
  sick_days_per_week: 5,
  wedding_hour_rate: 1,
  // Always on the tip list. Fixed = exactly these hours and this share. Minimum = at least these hours (more if Planday has more); the share comes from Planday.
  standing: [
    { name: "Carl Jennings", hours: 40, share: 0.9, rule: "Minimum" },
    { name: "Calvin Rogers", hours: 40, share: 0.3, rule: "Fixed" },
    { name: "Chloe Ainsworth", hours: 0, share: 0, rule: "Fixed" },
  ],
  // The least tips these people get: the larger of per_hour x hours and floor.
  minimum_tips: [
    { name: "Rebecca Thraves", per_hour: 0, floor: 60 },
    { name: "Carl Jennings", per_hour: 3.27, floor: 130.8 },
    { name: "Sylwia Dolega", per_hour: 2, floor: 0 },
  ],
  // Salaried people: what their payslip shows each week (hours x rate) or, for monthly people, tips only (plus 1/12 of salary on the last Friday).
  salaried: [
    { name: "Amanda Wallas", salary: 28080, freq: "Weekly", hours: 40 },
    { name: "Calli Hogarth", salary: 35000, freq: "Weekly", hours: 45 },
    { name: "Carl Jennings", salary: 31200, freq: "Weekly", hours: 40 },
    { name: "Katie Oliver", salary: 29120, freq: "Weekly", hours: 40 },
    { name: "Paul Riley", salary: 55000, freq: "Monthly", hours: 0 },
    { name: "Rebecca Thraves", salary: 29445, freq: "Weekly", hours: 37.5 },
    { name: "Suman Chakraboty", salary: 50000, freq: "Weekly", hours: 45 },   // from the 4 Dec Xero payslip: 45 h x 21.3675 = 961.54 a week
  ],
  // Reminders shown on a person's payslip card. needed: "Y" = shown every week, "N" = off, "CHECK" = shown as a check.
  reminders: [
    { name: "Paul Riley", text: "Last Friday of every month: tips + 1/12 salary. Tax will be high, but balances on following weeks.", needed: "N" },
    { name: "Katie Oliver", text: "Paid bonus first Friday of every month for previous month (check amount with Paul).", needed: "Y" },
    { name: "Rebecca Thraves", text: "Paid bonus first Friday of every month for previous month (check amount with Paul).", needed: "Y" },
    { name: "Rebecca Airey", text: "Check wedding hours for Wedding Manager bonus.", needed: "CHECK" },
    { name: "Richard Speckman", text: "Check wedding hours for MOC bonus.", needed: "CHECK" },
  ],
  // £1 an hour wedding-day bonuses
  wedding_roles: [
    { name: "Rebecca Airey", item: "Wedding Manager Hours", label: "Wedding Manager bonus" },
    { name: "Richard Speckman", item: "Master of Ceremonies", label: "MOC bonus" },
  ],
  holiday_allowance_days: 28,
  leaver_hours_per_day: 8,
};


/** Holiday owed to someone who is leaving: allowance x days employed this year / 365, less days already taken, x hours a day, x their hourly rate.
 *  Days employed = leave date minus start date (the later of 1 Jan and the hire date applies when the person started in an earlier year). */
export function leaverHoliday(l, cfg0) {
  const cfg = { ...DEFAULT_CONFIG, ...(cfg0 || {}) };
  if (!l || !/^\d{4}-\d{2}-\d{2}$/.test(String(l.start)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(l.leave))) return null;
  const yearStart = l.leave.slice(0, 4) + "-01-01";
  const from = l.start > yearStart ? l.start : yearStart;
  const days = Math.max(0, Math.round((Date.parse(l.leave + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000));
  const accrued = num(cfg.holiday_allowance_days) * days / 365;
  const owed = accrued - num(l.days_taken);
  const hpd = num(l.hours_per_day) || num(cfg.leaver_hours_per_day) || 8;
  const hours = r2(owed * hpd);
  const rate = num(l.rate);
  return { days_employed: days, accrued_days: accrued, owed_days: owed, hours, rate, amount: r2(hours * rate), hours_per_day: hpd };
}

const stripAgency = (r) => /agency/i.test(String(r.group ?? "")) || /freelance|p&d inns/i.test(`${r.first ?? ""} ${r.last ?? ""}`);

/** The salaried list as it stands for one pay week. A row may carry "from" (the Monday it starts): rows that have not started yet are ignored,
 *  the latest one that has started wins, and freq "Hourly" ends a salary. Returns a map of name key to row. */
export function salariedFor(list, weekStart) {
  const out = new Map();
  for (const s of [...(list || [])].sort((a, b) => String(a.from || "").localeCompare(String(b.from || "")))) {
    if (s.from && s.from > weekStart) continue;
    const k = nameKey(s.name);
    if (s.freq === "Hourly") out.delete(k); else out.set(k, s);
  }
  return out;
}

/**
 * state = {
 *   week_start, tips_pot (before TripAdvisor), planday: [{first,last,type,tip_share,worked,group,sick_days}] (worked already net of paid breaks),
 *   ta: {week_start, people:[{name,reviews,bonus}]}, wb: {month, people:[{person,bookings,bonus}]},
 *   wedding: {weddings:[{date,name}], rows:[{first,last,date,hours}]},
 *   sickness: [{name,date,days,note}],
 *   overrides: { [key]: { hours, share, tips, holiday, note } },
 *   extra_lines: { [key]: [{item, hours, rate, amount, note}] },
 *   xero: {...}, bank_notes...
 * }
 */
export function calculate(state, cfg0) {
  const cfg = { ...DEFAULT_CONFIG, ...(cfg0 || {}) };
  const ov = state.overrides || {};
  const standing = new Map((cfg.standing || []).map((s) => [nameKey(s.name), s]));
  const minTips = new Map((cfg.minimum_tips || []).map((m) => [nameKey(m.name), m]));
  const salaried = salariedFor(cfg.salaried, state.week_start);
  const pd = new Map();
  for (const r of state.planday || []) {
    const k = personKey(r.first, r.last);
    if (!k) continue;
    const prev = pd.get(k);
    if (prev) { prev.worked += num(r.worked); prev.sick_days += num(r.sick_days); continue; }
    pd.set(k, { key: k, name: tidyName(r.first, r.last), type: r.type || "", share: num(r.tip_share), worked: num(r.worked), group: r.group || "", sick_days: num(r.sick_days), include: num(r.worked) > 0 && !stripAgency(r) });
  }
  // who is on the list: everyone with worked hours (A to Z), then the standing people not already there
  const list = [...pd.values()].filter((p) => p.include).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
  const seen = new Set(list.map((p) => p.key));
  for (const [k, s] of standing) if (!seen.has(k)) { list.push({ key: k, name: s.name, type: "", share: 0, worked: 0, group: "", sick_days: 0, include: true, standing_only: true }); seen.add(k); }
  // people with a manual line or an override who are not on the list yet (a leaver paid late, a new starter): keep them visible
  for (const k of Object.keys(state.extra_lines || {})) if (!seen.has(k) && (state.extra_lines[k] || []).length) { list.push({ key: k, name: (state.extra_names || {})[k] || k, type: "", share: 0, worked: 0, group: "", sick_days: 0, include: true, manual_only: true }); seen.add(k); }

  const rows = list.map((p) => {
    const st = standing.get(p.key);
    const o = ov[p.key] || {};
    let hours = p.worked;
    if (st) hours = st.rule === "Fixed" ? num(st.hours) : Math.max(p.worked, num(st.hours));
    let share = p.share;
    if (st && st.rule === "Fixed") share = num(st.share);
    const hours_calc = r2(hours), share_calc = share;
    if (o.hours !== undefined && o.hours !== "" && o.hours !== null) hours = num(o.hours);
    if (o.share !== undefined && o.share !== "" && o.share !== null) share = num(o.share);
    hours = r2(hours);
    return { ...p, planday_hours: r2(p.worked), hours_calc, share_calc, hours, share, points: share * hours, standing: st ? st.rule : "", hours_overridden: hours !== hours_calc, share_overridden: share !== share_calc };
  });

  // ---- tips
  const ta = state.ta && state.ta.week_start === state.week_start ? state.ta : null;
  const taTotal = ta ? r2((ta.people || []).reduce((s, x) => s + num(x.bonus), 0)) : 0;
  const pot = num(state.tips_pot);
  const toShare = r2(pot - taTotal);
  const sumPoints = rows.reduce((s, r) => s + r.points, 0);
  const pointValue = sumPoints > 0 ? toShare / sumPoints : 0;
  for (const r of rows) {
    const m = minTips.get(r.key);
    r.base_tips = r.points * pointValue;
    r.min_tips = m ? Math.max(num(m.per_hour) * r.hours, num(m.floor)) : 0;
    r.shortfall = m ? Math.max(0, r.min_tips - r.base_tips) : 0;
    r.on_minimum = r.shortfall > 0.00001;
  }
  const minPaid = rows.reduce((s, r) => s + (r.on_minimum ? r.min_tips : 0), 0);
  const restPoints = rows.reduce((s, r) => s + (r.on_minimum ? 0 : r.points), 0);
  for (const r of rows) {
    r.tips_calc = r.on_minimum ? r.min_tips : restPoints > 0 ? (r.points / restPoints) * (toShare - minPaid) : 0;
    const o = ov[r.key] || {};
    r.tips = o.tips !== undefined && o.tips !== "" && o.tips !== null ? r2(o.tips) : r2(r.tips_calc);
    r.tips_overridden = o.tips !== undefined && o.tips !== "" && o.tips !== null && r.tips !== r2(r.tips_calc);
    r.holiday_calc = r.hours > 0 ? r2(r.hours * cfg.holiday_rate) : 0;
    r.holiday = o.holiday !== undefined && o.holiday !== "" && o.holiday !== null ? r2(o.holiday) : r.holiday_calc;
    r.holiday_overridden = r.holiday !== r.holiday_calc;
  }

  // ---- everything else that goes on a payslip
  const wk = state.week_start;
  const sickRate = num(cfg.sick_days_per_week) > 0 ? num(cfg.sick_weekly_rate) / num(cfg.sick_days_per_week) : 0;
  const bonusWeek = isBonusPayWeek(wk), lastFri = isLastFridayWeek(wk);
  const allKeys = new Set(rows.map((r) => r.key));
  // people named in sickness / TA / wedding who are not on the list still need a payslip card
  const addIfMissing = (name) => { const k = nameKey(name); if (k && !allKeys.has(k)) { allKeys.add(k); rows.push({ key: k, name: String(name).replace(/\s+/g, " ").trim(), type: "", share: 0, worked: 0, planday_hours: 0, hours_calc: 0, hours: 0, share_calc: 0, points: 0, base_tips: 0, min_tips: 0, shortfall: 0, on_minimum: false, tips_calc: 0, tips: 0, holiday_calc: 0, holiday: 0, standing: "", group: "", sick_days: 0, include: true, extra_only: true }); } };
  for (const s of state.sickness || []) if (mondayOf(String(s.date)) === wk) addIfMissing(s.name);
  if (ta) for (const x of ta.people || []) if (num(x.bonus) > 0 && !String(x.name).startsWith("(")) addIfMissing(x.name);
  if (bonusWeek && state.wb && state.wb.month === bonusMonth(wk)) for (const x of state.wb.people || []) if (num(x.bonus) > 0 && !String(x.person).startsWith("(")) addIfMissing(x.person);
  for (const s of salaried.values()) addIfMissing(s.name);
  for (const lv of state.leavers || []) addIfMissing(lv.name);

  const reminderCfg = cfg.reminders || [];
  for (const r of rows) {
    const o = ov[r.key] || {};
    const sal = salaried.get(r.key) || null;
    r.salaried = sal ? { ...sal, weekly: sal.freq === "Weekly" ? r2(num(sal.salary) / 52) : 0, rate: sal.freq === "Weekly" && num(sal.hours) > 0 ? num(sal.salary) / 52 / num(sal.hours) : 0 } : null;
    const lines = [];
    // regular hours: hourly staff are paid the hours Planday shows; salaried staff the fixed weekly amount
    if (sal && sal.freq === "Weekly") lines.push({ item: "Regular Hours", hours: num(sal.hours), amount: r.salaried.weekly, kind: "salary", note: `Salaried: ${num(sal.hours)} h, weekly pay ${r.salaried.weekly.toFixed(2)}. Planday worked ${r.planday_hours.toFixed(2)} h.` });
    else if (sal) lines.push({ item: "Regular Hours", hours: 0, amount: 0, kind: "info", note: "Monthly salary: tips only in a normal week." });
    else if (r.standing) lines.push({ item: "Regular Hours", hours: r.hours, kind: "hours", note: `Standing ${String(r.standing).toLowerCase()} hours (${r.hours} h). Planday shows ${r.planday_hours.toFixed(2)} h.` });
    else lines.push({ item: "Regular Hours", hours: r.planday_hours, kind: "hours", note: r.planday_hours ? "From Planday (shifts less breaks). Never change hourly hours in Xero." : "No worked hours." });
    if (!sal && r.hours > 0) lines.push({ item: "Holiday Pay due to date 12.07%", hours: r.holiday, kind: "holiday" });
    if (sal && sal.freq === "Weekly" && false) lines.push({});
    if (r.tips > 0 || r.tips_overridden) lines.push({ item: "Tips", amount: r.tips, kind: "tips" });
    // sick pay
    let sickDays = 0;
    for (const s of state.sickness || []) if (nameKey(s.name) === r.key && mondayOf(String(s.date)) === wk) sickDays += num(s.days);
    r.sick_days_entered = sickDays;
    if (sickDays > 0) {
      lines.push({ item: "Statutory Sick Pay", amount: r2(sickDays * sickRate), kind: "sick", note: `${sickDays} day${sickDays === 1 ? "" : "s"} at ${sickRate.toFixed(2)}${sal ? ". Salaried: check this is on top of salary" : ""}` });
      if (sickDays >= num(cfg.sick_days_per_week)) r.off_sick_all_week = true;
    }
    // TripAdvisor
    if (ta) for (const x of ta.people || []) if (nameKey(x.name) === r.key && num(x.bonus) > 0) lines.push({ item: "Trip advisor bonus", amount: r2(x.bonus), kind: "ta", note: `${x.reviews} named review${x.reviews === 1 ? "" : "s"}, week of ${ta.week_start}. Paid outside tips.` });
    // wedding day hours at the hourly bonus rate
    const wr = (cfg.wedding_roles || []).find((w) => nameKey(w.name) === r.key);
    if (wr && state.wedding) {
      const days = new Set((state.wedding.weddings || []).map((w) => w.date));
      let h = 0; for (const x of state.wedding.rows || []) if (personKey(x.first, x.last) === r.key && days.has(x.date)) h += num(x.hours);
      if (days.size) r.wedding = { role: wr.label, item: wr.item, hours: r2(h), days: [...days].sort(), names: (state.wedding.weddings || []).map((w) => w.name).filter(Boolean) };
      if (r.wedding && (state.wedding_skip || []).includes(r.key)) r.wedding.skipped = true;   // GM chose not to pay it this week
      if (r.wedding && !r.wedding.skipped && r.wedding.hours > 0) lines.push({ item: wr.item, hours: r.wedding.hours, rate: num(cfg.wedding_hour_rate), amount: r2(r.wedding.hours * num(cfg.wedding_hour_rate)), kind: "wedding", note: `${wr.label}: ${r.wedding.hours} h at ${cfg.wedding_hour_rate} an hour, wedding ${r.wedding.days.join(", ")}` });
    }
    // monthly bonuses (first Friday)
    if (bonusWeek && state.wb && state.wb.month === bonusMonth(wk)) for (const x of state.wb.people || []) if (nameKey(x.person) === r.key && num(x.bonus) > 0) lines.push({ item: "Show-round Bonus / Weddings and Events Bonus", amount: r2(x.bonus), kind: "wb", note: `Wedding/events bonus for ${state.wb.month}: ${x.bookings} payment${x.bookings === 1 ? "" : "s"}. Use Show-round Bonus for show-rounds and Weddings and Events Bonus for secured bookings (see the detail on the Extras tab).` });
    // Paul: last Friday
    if (sal && sal.freq === "Monthly" && lastFri) lines.push({ item: "Salary Adjustment", hours: 1, rate: r2(num(sal.salary) / 12), amount: r2(num(sal.salary) / 12), kind: "monthly", note: "Last Friday of the month: 1 hour at 1/12 of salary, plus tips." });
    // a leaver's accrued holiday
    for (const lv of state.leavers || []) if (nameKey(lv.name) === r.key) {
      const h = leaverHoliday(lv, cfg);
      if (h) { r.leaver = { ...lv, ...h }; lines.push({ item: "Leavers Holiday Pay", hours: h.hours, rate: h.rate, amount: h.amount, kind: "leaver", note: `Leaver: ${cfg.holiday_allowance_days} days x ${h.days_employed}/365 = ${h.accrued_days.toFixed(3)} days, less ${num(lv.days_taken)} taken = ${h.owed_days.toFixed(3)} days x ${h.hours_per_day} h = ${h.hours.toFixed(2)} h at ${h.rate.toFixed(4)}` }); }
    }
    // anything typed by hand
    for (const x of (state.extra_lines || {})[r.key] || []) lines.push({ item: String(x.item || "Other"), hours: x.hours === "" || x.hours == null ? undefined : num(x.hours), rate: x.rate === "" || x.rate == null ? undefined : num(x.rate), amount: x.amount === "" || x.amount == null ? undefined : r2(x.amount), kind: "manual", note: x.note || "" });
    r.lines = lines.filter((l) => l.item);
    r.reminders = reminderCfg.filter((m) => nameKey(m.name) === r.key && m.needed !== "N").map((m) => m.text);
    r.note = o.note || "";
    r.gross_extras = r2(lines.reduce((s, l) => s + (l.kind === "tips" || l.kind === "hours" || l.kind === "holiday" || l.kind === "info" ? 0 : num(l.amount)), 0));
  }
  rows.sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0);

  const tipsAllocated = r2(rows.reduce((s, r) => s + r.tips, 0));
  const totals = {
    people: rows.length,
    hours: r2(rows.reduce((s, r) => s + r.hours, 0)),
    planday_hours: r2(rows.reduce((s, r) => s + r.planday_hours, 0)),
    holiday: r2(rows.reduce((s, r) => s + r.holiday, 0)),
    tips_pot: r2(pot), ta_total: taTotal, tips_to_share: toShare, tips_allocated: tipsAllocated, tips_variance: r2(tipsAllocated - toShare),
    point_value: pointValue, minimum_paid: r2(minPaid),
    sick: r2(rows.reduce((s, r) => s + r.lines.filter((l) => l.kind === "sick").reduce((t, l) => t + num(l.amount), 0), 0)),
    wedding: r2(rows.reduce((s, r) => s + r.lines.filter((l) => l.kind === "wedding").reduce((t, l) => t + num(l.amount), 0), 0)),
    monthly_bonus: r2(rows.reduce((s, r) => s + r.lines.filter((l) => l.kind === "wb").reduce((t, l) => t + num(l.amount), 0), 0)),
    salaried_weekly: r2(rows.reduce((s, r) => s + (r.salaried ? r.salaried.weekly : 0), 0)),
  };
  const flags = [];
  const wkEnd = addDays(wk, 6);
  if (state.ta && state.ta.week_start && state.ta.week_start !== wk) flags.push({ level: "warn", text: `TripAdvisor bonuses loaded are for the week of ${state.ta.week_start}, not ${wk}. They have NOT been used.` });
  if (!ta && !(state.ta && state.ta.week_start)) flags.push({ level: "info", text: "TripAdvisor bonuses not loaded for this week yet." });
  if (!(pot > 0)) flags.push({ level: "warn", text: "No tips pot entered for this week." });
  if (state.tips_days != null && state.tips_days < 7 && state.tips_source === "eod") flags.push({ level: "warn", text: `The End of Day reports only have ${state.tips_days} of 7 days with a tips figure.` });
  if (Math.abs(totals.tips_variance) > 0.5 && pot > 0) flags.push({ level: "warn", text: `Tips shared out (${tipsAllocated.toFixed(2)}) differ from the pot to share (${toShare.toFixed(2)}) by ${totals.tips_variance.toFixed(2)}.` });
  if (state.week_end && state.week_end !== wkEnd) flags.push({ level: "warn", text: "Planday figures are for part of the week only." });
  for (const r of rows) {
    if (r.salaried && r.salaried.freq === "Weekly" && r.planday_hours > 0 && r.salaried.hours - r.planday_hours > 3) flags.push({ level: "info", text: `${r.name}: Planday shows ${r.planday_hours.toFixed(2)} h, ${(r.salaried.hours - r.planday_hours).toFixed(1)} h under the ${r.salaried.hours} salaried hours. Check annual leave before flagging.` });
    if (r.salaried && r.salaried.from === wk && r.salaried.freq === "Weekly") flags.push({ level: "info", text: `${r.name}: salaried from this week (${r.salaried.hours} h, ${r.salaried.weekly.toFixed(2)} a week). In Xero set Regular Hours to ${r.salaried.hours} (not the Planday timesheet) and take off the 12.07% holiday pay line.` });
    if (r.off_sick_all_week) flags.push({ level: "info", text: `${r.name}: off sick all week. Set Regular Hours to 0 in Xero, sick pay only.` });
  }
  return { week_start: wk, week_end: wkEnd, pay_friday: payFriday(wk), bonus_week: bonusWeek, last_friday: lastFri, people: rows, totals, flags, ta_used: !!ta };
}

/** Bank sheet rows: each person's bank details with the amount from the Xero report (net pay). Nothing is calculated here: PAYE and NI are Xero's. */
export function bankSheet(bank, xero) {
  const net = new Map(); for (const [k, v] of Object.entries((xero && xero.people) || {})) net.set(k, num(v.net));
  const rows = (bank || []).map((b) => ({ ...b, key: nameKey(b.name), amount: r2(net.get(nameKey(b.name)) || 0) }));
  const onSheet = new Set(rows.map((r) => r.key));
  const missing = [...net.entries()].filter(([k, v]) => v !== 0 && !onSheet.has(k)).map(([k, v]) => ({ key: k, name: ((xero.people[k] || {}).name) || k, amount: r2(v) }));
  const extra = rows.filter((r) => r.amount === 0 ? false : !net.has(r.key));
  const total = r2(rows.reduce((s, r) => s + r.amount, 0));
  const xeroTotal = r2([...net.values()].reduce((s, v) => s + v, 0));
  return { rows, missing, extra, total, xero_total: xeroTotal, variance: r2(total - xeroTotal) };
}

/** Compare the Xero Payroll Activity Details with the figures prepared here. xero.people[key] = {name, items:[{item,hours,amount}], net, tips}. */
export function compareXero(calc, xero) {
  const out = []; const seen = new Set();
  const xp = (xero && xero.people) || {};
  const sumItem = (p, re) => (p ? p.items.filter((i) => re.test(i.item)).reduce((s, i) => ({ hours: s.hours + num(i.hours), amount: s.amount + num(i.amount) }), { hours: 0, amount: 0 }) : { hours: 0, amount: 0 });
  for (const r of calc.people) {
    seen.add(r.key);
    const p = xp[r.key];
    const diffs = [];
    if (!p) { if (r.hours > 0 || r.tips > 0 || r.lines.some((l) => num(l.amount) > 0)) diffs.push({ what: "Not in the Xero report", mine: "", xero: "" }); out.push({ key: r.key, name: r.name, in_xero: false, diffs }); continue; }
    const reg = sumItem(p, /^regular hours$/i), hol = sumItem(p, /^holiday pay/i), tips = sumItem(p, /^tips$/i);
    const sal = r.salaried && r.salaried.freq === "Weekly";
    const wantHours = r.salaried ? (sal ? num(r.salaried.hours) : 0) : r.off_sick_all_week ? 0 : r.standing ? r.hours : r.planday_hours;
    if (Math.abs(reg.hours - wantHours) > 0.011) diffs.push({ what: "Regular hours", mine: wantHours.toFixed(2), xero: reg.hours.toFixed(2) });
    if (!r.salaried && Math.abs(hol.hours - r.holiday) > 0.011) diffs.push({ what: "Holiday hours", mine: r.holiday.toFixed(2), xero: hol.hours.toFixed(2) });
    if (Math.abs(tips.amount - r.tips) > 0.011) diffs.push({ what: "Tips", mine: r.tips.toFixed(2), xero: tips.amount.toFixed(2) });
    if (r.salaried && r.salaried.from && Math.abs(hol.hours) > 0.011) diffs.push({ what: "Holiday hours (salaried, none due)", mine: "0.00", xero: hol.hours.toFixed(2) });
    for (const l of r.lines) {
      if (["sick", "ta", "wedding", "wb", "monthly", "leaver", "manual"].includes(l.kind) && num(l.amount) > 0) {
        const re = l.kind === "sick" ? /sick pay/i : l.kind === "ta" ? /trip ?advisor/i : l.kind === "wedding" ? new RegExp("^" + l.item.replace(/[^a-z ]/gi, ".") + "$", "i") : l.kind === "wb" ? /show-?round|weddings? and events/i : l.kind === "monthly" ? /salary adjustment/i : l.kind === "leaver" ? /leavers? holiday/i : new RegExp(l.item.replace(/[^a-z0-9 ]/gi, "."), "i");
        const x = sumItem(p, re);
        const xv = l.kind === "wedding" ? x.hours * num(l.rate || 1) : x.amount;
        if (Math.abs(xv - num(l.amount)) > 0.011) diffs.push({ what: l.item, mine: num(l.amount).toFixed(2), xero: xv.toFixed(2) });
      }
    }
    out.push({ key: r.key, name: r.name, in_xero: true, net: p.net, diffs });
  }
  const notInApp = Object.entries(xp).filter(([k, p]) => !seen.has(k)).map(([k, p]) => ({ key: k, name: p.name, net: p.net, tips: p.tips }));
  const xeroTips = r2(Object.values(xp).reduce((s, p) => s + num(p.tips), 0));
  const tipsDiff = r2(xeroTips - calc.totals.tips_to_share);
  return { people: out, not_in_app: notInApp, xero_tips: xeroTips, tips_diff: tipsDiff, tips_match: xeroTips > 0 && Math.abs(tipsDiff) <= 0.5, with_differences: out.filter((o) => o.diffs.length).length };
}
