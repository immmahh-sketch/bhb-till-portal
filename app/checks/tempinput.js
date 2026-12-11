/* Temperature fields that can go below zero on a phone.
   A phone's number keypad (iPhone especially) has no minus key, so -18 for a freezer came out as 18. Any <input data-temp> becomes a plain
   text field with the decimal keypad plus a +/- button beside it that puts the minus sign on (or takes it off). A typed minus (a keyboard
   that has one) works too; anything that is not a digit, one point or a leading minus is dropped. A lone "-" counts as empty everywhere
   because parseFloat("-") is not a number. ES5 only: some of the tablets are old. */
(function(){
  "use strict";
  function clean(v){
    v = String(v == null ? "" : v).replace(/[−‒–—]/g, "-").replace(/,/g, ".");
    var neg = v.indexOf("-") >= 0;
    v = v.replace(/[^0-9.]/g, "");
    var p = v.indexOf(".");
    if(p >= 0) v = v.slice(0, p + 1) + v.slice(p + 1).replace(/\./g, "");
    return (neg ? "-" : "") + v;
  }
  function fire(el){
    var e;
    try{ e = new Event("input", { bubbles:true }); }catch(x){ e = document.createEvent("Event"); e.initEvent("input", true, true); }
    el.dispatchEvent(e);
  }
  function upgrade(inp){
    if(inp.getAttribute("data-tdone")) return;
    inp.setAttribute("data-tdone", "1");
    try{ inp.type = "text"; }catch(e){}
    inp.setAttribute("inputmode", "decimal");
    inp.setAttribute("autocomplete", "off");
    inp.removeAttribute("step");
    inp.addEventListener("input", function(){
      var c = clean(inp.value);
      if(c !== inp.value) inp.value = c;
    });
    var b = document.createElement("button");
    b.type = "button"; b.className = "tsign"; b.textContent = "+/−";
    b.setAttribute("aria-label", "Make the temperature minus (below zero), or plus");
    b.title = "Below zero? Tap to put the minus on";
    b.style.cssText = "min-width:48px;height:44px;margin:0 0 0 6px;padding:0 8px;border:1px solid rgba(26,26,26,.3);border-radius:8px;background:#fff;color:#1a1a1a;font-weight:700;font-size:16px;cursor:pointer;vertical-align:middle;flex:none";
    b.addEventListener("click", function(){
      var v = inp.value;
      inp.value = v.charAt(0) === "-" ? v.slice(1) : "-" + v;
      fire(inp);
      try{ inp.focus(); var n = inp.value.length; inp.setSelectionRange(n, n); }catch(e){}
    });
    if(inp.nextSibling) inp.parentNode.insertBefore(b, inp.nextSibling); else inp.parentNode.appendChild(b);
  }
  function scan(root){
    var list = (root || document).querySelectorAll ? (root || document).querySelectorAll("input[data-temp]:not([data-tdone])") : [];
    for(var i = 0; i < list.length; i++) upgrade(list[i]);
  }
  function start(){
    scan(document);
    if(window.MutationObserver){
      var t = 0;
      new MutationObserver(function(){ if(t) return; t = setTimeout(function(){ t = 0; scan(document); }, 30); }).observe(document.body, { childList:true, subtree:true });
    }
  }
  window.TempInput = { clean:clean, scan:scan };
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
