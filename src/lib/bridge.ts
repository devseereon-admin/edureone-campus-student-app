/**
 * Bridge between the native shell and the hosted web portal.
 *
 * The portal is the same site students use in a browser, so every change the
 * web team ships (new screens, the mobile-number + OTP login, the student
 * switcher...) reaches the app without a store update. This script, injected
 * before the portal's own code runs, only adds what a phone needs:
 *
 *   - tells the shell which route is showing (to highlight the native tab bar)
 *   - tells the shell when someone signs in / out (push registration, Face ID lock)
 *   - turns blob / data / <a download> downloads into native files (open / share)
 *   - sends links to other sites to the system browser
 *   - lets the shell navigate the portal without reloading it
 *   - hides the portal's own mobile bottom bar (the native tab bar replaces it)
 *   - closes the side menu after a page is picked, plus small phone styling
 *   - school name and logo in the top bar, side menu opens with a swipe
 *   - asks before the academic year is changed
 *   - list items (notices, materials, events...) open when tapped
 *   - tells the shell when a menu or sheet covers the page, and light / dark
 *
 * It never changes what the portal does in a normal browser.
 */

export type BridgeMessage =
  | { type: 'route'; path: string; title?: string }
  | { type: 'session'; token: string | null; institute?: string | null; name?: string | null; role?: string | null }
  | { type: 'download'; name: string; mime: string; base64: string }
  | { type: 'downloadUrl'; url: string; name: string; token?: string | null }
  | { type: 'external'; url: string }
  | { type: 'overlay'; open: boolean }
  | { type: 'theme'; dark: boolean; bg?: string | null }
  | { type: 'error'; message: string };

export function parseBridgeMessage(raw: string): BridgeMessage | null {
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg.type === 'string' ? (msg as BridgeMessage) : null;
  } catch {
    return null;
  }
}

/** JS to run in the page to move the portal to `path` without a reload. */
export function navigateScript(path: string): string {
  return `window.__edureoneNavigate && window.__edureoneNavigate(${JSON.stringify(path)}); true;`;
}

/** Switches the portal between light and dark (its own top-bar toggle). */
export const TOGGLE_THEME_SCRIPT = `(function(){var b=document.querySelector('[aria-label="Toggle theme"]');if(b)b.click();})(); true;`;

/** Clears the portal's client session (same keys as the portal's own logout). */
export const SIGN_OUT_SCRIPT = `(function(){
  var L=["user","edureone.auth.user","access_token","refresh_token","session_uuid","active_institute_uuid","auth-storage","institute-storage","edureone.parent.opened-child"];
  var S=["edureone.superadmin.global.session","edureone.student-selection"];
  L.forEach(function(k){try{localStorage.removeItem(k)}catch(e){}});
  S.forEach(function(k){try{sessionStorage.removeItem(k)}catch(e){}});
  location.replace("/login/student");
})(); true;`;

/**
 * Only runs on the portal itself: payment gateway pages and other sites the
 * portal redirects to are left untouched.
 */
export type ShellBrand = { name?: string; short?: string; branch?: string; logo?: string };

export const injectedBeforeLoad = (portalOrigin: string, brand: ShellBrand = {}) => `(function () {
  if (window.__edureoneShell) return;
  if (${JSON.stringify(portalOrigin)} && location.origin !== ${JSON.stringify(portalOrigin)}) return;
  window.__edureoneShell = { version: 1 };
  var post = function (msg) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
  };

  /* ---- look: the native tab bar replaces the portal's mobile bottom bar ---- */
  // The app already keeps the portal below the status bar, so the portal's own
  // safe-area padding would add a second, empty strip at the top. Pages also
  // leave room at the bottom for the floating tab bar (--edureone-tabbar).
  var css = ".app-bottom-nav{display:none!important}" +
    "html.in-edureone-app .app-topbar{padding-top:0!important;height:3.5rem!important}" +
    "html.in-edureone-app .app-mobile-sidebar{padding-top:0!important;padding-bottom:0!important}" +
    "html.in-edureone-app main{padding-bottom:calc(var(--edureone-tabbar,0px) + 12px)!important}" +
    "html.in-edureone-app body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}" +
    // Student & parent app: the staff "User login" link stays on the website only.
    "html.in-edureone-app a[href='/login']{display:none!important}" +
    // Academic year picker: a clean pill without the dropdown arrow.
    "html.in-edureone-app .app-topbar button[role=combobox]>svg:last-child{display:none!important}" +
    // Stat cards: text takes the free space, the icon stays a fixed square at
    // the top right, and long amounts wrap instead of pushing the icon down.
    "html.in-edureone-app .rounded-xl .flex.justify-between>div:first-child:not(:only-child){min-width:0;flex:1 1 auto}" +
    "html.in-edureone-app .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child){flex-wrap:nowrap!important}" +
    "html.in-edureone-app .rounded-xl>.p-5:has(>.flex.justify-between>div.rounded-lg.justify-center:last-child){padding:1rem!important}" +
    "html.in-edureone-app .rounded-xl .flex.justify-between>div.rounded-lg.justify-center:last-child{flex:0 0 auto;align-self:flex-start;margin-left:.625rem}" +
    "html.in-edureone-app .rounded-xl .flex.justify-between>div:first-child .text-2xl{font-size:1.375rem;line-height:1.2;overflow-wrap:anywhere}" +
    // Soft translucent ("glass") surfaces over a gentle tinted background.
    "html.in-edureone-app body{background:radial-gradient(120% 60% at 0% 0%,oklch(0.95 0.035 250) 0%,transparent 60%)," +
      "radial-gradient(90% 50% at 100% 30%,oklch(0.96 0.03 200) 0%,transparent 60%),var(--background);background-attachment:fixed}" +
    "html.in-edureone-app .min-h-screen.bg-background,html.in-edureone-app .min-h-svh.bg-background{background:transparent!important}" +
    "html.in-edureone-app .app-topbar{background:color-mix(in oklch,var(--background) 62%,transparent)!important;" +
      "-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);border-bottom-color:rgba(28,37,64,.06)!important}" +
    "html.in-edureone-app main .rounded-xl.border{background:color-mix(in oklch,var(--card) 72%,transparent)!important;" +
      "-webkit-backdrop-filter:blur(16px) saturate(170%);backdrop-filter:blur(16px) saturate(170%);" +
      "border-color:rgba(255,255,255,.7)!important;border-radius:1.1rem!important;box-shadow:0 1px 2px rgba(28,37,64,.04),0 8px 24px -12px rgba(28,37,64,.14)!important}" +
    "html.in-edureone-app main .rounded-xl.border .rounded-xl.border{background:color-mix(in oklch,var(--card) 55%,transparent)!important;box-shadow:none!important;-webkit-backdrop-filter:none;backdrop-filter:none}" +
    "html.in-edureone-app .dark main .rounded-xl.border,html.dark.in-edureone-app main .rounded-xl.border{border-color:rgba(255,255,255,.08)!important}" +
    // Dark mode: dark tints instead of the light wash, solid enough cards for
    // white text to stay readable.
    "html.dark.in-edureone-app body{background:radial-gradient(120% 60% at 0% 0%,oklch(0.32 0.06 262/.55) 0%,transparent 60%)," +
      "radial-gradient(90% 50% at 100% 30%,oklch(0.30 0.05 215/.4) 0%,transparent 60%),var(--background);background-attachment:fixed}" +
    "html.dark.in-edureone-app .app-topbar{border-bottom-color:rgba(255,255,255,.07)!important}" +
    "html.dark.in-edureone-app main .rounded-xl.border{background:color-mix(in oklch,var(--card) 90%,transparent)!important;box-shadow:0 1px 2px rgba(0,0,0,.3)!important}" +
    "html.dark.in-edureone-app main .rounded-xl.border .rounded-xl.border{background:color-mix(in oklch,var(--muted) 45%,transparent)!important}" +
    // Top bar: school logo and name next to the menu button.
    "html.in-edureone-app .app-topbar{flex-wrap:nowrap!important}" +
    "html.in-edureone-app .app-topbar>div.flex-1:empty{display:none!important}" +
    "html.in-edureone-app .app-topbar>.ml-auto{flex:0 0 auto;margin-left:0!important}" +
    "#edureone-brand{display:flex;align-items:center;gap:.625rem;min-width:0;flex:1 1 auto;margin-left:.5rem;color:var(--foreground);cursor:pointer}" +
    "html.in-edureone-app .app-topbar{padding-left:.75rem!important;padding-right:.75rem!important;gap:.375rem!important}" +
    "#edureone-brand.eb-only .eb-logo{width:auto;height:42px;max-width:150px;border-radius:10px;padding:2px 4px;box-shadow:0 1px 3px rgba(28,37,64,.12),0 0 0 1px rgba(28,37,64,.06)}" +
    "#edureone-brand .eb-logo{width:30px;height:30px;border-radius:8px;background:#fff;flex:0 0 auto;object-fit:contain;padding:2px;box-shadow:0 0 0 1px rgba(28,37,64,.08)}" +
    "#edureone-brand .eb-ini{width:30px;height:30px;border-radius:8px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;background:var(--primary);color:var(--primary-foreground);font-size:11px;font-weight:700}" +
    "#edureone-brand .eb-text{min-width:0;display:flex;flex-direction:column;line-height:1.15}" +
    "#edureone-brand .eb-name{font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#edureone-brand .eb-sub{font-size:10.5px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "html.in-edureone-app .app-topbar button[role=combobox]{width:auto!important;padding:0 .625rem!important;font-size:12.5px}" +
    // Light / dark moves to the app's More screen, giving the school name room.
    "html.in-edureone-app .app-topbar [aria-label='Toggle theme']{display:none!important}" +
    // Tappable list items.
    ".edureone-tap{cursor:pointer;transition:background-color .15s}" +
    ".edureone-tap:active{background-color:color-mix(in oklch,var(--primary) 9%,transparent)!important}" +
    ".edureone-flash{animation:edureone-flash 1.6s ease-out}" +
    "@keyframes edureone-flash{0%,40%{background-color:color-mix(in oklch,var(--primary) 16%,transparent)}100%{background-color:transparent}}" +
    // Detail sheet and confirm popup (drawn by the app, styled like the portal).
    ".edureone-sheet,.edureone-confirm{position:fixed;inset:0;z-index:2147483000;pointer-events:auto;display:flex;background:rgba(10,14,28,.42);" +
      "-webkit-tap-highlight-color:transparent;font-family:inherit;color:var(--foreground)}" +
    ".edureone-sheet{align-items:flex-end;animation:edureone-fade .2s ease-out}" +
    ".edureone-sheet .es-panel{width:100%;max-height:82vh;overflow:auto;-webkit-overflow-scrolling:touch;background:var(--card);border-radius:22px 22px 0 0;" +
      "padding:8px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -10px 40px rgba(0,0,0,.18);animation:edureone-up .26s cubic-bezier(.2,.8,.2,1)}" +
    ".edureone-sheet .es-grab{width:40px;height:5px;border-radius:3px;background:var(--border);margin:2px auto 10px}" +
    ".edureone-sheet .es-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}" +
    ".edureone-sheet .es-kicker{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground)}" +
    ".edureone-sheet .es-x{width:32px;height:32px;border-radius:16px;border:0;background:var(--muted);color:var(--foreground);font-size:18px;line-height:32px;flex:0 0 auto}" +
    ".edureone-sheet .es-body{font-size:15px;line-height:1.5;overflow-wrap:anywhere}" +
    ".edureone-sheet .es-body *{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;-webkit-line-clamp:unset!important;max-width:none!important}" +
    ".edureone-sheet .es-body>div{border:0!important;padding:0!important;background:none!important;box-shadow:none!important;flex-wrap:wrap;align-items:flex-start!important}" +
    ".edureone-sheet .es-body .text-sm,.edureone-sheet .es-body .text-xs{font-size:15px!important;line-height:1.5!important}" +
    ".edureone-sheet .es-body [class*='text-[1']{font-size:13px!important}" +
    ".edureone-sheet .es-body .font-medium,.edureone-sheet .es-body .font-semibold{font-size:17px!important;font-weight:650}" +
    ".edureone-sheet dl{display:grid;grid-template-columns:auto 1fr;gap:10px 14px;margin:0}" +
    ".edureone-sheet dt{color:var(--muted-foreground);font-size:13px;padding-top:2px}.edureone-sheet dd{margin:0;font-size:15px}" +
    ".edureone-sheet .es-actions,.edureone-confirm .ec-actions{display:flex;flex-direction:column;gap:8px;margin-top:18px}" +
    ".edureone-sheet .es-actions button,.edureone-confirm button{height:46px;border-radius:12px;border:1px solid var(--border);background:var(--background);" +
      "color:var(--foreground);font-size:15px;font-weight:600;font-family:inherit}" +
    ".edureone-sheet .es-actions button.es-main,.edureone-confirm button.ec-ok{background:var(--primary);color:var(--primary-foreground);border-color:transparent}" +
    ".edureone-confirm{align-items:center;justify-content:center;padding:24px;animation:edureone-fade .15s ease-out}" +
    ".edureone-confirm .ec-card{width:100%;max-width:340px;background:var(--card);border-radius:20px;padding:22px 20px 16px;box-shadow:0 20px 50px rgba(0,0,0,.25);animation:edureone-pop .2s ease-out}" +
    ".edureone-confirm .ec-title{font-size:18px;font-weight:700;margin-bottom:6px}" +
    ".edureone-confirm .ec-body{font-size:14.5px;line-height:1.45;color:var(--muted-foreground)}" +
    ".edureone-confirm .ec-actions{flex-direction:row-reverse}.edureone-confirm .ec-actions button{flex:1}" +
    "@keyframes edureone-fade{from{opacity:0}to{opacity:1}}" +
    "@keyframes edureone-up{from{transform:translateY(100%)}to{transform:none}}" +
    "@keyframes edureone-pop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}";
  var addStyle = function () {
    if (!document.head || document.getElementById("edureone-shell-css")) return;
    var s = document.createElement("style");
    s.id = "edureone-shell-css";
    s.textContent = css;
    document.head.appendChild(s);
    document.documentElement.classList.add("in-edureone-app");
  };
  addStyle();
  document.addEventListener("DOMContentLoaded", addStyle);

  /* ---- side menu: close it once a page is picked ---- */
  // The portal's phone menu stays open after a link is tapped. Its own (hidden)
  // close button shuts it the same way the X would.
  var closeMenu = function () {
    var menu = document.querySelector(".app-mobile-sidebar[data-state=open]");
    if (!menu) return;
    var btn = menu.querySelector(":scope > button");
    if (btn) { btn.click(); return; }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  };
  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest(".app-mobile-sidebar a[href]");
    if (a && a.pathname === location.pathname) setTimeout(closeMenu, 0);
  });

  /* ---- helpers for the pieces below ---- */
  var brand = ${JSON.stringify(brand)};
  var q = function (sel, root) { return (root || document).querySelector(sel); };
  var menuOpen = function () { return !!q(".app-mobile-sidebar[data-state=open]"); };
  var openMenu = function () {
    var t = q(".app-topbar [data-sidebar=trigger]");
    if (t && !menuOpen()) t.click();
  };
  var textOf = function (n) { return ((n && n.textContent) || "").replace(/\\s+/g, " ").trim(); };

  /* ---- top bar: the school's logo and name ---- */
  var LOGO_KEY = "edureone.app.logo";
  var initials = function (s) {
    if (brand.short && brand.short.length <= 4) return brand.short.toUpperCase();
    return String(s || "").replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean)
      .map(function (w) { return w[0]; }).join("").slice(0, 3).toUpperCase();
  };
  var ensureBrand = function () {
    var bar = q(".app-topbar");
    if (!bar) return;
    var sideImg = q("[data-sidebar=header] img");
    if (sideImg && sideImg.src) { try { localStorage.setItem(LOGO_KEY, sideImg.src); } catch (e) {} }
    var logo = brand.logo || null;
    if (!logo) { try { logo = localStorage.getItem(LOGO_KEY); } catch (e) {} }
    var name = brand.name || (sideImg && sideImg.alt) || "";
    var el = document.getElementById("edureone-brand");
    if (el && el.parentNode === bar && el.getAttribute("data-logo") === String(logo || "")) return;
    if (!name) return;
    if (el) el.remove();
    el = document.createElement("div");
    el.id = "edureone-brand";
    el.setAttribute("data-logo", String(logo || ""));
    var mark;
    if (logo) {
      // Logo only: clean and roomy next to the menu button.
      el.classList.add("eb-only");
      el.setAttribute("aria-label", name);
      mark = document.createElement("img");
      mark.className = "eb-logo";
      mark.alt = "";
      mark.src = logo;
    } else {
      mark = document.createElement("span");
      mark.className = "eb-ini";
      mark.textContent = initials(name);
    }
    var txt = document.createElement("div");
    txt.className = "eb-text";
    var nm = document.createElement("span");
    nm.className = "eb-name";
    nm.textContent = name;
    txt.appendChild(nm);
    if (brand.branch) {
      var sub = document.createElement("span");
      sub.className = "eb-sub";
      sub.textContent = brand.branch;
      txt.appendChild(sub);
    }
    el.appendChild(mark);
    if (!logo) el.appendChild(txt);
    el.addEventListener("click", openMenu);
    var trig = q("[data-sidebar=trigger]", bar);
    if (trig && trig.parentNode === bar) bar.insertBefore(el, trig.nextSibling);
    else bar.insertBefore(el, bar.firstChild);
  };

  /* ---- side menu: open with a swipe from the left, close with a swipe back ---- */
  var hScroller = function (n) {
    for (; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 2) {
        var o = getComputedStyle(n).overflowX;
        if (o === "auto" || o === "scroll") return n;
      }
    }
    return null;
  };
  var swipe = null;
  document.addEventListener("touchstart", function (e) {
    swipe = null;
    if (e.touches.length !== 1) return;
    var t = e.touches[0], open = menuOpen();
    if (!open) {
      if (!q(".app-topbar [data-sidebar=trigger]")) return;
      if (q("[role=dialog],[role=alertdialog],[role=listbox],.edureone-sheet,.edureone-confirm")) return;
    }
    swipe = { x: t.clientX, y: t.clientY, open: open, edge: t.clientX < 28, scroller: open ? null : hScroller(e.target) };
  }, { passive: true, capture: true });
  document.addEventListener("touchmove", function (e) {
    if (!swipe || swipe.done || !e.touches.length) return;
    var t = e.touches[0], dx = t.clientX - swipe.x, dy = Math.abs(t.clientY - swipe.y);
    if (dy > 36 && dy > Math.abs(dx)) { swipe = null; return; }
    if (!swipe.open && dx > (swipe.edge ? 32 : 70) && dx > dy * 2 &&
        (swipe.edge || (!swipe.scroller && swipe.x < window.innerWidth * 0.6))) {
      swipe.done = true;
      openMenu();
    } else if (swipe.open && dx < -56 && -dx > dy * 2) {
      swipe.done = true;
      closeMenu();
    }
  }, { passive: true, capture: true });

  /* ---- popups drawn by the app ---- */
  var guardLayer = function (el) {
    // Keep the portal's own menus from treating taps here as "outside" taps.
    ["pointerdown", "mousedown", "touchstart", "focusin"].forEach(function (t) {
      el.addEventListener(t, function (e) { e.stopPropagation(); });
    });
  };
  var confirmBox = function (o, done) {
    var wrap = document.createElement("div");
    wrap.className = "edureone-confirm";
    var card = document.createElement("div");
    card.className = "ec-card";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");
    var h = document.createElement("div"); h.className = "ec-title"; h.textContent = o.title;
    var b = document.createElement("div"); b.className = "ec-body"; b.textContent = o.body;
    var acts = document.createElement("div"); acts.className = "ec-actions";
    var ok = document.createElement("button"); ok.type = "button"; ok.className = "ec-ok"; ok.textContent = o.ok;
    var no = document.createElement("button"); no.type = "button"; no.className = "ec-cancel"; no.textContent = o.cancel;
    acts.appendChild(ok); acts.appendChild(no);
    card.appendChild(h); card.appendChild(b); card.appendChild(acts);
    wrap.appendChild(card);
    var finished = false, shownAt = Date.now();
    var finish = function (v) { if (finished) return; finished = true; wrap.remove(); schedule(); done(v); };
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      // The tap that opened this popup also sends a click: ignore it.
      if (Date.now() - shownAt < 400) return;
      if (e.target === wrap) finish(false);
      else if (e.target.closest("button")) finish(e.target.closest("button") === ok);
    });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
  };

  /* ---- academic year: ask before switching ---- */
  var yearAllowed = false, yearAsking = false;
  var yearTrigger = function () {
    var list = document.querySelectorAll(".app-topbar button[role=combobox]");
    for (var i = 0; i < list.length; i++) if (/\\d{4}/.test(textOf(list[i]))) return list[i];
    return null;
  };
  var yearOption = function (target) {
    if (yearAllowed) return null;
    var opt = target && target.closest && target.closest("[role=option]");
    if (!opt) return null;
    var trig = yearTrigger();
    if (!trig) return null;
    var box = document.getElementById(trig.getAttribute("aria-controls") || "") || opt.closest("[role=listbox]");
    if (!box || !box.contains(opt) || trig.getAttribute("aria-expanded") !== "true") return null;
    if (opt.getAttribute("aria-selected") === "true" || opt.hasAttribute("data-disabled")) return null;
    return opt;
  };
  var pickYear = function (label, tries) {
    var trig = yearTrigger();
    if (!trig) return;
    if (trig.getAttribute("aria-expanded") !== "true") {
      trig.focus();
      trig.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    }
    setTimeout(function () {
      var opts = document.querySelectorAll("[role=listbox] [role=option]"), hit = null;
      for (var i = 0; i < opts.length; i++) if (textOf(opts[i]) === label) hit = opts[i];
      if (!hit) { if (tries > 0) pickYear(label, tries - 1); return; }
      yearAllowed = true;
      try {
        hit.focus();
        hit.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      } finally {
        setTimeout(function () { yearAllowed = false; }, 50);
      }
    }, 120);
  };
  var guardYear = function (e) {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    var opt = yearOption(e.target);
    if (!opt) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.type === "pointerdown" || yearAsking) return;
    yearAsking = true;
    var label = textOf(opt), current = textOf(yearTrigger());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    confirmBox({
      title: "Change academic year?",
      body: "The app will switch from " + current + " to " + label + ". Attendance, fees, results and other records will show that year.",
      ok: "Yes, change",
      cancel: "Cancel"
    }, function (yes) {
      yearAsking = false;
      if (yes) setTimeout(function () { pickYear(label, 3); }, 60);
    });
  };
  ["pointerup", "click", "keydown"].forEach(function (t) { window.addEventListener(t, guardYear, true); });

  /* ---- list items open when tapped ---- */
  var ROWS = "tbody tr,.divide-y>div,div.border.rounded-md,div.border.rounded-lg";
  var CONTROLS = "input,select,textarea,button,[role=combobox],[role=tablist],[role=switch],[role=checkbox]";
  var FOCUS_KEY = "edureone.app.focus";
  var markRows = function () {
    var m = q("main");
    if (!m) return;
    var list = m.querySelectorAll(ROWS);
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.classList.contains("edureone-tap") || r.hasAttribute("data-edureone-skip")) continue;
      var ok = !r.classList.contains("inline-flex") && !r.closest("[role=dialog]") && !q(".rounded-xl.border", r) &&
        r.offsetWidth > 160 && textOf(r).length > 2 && r.closest(".rounded-xl.border") &&
        !q("input,select,textarea,[role=combobox],[role=tablist],[role=checkbox]", r) &&
        !(r.tagName !== "TR" && r.closest("thead"));
      if (ok) r.classList.add("edureone-tap");
      else r.setAttribute("data-edureone-skip", "");
    }
  };
  var cardTitle = function (card) {
    var t = card && (q(".font-display", card) || q("h3", card));
    if (!t) return "";
    var c = t.cloneNode(true);
    c.querySelectorAll(".inline-flex,.rounded-md,.rounded-full").forEach(function (n) { n.remove(); });
    return textOf(c);
  };
  // Where a home-page card's items live: its "All" / "View" link, or for the
  // calendar card (which has none) the Notices & Calendar page.
  var headerLink = function (card) {
    var head = card && card.firstElementChild;
    var a = head && head.querySelector && head.querySelector("a[href^='/']");
    var to = a ? { pathname: a.pathname, search: a.search } : null;
    if (!to && /calendar|event/i.test(cardTitle(card)) && location.pathname.indexOf("/student/") === 0) to = { pathname: "/student/notices", search: "" };
    return to && to.pathname !== location.pathname ? to : null;
  };
  var rowTitle = function (row) {
    // The item's own title, not a small tag such as "General" or "Holiday".
    var pick = function (list) {
      var best = "";
      for (var i = 0; i < list.length; i++) {
        var tag = false;
        for (var n = list[i]; n && n !== row; n = n.parentElement) {
          if (n.classList.contains("inline-flex") || n.classList.contains("border") || n.tagName.toLowerCase() === "svg") tag = true;
        }
        if (tag) continue;
        var t = textOf(list[i]);
        if (t.length > best.length) best = t;
      }
      return best;
    };
    var best = pick(row.querySelectorAll(".font-medium,.font-semibold,.font-bold")) || pick(row.querySelectorAll("*:not(:has(*))"));
    if (!best && row.tagName === "TR") best = textOf(row.cells[2] || row.cells[0]);
    return (best || textOf(row)).replace(/(\\u2026|\\.\\.\\.)$/, "").slice(0, 120);
  };

  var closeSheet = function () {
    var s = q(".edureone-sheet");
    if (s) { s.remove(); schedule(); }
  };
  var openSheet = function (row, card) {
    closeSheet();
    var wrap = document.createElement("div");
    wrap.className = "edureone-sheet";
    var panel = document.createElement("div");
    panel.className = "es-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    var grab = document.createElement("div"); grab.className = "es-grab";
    var head = document.createElement("div"); head.className = "es-head";
    var kick = document.createElement("div"); kick.className = "es-kicker"; kick.textContent = cardTitle(card) || "Details";
    var x = document.createElement("button"); x.type = "button"; x.className = "es-x"; x.setAttribute("aria-label", "Close"); x.textContent = "\\u00d7";
    head.appendChild(kick); head.appendChild(x);
    var body = document.createElement("div"); body.className = "es-body";
    var originals = [];
    if (row.tagName === "TR") {
      var heads = row.closest("table") ? row.closest("table").querySelectorAll("thead th") : [];
      var dl = document.createElement("dl");
      for (var i = 0; i < row.cells.length; i++) {
        var cell = row.cells[i];
        cell.querySelectorAll("button").forEach(function (bt) { originals.push(bt); });
        if (!textOf(cell)) continue;
        var dt = document.createElement("dt"); dt.textContent = heads[i] ? textOf(heads[i]) : "";
        var dd = document.createElement("dd"); dd.textContent = textOf(cell);
        dl.appendChild(dt); dl.appendChild(dd);
      }
      body.appendChild(dl);
    } else {
      var clone = row.cloneNode(true);
      clone.classList.remove("edureone-tap", "edureone-flash");
      clone.querySelectorAll("[id]").forEach(function (n) { n.removeAttribute("id"); });
      clone.querySelectorAll("button").forEach(function (n) { n.remove(); });
      row.querySelectorAll("button").forEach(function (bt) { originals.push(bt); });
      body.appendChild(clone);
    }
    var acts = document.createElement("div"); acts.className = "es-actions";
    originals.forEach(function (bt) {
      var label = textOf(bt) || bt.getAttribute("title") || bt.getAttribute("aria-label");
      if (!label || bt.disabled) return;
      var b = document.createElement("button"); b.type = "button"; b.textContent = label;
      b.addEventListener("click", function () { closeSheet(); setTimeout(function () { bt.click(); }, 30); });
      acts.appendChild(b);
    });
    var link = headerLink(card);
    if (link) {
      var more = document.createElement("button"); more.type = "button"; more.className = acts.childNodes.length ? "" : "es-main";
      more.textContent = "Open " + (cardTitle(card) || "page");
      more.addEventListener("click", function () { closeSheet(); window.__edureoneNavigate(link.pathname + link.search); });
      acts.appendChild(more);
    }
    panel.appendChild(grab); panel.appendChild(head); panel.appendChild(body);
    if (acts.childNodes.length) panel.appendChild(acts);
    wrap.appendChild(panel);
    var shownAt = Date.now();
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      if (Date.now() - shownAt < 400) return;
      if (e.target === wrap || e.target === x) closeSheet();
    });
    // Pull the sheet down to close it.
    var startY = null;
    panel.addEventListener("touchstart", function (e) { startY = panel.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    panel.addEventListener("touchmove", function (e) {
      if (startY === null) return;
      var d = e.touches[0].clientY - startY;
      panel.style.transform = d > 0 ? "translateY(" + d + "px)" : "";
    }, { passive: true });
    panel.addEventListener("touchend", function (e) {
      if (startY === null) return;
      var d = (e.changedTouches[0] || {}).clientY - startY;
      startY = null;
      if (d > 90) closeSheet(); else panel.style.transform = "";
    });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
  };
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest || e.defaultPrevented) return;
    var row = t.closest(".edureone-tap");
    if (!row || t.closest("a[href]," + CONTROLS + ",label,[role=button],[role=menuitem]")) return;
    var card = row.closest(".rounded-xl.border");
    var link = headerLink(card);
    // Home page: open the item on its own page (e.g. a notice on Notices).
    if (link && /dashboard/.test(location.pathname)) {
      try { sessionStorage.setItem(FOCUS_KEY, JSON.stringify({ path: link.pathname, title: rowTitle(row), at: Date.now() })); } catch (err) {}
      // Items of this page may stay on screen for a moment: never pick those.
      document.querySelectorAll("main .edureone-tap").forEach(function (n) { n.setAttribute("data-edureone-old", ""); });
      window.__edureoneNavigate(link.pathname + link.search);
      return;
    }
    openSheet(row, card);
  });
  // After arriving from the home page: find that item, show it, open it.
  var focusItem = function () {
    var raw = null;
    try { raw = sessionStorage.getItem(FOCUS_KEY); } catch (e) {}
    if (!raw) return;
    var f = null;
    try { f = JSON.parse(raw); } catch (e) {}
    if (!f || Date.now() - f.at > 12000) { try { sessionStorage.removeItem(FOCUS_KEY); } catch (e) {} return; }
    // Give the new page a moment to replace the old one.
    if (f.path !== location.pathname || !f.title) return;
    var rows = document.querySelectorAll("main .edureone-tap:not([data-edureone-old])"), hit = null;
    for (var i = 0; i < rows.length && !hit; i++) if (textOf(rows[i]).indexOf(f.title) >= 0) hit = rows[i];
    if (!hit) { setTimeout(schedule, 400); return; }
    try { sessionStorage.removeItem(FOCUS_KEY); } catch (e) {}
    hit.scrollIntoView({ block: "center", behavior: "smooth" });
    hit.classList.add("edureone-flash");
    setTimeout(function () { hit.classList.remove("edureone-flash"); }, 1700);
    setTimeout(function () { openSheet(hit, hit.closest(".rounded-xl.border")); }, 450);
  };

  /* ---- tell the shell what covers the page, and light / dark ---- */
  var lastOverlay = null, lastDark = null;
  var bgColor = function () {
    try {
      var c = document.createElement("canvas"); c.width = c.height = 1;
      var x = c.getContext("2d");
      x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "#fff";
      x.fillRect(0, 0, 1, 1);
      var d = x.getImageData(0, 0, 1, 1).data;
      return "rgb(" + d[0] + "," + d[1] + "," + d[2] + ")";
    } catch (e) { return null; }
  };
  var watch = function () {
    var overlay = !!q(".app-mobile-sidebar[data-state=open],[role=dialog][data-state=open],[role=alertdialog][data-state=open],.edureone-sheet,.edureone-confirm");
    if (overlay !== lastOverlay) { lastOverlay = overlay; post({ type: "overlay", open: overlay }); }
    var dark = document.documentElement.classList.contains("dark");
    if (dark !== lastDark && document.body) { lastDark = dark; post({ type: "theme", dark: dark, bg: bgColor() }); }
    ensureBrand();
    markRows();
    focusItem();
  };
  var scheduled = false;
  var schedule = function () {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; watch(); });
  };
  new MutationObserver(schedule).observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "class"]
  });
  window.addEventListener("load", schedule);

  /* ---- route changes ---- */
  var lastPath = null;
  var reportRoute = function () {
    var p = location.pathname || "/";
    // Staff login is not part of the student app.
    if (p === "/login") { location.replace("/login/student"); return; }
    if (p === lastPath) return;
    lastPath = p;
    closeMenu();
    post({ type: "route", path: p, title: document.title });
  };
  ["pushState", "replaceState"].forEach(function (fn) {
    var orig = history[fn];
    history[fn] = function () {
      var r = orig.apply(this, arguments);
      setTimeout(reportRoute, 0);
      return r;
    };
  });
  window.addEventListener("popstate", function () { setTimeout(reportRoute, 0); });
  window.addEventListener("load", reportRoute);

  /* Native tab taps: client-side navigation, no reload (React Router listens to popstate). */
  window.__edureoneNavigate = function (path) {
    if (!path || location.pathname === path) return;
    var idx = (history.state && typeof history.state.idx === "number") ? history.state.idx + 1 : 0;
    history.pushState({ usr: null, key: Math.random().toString(36).slice(2, 10), idx: idx }, "", path);
    window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  };

  /* ---- sign in / sign out ---- */
  var lastSession = "";
  var reportSession = function () {
    var token = null, institute = null, name = null, role = null;
    try {
      token = localStorage.getItem("access_token");
      institute = localStorage.getItem("active_institute_uuid");
      var u = JSON.parse(localStorage.getItem("user") || "null");
      if (u) { name = u.full_name || u.name || null; role = u.role_code || u.role || null; }
    } catch (e) {}
    var key = (token || "") + "|" + (institute || "");
    if (key === lastSession) return;
    lastSession = key;
    post({ type: "session", token: token, institute: institute, name: name, role: role });
  };
  setInterval(function () { reportSession(); reportRoute(); }, 1500);
  window.addEventListener("load", reportSession);

  /* ---- downloads ---- */
  var blobs = {};
  var origCreate = URL.createObjectURL.bind(URL);
  var origRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = origCreate(obj);
    if (obj instanceof Blob) blobs[url] = obj;
    return url;
  };
  URL.revokeObjectURL = function (url) {
    setTimeout(function () { delete blobs[url]; }, 60000);
    return origRevoke(url);
  };
  var isLocal = function (href) { return /^(blob:|data:)/i.test(href || ""); };
  var extFor = function (mime) {
    if (!mime) return "";
    if (mime.indexOf("pdf") >= 0) return ".pdf";
    if (mime.indexOf("sheet") >= 0 || mime.indexOf("excel") >= 0) return ".xlsx";
    if (mime.indexOf("csv") >= 0) return ".csv";
    if (mime.indexOf("image/") === 0) return "." + mime.split("/")[1];
    return "";
  };
  var nameFor = function (href, mime, given) {
    if (given) return given;
    try {
      var last = decodeURIComponent(new URL(href, location.href).pathname.split("/").pop() || "");
      if (/\\.[a-z0-9]{2,5}$/i.test(last)) return last;
    } catch (e) {}
    return "edureone-" + Date.now() + extFor(mime);
  };
  var sendBlob = function (href, given) {
    var p = blobs[href] ? Promise.resolve(blobs[href]) : fetch(href).then(function (r) { return r.blob(); });
    p.then(function (blob) {
      var reader = new FileReader();
      reader.onload = function () {
        post({ type: "download", name: nameFor(href, blob.type, given), mime: blob.type || "application/octet-stream",
               base64: String(reader.result).split(",")[1] || "" });
      };
      reader.readAsDataURL(blob);
    }).catch(function (e) { post({ type: "error", message: "download failed: " + e }); });
  };
  var sameOrigin = function (href) {
    try { return new URL(href, location.href).origin === location.origin; } catch (e) { return false; }
  };
  var handleAnchor = function (a) {
    var href = a.href;
    if (!href) return false;
    if (isLocal(href)) { sendBlob(href, a.getAttribute("download")); return true; }
    if (a.hasAttribute("download") && /^https?:/i.test(href)) {
      var token = null;
      try { token = localStorage.getItem("access_token"); } catch (e) {}
      post({ type: "downloadUrl", url: href, name: nameFor(href, "", a.getAttribute("download")), token: token });
      return true;
    }
    if (/^https?:/i.test(href) && !sameOrigin(href)) { post({ type: "external", url: href }); return true; }
    return false;
  };
  var origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (handleAnchor(this)) return;
    return origClick.call(this);
  };
  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest("a[href]");
    if (a && handleAnchor(a)) { ev.preventDefault(); ev.stopPropagation(); }
  }, true);
  var origOpen = window.open.bind(window);
  window.open = function (url, target, features) {
    var href = typeof url === "string" ? url : (url && url.toString ? url.toString() : "");
    if (isLocal(href)) { sendBlob(href, null); return null; }
    if (/^https?:/i.test(href) && !sameOrigin(href)) { post({ type: "external", url: href }); return null; }
    return origOpen(url, target === "_blank" ? "_self" : target, features);
  };
})(); true;`;
