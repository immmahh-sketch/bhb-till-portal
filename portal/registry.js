/* How each tile is opened inside the portal. The current portal (app.html) and the new portal (next.html) both load this file, so an app added or
   changed here behaves the same in both. AUTOLOGIN reads the signed-in person from a global called S, which both pages have. */
// Each app's own "already unlocked" storage key, so opening it here never
// shows a second password prompt. localStorage is shared across all
// same-origin frames immediately; sessionStorage is per-frame, so those
// apps get the value written into the iframe's own window after it loads,
// then reloaded once so their normal startup check picks it up.
// Wedding & Events Tracker merged into Wedding App (one login, one nav,
// its former four tabs now live inside wedding-admin) - no separate entry
// here any more. "who" moved across with it: the Tracker still wants a
// name to attribute chases/saves to, wherever its tabs now live.
const AUTOLOGIN = {
  "wedding-admin":      { store:"session", key:"bhb_wedding_admin", value:(p)=>p.app_password,
                           extra:{ key:"bhb_tracker_who", value:()=>S.user.name } },
  "forecast-dashboard": { store:"local",   key:"bhb_forecast_key",  value:(p)=>p.app_password },
  "till-reports":       { store:"session", key:"bhb_portal_ok",     value:()=>"1" },
  "restaurant-ordering":{ store:"session", key:"bhb_restaurant_ok", value:()=>"1" },
  // All four financial-reporting tiles are the same physical page (kiosk
  // views deep-link via their own ?view= baked into the portal_apps url),
  // so they share one door-password check.
  "financial-reporting":       { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-cashup":{ store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-safe":  { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-float": { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-petty": { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-floats-tills": { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  "financial-reporting-cashup-history": { store:"session", key:"bhb_financial_ok", value:()=>"1" },
  // Daily Checks: one app, two doors with different flags and stores -
  // "Log a check" (log/) reads localStorage, its admin (admin/) reads
  // sessionStorage. Each tile deep-links to its sub-page; the matching
  // flag is what that page's own gate looks for.
  // "Who's this?" is answered from the portal login - the log app keeps the
  // name in localStorage.checksName and skips its name screen when it's set.
  "checks-log":   { store:"local",   key:"checksUnlocked", value:()=>"1",
                    extra:{ key:"checksName", value:()=>S.user.name } },
  "checks-admin": { store:"session", key:"checksAdminOk",  value:()=>"1" },
  // Maintenance List: one door, and who you are comes from bhb_staff_email.
  "maintenance":  { store:"session", key:"bhb_maintenance_ok", value:()=>"1" },
  "hod-dashboard":{ store:"session", key:"bhb_hod_ok", value:()=>"1" },
  "this-week":    { store:"session", key:"bhb_thisweek_ok", value:()=>"1" },
  "this-week-managers": { store:"session", key:"bhb_thisweekmgr_ok", value:()=>"1" },
  "pl-review":    { store:"session", key:"bhb_plreview_ok", value:()=>"1" },
  "forecast":     { store:"session", key:"bhb_forecast_ok", value:()=>"1" },
  "notices":      { store:"session", key:"bhb_notices_ok", value:()=>"1" },
  "handover":     { store:"session", key:"bhb_handover_ok", value:()=>"1" },
  "fb-todo":      { store:"session", key:"bhb_fbtodo_ok", value:()=>"1" },
  "shift-plan-create": { store:"session", key:"bhb_shiftplanc_ok", value:()=>"1" },
  "shift-plan":   { store:"session", key:"bhb_shiftplan_ok", value:()=>"1" },
  "to-order":     { store:"session", key:"bhb_toorder_ok", value:()=>"1" },
  "file-transfer":{ store:"session", key:"bhb_filetransfer_ok", value:()=>"1" },
  "marketing-actions": { store:"session", key:"bhb_marketing_ok", value:()=>"1" },
  "hod-actions":  { store:"session", key:"bhb_hodactions_ok", value:()=>"1" },
  "rota":         { store:"session", key:"bhb_rota_ok", value:()=>"1" },
  "fire-report":  { store:"session", key:"bhb_fire_ok", value:()=>"1" },
  "labour":       { store:"session", key:"bhb_labour_ok", value:()=>"1" },
  "venue-faq":    { store:"session", key:"bhb_venuefaq_ok", value:()=>"1" },
  "wedding-quote":        { store:"session", key:"bhb_weddingquote_ok", value:()=>"1" },
  "wedding-quote-config": { store:"session", key:"bhb_weddingquotecfg_ok", value:()=>"1" },
  "team-training":{ store:"session", key:"bhb_teamtraining_ok", value:()=>"1" },
  "onboarding":   { store:"session", key:"bhb_onboarding_ok", value:()=>"1" },
  "hk-board":     { store:"session", key:"bhb_hkboard_ok", value:()=>"1" },
  "hk-config":    { store:"session", key:"bhb_hkconfig_ok", value:()=>"1" },
  "rate-shopper": { store:"session", key:"bhb_rateshopper_ok", value:()=>"1" },
  "postcode-offer": { store:"session", key:"bhb_postcodeoffer_ok", value:()=>"1" },
  "tripadvisor":    { store:"session", key:"bhb_tripadvisor_ok", value:()=>"1" },
  "stock-control":  { store:"session", key:"bhb_stockcontrol_ok", value:()=>"1" },
};

// Each app's own tab-nav button, by tab_key, so a tab the person is not
// allowed can be hidden. Matches the markup each app already has. The
// Tracker's four tabs (todo/enq/cal/tot) live under wedding-admin now,
// using the same data-view attribute as its own tabs - no separate entry
// needed for them.
const TAB_SELECTORS = {
  "wedding-admin":      k => `button[data-view="${k}"]`,
  "forecast-dashboard": k => `.tabbtn[data-page="${k}"]`,
  "till-reports":       k => `button[data-tab="${k}"]`,
  "restaurant-ordering":k => `button[data-tab="${k}"]`,
  "checks-admin":       k => `button[data-tab="${k}"]`,
  "maintenance":        k => `button[data-view="${k}"]`,
  "hod-dashboard":      k => `button[data-view="${k}"]`,
  "notices":            k => `button[data-view="${k}"]`,
  "handover":           k => `button[data-view="${k}"]`,
  "guest-feedback":     k => `button[data-view="${k}"]`,
  "team-survey":        k => `button[data-view="${k}"]`,
  "botanicals":         k => `button[data-view="${k}"]`,
  "fb-todo":            k => `button[data-view="${k}"]`,
  "shift-plan-create":  k => `button[data-view="${k}"]`,
  "to-order":           k => `button[data-view="${k}"]`,
  "file-transfer":      k => `button[data-view="${k}"]`,
  "marketing-actions":  k => `button[data-view="${k}"]`,
  "hod-actions":        k => `button[data-view="${k}"]`,
  "rota":               k => `button[data-view="${k}"]`,
  "fire-report":        k => `button[data-view="${k}"]`,
  "labour":             k => `button[data-view="${k}"]`,
  "pl-review":          k => `button[data-view="${k}"]`,
  "forecast":           k => `button[data-view="${k}"]`,
  "venue-faq":          k => `button[data-view="${k}"]`,
  "wedding-quote-config": k => `button[data-tab="${k}"]`,
  "team-training":      k => `button[data-view="${k}"]`,
  "onboarding":         k => `button[data-view="${k}"]`,
  "hk-board":           k => `button[data-view="${k}"]`,
  "hk-config":          k => `button[data-view="${k}"]`,
  "rate-shopper":       k => `button[data-view="${k}"]`,
  "postcode-offer":     k => `button[data-view="${k}"]`,
  "tripadvisor":        k => `button[data-tab="${k}"]`,
  "stock-control":      k => `button[data-tab="${k}"]`,
  "prosecco-label":     k => `button[data-tab="${k}"]`,
  "black-friday":       k => `button[data-tab="${k}"]`,
  "christmas":          k => `button[data-view="${k}"]`,
  "menus":              k => `button[data-tab="${k}"]`,
  "lost-property":      k => `button[data-view="${k}"]`,
};

// Soft enforcement, not a security boundary - the real data access is still
// whatever that app's own backend allows. This hides what a read-only or
// tab-restricted person would otherwise see and click, so the UI matches
// what Settings says they can do.
function applyRestrictions(iframeDoc, portal){
  try {
    if (Array.isArray(portal.allowed_tabs)) {
      const sel = TAB_SELECTORS[portal.key];
      if (sel) {
        iframeDoc.querySelectorAll('[data-view],[data-page],[data-tab]').forEach(btn=>{
          const k = btn.dataset.view || btn.dataset.page || btn.dataset.tab;
          if (k && !portal.allowed_tabs.includes(k)) btn.style.display = "none";
        });
      }
    }
    if (portal.can_edit === false) {
      const style = iframeDoc.createElement("style");
      style.textContent = `
        input,textarea,select{pointer-events:none!important;background:#F0EDE4!important;opacity:.7}
        input[type=checkbox],input[type=radio]{opacity:.4}
      `;
      iframeDoc.head.appendChild(style);
      const writeWords = /^(save|add|delete|remove|record|send|import|sync|create|new|edit|bulk|reset|post|upload)\b/i;
      iframeDoc.querySelectorAll("button").forEach(btn=>{
        const t = (btn.textContent || "").trim();
        if (writeWords.test(t)) { btn.disabled = true; btn.style.opacity = ".4"; btn.style.cursor = "not-allowed"; }
      });
      const banner = iframeDoc.createElement("div");
      banner.textContent = "View only";
      banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:999;background:#8C4A3F;color:#fff;text-align:center;font-size:11px;letter-spacing:.1em;text-transform:uppercase;padding:4px;font-family:sans-serif";
      iframeDoc.body.prepend(banner);
    }
  } catch(e){}
}
