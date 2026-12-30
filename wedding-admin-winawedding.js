/* "Win a wedding" in the Weddings & Events app: Overview, Action plan, Suppliers, Bookings.
   A wedding-themed quiz night: couples pay an entry fee (a credit against a deposit), view the venue, play a hosted quiz.
   Server: waw-api (admin.*). The couples' booking page is /win-a-wedding/.
   Uses the app's own helpers (S, $, esc, stillWanted, showErr, clearErr, staffEmail, CFG). */
(function () {
  "use strict";
  var FN = "/functions/v1/waw-api";
  var WA = { d: null, filter: "open", bq: "", adding: false, addSup: false, addTask: false, ag: "" };
  var VIEWS = ["wa_overview", "wa_plan", "wa_suppliers", "wa_bookings"];

  var el = function (id) { return document.getElementById(id); };
  function toast(msg) {
    var t = el("waToast");
    if (!t) { t = document.createElement("div"); t.id = "waToast"; t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#4D604F;color:#fff;padding:10px 18px;z-index:9999;font-size:14px;max-width:90vw"; document.body.appendChild(t); }
    t.textContent = msg; t.style.display = "block"; clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = "none"; }, 3000);
  }
  async function wcall(action, payload) {
    var r = await fetch(CFG.SUPABASE_URL + FN, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + CFG.SUPABASE_KEY, apikey: CFG.SUPABASE_KEY },
      body: JSON.stringify({ password: S.pw, action: action, staff_email: staffEmail(), payload: payload || {} })
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error(d.error || "Request failed (" + r.status + ")"); e.status = r.status; throw e; }
    return d;
  }
  function fail(e) { showErr(e.message || String(e)); }
  function mine() { return VIEWS.indexOf(S.view) !== -1 && !S.current; }

  var gbp = function (n) { var v = Number(n); if (!isFinite(v)) return ""; return "£" + v.toLocaleString("en-GB", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var ukDate = function (ymd) { return ymd ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(String(ymd).slice(0, 10) + "T12:00:00Z")) : ""; };
  var longDate = function (ymd) { return ymd ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(String(ymd).slice(0, 10) + "T12:00:00Z")) : ""; };
  var ukDT = function (iso) { return iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)) : ""; };
  var today = function () { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()); };
  function addDays(ymd, n) { var d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dueOf(t) {
    if (t.due_date) return { ymd: String(t.due_date).slice(0, 10), auto: false };
    var ev = WA.d && WA.d.settings.event_date;
    if (ev && t.due_offset != null) return { ymd: addDays(String(ev).slice(0, 10), -t.due_offset), auto: true };
    return { ymd: "", auto: false };
  }

  /* ---------------------------------------------------------------- styles */
  function css() {
    if (el("waCss")) return;
    var s = document.createElement("style"); s.id = "waCss";
    s.textContent =
      ".wa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}" +
      ".wa-grid label,.wa-f label{display:block;font-size:.6875rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sage-70);margin:0 0 4px}" +
      ".wa-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:0 0 16px}" +
      ".wa-kpis div{background:var(--white);border:1px solid var(--mist);padding:12px 14px}" +
      ".wa-kpis b{display:block;font-family:var(--display);font-size:1.7rem;font-weight:500;color:var(--sage)}" +
      ".wa-kpis span{font-size:.6875rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sage-70)}" +
      ".wa-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}" +
      ".wa-pre{white-space:pre-wrap;margin:0;font-family:var(--body)}" +
      ".wa-task{display:grid;grid-template-columns:130px 1fr 170px 150px 34px;gap:10px;align-items:start;padding:10px 0;border-bottom:1px solid var(--mist)}" +
      ".wa-task.done .t{text-decoration:line-through;color:var(--sage-70)}" +
      ".wa-task .t{font-weight:600}.wa-task .dtl{font-size:.85rem;color:var(--sage-70)}" +
      "@media(max-width:820px){.wa-task{grid-template-columns:1fr 1fr}.wa-task .t,.wa-task .tt{grid-column:1/-1}}" +
      ".wa-sup{background:var(--white);border:1px solid var(--mist);padding:14px;margin:0 0 12px}" +
      ".wa-bk td,.wa-bk th{vertical-align:top}" +
      ".wa-bk input[type=number],.wa-bk input[type=text]{width:90px;padding:6px 8px}" +
      ".wa-bk td.n input{width:100%}" +
      ".wa-chip{display:inline-block;border:1px solid var(--celadon);padding:4px 12px;font-size:.75rem;cursor:pointer;background:transparent;color:var(--sage);margin:0 6px 6px 0}" +
      ".wa-chip.on{background:var(--sage);color:var(--bone)}" +
      ".wa-small{font-size:.8rem}";
    document.head.appendChild(s);
  }

  /* ---------------------------------------------------------------- loading and painting */
  window.loadWaw = async function () {
    css();
    var view = S.view;
    $("views").innerHTML = '<div class="empty"><span class="spin"></span></div>';
    try {
      WA.d = await wcall("admin.all");
      if (!mine() || S.view !== view) return;
      clearErr(); paint();
    } catch (e) { if (mine()) { $("views").innerHTML = ""; fail(e); } }
  };
  function paint() {
    if (!mine() || !WA.d) return;
    var v = S.view, h = "";
    if (v === "wa_overview") h = viewOverview();
    else if (v === "wa_plan") h = viewPlan();
    else if (v === "wa_suppliers") h = viewSuppliers();
    else h = viewBookings();
    $("views").innerHTML = h;
  }
  async function reload(msg) {
    try { WA.d = await wcall("admin.all"); paint(); if (msg) toast(msg); } catch (e) { fail(e); }
  }
  function opts(list, cur) { return list.map(function (x) { return '<option' + (x === cur ? " selected" : "") + '>' + esc(x) + '</option>'; }).join(""); }

  /* ---------------------------------------------------------------- Overview */
  function stats() {
    var d = WA.d, paid = d.bookings.filter(function (b) { return b.status === "paid" && !b.is_test; });
    var tasks = d.tasks, done = tasks.filter(function (t) { return t.status === "Done"; }).length;
    var sup = d.suppliers.filter(function (x) { return x.name; });
    return { paid: paid, taken: paid.reduce(function (s, b) { return s + Number(b.amount); }, 0), tasks: tasks.length, done: done,
      supTotal: sup.length, supOk: sup.filter(function (x) { return x.status === "Confirmed"; }).length,
      attended: paid.filter(function (b) { return b.attended; }).length, deposits: paid.filter(function (b) { return Number(b.deposit_taken) > 0; }).length };
  }
  function viewOverview() {
    var d = WA.d, s = d.settings, st = stats(), sale = d.sale;
    var left = Math.max(0, s.capacity - st.paid.length);
    var saleTxt = s.sale_open ? (sale.state === "open" ? "On sale" : "Switched on, but " + sale.message.toLowerCase()) : "Not on sale";
    var h = subnav("wa_overview") +
      '<div class="card"><div class="label">Win a wedding</div><h2 style="margin:6px 0 10px">A wedding-themed quiz night</h2>' +
      '<p style="margin:0 0 8px">Dozens of prospective couples pay an entry fee to arrive early, see the venue, meet the wedding co-ordinators and play a hosted 70-question quiz of varying difficulty, themed on the Black Horse. 1st place wins a free wedding, 2nd wins 20% off a wedding, 3rd wins complimentary reception drinks and canapes. The entry fee is credit against a deposit: book and pay the deposit on the night and get the Rosemary suite the night before the wedding and an anniversary stay, both complimentary.</p>' +
      '<p class="muted" style="margin:0">Status: <b>' + esc(s.status || "Planning") + '</b> &middot; Ticket sales: <b>' + esc(saleTxt) + '</b></p></div>' +
      '<div class="wa-kpis"><div><b>' + st.paid.length + '</b><span>Couples booked</span></div><div><b>' + left + '</b><span>Places left (of ' + esc(s.capacity) + ')</span></div>' +
      '<div><b>' + gbp(st.taken) + '</b><span>Entry fees taken</span></div><div><b>' + st.done + '/' + st.tasks + '</b><span>Plan tasks done</span></div>' +
      '<div><b>' + st.supOk + '/' + st.supTotal + '</b><span>Suppliers confirmed</span></div><div><b>' + st.deposits + '</b><span>Deposits on the night</span></div></div>' +
      '<div class="card"><div class="label" style="margin-bottom:10px">Key facts and settings</div><div class="wa-grid">' +
      fld("Date of the night", '<input type="date" id="waDate" value="' + esc(s.event_date || "") + '">') +
      fld("Doors open", '<input type="text" id="waDoors" placeholder="e.g. 6:00pm" value="' + esc(s.doors_time || "") + '">') +
      fld("Quiz starts", '<input type="text" id="waQuiz" placeholder="e.g. 7:30pm" value="' + esc(s.quiz_time || "") + '">') +
      fld("Entry fee per couple (£)", '<input type="text" id="waFee" inputmode="decimal" placeholder="TBC" value="' + esc(s.entry_fee == null ? "" : s.entry_fee) + '">') +
      fld("Places (couples)", '<input type="number" id="waCap" min="1" max="500" value="' + esc(s.capacity) + '">') +
      fld("Wedding deposit (£)", '<input type="text" id="waDep" inputmode="decimal" value="' + esc(s.deposit_amount) + '">') +
      fld("Status", '<select id="waStatus">' + opts(["Planning", "Suppliers being lined up", "On sale", "Sold out", "Night done", "Follow-up"], s.status || "Planning") + '</select>') +
      fld("Quiz game address (from the quiz build)", '<input type="text" id="waUrl" placeholder="https://..." value="' + esc(s.quiz_url || "") + '">') +
      '</div><div class="wa-f" style="margin-top:12px"><label>Booking notifications go to (comma separated)</label><input type="text" id="waNotify" value="' + esc((s.notify_to || []).join(", ")) + '"></div>' +
      '<div class="wa-row" style="margin-top:14px"><button class="btn btn--primary" data-wa="save-settings">Save</button>' +
      '<button class="btn' + (s.sale_open ? " btn--danger" : "") + '" data-wa="sale-toggle">' + (s.sale_open ? "Switch ticket sales off" : "Switch ticket sales on") + '</button></div>' +
      '<p class="muted wa-small" style="margin:10px 0 0">The booking page stays closed until sales are on, and cannot be switched on until there is an entry fee and a date.</p></div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Links</div>' +
      '<p style="margin:0 0 6px">Booking page for couples: <a href="' + esc(d.page_url) + '" target="_blank" rel="noopener">' + esc(d.page_url) + '</a> <button class="btn btn--sm" data-wa="copy" data-v="' + esc(d.page_url) + '">Copy</button> <span class="muted wa-small">(not linked from anywhere yet)</span></p>' +
      '<p style="margin:0">Quiz game: ' + (s.quiz_url ? '<a href="' + esc(s.quiz_url) + '" target="_blank" rel="noopener">' + esc(s.quiz_url) + '</a>' : '<span class="muted">not set yet (being built by the quiz platform; add the address above)</span>') + '</p></div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Prizes</div><textarea id="waPrizes" rows="7">' + esc(s.prize_notes || "") + '</textarea></div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Running order of the night (one line each: when | what)</div><textarea id="waOrder" rows="10">' + esc(s.running_order || "") + '</textarea>' +
      '<div style="margin-top:10px"><button class="btn btn--primary" data-wa="save-text">Save prizes and running order</button></div></div>';
    return h;
  }
  function fld(label, inner) { return '<div class="wa-f"><label>' + esc(label) + '</label>' + inner + '</div>'; }
  function subnav() { return ""; }   // the app draws the Overview / Action plan / Suppliers / Bookings pills itself

  /* ---------------------------------------------------------------- Action plan */
  function viewPlan() {
    var d = WA.d, t0 = today(), tasks = d.tasks.slice();
    var f = WA.filter;
    var shown = tasks.filter(function (t) {
      if (f === "open") return t.status !== "Done";
      if (f === "done") return t.status === "Done";
      if (f === "late") { var du = dueOf(t).ymd; return t.status !== "Done" && du && du < t0; }
      return true;
    });
    var cats = [], by = {};
    shown.forEach(function (t) { if (!by[t.category]) { by[t.category] = []; cats.push(t.category); } by[t.category].push(t); });
    var late = tasks.filter(function (t) { var du = dueOf(t).ymd; return t.status !== "Done" && du && du < t0; }).length;
    var h = '<div class="card"><div class="label">Action plan</div><h2 style="margin:6px 0 8px">What has to happen</h2>' +
      (d.settings.event_date ? '<p class="muted" style="margin:0 0 10px">Due dates count back from the night, ' + esc(longDate(d.settings.event_date)) + '. Type a date to fix one.</p>' : '<p class="muted" style="margin:0 0 10px">Set the date of the night in Overview and the due dates fill themselves in, counting back from it.</p>') +
      '<div>' + [["open", "Open"], ["late", "Overdue (" + late + ")"], ["done", "Done"], ["all", "All"]].map(function (c) { return '<button class="wa-chip' + (f === c[0] ? " on" : "") + '" data-wa="filter" data-v="' + c[0] + '">' + esc(c[1]) + '</button>'; }).join("") +
      '<button class="btn btn--sm" data-wa="task-new" style="margin-left:6px">Add a task</button></div>';
    if (WA.addTask) h += '<div class="card" style="background:var(--sage-10)"><div class="wa-grid">' + fld("Task", '<input type="text" id="ntTitle">') + fld("Group", '<input type="text" id="ntCat" list="waCats" placeholder="e.g. Marketing">') +
      fld("Owner", '<input type="text" id="ntOwner">') + fld("Due", '<input type="date" id="ntDue">') + '</div><datalist id="waCats">' + uniq(tasks.map(function (t) { return t.category; })).map(function (c) { return '<option>' + esc(c) + '</option>'; }).join("") + '</datalist>' +
      '<div class="wa-row" style="margin-top:10px"><button class="btn btn--primary btn--sm" data-wa="task-add">Add</button><button class="btn btn--sm" data-wa="task-new">Cancel</button></div></div>';
    h += '</div>';
    if (!shown.length) h += '<div class="empty">Nothing here.</div>';
    cats.forEach(function (c) {
      h += '<div class="card"><div class="label" style="margin-bottom:6px">' + esc(c) + '</div>';
      by[c].forEach(function (t) {
        var du = dueOf(t), over = t.status !== "Done" && du.ymd && du.ymd < t0;
        h += '<div class="wa-task' + (t.status === "Done" ? " done" : "") + '" data-id="' + esc(t.id) + '">' +
          '<div><select data-wa-f="status">' + opts(d.task_status, t.status) + '</select></div>' +
          '<div class="tt"><div class="t">' + esc(t.title) + '</div>' + (t.detail ? '<div class="dtl">' + esc(t.detail) + '</div>' : '') + '</div>' +
          '<div><input type="text" data-wa-f="owner" placeholder="Owner" value="' + esc(t.owner || "") + '"></div>' +
          '<div><input type="date" data-wa-f="due_date" value="' + esc(t.due_date ? String(t.due_date).slice(0, 10) : "") + '">' +
          (du.auto ? '<div class="wa-small muted">' + esc(ukDate(du.ymd)) + ' (from the night)</div>' : '') + (over ? '<div class="wa-small" style="color:var(--alert)">Overdue</div>' : '') + '</div>' +
          '<div><button class="btn btn--sm btn--danger" title="Delete" data-wa="task-del" data-id="' + esc(t.id) + '">&times;</button></div></div>';
      });
      h += '</div>';
    });
    return h;
  }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }

  /* ---------------------------------------------------------------- Suppliers */
  function viewSuppliers() {
    var d = WA.d, list = d.suppliers, ok = list.filter(function (x) { return x.status === "Confirmed"; }).length;
    var val = list.filter(function (x) { return x.status === "Confirmed"; }).reduce(function (s, x) { return s + (Number(x.est_value) || 0); }, 0);
    var cats = uniq(list.map(function (x) { return x.category; }));
    var h = '<div class="card"><div class="label">Suppliers</div><h2 style="margin:6px 0 8px">Who is giving what to the winners</h2>' +
      '<p class="muted" style="margin:0 0 10px">Florist, magician, room decor, stationery, DJ, band and more, all given free to the winning couple. ' + ok + ' confirmed' + (val ? ', about ' + gbp(val) + ' of gifts' : '') + '.</p>' +
      '<button class="btn btn--sm" data-wa="sup-new">Add a supplier</button></div>';
    if (WA.addSup) h += '<div class="card" style="background:var(--sage-10)"><div class="wa-grid">' + fld("Category", '<input type="text" id="nsCat" list="waSupCats" placeholder="e.g. Florist">') + fld("Business", '<input type="text" id="nsName">') + '</div>' +
      '<datalist id="waSupCats">' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join("") + '</datalist><div class="wa-row" style="margin-top:10px"><button class="btn btn--primary btn--sm" data-wa="sup-add">Add</button><button class="btn btn--sm" data-wa="sup-new">Cancel</button></div></div>';
    list.forEach(function (x) {
      h += '<div class="wa-sup" data-id="' + esc(x.id) + '"><div class="wa-row" style="justify-content:space-between;margin-bottom:10px"><b>' + esc(x.category) + '</b>' +
        '<span><select data-wa-f="status" style="width:auto">' + opts(d.supplier_status, x.status) + '</select> <button class="btn btn--sm btn--danger" data-wa="sup-del" data-id="' + esc(x.id) + '" title="Delete">&times;</button></span></div>' +
        '<div class="wa-grid">' +
        fld("Business", '<input type="text" data-wa-f="name" value="' + esc(x.name || "") + '">') + fld("Contact", '<input type="text" data-wa-f="contact_name" value="' + esc(x.contact_name || "") + '">') +
        fld("Email", '<input type="text" data-wa-f="email" value="' + esc(x.email || "") + '">') + fld("Phone", '<input type="text" data-wa-f="phone" value="' + esc(x.phone || "") + '">') +
        fld("What they donate", '<input type="text" data-wa-f="donation" value="' + esc(x.donation || "") + '">') + fld("Worth (£)", '<input type="text" data-wa-f="est_value" inputmode="decimal" value="' + esc(x.est_value == null ? "" : x.est_value) + '">') +
        fld("Contract / confirmation", '<input type="text" data-wa-f="confirmation" placeholder="Where the email or contract is kept" value="' + esc(x.confirmation || "") + '">') +
        fld("Confirmed on", '<input type="date" data-wa-f="confirmed_on" value="' + esc(x.confirmed_on ? String(x.confirmed_on).slice(0, 10) : "") + '">') +
        '</div><div class="wa-f" style="margin-top:10px"><label>Notes</label><input type="text" data-wa-f="notes" value="' + esc(x.notes || "") + '"></div>' + agreeBlock(x) + '</div>';
    });
    return h;
  }

  /* the e-signed agreement on each supplier card */
  function agreeBlock(x) {
    var list = (WA.d.agreements || []).filter(function (a) { return a.supplier_id === x.id; });
    var signed = list.filter(function (a) { return a.status === "signed" && !a.is_test; })[0];
    var h = '<div style="border-top:1px solid var(--mist);margin-top:12px;padding-top:10px"><div class="label" style="margin-bottom:6px">Agreement</div>';
    var line = function (a) {
      var what, btns = "";
      var b = function (act, label, extra) { return ' <button class="btn btn--sm' + (extra || "") + '" data-wa="' + act + '" data-id="' + esc(a.id) + '">' + label + '</button>'; };
      if (a.status === "signed") { what = "<b>Signed</b> " + esc(ukDT(a.signed_at)); btns = b("ag-file", "Signed PDF"); }
      else if (a.status === "signing") what = "Being signed now";
      else {
        what = (a.expired ? "<b>Link expired</b>" : a.first_viewed_at ? "<b>Opened</b> " + esc(ukDT(a.first_viewed_at)) + ", not signed yet" : "<b>Waiting to be signed</b>") +
          (a.emailed_at ? ", emailed to " + esc(a.is_test ? "you (test)" : a.sent_to) + " " + esc(ukDT(a.emailed_at)) : ", link not emailed");
        if (a.link) btns = ' <button class="btn btn--sm" data-wa="copy" data-v="' + esc(a.link) + '">Copy link</button> <a class="btn btn--sm" href="' + esc(a.link) + '" target="_blank" rel="noopener">Open</a>';
        if (a.sent_to || a.is_test) btns += b("ag-resend", a.emailed_at ? "Email again" : "Email it");
        btns += b("ag-withdraw", "Withdraw", " btn--danger");
      }
      if (a.is_test) btns += b("ag-testdel", "Delete test", " btn--danger");
      return '<div class="wa-row wa-small" style="margin-bottom:6px">' + (a.is_test ? '<span class="pill pill--late">TEST</span> ' : "") + '<span>' + what + '</span>' + btns + '</div>';
    };
    var live = list.filter(function (a) { return a.status !== "withdrawn"; });
    h += live.length ? live.map(line).join("") : '<p class="muted wa-small" style="margin:0 0 6px">Nothing sent yet.</p>';
    if (WA.ag !== x.id) return h + '<button class="btn btn--sm" data-wa="ag-new" data-id="' + esc(x.id) + '">' + (signed ? "Send a new agreement" : "Send agreement") + '</button></div>';
    var saved = {}; try { saved = JSON.parse(localStorage.getItem("waw_signer") || "{}"); } catch (e) {}
    h += '<div style="background:var(--sage-10);padding:12px;margin-top:4px"><p class="muted wa-small" style="margin:0 0 8px">They check their details and gift on their phone, then sign. It is filled in from this card' + (x.donation && x.est_value != null ? "" : " (they will have to fill in what is missing)") + '.</p><div class="wa-grid">' +
      fld("Email it to", '<input type="email" id="agEmail" value="' + esc(x.email || "") + '">') +
      fld("Signing for Black Horse (name)", '<input type="text" id="agName" value="' + esc(saved.name || "") + '">') +
      fld("Their role", '<input type="text" id="agRole" value="' + esc(saved.role || "") + '" placeholder="e.g. General Manager">') +
      fld("Prize wedding held by", '<input type="date" id="agDeadline" value="' + esc(saved.deadline || "2028-12-31") + '">') +
      '</div><div class="wa-f" style="margin-top:8px"><label>Message in the email (optional)</label><input type="text" id="agMsg" maxlength="600"></div>' +
      '<div class="wa-row" style="margin-top:10px"><button class="btn btn--primary btn--sm" data-wa="ag-send" data-v="email" data-id="' + esc(x.id) + '">Email it to them</button>' +
      '<button class="btn btn--sm" data-wa="ag-send" data-v="link" data-id="' + esc(x.id) + '">Make a link only</button>' +
      '<button class="btn btn--sm" data-wa="ag-send" data-v="test" data-id="' + esc(x.id) + '">Send a test to gm@</button>' +
      '<button class="btn btn--sm" data-wa="ag-new" data-id="">Cancel</button></div></div>';
    return h + '</div>';
  }
  async function agreeSend(supplierId, how) {
    var s = WA.d.suppliers.filter(function (x) { return x.id === supplierId; })[0];
    var p = { supplier_id: supplierId, email: val("agEmail").trim(), venue_name: val("agName").trim(), venue_role: val("agRole").trim(), deadline: val("agDeadline"), message: val("agMsg"), test: how === "test", email_it: how !== "link" };
    try { localStorage.setItem("waw_signer", JSON.stringify({ name: p.venue_name, role: p.venue_role, deadline: p.deadline })); } catch (e) {}
    if (how === "email" && !confirm("Email the agreement to " + (p.email || "(no address)") + (s && s.name ? " for " + s.name : "") + "?")) return;
    var signed = (WA.d.agreements || []).some(function (a) { return a.supplier_id === supplierId && a.status === "signed" && !a.is_test; });
    if (how !== "test" && signed) { if (!confirm("They have already signed one. Send another?")) return; p.replace_signed = true; }
    var r = await wcall("admin.agree_send", p);
    WA.ag = "";
    await reload(how === "link" ? "Link made: use Copy link" : r.emailed ? (how === "test" ? "Test sent to gm@" : "Agreement sent") : "Made, but the email did not send: " + r.mail_error);
  }

  /* ---------------------------------------------------------------- Bookings */
  function viewBookings() {
    var d = WA.d, s = d.settings, all = d.bookings, q = WA.bq.trim().toLowerCase();
    var paid = all.filter(function (b) { return b.status === "paid" && !b.is_test; });
    var rows = all.filter(function (b) { return !q || [b.p1_name, b.p2_name, b.p1_email, b.p2_email, b.p1_phone, b.p2_phone].join(" ").toLowerCase().indexOf(q) !== -1; });
    var taken = paid.reduce(function (t, b) { return t + Number(b.amount); }, 0);
    var h = '<div class="card"><div class="label">Bookings</div><h2 style="margin:6px 0 8px">Every couple</h2>' +
      '<div class="wa-kpis"><div><b>' + paid.length + '</b><span>Paid</span></div><div><b>' + Math.max(0, s.capacity - paid.length) + '</b><span>Places left</span></div><div><b>' + gbp(taken) + '</b><span>Taken</span></div>' +
      '<div><b>' + paid.filter(function (b) { return b.attended; }).length + '</b><span>Attended</span></div><div><b>' + paid.filter(function (b) { return Number(b.deposit_taken) > 0; }).length + '</b><span>Deposits taken</span></div>' +
      '<div><b>' + gbp(paid.reduce(function (t, b) { return t + (Number(b.deposit_taken) || 0); }, 0)) + '</b><span>Deposit money</span></div></div>' +
      '<div class="wa-row"><input type="text" id="waBq" placeholder="Search names, email, phone" value="' + esc(WA.bq) + '" style="max-width:280px"> <button class="btn btn--sm" data-wa="bk-new">Add a booking by hand</button> <button class="btn btn--sm" data-wa="bk-csv">Export CSV</button></div>';
    if (WA.adding) h += '<div class="card" style="background:var(--sage-10);margin-top:12px"><p class="muted wa-small" style="margin:0 0 8px">For a couple who paid by card reader, cash or bank transfer. It is recorded as paid and added to Enquiries.</p><div class="wa-grid">' +
      fld("Partner 1 name", '<input type="text" id="nbP1">') + fld("Partner 1 email", '<input type="text" id="nbE1">') + fld("Partner 1 phone", '<input type="text" id="nbT1">') +
      fld("Partner 2 name", '<input type="text" id="nbP2">') + fld("Partner 2 email", '<input type="text" id="nbE2">') + fld("Partner 2 phone", '<input type="text" id="nbT2">') +
      fld("Amount taken (£)", '<input type="text" id="nbAmt" inputmode="decimal" value="' + esc(s.entry_fee == null ? "" : s.entry_fee) + '">') + fld("How paid / reference", '<input type="text" id="nbRef" placeholder="Card reader, cash, bank">') +
      fld("Wedding date, if known", '<input type="date" id="nbWd">') + '</div><label style="display:flex;gap:8px;align-items:center;margin:10px 0 0"><input type="checkbox" id="nbMail" style="width:auto"> Send them the confirmation email</label>' +
      '<div class="wa-row" style="margin-top:10px"><button class="btn btn--primary btn--sm" data-wa="bk-add">Record booking</button><button class="btn btn--sm" data-wa="bk-new">Cancel</button></div></div>';
    h += '</div>';
    if (!rows.length) return h + '<div class="empty">No bookings yet.</div>';
    h += '<div class="card card--flush" style="overflow-x:auto"><table class="wa-bk"><thead><tr><th>Couple</th><th>Contact</th><th>Wedding date</th><th>Entry fee</th><th>Attended</th><th>Position</th><th>Deposit on the night</th><th>Notes</th><th></th></tr></thead><tbody>';
    rows.forEach(function (b) {
      var pill = { paid: '<span class="pill pill--ok">Paid</span>', pending: '<span class="pill pill--due">Waiting for payment</span>', failed: '<span class="pill pill--late">Failed</span>', expired: '<span class="pill pill--late">Expired</span>', cancelled: '<span class="pill pill--late">Cancelled</span>' }[b.status] || esc(b.status);
      var credit = Number(b.deposit_taken) > 0 ? '<div class="wa-small muted">Credit ' + gbp(b.amount) + ', balance of deposit ' + gbp(Math.max(0, Number(b.deposit_taken))) + ' paid</div>' : '';
      h += '<tr data-id="' + esc(b.id) + '"><td><b>' + esc(b.p1_name) + '</b><br><b>' + esc(b.p2_name) + '</b>' + (b.is_test ? '<br><span class="pill pill--late">TEST</span>' : '') + '<div class="wa-small muted">' + esc(ukDT(b.created_at)) + '</div></td>' +
        '<td class="wa-small">' + esc(b.p1_email) + (b.p1_phone ? '<br>' + esc(b.p1_phone) : '') + (b.p2_email ? '<br>' + esc(b.p2_email) : '') + (b.p2_phone ? '<br>' + esc(b.p2_phone) : '') + '</td>' +
        '<td>' + (b.wedding_date ? esc(ukDate(b.wedding_date)) : '<span class="muted">' + esc(b.wedding_date_text || "not known") + '</span>') + '</td>' +
        '<td>' + gbp(b.amount) + '<br>' + pill + (b.pay_method === "staff" ? '<div class="wa-small muted">By hand' + (b.pay_ref ? ': ' + esc(b.pay_ref) : '') + '</div>' : '') + (b.paid_at ? '<div class="wa-small muted">' + esc(ukDT(b.paid_at)) + '</div>' : '') + '</td>' +
        '<td><input type="checkbox" style="width:auto" data-wa-f="attended"' + (b.attended ? " checked" : "") + (b.status !== "paid" ? " disabled" : "") + '></td>' +
        '<td><input type="number" min="1" max="999" data-wa-f="position" value="' + esc(b.position == null ? "" : b.position) + '"' + (b.status !== "paid" ? " disabled" : "") + '></td>' +
        '<td>' + (b.status === "paid" ? '<input type="text" inputmode="decimal" data-wa-f="deposit" placeholder="£" value="' + esc(b.deposit_taken == null ? "" : b.deposit_taken) + '">' + credit : '') + '</td>' +
        '<td class="n"><input type="text" data-wa-f="notes" value="' + esc(b.notes || "") + '"></td>' +
        '<td style="white-space:nowrap">' + (b.status === "paid" ? '<button class="btn btn--sm" data-wa="bk-resend" data-id="' + esc(b.id) + '">Resend email</button> ' : '') +
        (b.status === "paid" && !b.is_test ? '<button class="btn btn--sm btn--danger" data-wa="bk-cancel" data-id="' + esc(b.id) + '">Cancel</button>' : '') +
        (b.status !== "paid" || b.is_test ? '<button class="btn btn--sm btn--danger" data-wa="bk-del" data-id="' + esc(b.id) + '">Delete</button>' : '') + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }
  function csv() {
    var rows = [["Partner 1", "Email 1", "Phone 1", "Partner 2", "Email 2", "Phone 2", "Wedding date", "Entry fee", "Status", "Paid at", "Attended", "Position", "Deposit taken", "Notes"]];
    WA.d.bookings.filter(function (b) { return !b.is_test; }).forEach(function (b) { rows.push([b.p1_name, b.p1_email, b.p1_phone, b.p2_name, b.p2_email, b.p2_phone, b.wedding_date || b.wedding_date_text || "", b.amount, b.status, b.paid_at || "", b.attended ? "yes" : "", b.position || "", b.deposit_taken || "", b.notes || ""]); });
    var t = rows.map(function (r) { return r.map(function (c) { c = String(c == null ? "" : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\r\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], { type: "text/csv" })); a.download = "win-a-wedding-bookings.csv"; a.click();
  }

  /* ---------------------------------------------------------------- actions */
  var val = function (id) { var e = el(id); return e ? e.value : ""; };
  async function run(fn) { try { clearErr(); await fn(); } catch (e) { fail(e); } }
  async function onClick(ev) {
    var b = ev.target.closest("[data-wa]"); if (!b || !mine()) return;
    var a = b.getAttribute("data-wa"), id = b.getAttribute("data-id"), v = b.getAttribute("data-v");
    if (a === "filter") { WA.filter = v; paint(); }
    else if (a === "copy") { try { await navigator.clipboard.writeText(v); toast("Copied"); } catch (e) { toast(v); } }
    else if (a === "save-settings") run(async function () {
      await wcall("admin.settings_set", { event_date: val("waDate"), doors_time: val("waDoors"), quiz_time: val("waQuiz"), entry_fee: val("waFee"), capacity: val("waCap"), deposit_amount: val("waDep"), status: val("waStatus"), quiz_url: val("waUrl"), notify_to: val("waNotify") });
      await reload("Saved");
    });
    else if (a === "save-text") run(async function () { await wcall("admin.settings_set", { prize_notes: val("waPrizes"), running_order: val("waOrder") }); await reload("Saved"); });
    else if (a === "sale-toggle") run(async function () {
      var on = !WA.d.settings.sale_open;
      if (on && !confirm("Switch ticket sales on? Anyone with the booking page address will be able to buy a place and pay.")) return;
      await wcall("admin.settings_set", { sale_open: on, event_date: val("waDate"), entry_fee: val("waFee") });
      await reload(on ? "Ticket sales are on" : "Ticket sales are off");
    });
    else if (a === "task-new") { WA.addTask = !WA.addTask; paint(); }
    else if (a === "task-add") run(async function () { await wcall("admin.task_save", { title: val("ntTitle"), category: val("ntCat"), owner: val("ntOwner"), due_date: val("ntDue") }); WA.addTask = false; await reload("Task added"); });
    else if (a === "task-del") { if (confirm("Delete this task?")) run(async function () { await wcall("admin.task_delete", { id: id }); await reload(); }); }
    else if (a === "sup-new") { WA.addSup = !WA.addSup; paint(); }
    else if (a === "ag-new") { WA.ag = id || ""; paint(); }
    else if (a === "ag-send") { b.disabled = true; run(async function () { try { await agreeSend(id, v); } finally { b.disabled = false; } }); }
    else if (a === "ag-resend") run(async function () { var r = await wcall("admin.agree_resend", { id: id }); await reload(r.ok ? "Sent" : "Not sent: " + r.error); });
    else if (a === "ag-withdraw") { if (confirm("Withdraw this agreement? The link stops working.")) run(async function () { await wcall("admin.agree_withdraw", { id: id }); await reload("Withdrawn"); }); }
    else if (a === "ag-testdel") { if (confirm("Delete this test agreement?")) run(async function () { await wcall("admin.agree_test_clean", { ids: [id] }); await reload("Test deleted"); }); }
    else if (a === "ag-file") { var w = window.open("", "_blank"); run(async function () { try { var r = await wcall("admin.agree_file", { id: id }); if (w) w.location = r.url; else location.href = r.url; } catch (e) { if (w) w.close(); throw e; } }); }
    else if (a === "sup-add") run(async function () { await wcall("admin.supplier_save", { category: val("nsCat") || "Other", name: val("nsName") }); WA.addSup = false; await reload("Supplier added"); });
    else if (a === "sup-del") { if (confirm("Delete this supplier?")) run(async function () { await wcall("admin.supplier_delete", { id: id }); await reload(); }); }
    else if (a === "bk-new") { WA.adding = !WA.adding; paint(); }
    else if (a === "bk-csv") csv();
    else if (a === "bk-add") run(async function () {
      var r = await wcall("admin.booking_add", { p1_name: val("nbP1"), p1_email: val("nbE1"), p1_phone: val("nbT1"), p2_name: val("nbP2"), p2_email: val("nbE2"), p2_phone: val("nbT2"), amount: val("nbAmt"), pay_ref: val("nbRef"), wedding_date: val("nbWd"), send_email: !!(el("nbMail") && el("nbMail").checked) });
      WA.adding = false; await reload(r.mail && r.mail.couple && !r.mail.couple.ok ? "Recorded, but the email did not send" : "Booking recorded");
    });
    else if (a === "bk-resend") run(async function () { var r = await wcall("admin.booking_resend", { id: id }); toast(r.ok ? "Confirmation sent" : "Not sent: " + r.error); });
    else if (a === "bk-cancel") { if (confirm("Cancel this booking? Any refund has to be done in SumUp by hand.")) run(async function () { await wcall("admin.booking_cancel", { id: id }); await reload("Cancelled"); }); }
    else if (a === "bk-del") { if (confirm("Delete this row?")) run(async function () { await wcall("admin.booking_delete", { id: id }); await reload(); }); }
  }
  function onChange(ev) {
    var f = ev.target.closest("[data-wa-f]"); if (!f || !mine()) return;
    var k = f.getAttribute("data-wa-f"), row = f.closest("[data-id]"), id = row && row.getAttribute("data-id"), v = f.type === "checkbox" ? f.checked : f.value;
    var view = S.view;
    run(async function () {
      if (view === "wa_plan") { await wcall("admin.task_save", { id: id, [k]: v }); await reload(); }
      else if (view === "wa_suppliers") { await wcall("admin.supplier_save", { id: id, [k]: v }); if (k === "status") await reload(); else toast("Saved"); }
      else if (view === "wa_bookings") {
        if (k === "deposit") { await wcall("admin.booking_deposit", { id: id, amount: v }); await reload("Saved"); }
        else { await wcall("admin.booking_update", { id: id, [k]: v }); toast("Saved"); }
      }
    });
  }
  function onInput(ev) {
    if (ev.target && ev.target.id === "waBq") { WA.bq = ev.target.value; var pos = ev.target.selectionStart; paint(); var n = el("waBq"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } }
  }
  document.addEventListener("click", onClick);
  document.addEventListener("change", onChange);
  document.addEventListener("input", onInput);
})();
