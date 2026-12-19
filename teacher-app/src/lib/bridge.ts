/**
 * Bridge between the native shell and the hosted web portal.
 *
 * The portal is the same site staff use in a browser (its User side: /login),
 * so every change the web team ships (new modules, the staff mobile OTP login,
 * new permissions...) reaches the app without a store update. This script,
 * injected before the portal's own code runs, only adds what a phone needs:
 *
 *   - tells the shell which route is showing (to highlight the native tab bar)
 *   - tells the shell when someone signs in / out (push registration, Face ID lock)
 *   - turns blob / data / <a download> downloads into native files (open / share)
 *   - sends links to other sites to the system browser
 *   - lets the shell navigate the portal without reloading it
 *   - hides the portal's own mobile bottom bar (the native tab bar replaces it)
 *   - closes the side menu after a page is picked, plus small phone styling
 *   - school logo in the top bar, a three-line menu button
 *   - phone layouts for the timetable and wide tables (fees, wallet...)
 *   - print / receipt windows become native print or file preview
 *   - asks before the academic year is changed
 *   - list items (notices, materials, events...) open when tapped
 *   - tells the shell when a menu or sheet covers the page, and light / dark
 *   - reads the side menu (filtered by the person's permissions) so the app
 *     can show it as the native Modules screen, and a Quick access grid on
 *     the dashboard
 *   - marks the branch picked in the app on the portal's "Choose your
 *     institute" page
 *
 * It never changes what the portal does in a normal browser.
 */

import { STAFF_UI_CSS } from './bridge-staff-ui';

export type BridgeMessage =
  | { type: 'route'; path: string; title?: string; canBack?: boolean }
  | { type: 'session'; token: string | null; institute?: string | null; name?: string | null; role?: string | null }
  | { type: 'download'; name: string; mime: string; base64: string }
  | { type: 'downloadUrl'; url: string; name: string; token?: string | null }
  | { type: 'external'; url: string }
  | { type: 'overlay'; open: boolean }
  | { type: 'print'; html: string; title?: string }
  | { type: 'theme'; dark: boolean; bg?: string | null }
  | { type: 'menu'; groups: { label: string; items: { title: string; path: string }[] }[] }
  | { type: 'openModules' }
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

/** Opens the portal's own side menu. */
export const OPEN_MENU_SCRIPT = `window.__edureoneOpenMenu && window.__edureoneOpenMenu(); true;`;

/** Reads the portal's side menu again and posts it as a 'menu' message. */
export const READ_MENU_SCRIPT = `window.__edureoneReadMenu && window.__edureoneReadMenu(true); true;`;

/** Clears the portal's client session (same keys as the portal's own logout). */
export const SIGN_OUT_SCRIPT = `(function(){
  var L=["user","edureone.auth.user","access_token","refresh_token","session_uuid","active_institute_uuid","auth-storage","institute-storage","edureone.parent.opened-child"];
  var S=["edureone.superadmin.global.session","edureone.student-selection"];
  L.forEach(function(k){try{localStorage.removeItem(k)}catch(e){}});
  S.forEach(function(k){try{sessionStorage.removeItem(k)}catch(e){}});
  location.replace("/login");
})(); true;`;

/**
 * Only runs on the portal itself: payment gateway pages and other sites the
 * portal redirects to are left untouched.
 */
export type ShellBrand = {
  name?: string;
  short?: string;
  branch?: string;
  logo?: string;
  edgeBack?: boolean;
  /** The portal institute (branch) picked in the app; the bridge selects it in the portal. */
  institute?: string;
  /** The school's API base (…/api/v1), for selecting that institute. */
  api?: string;
  /** Height (px) of the status bar / notch / punch hole / Dynamic Island area the page is drawn under. */
  top?: number;
};

export const injectedBeforeLoad = (portalOrigin: string, brand: ShellBrand = {}) => `(function () {
  if (window.__edureoneShell) return;
  if (${JSON.stringify(portalOrigin)} && location.origin !== ${JSON.stringify(portalOrigin)}) return;
  window.__edureoneShell = { version: 1 };
  // Full-screen app: the page is drawn under the status bar, notch, punch hole
  // or Dynamic Island. --eapp-top is that area's height; bars and headers pad
  // their content by it, so nothing sits under the cut-out.
  // Kept in its own <style> (the portal rewrites <html style> for its theme).
  var insetTop = 0;
  window.__edureoneInsets = function (top) {
    if (top != null) insetTop = Math.max(0, Math.round(top || 0));
    try {
      var root = document.head || document.documentElement;
      if (!root) return;
      var st = document.getElementById("edureone-insets");
      if (!st) { st = document.createElement("style"); st.id = "edureone-insets"; root.appendChild(st); }
      st.textContent = ":root{--eapp-top:" + insetTop + "px}";
    } catch (e) {}
  };
  window.__edureoneInsets(${JSON.stringify(brand.top || 0)});
  document.addEventListener("DOMContentLoaded", function () { window.__edureoneInsets(); });
  var post = function (msg) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
  };

  /* ---- look: the native tab bar replaces the portal's mobile bottom bar ---- */
  // The app already keeps the portal below the status bar, so the portal's own
  // safe-area padding would add a second, empty strip at the top. Pages also
  // leave room at the bottom for the floating tab bar (--edureone-tabbar).
  var css = ".app-bottom-nav{display:none!important}" +
    // Full screen: the top bar's background reaches behind the status bar /
    // notch, its content starts below it (--eapp-top); pages without a top bar,
    // side panels and top toasts move down the same way.
    "html.in-edureone-app .app-topbar{padding-top:var(--eapp-top,0px)!important;height:calc(3.5rem + var(--eapp-top,0px))!important;box-sizing:border-box!important}" +
    // The portal sets these with !important inside its "base" layer, which beats
    // any unlayered !important; joining that layer with a stronger selector wins.
    "@layer base{html.in-edureone-app .app-mobile-sidebar{padding-top:var(--eapp-top,0px)!important;padding-bottom:0!important}}" +
    "html.in-edureone-app body:not(:has(.app-topbar)){padding-top:var(--eapp-top,0px)}" +
    "html.in-edureone-app body:not(:has(.app-topbar)) .min-h-screen{min-height:calc(100vh - var(--eapp-top,0px))!important}" +
    "html.in-edureone-app [role=dialog].inset-y-0:not(.app-mobile-sidebar),html.in-edureone-app [role=dialog].inset-x-0.top-0{padding-top:calc(var(--eapp-top,0px) + 1rem)!important}" +
    "html.in-edureone-app [data-sonner-toaster][data-y-position=top]{top:calc(var(--eapp-top,0px) + 12px)!important}" +
    "html.in-edureone-app main{padding-bottom:calc(var(--edureone-tabbar,0px) + 12px)!important}" +
    "html.in-edureone-app body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}" +
    // Staff pages on a phone: never sideways scrolling. Wide tables become
    // cards (below); toolbars and filter rows wrap onto more lines; popups
    // fit the screen and scroll inside.
    "html.in-edureone-app body,html.in-edureone-app main{overflow-x:clip!important;max-width:100vw}" +
    "html.in-edureone-app main .flex.items-center.justify-between:not(.rounded-xl *):not(.app-topbar *){flex-wrap:wrap;row-gap:.5rem}" +
    "html.in-edureone-app main .flex.items-center.gap-2:not(.rounded-xl .rounded-xl *),html.in-edureone-app main .flex.items-center.gap-3:not(.rounded-xl .rounded-xl *){flex-wrap:wrap}" +
    "html.in-edureone-app main input,html.in-edureone-app main select,html.in-edureone-app main button[role=combobox]{max-width:100%}" +
    "html.in-edureone-app [role=dialog]:not(.app-mobile-sidebar){max-width:calc(100vw - 16px)!important;max-height:calc(100dvh - var(--eapp-top,0px) - 24px)!important;overflow-y:auto!important}" +
    // Grid cells may shrink, and big numbers (totals, amounts) wrap instead of overlapping.
    "html.in-edureone-app main .grid>*{min-width:0}" +
    // Phone-sized padding inside cards, and cards inside cards keep a visible edge.
    "html.in-edureone-app main .p-6{padding:1rem!important}html.in-edureone-app main .p-6.pt-0{padding-top:0!important}" +
    // The glass blur makes each card its own layer: a card with an open list
    // (e.g. student search in Fee Collection) must sit above the cards below it.
    "html.in-edureone-app main .rounded-xl.border:focus-within,html.in-edureone-app main .rounded-xl.border:has(.absolute.z-10,.absolute.z-20,.absolute.z-30,.absolute.z-50){position:relative;z-index:30}" +
    "html.in-edureone-app main .rounded-xl.border .rounded-xl.border{border:1px solid color-mix(in oklch,var(--foreground) 10%,transparent)!important}" +
    "html.in-edureone-app main .rounded-xl.border .rounded-xl.border .text-lg{font-size:1.05rem}" +
    // Alerts: title on top (two lines), then time, type and the archive / delete buttons on a line below.
    "html[data-edureone-page=notifications] main .group.flex.items-start{flex-wrap:wrap;row-gap:6px}" +
    "html[data-edureone-page=notifications] main .group.flex.items-start>.flex-1{flex:1 1 calc(100% - 80px)}" +
    "html[data-edureone-page=notifications] main .group.flex.items-start .truncate{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}" +
    "html[data-edureone-page=notifications] main .group.flex.items-start>.w-24{width:auto!important;margin-left:76px;display:flex;align-items:center;gap:8px;text-align:left}" +
    "html[data-edureone-page=notifications] main .group.flex.items-start>.w-24>*{margin:0!important}" +
    "html[data-edureone-page=notifications] main .group.flex.items-start>:last-child:not(.flex-1):not(.w-24){margin-left:auto}" +
    "html[data-edureone-page=notifications] main .flex.items-center.gap-3[class~='bg-muted/20'] .w-24{display:none}" +
    // Stat cards two per row on a phone (not one huge card per line).
    "html.in-edureone-app main .grid:has(>.rounded-xl .flex.justify-between>div.rounded-lg.justify-center:last-child){grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:.625rem!important}" +
    "html.in-edureone-app main .grid>.rounded-xl:has(.flex.justify-between>div.rounded-lg.justify-center:last-child) .text-2xl{font-size:1.25rem!important}" +
    "html.in-edureone-app main .text-3xl{font-size:1.5rem!important;line-height:1.2!important;overflow-wrap:anywhere}" +
    "html.in-edureone-app main .text-2xl{overflow-wrap:anywhere}" +
    "html.in-edureone-app main .truncate{min-width:0}" +
    // Buttons the website only shows on mouse hover (delete, edit...) are always visible on a phone.
    "html.in-edureone-app main [class*='group-hover:opacity-100'],html.in-edureone-app main [class*='group-hover:flex'],html.in-edureone-app main [class*='group-hover:visible']{opacity:1!important;visibility:visible!important}" +
    "html.in-edureone-app main .hidden[class*='group-hover:flex']{display:flex!important}" +
    // Tabs that would need two lines become one "choose" button with a list.
    // Stays in sight under the top bar while the page scrolls, so the person always sees which part is open.
    ".tsel{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:52px;padding:8px 10px 8px 14px;margin:4px 0 12px;border-radius:14px;" +
      "position:sticky;top:calc(3.5rem + var(--eapp-top,0px) + 8px);z-index:15;" +
      "border:1.5px solid color-mix(in oklch,var(--primary) 55%,transparent);background:color-mix(in oklch,var(--primary) 9%,var(--card));" +
      "box-shadow:0 6px 18px -8px color-mix(in oklch,var(--primary) 45%,transparent);color:var(--foreground);font:inherit;font-size:16px;font-weight:700;text-align:left}" +
    ".tsel small{display:block;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--primary)}" +
    ".tsel svg{width:18px;height:18px;flex:0 0 auto;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}" +
    ".tsel::after{content:'Switch';order:2;flex:0 0 auto;font-size:12px;font-weight:700;padding:6px 10px;border-radius:999px;background:var(--primary);color:var(--primary-foreground)}" +
    ".tsel>svg{order:3;display:none}" +
    ".edureone-sheet .es-list{display:flex;flex-direction:column;gap:6px}" +
    ".edureone-sheet .es-list button{display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 14px;border-radius:12px;border:1px solid var(--border);" +
      "background:var(--background);color:var(--foreground);font:inherit;font-size:15px;font-weight:600;text-align:left}" +
    ".edureone-sheet .es-list button.on{border-color:var(--primary);background:color-mix(in oklch,var(--primary) 9%,var(--card))}" +
    // "Opening <branch>..." while the app selects the institute.
    ".edureone-busy{position:fixed;inset:0;z-index:2147483002;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;" +
      "background:color-mix(in oklch,var(--background) 92%,transparent);color:var(--foreground);font-size:15px;font-weight:600}" +
    ".edureone-busy i{width:34px;height:34px;border-radius:50%;border:3px solid var(--border);border-top-color:var(--primary);animation:edureone-spin .8s linear infinite}" +
    "@keyframes edureone-spin{to{transform:rotate(360deg)}}" +
    // The portal's institute picker (super admin, no branch chosen in the app):
    // it takes the logo's place and its name is cut with "..." so it never runs
    // into the academic year pill.
    "html.in-edureone-app .app-topbar button[role=combobox].edureone-show{display:flex!important;min-width:0!important;max-width:none!important;flex:1 1 auto!important;" +
      "height:2.25rem!important;padding:0 .625rem!important;gap:6px!important;overflow:hidden!important;font-size:12.5px!important;text-transform:none!important;border-radius:10px!important}" +
    "html.in-edureone-app .app-topbar button[role=combobox].edureone-show>span{min-width:0;overflow:hidden!important;text-overflow:ellipsis;white-space:nowrap!important;display:block!important;text-transform:none!important}" +
    "html.in-edureone-app .app-topbar button[role=combobox].edureone-show>svg{flex:0 0 auto}" +
    "html.eapp-picker.in-edureone-app #edureone-brand{display:none!important}" +
    "html.in-edureone-app .app-topbar>.ml-auto{flex-wrap:nowrap!important}" +
    "html.eapp-picker.in-edureone-app .app-topbar>.ml-auto{flex:1 1 auto!important;min-width:0!important;justify-content:flex-end}" +
    ".edureone-note{position:fixed;left:12px;right:12px;bottom:calc(var(--edureone-tabbar,0px) + 12px);z-index:2147483001;padding:12px 14px;border-radius:14px;" +
      "background:var(--foreground);color:var(--background);font-size:13.5px;line-height:1.4;box-shadow:0 10px 30px rgba(0,0,0,.25)}" +
    // Staff app: the "Student login" link stays on the website and student app.
    "html.in-edureone-app a[href='/login/student']{display:none!important}" +
    // Reading the side menu for the Modules screen: keep it invisible meanwhile.
    "html.edureone-scan .app-mobile-sidebar,html.edureone-scan div.fixed.inset-0[data-state]{opacity:0!important;pointer-events:none!important;transition:none!important;animation:none!important}" +
    // The branch chosen in the app, on the portal's "Choose your institute" page.
    ".edureone-chosen{outline:3px solid var(--primary)!important;outline-offset:3px;border-radius:14px}" +
    ".edureone-chosen-tag{display:inline-block;margin:0 0 8px;padding:2px 10px;border-radius:999px;background:var(--primary);color:var(--primary-foreground);font-size:11.5px;font-weight:700}" +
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
    // Menu button: a larger three-line icon.
    "html.in-edureone-app .app-topbar [data-sidebar=trigger]{width:2.5rem!important;height:2.5rem!important;color:var(--foreground)!important}" +
    "html.in-edureone-app .app-topbar [data-sidebar=trigger] svg{width:24px!important;height:24px!important}" +
    // Menus (profile etc.): a dropdown pinned under the top bar at the right,
    // so it never opens above the screen when the page is scrolled.
    "html.in-edureone-app [data-radix-popper-content-wrapper]:has(>[role=menu]){position:fixed!important;transform:none!important;top:calc(3.5rem + var(--eapp-top,0px) + 6px)!important;right:10px!important;left:auto!important;bottom:auto!important;z-index:2147482000!important}" +
    "html.in-edureone-app [data-radix-popper-content-wrapper]>[role=menu]{width:min(17rem,calc(100vw - 20px))!important;max-height:calc(100vh - 5rem - var(--eapp-top,0px))!important;border-radius:16px!important;" +
      "padding:6px!important;box-shadow:0 12px 40px rgba(10,14,28,.22),0 0 0 1px rgba(28,37,64,.06)!important}" +
    "html.in-edureone-app [data-radix-popper-content-wrapper]>[role=menu] [role=menuitem]{min-height:44px;font-size:15px!important;border-radius:10px}" +
    // Dashboard: Quick access tiles (the person's own modules), then Overview.
    "#edureone-home{margin:0 0 4px}" +
    "main>#edureone-home{padding:12px 16px 0}" +
    ".eh-groups{display:grid;grid-template-columns:1fr 1fr;gap:12px}" +
    ".eh-group{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:10px;text-align:left;padding:14px;border-radius:18px;border:1px solid transparent;" +
      "color:#fff;font-family:inherit;box-shadow:0 8px 22px -12px rgba(16,24,48,.45);transition:transform .12s,box-shadow .2s}" +
    ".eh-group:active{transform:scale(.97)}" +
    ".eh-group.eh-a{background:linear-gradient(135deg,#1d4ed8,#0ea5e9)}.eh-group.eh-b{background:linear-gradient(135deg,#ea580c,#f59e0b)}" +
    ".eh-group.on{box-shadow:0 0 0 3px color-mix(in oklch,var(--primary) 35%,transparent),0 10px 26px -12px rgba(16,24,48,.5)}" +
    ".eh-gic{width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center}" +
    ".eh-gic svg{width:22px;height:22px}" +
    ".eh-gtext{display:flex;flex-direction:column;gap:2px;min-width:0}" +
    ".eh-gtitle{font-size:16px;font-weight:700;line-height:1.2}.eh-gsub{font-size:11.5px;line-height:1.3;opacity:.9}" +
    ".eh-chev{position:absolute;top:12px;right:14px;font-size:24px;line-height:1;opacity:.85;transition:transform .2s}" +
    ".eh-group.on .eh-chev{transform:rotate(90deg)}" +
    ".eh-panel{display:none;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}" +
    ".eh-panel.open{display:grid;animation:edureone-fade .2s ease-out}" +
    ".eh-tile{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 6px 12px;border-radius:16px;border:1px solid var(--border);" +
      "background:color-mix(in oklch,var(--card) 85%,transparent);color:var(--foreground);font-family:inherit;transition:transform .12s}" +
    ".eh-tile:active{transform:scale(.95)}" +
    ".eh-ic{width:42px;height:42px;border-radius:13px;display:flex;align-items:center;justify-content:center}.eh-ic svg{width:22px;height:22px}" +
    ".eh-a .eh-ic{background:color-mix(in oklch,#2563eb 14%,transparent);color:#2563eb}.eh-b .eh-ic{background:color-mix(in oklch,#ea580c 14%,transparent);color:#ea580c}" +
    "html.dark .eh-a .eh-ic{color:#93c5fd}html.dark .eh-b .eh-ic{color:#fdba74}" +
    ".eh-label{font-size:12px;font-weight:600;line-height:1.25;text-align:center}" +
    ".eh-heading{margin:22px 0 10px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted-foreground)}" +
    ".eh-heading.eh-first{margin-top:2px}" +
    "#edureone-home .eh-panel{grid-template-columns:repeat(4,1fr);gap:8px;margin-top:0}" +
    "#edureone-home .eh-tile{padding:12px 4px 10px;gap:6px}#edureone-home .eh-ic{width:38px;height:38px}" +
    "#edureone-home .eh-label{font-size:11px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}" +
    // Swipe-back arrow at the left edge (iPhone).
    ".edureone-back{position:fixed;left:-30px;width:44px;height:44px;border-radius:22px;z-index:2147483001;display:flex;align-items:center;justify-content:center;" +
      "background:var(--card);box-shadow:0 4px 16px rgba(0,0,0,.18);pointer-events:none;transition:background-color .15s}" +
    ".edureone-back svg{width:22px;height:22px;fill:none;stroke:var(--foreground);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}" +
    ".edureone-back.go{background:var(--primary)}.edureone-back.go svg{stroke:var(--primary-foreground)}" +
    // Home stat cards are links.
    ".edureone-kpi{cursor:pointer;transition:transform .12s}.edureone-kpi:active{transform:scale(.97)}" +
    ".edureone-hidden{display:none!important}" +
    // Phone layout for wide tables (fees, wallet, history...).
    ".et-list{display:flex;flex-direction:column;gap:8px;padding:12px}" +
    // Charts: recharts draws inside a 0-wide box, and the portal caps the chart at 100% of that box, so phones showed nothing.
    ".recharts-wrapper,.recharts-wrapper svg.recharts-surface{max-width:none!important}" +
    /* dashboard fee figures: two per row so big amounts never run into each other */
    ".sd-fee-stats{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important;align-items:start!important}" +
    ".rounded-2xl>.tsel,.rounded-xl>.tsel{width:calc(100% - 32px);margin:12px 16px 16px}" +
    ".sd-fee-stats>*{min-width:0;border:0!important;padding:0!important}" +
    ".sd-fee-stats strong{font-size:1.15rem!important;overflow-wrap:anywhere}" +
    ".sd-fee-stats .sd-ring{justify-self:start}" +
    // Boards with side-by-side stage columns (admissions pipeline): stages one under another.
    "main .flex.overflow-x-auto:has(>[class~='min-w-[300px]'],>[class~='min-w-[280px]'],>[class~='min-w-[320px]']){flex-direction:column;overflow-x:visible}" +
    "main .flex.overflow-x-auto>[class~='min-w-[300px]'],main .flex.overflow-x-auto>[class~='min-w-[280px]'],main .flex.overflow-x-auto>[class~='min-w-[320px]']{min-width:0;flex-basis:auto;align-self:stretch}" +
    /* detail pages (e.g. a student): KPI cards two by two, fields as tidy label/value rows */
    "main .grid[class~='md:grid-cols-4']{grid-template-columns:repeat(2,minmax(0,1fr))}" +
    "main .grid.gap-x-6.gap-y-3{row-gap:0}" +
    "main .grid.gap-x-6.gap-y-3>.text-sm:has(>[class~='text-[11px]']){display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid color-mix(in srgb,var(--border) 70%,transparent)}" +
    "main .grid.gap-x-6.gap-y-3>.text-sm:last-child{border-bottom:0}" +
    "main .grid.gap-x-6.gap-y-3>.text-sm>[class~='text-[11px]']{flex:0 0 auto;max-width:45%;letter-spacing:.03em}" +
    "main .grid.gap-x-6.gap-y-3>.text-sm>[class~='text-[11px]']+*{margin:0;text-align:right;font-weight:500;min-width:0;overflow-wrap:anywhere}" +
    "main .grid.gap-x-6.gap-y-3>.text-sm>[class~='text-[11px]']+*:empty::after{content:'—';color:var(--muted-foreground)}" +
    "main .p-5.flex.items-center.gap-5:has(>span.rounded-full){align-items:flex-start;gap:14px}" +
    "main .p-5.flex.items-center.gap-5>span.rounded-full.h-24{width:64px;height:64px}" +
    "main .p-5.flex.items-center.gap-5>.flex-1{min-width:0}" +
    "main .p-5.flex.items-center.gap-5 .grid.grid-cols-2{grid-template-columns:minmax(0,1fr);row-gap:6px}" +
    "main .p-5.flex.items-center.gap-5 .grid.grid-cols-2>*{min-width:0;overflow-wrap:anywhere}" +
    ".et-note{font-size:10.5px;color:var(--muted-foreground);text-align:right;margin-top:3px;white-space:nowrap}" +
    ".et-bar{display:flex;align-items:center;gap:10px;padding:4px 4px 6px;font-size:14px;font-weight:600;color:var(--foreground);cursor:pointer}" +
    ".et-card{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--foreground);cursor:pointer;transition:background-color .15s,border-color .15s}" +
    ".et-card.et-sel{border-color:var(--primary);background:color-mix(in oklch,var(--primary) 8%,var(--card))}" +
    ".et-card.et-off{opacity:.6;cursor:default}" +
    ".et-check{width:22px;height:22px;border-radius:7px;border:2px solid color-mix(in oklch,var(--foreground) 28%,transparent);flex:0 0 auto;display:flex;align-items:center;justify-content:center}" +
    ".et-sel>.et-check{background:var(--primary);border-color:var(--primary)}" +
    ".et-check svg{width:14px;height:14px;stroke:var(--primary-foreground);stroke-width:3;fill:none;stroke-linecap:round;stroke-linejoin:round;opacity:0}" +
    ".et-sel>.et-check svg{opacity:1}" +
    ".et-main{flex:1 1 auto;min-width:0}.et-title{font-size:15px;font-weight:600;line-height:1.3}" +
    ".et-sub{font-size:12.5px;color:var(--muted-foreground);margin-top:2px}" +
    ".et-extra{font-size:12.5px;color:var(--muted-foreground);margin-top:4px;display:flex;flex-wrap:wrap;gap:2px 12px}" +
    ".et-extra b{font-weight:600;color:var(--foreground)}" +
    ".et-side{text-align:right;flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:4px}" +
    ".et-amt{font-size:15.5px;font-weight:700;white-space:nowrap}" +
    ".et-pill{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--muted);color:var(--muted-foreground);white-space:nowrap}" +
    ".et-pill.ok{background:#dcfce7;color:#166534}.et-pill.warn{background:#fef3c7;color:#92400e}.et-pill.bad{background:#fee2e2;color:#991b1b}" +
    "html.dark .et-pill.ok{background:rgba(34,197,94,.18);color:#86efac}html.dark .et-pill.warn{background:rgba(245,158,11,.18);color:#fcd34d}html.dark .et-pill.bad{background:rgba(239,68,68,.18);color:#fca5a5}" +
    ".et-btns{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}" +
    ".et-btns button{height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:13px;font-weight:600}" +
    ".et-empty{padding:16px;text-align:center;font-size:13px;color:var(--muted-foreground)}" +
    // Timetable: day chips and that day's periods.
    ".tt-days{display:flex;gap:6px;overflow-x:auto;padding:12px 14px 6px;scrollbar-width:none}.tt-days::-webkit-scrollbar{display:none}" +
    ".tt-day{flex:0 0 auto;height:34px;padding:0 14px;border-radius:999px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:13px;font-weight:600}" +
    ".tt-day.on{background:var(--primary);color:var(--primary-foreground);border-color:transparent}" +
    ".tt-list{display:flex;flex-direction:column;gap:8px;padding:8px 14px 14px}" +
    ".tt-row{display:flex;gap:12px;align-items:stretch}" +
    ".tt-time{width:54px;flex:0 0 auto;font-size:13px;font-weight:600;padding-top:9px;color:var(--foreground)}" +
    ".tt-time span{display:block;font-size:11.5px;font-weight:400;color:var(--muted-foreground)}" +
    ".tt-slot{flex:1 1 auto;min-width:0;min-height:0!important;border:1px solid color-mix(in oklch,var(--foreground) 10%,transparent);border-radius:12px!important;padding:10px 12px!important}" +
    ".tt-slot .truncate{white-space:normal!important;overflow:visible!important}" +
    ".tt-free{flex:1 1 auto;border:1px dashed var(--border);border-radius:12px;padding:10px 12px;font-size:13px;color:var(--muted-foreground)}" +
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
    "@keyframes edureone-pop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}" +
    ${JSON.stringify(STAFF_UI_CSS)};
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
    if (!menu) return false;
    var btn = menu.querySelector(":scope > button");
    if (btn) { btn.click(); return true; }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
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
  // A table cell made of separate parts ("WITHDRAWN" + "on 29 Nov") keeps a space between them.
  var ownText = function (n) {
    var own = "";
    for (var i = 0; i < n.childNodes.length; i++) if (n.childNodes[i].nodeType === 3) own += n.childNodes[i].textContent;
    return own.trim();
  };
  // Goes down through single wrappers (<div><div class=flex>chips</div></div>).
  var inner = function (n) {
    while (n && n.children.length === 1 && !ownText(n) && n.children[0].tagName !== "BUTTON") n = n.children[0];
    return n;
  };
  // Chips ("Accounts Coordinator", "MPS Coordinator") are joined with commas,
  // stacked lines (one per school) with line breaks, other parts with a space.
  var cellInfo = function (n) {
    n = inner(n);
    var kids = Array.prototype.filter.call(n.children, function (k) { return textOf(k); });
    if (kids.length < 2 || ownText(n)) return { kind: "text", parts: [textOf(n)] };
    var chips = kids.every(function (k) { return /rounded|badge|border/.test(String(k.className)) && k.tagName === "SPAN"; }) || /flex-wrap/.test(String(n.className));
    var stacked = /flex-col|space-y|grid/.test(String(n.className)) || kids.every(function (k) { return /^(DIV|P|LI)$/.test(k.tagName); });
    return { kind: chips ? "chips" : stacked ? "lines" : "text", parts: kids.map(textOf) };
  };
  var cellText = function (n) {
    if (!n) return "";
    var c = cellInfo(n);
    return c.parts.join(c.kind === "chips" ? ", " : c.kind === "lines" ? "\\n" : " ");
  };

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
    // Alerts: each item already has its own buttons (read, delete); no detail sheet there.
    if (!m || /^\\/notifications/.test(location.pathname)) return;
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
    var kpi = t.closest(".edureone-kpi");
    if (kpi && !t.closest("a[href],button")) { window.__edureoneNavigate(kpi.getAttribute("data-edureone-kpi")); return; }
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
    // Pages that open their own popup for an item (e.g. gate pass) keep it.
    setTimeout(function () { if (!q("[role=dialog][data-state=open]")) openSheet(row, card); }, 200);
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

  /* ---- menu button: three lines ---- */
  var fixMenuIcon = function () {
    var svg = q(".app-topbar [data-sidebar=trigger] svg");
    if (!svg || svg.getAttribute("data-edureone") === "menu") return;
    svg.setAttribute("data-edureone", "menu");
    svg.innerHTML = '<line x1="4" x2="20" y1="6" y2="6"></line><line x1="4" x2="20" y1="12" y2="12"></line><line x1="4" x2="20" y1="18" y2="18"></line>';
  };

  /* ---- home page: stat cards open their page ---- */
  // Staff dashboards differ per role, so a card opens the module in the
  // person's own menu whose name shares a word with the card's label.
  var KPI_WORDS = [[/attendance|present|absent/, /attendance/i], [/assignment|homework/, /assignment|homework/i],
    [/exam|result|mark/, /exam|result/i], [/material/, /material/i], [/notice|announcement/, /notice/i],
    [/fee|due|paid|collection|revenue|payment/, /fee|collection|payment|account/i], [/book|library/, /library/i],
    [/student|admission|enrol/, /student|admission/i], [/staff|teacher|employee/, /staff|teacher|employee|hr/i],
    [/class|section/, /class/i], [/leave/, /leave/i], [/lesson/, /lesson/i], [/institute|branch/, /institute|branch/i],
    [/user/, /user/i], [/gate|visitor/, /gate|visitor/i], [/transport|bus/, /transport/i]];
  var kpiTarget = function (label) {
    for (var k = 0; k < KPI_WORDS.length; k++) {
      if (!KPI_WORDS[k][0].test(label)) continue;
      for (var i = 0; i < menuItems.length; i++) if (KPI_WORDS[k][1].test(menuItems[i].title)) return menuItems[i].path;
    }
    return "";
  };
  var markKpis = function () {
    if (location.pathname.indexOf("dashboard") < 0) return;
    var icons = document.querySelectorAll("main .flex.justify-between>div.rounded-lg.justify-center:last-child");
    for (var i = 0; i < icons.length; i++) {
      var card = icons[i].closest(".rounded-xl");
      if (!card || card.hasAttribute("data-edureone-kpi")) continue;
      var label = textOf(icons[i].parentNode.firstElementChild).toLowerCase(), to = kpiTarget(label);
      // Not known yet: try again once the menu has been read.
      if (!to && !menuItems.length) continue;
      card.setAttribute("data-edureone-kpi", to);
      if (to) card.classList.add("edureone-kpi");
    }
  };

  /* ---- sections the app does not show ---- */
  var HIDDEN_CARDS = [/^section change request/i];
  var hideCards = function () {
    var cards = document.querySelectorAll("main .rounded-xl.border:not(.edureone-hidden)");
    for (var i = 0; i < cards.length; i++) {
      var head = textOf(cards[i].firstElementChild);
      for (var k = 0; k < HIDDEN_CARDS.length; k++) if (HIDDEN_CARDS[k].test(head)) cards[i].classList.add("edureone-hidden");
    }
  };

  /* ---- wide tables become cards on the phone ---- */
  var CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
  var isChecked = function (cb) {
    return !!cb && (cb.checked === true || cb.getAttribute("data-state") === "checked" || cb.getAttribute("aria-checked") === "true");
  };
  var checkboxIn = function (n) { return n && n.querySelector("[role=checkbox],input[type=checkbox]"); };
  var pillTone = function (t) {
    t = t.toLowerCase();
    if (/paid|returned|credit|present|active|approved|complete|success/.test(t)) return "ok";
    if (/overdue|failed|absent|rejected|cancel|withdrawn|inactive|blocked|expired/.test(t)) return "bad";
    if (/due|pending|partial|out|unpaid|waiting/.test(t)) return "warn";
    return "";
  };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  // A cell that holds a small list (e.g. "Components & Status": one line per
  // fee component) is shown as a compact list inside the card.
  var listRows = function (cell) {
    var wrap = cell.firstElementChild;
    if (!wrap || cell.children.length !== 1 || wrap.children.length < 2) return null;
    var out = [];
    for (var i = 0; i < wrap.children.length; i++) {
      var r = wrap.children[i];
      if (r.children.length < 2) return null;
      out.push(Array.prototype.map.call(r.children, textOf).filter(Boolean));
    }
    return out;
  };
  var MONEY = /^(₹|rs\\.?|inr)\\s?[\\d,.]+\\s*(l|cr|k)?$|^-?[\\d,]+\\.\\d\\d$/i;
  var STATUS_WORD = /^(paid|pending|partial|overdue|due|unpaid|active|inactive|waived|cancelled|present|absent|approved|rejected)$/i;
  // The website opens a row's details as an extra row under it. On the phone
  // they come up as a popup; closing it closes the row on the website too.
  var detailSheet = function (row, cell, heads) {
    var key = textOf(row).slice(0, 80);
    if (cell.__etShown === key) return;
    cell.__etShown = key;
    closeSheet();
    var wrap = el("div", "edureone-sheet es-detail");
    var panel = el("div", "es-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.appendChild(el("div", "es-grab"));
    var head = el("div", "es-head");
    var ttl = el("div", "es-ttl");
    var tIn = null;
    for (var i = 0; i < row.cells.length && !tIn; i++) {
      var c = inner(row.cells[i]);
      if (c && textOf(c).length > 3 && !c.querySelector("button") && c.tagName !== "BUTTON") tIn = c;
    }
    var tk = tIn ? Array.prototype.filter.call(tIn.children, function (k) { return textOf(k); }) : [];
    ttl.appendChild(el("b", "", textOf(tk[0] || tIn) || "Details"));
    if (tk[1]) ttl.appendChild(el("small", "", textOf(tk[1])));
    head.appendChild(ttl);
    var x = el("button", "es-x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close");
    head.appendChild(x);
    panel.appendChild(head);
    var body = el("div", "es-dbody");
    Array.prototype.forEach.call(cell.children, function (n) {
      var cl = n.cloneNode(true);
      cl.querySelectorAll("[id]").forEach(function (k) { k.removeAttribute("id"); });
      body.appendChild(cl);
    });
    panel.appendChild(body);
    wrap.appendChild(panel);
    var toggle = row.querySelector("button[aria-expanded=true]");
    var shownAt = Date.now();
    var close = function () {
      closeSheet();
      if (toggle && toggle.isConnected && toggle.getAttribute("aria-expanded") === "true") toggle.click();
      cell.__etShown = "";
    };
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      if (Date.now() - shownAt < 400) return;
      if (e.target === wrap || e.target === x) close();
    });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
  };
  var renderTable = function (table, host, inDialog) {
    var heads = Array.prototype.map.call(table.querySelectorAll("thead th"), textOf);
    var rows = table.querySelectorAll("tbody tr");
    var sig = heads.join("|") + "#" + Array.prototype.map.call(rows, function (r) {
      var cb = checkboxIn(r);
      return textOf(r) + (cb ? (isChecked(cb) ? "1" : "0") + (cb.disabled ? "d" : "") : "");
    }).join("#") + (isChecked(checkboxIn(table.querySelector("thead"))) ? "A" : "");
    var box = table.__etBox;
    if (!box || !box.isConnected) {
      box = el("div", "et-list" + (inDialog ? " et-dialog" : ""));
      box.__src = table;
      box.__open = {};
      table.__etBox = box;
      host.parentNode.insertBefore(box, host);
    }
    if (box.getAttribute("data-sig") === sig) return;
    box.setAttribute("data-sig", sig);
    box.innerHTML = "";
    var find = function (re, not) { for (var i = 0; i < heads.length; i++) if (re.test(heads[i]) && !(not && not.test(heads[i]))) return i; return -1; };
    var skip = function (i) { return /^(#|s\\.?\\s?no\\.?|sl\\.?\\s?no\\.?|sr\\.?\\s?no\\.?)$/i.test(heads[i] || ""); };
    // The card's title: the person or thing the row is about.
    var titleCol = find(/^(student|student name|name|full name|employee|staff|teacher|title|institute name|book|item)$/i);
    if (titleCol < 0) titleCol = find(/student|name|component|fee head|particular|title|subject|description|reason|item|purpose|account|book/i, /\\b(no|number|id|code)\\b|&|father|mother|guardian/i);
    // The amount that matters most: what is still owed, else the amount.
    var amtCol = find(/balance|outstanding|payable|^due|due amount|net/i, /&|date|day/i);
    if (amtCol < 0) amtCol = find(/amount/i, /&/);
    if (amtCol < 0) amtCol = find(/total|paid|fee$|credit|debit|fine/i, /&|date/i);
    var statusCol = find(/^(status|payment status|fee status)$/i);
    if (statusCol < 0) statusCol = find(/status/i, /&|component/i);
    var subCols = [];
    heads.forEach(function (h, i) { if (/month|date|period|term|instal|day|time|pass no/i.test(h) && i !== titleCol && i !== amtCol) subCols.push(i); });
    var allCb = checkboxIn(table.querySelector("thead"));
    if (allCb) {
      var bar = el("div", "et-bar" + (isChecked(allCb) ? " et-sel" : ""));
      var c0 = el("span", "et-check"); c0.innerHTML = CHECK_SVG;
      bar.appendChild(c0); bar.appendChild(el("span", "", "Select all"));
      bar.addEventListener("click", function () { allCb.click(); setTimeout(schedule, 60); });
      box.appendChild(bar);
    }
    Array.prototype.forEach.call(rows, function (r, rowIndex) {
      var cells = r.cells;
      if (!cells || cells.length < 2) {
        // An opened row's details ("Show what X can do") come up as a popup.
        if (rowIndex > 0 && rows[rowIndex - 1].cells.length >= 2 && cells[0] && cells[0].children.length) {
          detailSheet(rows[rowIndex - 1], cells[0], heads);
          return;
        }
        if (textOf(r)) box.appendChild(el("div", "et-empty", textOf(r)));
        return;
      }
      var cb = checkboxIn(r);
      var card = el("div", "et-card" + (isChecked(cb) ? " et-sel" : "") + (cb && cb.disabled ? " et-off" : ""));
      if (cb) {
        var c = el("span", "et-check"); c.innerHTML = CHECK_SVG;
        card.appendChild(c);
        if (!cb.disabled) card.addEventListener("click", function (e) {
          if (e.target.closest("button")) return;
          cb.click();
          setTimeout(schedule, 60);
        });
      } else if (!inDialog) {
        // Rows that open something on the website (e.g. a gate pass) do the same here.
        // A row with a link (e.g. a student's name) opens that page; otherwise the row's own click.
        card.addEventListener("click", function (e) {
          if (e.target.closest("button")) return;
          var link = r.querySelector("a[href^='/']");
          if (link) window.__edureoneNavigate(link.pathname + link.search);
          else r.click();
        });
      }
      var main = el("div", "et-main"), head = el("div", "et-head"), titles = el("div", "et-titles"), side = el("div", "et-side");
      var used = {}, tCol = titleCol;
      if (tCol < 0 || !cells[tCol] || !textOf(cells[tCol])) {
        tCol = -1;
        for (var i = 0; i < cells.length; i++) if (!skip(i) && !checkboxIn(cells[i]) && textOf(cells[i]) && i !== amtCol && i !== statusCol && !listRows(cells[i])) { tCol = i; break; }
      }
      used[tCol] = 1;
      // "Kabir Jena" + "MPS/2027/10238" in one cell: name as the title, number below it.
      var tCell = cells[tCol], sub = [], tIn = inner(tCell), tKids = tIn ? Array.prototype.filter.call(tIn.children, function (k) { return textOf(k); }) : [];
      // A name that is itself a button (opens the person's details) makes the whole card open it.
      var nameBtn = tIn && tIn.tagName === "BUTTON" ? tIn : null;
      if (nameBtn) { tIn = inner(nameBtn); tKids = Array.prototype.filter.call(tIn.children, function (k) { return textOf(k); }); }
      if (!nameBtn && tKids.length >= 2 && tKids[0].tagName === "BUTTON" && tIn.querySelectorAll("button").length === 1) nameBtn = tKids[0];
      if (tIn && tKids.length >= 2 && !ownText(tIn) && (!tIn.querySelector("button") || nameBtn === tKids[0])) {
        titles.appendChild(el("div", "et-title", textOf(tKids[0]) || "—"));
        for (var k2 = 1; k2 < tKids.length; k2++) sub.push(textOf(tKids[k2]));
      } else {
        titles.appendChild(el("div", "et-title", textOf(tCell) || "—"));
      }
      var titleText = textOf(tCell);
      if (!nameBtn && tCell) tCell.querySelectorAll("button").forEach(function (b) { if (textOf(b) && titleText.indexOf(textOf(b)) === 0) nameBtn = b; });
      if (nameBtn && !cb && !inDialog) {
        card.addEventListener("click", function (e) { if (!e.target.closest("button")) { e.stopImmediatePropagation(); pressButton(nameBtn); } }, true);
      }
      subCols.forEach(function (i) { if (cells[i] && textOf(cells[i]) && !used[i]) { sub.push(textOf(cells[i])); used[i] = 1; } });
      if (sub.length) titles.appendChild(el("div", "et-sub", sub.join(" · ")));
      if (amtCol >= 0 && cells[amtCol] && textOf(cells[amtCol])) {
        var amt = el("div", "et-amt", textOf(cells[amtCol]));
        if (heads[amtCol] && !/^amount$/i.test(heads[amtCol])) amt.insertBefore(el("small", "", heads[amtCol]), amt.firstChild);
        side.appendChild(amt);
        used[amtCol] = 1;
      }
      if (statusCol >= 0 && cells[statusCol] && textOf(cells[statusCol])) {
        var sc = cells[statusCol], st = textOf(sc), stNote = "";
        if (sc.children.length > 1) {
          st = textOf(sc.children[0]);
          stNote = Array.prototype.slice.call(sc.children, 1).map(textOf).filter(Boolean).join(" ");
        }
        side.appendChild(el("span", "et-pill " + pillTone(st), st));
        if (stNote) side.appendChild(el("div", "et-note", stNote));
        used[statusCol] = 1;
      }
      head.appendChild(titles);
      if (side.childNodes.length) head.appendChild(side);
      main.appendChild(head);
      var grid = el("div", "et-grid"), lists = [], btns = el("div", "et-btns");
      for (var j = 0; j < cells.length; j++) {
        var cell = cells[j];
        cell.querySelectorAll("button:not([role=checkbox])").forEach(function (bt) {
          var label = textOf(bt) || bt.getAttribute("title") || bt.getAttribute("aria-label") || iconLabel(bt);
          if (!label || bt === nameBtn) return;
          var b = el("button", "", label);
          b.type = "button";
          b.disabled = bt.disabled;
          b.addEventListener("click", function (e) { e.stopPropagation(); pressButton(bt); });
          btns.appendChild(b);
        });
        if (used[j] || skip(j) || checkboxIn(cell) || !textOf(cell) || cell.querySelector("button")) continue;
        // A round avatar with initials ("A") says nothing on a card.
        if (textOf(cell).length <= 3 && cell.querySelector(".rounded-full") && !heads[j]) continue;
        var lr = listRows(cell);
        if (lr) { lists.push({ head: heads[j], rows: lr }); continue; }
        var item = el("div"), info = cellInfo(cell);
        item.appendChild(el("span", "", heads[j] || ""));
        if (info.kind === "chips") {
          var chipBox = el("b", "et-chips");
          info.parts.forEach(function (p) { chipBox.appendChild(el("i", "et-chip", p)); });
          item.appendChild(chipBox);
        } else item.appendChild(el("b", "", cellText(cell)));
        if (cellText(cell).length > 22) item.className = "et-wide";
        grid.appendChild(item);
      }
      if (grid.childNodes.length) main.appendChild(grid);
      lists.forEach(function (L, li) {
        var wrap = el("div", "et-sublist"), key = rowIndex + ":" + li, open = !!box.__open[key], SHOW = 3;
        if (L.head) wrap.appendChild(el("div", "et-shead", L.head));
        L.rows.forEach(function (parts, n) {
          if (!open && n >= SHOW) return;
          var row = el("div", "et-srow"), name = [], money = "", pill = "";
          parts.forEach(function (p) { if (!money && MONEY.test(p)) money = p; else if (!pill && STATUS_WORD.test(p)) pill = p; else name.push(p); });
          row.appendChild(el("span", "", name.join(" · ") || "—"));
          if (pill) row.appendChild(el("span", "et-pill " + pillTone(pill), pill));
          if (money) row.appendChild(el("b", "", money));
          wrap.appendChild(row);
        });
        if (L.rows.length > SHOW) {
          var more = el("button", "et-more", open ? "Show less" : "Show all " + L.rows.length);
          more.type = "button";
          more.addEventListener("click", function (e) {
            e.stopPropagation();
            box.__open[key] = !open;
            box.removeAttribute("data-sig");
            renderTable(table, host, inDialog);
          });
          wrap.appendChild(more);
        }
        main.appendChild(wrap);
      });
      if (btns.childNodes.length) main.appendChild(btns);
      card.appendChild(main);
      box.appendChild(card);
    });
  };
  // A row's own button. Menus ("...") open on pointer down, as a sheet at the bottom.
  var pressButton = function (bt) {
    if (bt.getAttribute("aria-haspopup") === "menu") {
      document.documentElement.classList.add("edureone-rowmenu");
      bt.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" }));
      var watch = function () {
        if (bt.getAttribute("aria-expanded") === "true" || q("[role=menu]")) { setTimeout(watch, 300); return; }
        document.documentElement.classList.remove("edureone-rowmenu");
      };
      setTimeout(watch, 400);
      return;
    }
    bt.click();
  };
  // Icon-only buttons (eye, pencil, bin...) get a word on the phone cards.
  var ICON_WORDS = [["eye", "View"], ["pencil", "Edit"], ["pen", "Edit"], ["trash", "Delete"], ["download", "Download"],
    ["printer", "Print"], ["ellipsis", "Actions"], ["file-text", "Details"], ["send", "Send"], ["check", "Approve"], ["x", "Reject"], ["ban", "Block"]];
  var iconLabel = function (bt) {
    var svg = bt.querySelector("svg");
    var cls = svg ? String(svg.getAttribute("class") || "") : "";
    for (var i = 0; i < ICON_WORDS.length; i++) if (cls.indexOf("lucide-" + ICON_WORDS[i][0]) >= 0) return ICON_WORDS[i][1];
    return "";
  };
  var tableCards = function () {
    var tables = document.querySelectorAll("main table, [role=dialog] table");
    for (var i = 0; i < tables.length; i++) {
      var t = tables[i];
      var dlg = !!t.closest("[role=dialog]");
      var host = t.__etHost;
      if (!host || !host.isConnected) {
        // The scrolling box around the table (it may be a few levels up, e.g.
        // overflow-x-auto > min-w-[800px] > table). Hidden together with it.
        host = t;
        for (var up = t.parentElement, k = 0; up && k < 4 && up.tagName !== "MAIN"; up = up.parentElement, k++) {
          var ox = getComputedStyle(up).overflowX;
          if (/overflow/.test(up.className) || ox === "auto" || ox === "scroll") {
            if (up.querySelectorAll("table").length === 1 && textOf(up) === textOf(t)) host = up;
            break;
          }
        }
        t.__etHost = host;
      }
      if (t.getAttribute("data-edureone-cards") !== "1") {
        var cols = t.querySelectorAll("thead th").length;
        // A wide table with only a "nothing found" row also becomes a card.
        var filled = t.querySelector("tbody tr td+td") || (cols >= 3 && t.querySelector("tbody tr td[colspan]"));
        if (!filled) continue;
        var room = (q("main") || document.body).clientWidth;
        var wide = t.scrollWidth > host.clientWidth + 4 || t.offsetWidth > room + 4 || cols >= 5 || !!checkboxIn(t.querySelector("tbody"));
        if (!wide) continue;
        t.setAttribute("data-edureone-cards", "1");
        host.classList.add("edureone-hidden");
        // A fixed desktop width around the table (min-w-[720px]) is not needed for cards.
        for (var mw = t.parentElement, n = 0; mw && n < 4 && mw.tagName !== "MAIN"; mw = mw.parentElement, n++) {
          if (/min-w-\\[/.test(mw.className)) mw.style.minWidth = "0";
        }
      }
      renderTable(t, host, dlg);
    }
  };

  /* ---- "Quick actions" buttons: tiles with the icon above a sentence-case word ---- */
  var quickActions = function () {
    document.querySelectorAll("main .grid.grid-cols-2:not(.eq-acts)").forEach(function (g) {
      var lab = g.previousElementSibling;
      if (!lab || !/^quick actions$/i.test(textOf(lab))) return;
      g.classList.add("eq-acts");
      lab.classList.add("eq-acts-h");
    });
    document.querySelectorAll("main .eq-acts>button").forEach(function (b) {
      for (var i = 0; i < b.childNodes.length; i++) {
        var t = b.childNodes[i];
        if (t.nodeType !== 3) continue;
        var v = t.nodeValue || "";
        if (v === v.toUpperCase() && /[A-Z]{2}/.test(v)) {
          var w = v.toLowerCase().replace(/\\b(id|tc)\\b/g, function (m) { return m.toUpperCase(); });
          t.nodeValue = w.charAt(0).toUpperCase() + w.slice(1);
        }
      }
    });
  };

  /* ---- timetable: one day at a time ---- */
  // Phone views whose page part was removed (e.g. another tab was opened) go too.
  var dropOrphans = function () {
    var boxes = document.querySelectorAll(".tt-box,.et-list");
    for (var i = 0; i < boxes.length; i++) {
      var src = boxes[i].__src;
      if (!src || !src.isConnected) boxes[i].remove();
    }
  };
  var timetable = function () {
    dropOrphans();
    var grids = document.querySelectorAll("main div.grid");
    for (var g = 0; g < grids.length; g++) {
      var grid = grids[g], first = grid.firstElementChild;
      if (!first || textOf(first).toLowerCase() !== "period") continue;
      var m = (grid.style.gridTemplateColumns || "").match(/repeat\\((\\d+)/);
      var D = m ? +m[1] : 0;
      if (!D) continue;
      var host = grid.parentElement;
      var kids = grid.children, heads = [], today = 0;
      for (var i = 1; i <= D; i++) {
        var h = textOf(kids[i]);
        if (/today/i.test(h)) today = i - 1;
        heads.push(h.replace(/today/i, "").trim());
      }
      var box = grid.__ttBox;
      if (!box || !box.isConnected) {
        box = el("div", "tt-box");
        box.setAttribute("data-day", String(today));
        box.__src = grid;
        grid.__ttBox = box;
        host.parentNode.insertBefore(box, host);
        host.classList.add("edureone-hidden");
      }
      var day = +box.getAttribute("data-day") || 0;
      if (day >= D) day = 0;
      var sig = day + "#" + textOf(grid);
      if (box.getAttribute("data-sig") === sig) continue;
      box.setAttribute("data-sig", sig);
      box.innerHTML = "";
      var chips = el("div", "tt-days");
      heads.forEach(function (h, idx) {
        var c = el("button", "tt-day" + (idx === day ? " on" : ""), h + (idx === today && /today/i.test(textOf(kids[idx + 1])) ? " · Today" : ""));
        c.type = "button";
        c.addEventListener("click", (function (ix, bx) { return function () { bx.setAttribute("data-day", String(ix)); schedule(); }; })(idx, box));
        chips.appendChild(c);
      });
      box.appendChild(chips);
      var list = el("div", "tt-list");
      for (var r = D + 1; r + D < kids.length + 1 && r < kids.length; r += D + 1) {
        var timeCell = kids[r], cell = kids[r + 1 + day];
        if (!timeCell || !cell) break;
        var row = el("div", "tt-row");
        var time = el("div", "tt-time");
        var spans = timeCell.querySelectorAll("span");
        time.appendChild(document.createTextNode(textOf(spans[0] || timeCell)));
        if (spans[1]) time.appendChild(el("span", "", textOf(spans[1])));
        row.appendChild(time);
        var inner = cell.querySelector(".rounded-xl");
        if (inner) {
          var clone = inner.cloneNode(true);
          clone.classList.remove("border", "edureone-tap");
          clone.classList.add("tt-slot");
          row.appendChild(clone);
        } else {
          row.appendChild(el("div", "tt-free", "Free"));
        }
        list.appendChild(row);
      }
      box.appendChild(list);
    }
  };

  /* ---- side menu -> the app's Modules screen ---- */
  // The portal filters its side menu by the person's roles and permissions,
  // which each school sets freely. Reading it (instead of a fixed list) keeps
  // the app in step with whatever this person may open.
  var menuItems = [], menuKey = "", scanning = false;
  var SKIP_MENU = /^\\/(profile|login|logout)?$/;
  var readMenuNow = function () {
    var root = q(".app-mobile-sidebar") || q("[data-sidebar=sidebar]");
    if (!root) return false;
    var groups = [], seen = {}, flat = [];
    var addGroup = function (label, scope) {
      var items = [];
      scope.querySelectorAll("a[href^='/']").forEach(function (a) {
        var p = a.pathname, t = textOf(a);
        if (!t || SKIP_MENU.test(p) || seen[p]) return;
        seen[p] = 1;
        items.push({ title: t.slice(0, 60), path: p + (a.search || "") });
      });
      if (items.length) { groups.push({ label: (label || "Menu").slice(0, 40), items: items }); flat = flat.concat(items); }
    };
    var gs = root.querySelectorAll("[data-sidebar=group]");
    if (gs.length) gs.forEach(function (g) { addGroup(textOf(q("[data-sidebar=group-label]", g)), g); });
    else addGroup("Menu", root);
    if (!flat.length) return false;
    menuItems = flat;
    post({ type: "menu", groups: groups });
    return true;
  };
  var sessionKey = function () {
    try { return (localStorage.getItem("access_token") || "") + "|" + (localStorage.getItem("active_institute_uuid") || ""); } catch (e) { return ""; }
  };
  var PRE_SIGN_IN = /^\\/($|login|signup|forgot|otp|verify|reset|select-institute|select-student)/;
  // Opens the side menu out of sight for a moment, reads it, closes it.
  window.__edureoneReadMenu = function (force) {
    if (scanning || PRE_SIGN_IN.test(location.pathname)) return;
    var key = sessionKey();
    if (!key || key === "|" || (!force && key === menuKey)) return;
    if (menuOpen()) { if (readMenuNow()) menuKey = key; return; }
    if (q("[role=dialog][data-state=open],[role=alertdialog],.edureone-sheet,.edureone-confirm")) return;
    var t = q(".app-topbar [data-sidebar=trigger]");
    if (!t) return;
    scanning = true;
    document.documentElement.classList.add("edureone-scan");
    t.click();
    var tries = 0;
    var finish = function () {
      closeMenu();
      setTimeout(function () { document.documentElement.classList.remove("edureone-scan"); scanning = false; schedule(); }, 250);
    };
    var poll = function () {
      tries++;
      if (q(".app-mobile-sidebar") && readMenuNow()) { menuKey = key; finish(); return; }
      if (tries > 12) { finish(); return; }
      setTimeout(poll, 150);
    };
    setTimeout(poll, 200);
  };
  window.__edureoneOpenMenu = function () { openMenu(); };

  /* ---- dashboard: Quick access to the person's own modules ---- */
  var buildQuick = function () {
    var box = el("div", "eh-box");
    box.id = "edureone-home";
    box.setAttribute("data-sig", menuItems.map(function (m) { return m.path; }).join("|"));
    box.appendChild(el("div", "eh-heading eh-first", "Quick access"));
    var panel = el("div", "eh-panel open");
    var picks = menuItems.filter(function (m) { return !/dashboard/i.test(m.path); }).slice(0, 7);
    picks.forEach(function (it) {
      var t = el("button", "eh-tile eh-a");
      t.type = "button";
      t.innerHTML = '<span class="eh-ic">' + svgOf(iconFor(it.title)) + "</span>";
      t.appendChild(el("span", "eh-label", it.title));
      t.addEventListener("click", function () { window.__edureoneNavigate(it.path); });
      panel.appendChild(t);
    });
    var all = el("button", "eh-tile eh-b");
    all.type = "button";
    all.innerHTML = '<span class="eh-ic">' + svgOf("grid") + "</span>";
    all.appendChild(el("span", "eh-label", "All modules"));
    all.addEventListener("click", function () { post({ type: "openModules" }); });
    panel.appendChild(all);
    box.appendChild(panel);
    box.appendChild(el("div", "eh-heading", "Overview"));
    return box;
  };
  var homeSections = function () {
    if (!/^\\/((teacher|super|admin)\\/)?dashboard(\\/|$)/.test(location.pathname) || !menuItems.length) {
      // Only on the dashboard: other pages reuse the same main area.
      var old = document.getElementById("edureone-home");
      if (old) old.remove();
      return;
    }
    var m = q("main");
    if (!m) return;
    var box = document.getElementById("edureone-home");
    // Above the dashboard's first grid of cards (never inside our own tiles).
    var first = null, grids = m.querySelectorAll(".grid");
    for (var i = 0; i < grids.length && !first; i++) if (!grids[i].closest("#edureone-home")) first = grids[i];
    if (!first) for (var c = m.firstElementChild; c && !first; c = c.nextElementSibling) if (c !== box) first = c;
    if (!first || !first.parentNode) return;
    var sig = menuItems.map(function (x) { return x.path; }).join("|");
    if (box && box.nextElementSibling === first && box.getAttribute("data-sig") === sig) return;
    if (box) box.remove();
    first.parentNode.insertBefore(buildQuick(), first);
  };

  /* ---- "Choose your institute": mark the branch picked in the app ---- */
  var markBranch = function () {
    if (location.pathname !== "/select-institute" || !brand.branch) return;
    if (q(".edureone-chosen")) return;
    var want = brand.branch.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!want) return;
    var names = document.querySelectorAll("main .truncate");
    for (var i = 0; i < names.length; i++) {
      var got = textOf(names[i]).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!got || (got.indexOf(want) < 0 && want.indexOf(got) < 0)) continue;
      var card = names[i].closest(".rounded-xl,.rounded-lg,[class*=border]") || names[i].parentNode;
      card.classList.add("edureone-chosen");
      var tag = el("span", "edureone-chosen-tag", "Branch chosen in the app");
      card.insertBefore(tag, card.firstChild);
      card.scrollIntoView({ block: "center" });
      return;
    }
  };

  var ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4"/>',
    clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 13.5L17 22l-5-3-5 3 1.5-8.5"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
    rupee: '<path d="M6 3h12M6 8h12M15 21L6 13h3a5 5 0 0 0 0-10"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
    mega: '<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    plane: '<path d="M10.5 13.5L3 11l1.5-1.5 8 1 4-4a2 2 0 0 1 3 3l-4 4 1 8L15 23l-2.5-7.5-3 3V21l-1.5 1-1-3.5L3.5 17l1-1.5h2.5z"/>',
    lib: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3"/><circle cx="8" cy="14.5" r="1"/><circle cx="16" cy="14.5" r="1"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
    cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    cap: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14M2 20h20M13 4.6V20H5V6.6a2 2 0 0 1 1.5-1.9l4-1A2 2 0 0 1 13 4.6zM10 12v.01"/>'
  };
  var ICON_FOR = [[/attendance/i, "check"], [/timetable|schedule/i, "clock"], [/assignment|homework/i, "clip"],
    [/exam|result|mark|grade/i, "award"], [/lesson|syllabus/i, "book"], [/material|document|dms|file/i, "file"],
    [/fee|payment|collection|transaction|account|finance|wallet|expense|payroll/i, "rupee"],
    [/student|admission|staff|teacher|employee|user|enquir/i, "users"], [/notice|announcement|notification/i, "mega"],
    [/leave/i, "plane"], [/library/i, "lib"], [/transport|bus/i, "bus"], [/gallery|photo/i, "image"],
    [/calendar|event|holiday/i, "cal"], [/class|section|subject|course/i, "cap"], [/audit|report|analytics/i, "chart"],
    [/gate|visitor/i, "door"], [/setting|config|role|permission/i, "gear"]];
  var iconFor = function (title) {
    for (var i = 0; i < ICON_FOR.length; i++) if (ICON_FOR[i][0].test(title)) return ICON_FOR[i][1];
    return "grid";
  };
  var svgOf = function (name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || "") + "</svg>";
  };

  /* ---- tabs that need two lines: one "choose" button instead ---- */
  var CHEVRON = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>';
  var activateTab = function (tab) {
    // Radix tabs switch on mouse-down (and keyboard), not on a plain click().
    tab.focus();
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    tab.click();
    setTimeout(schedule, 60);
  };
  var openTabSheet = function (tl) {
    closeSheet();
    var wrap = el("div", "edureone-sheet");
    var panel = el("div", "es-panel");
    panel.setAttribute("role", "dialog");
    panel.appendChild(el("div", "es-grab"));
    var head = el("div", "es-head");
    head.appendChild(el("div", "es-kicker", "Show"));
    var x = el("button", "es-x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close");
    head.appendChild(x);
    panel.appendChild(head);
    var list = el("div", "es-list");
    tl.querySelectorAll("[role=tab]").forEach(function (tab) {
      if (tab.disabled || tab.hasAttribute("data-disabled")) return;
      var on = tab.getAttribute("aria-selected") === "true" || tab.getAttribute("data-state") === "active";
      var b = el("button", on ? "on" : "", textOf(tab) || "Tab");
      b.type = "button";
      b.addEventListener("click", function () { closeSheet(); activateTab(tab); });
      list.appendChild(b);
    });
    panel.appendChild(list);
    wrap.appendChild(panel);
    var shownAt = Date.now();
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      if (Date.now() - shownAt < 400) return;
      if (e.target === wrap || e.target === x) closeSheet();
    });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
  };
  // Tab strips made of plain buttons (e.g. Regular / Summer / Additional
  // timetable) scroll sideways on a phone: treat them like real tab lists.
  var markButtonTabs = function () {
    document.querySelectorAll("main div.overflow-x-auto").forEach(function (d) {
      if (d.getAttribute("role") === "tablist" && !d.hasAttribute("data-et-tabs")) return;
      var kids = d.children;
      if (kids.length < 2) return;
      for (var i = 0; i < kids.length; i++) if (kids[i].tagName !== "BUTTON" || !/rounded-t-md/.test(kids[i].className)) return;
      d.setAttribute("role", "tablist");
      d.setAttribute("data-et-tabs", "1");
      for (var j = 0; j < kids.length; j++) {
        kids[j].setAttribute("role", "tab");
        kids[j].setAttribute("aria-selected", /text-muted-foreground/.test(kids[j].className) ? "false" : "true");
      }
    });
  };
  var tabSelects = function () {
    markButtonTabs();
    var lists = document.querySelectorAll("main [role=tablist]");
    for (var i = 0; i < lists.length; i++) {
      var tl = lists[i];
      if (tl.closest("[role=dialog]")) continue;
      var tabs = tl.querySelectorAll("[role=tab]");
      if (!tabs.length) continue;
      if (!tl.__tsel) {
        if (tabs.length < 3) continue;
        var wraps = tl.scrollWidth > tl.clientWidth + 2;
        for (var k = 1; k < tabs.length && !wraps; k++) if (tabs[k].offsetTop > tabs[0].offsetTop + 4) wraps = true;
        if (!wraps) continue;
        var btn = el("button", "tsel");
        btn.type = "button";
        btn.addEventListener("click", (function (list) { return function () { openTabSheet(list); }; })(tl));
        tl.parentNode.insertBefore(btn, tl);
        tl.__tsel = btn;
        tl.classList.add("edureone-hidden");
      }
      var active = null;
      for (var j = 0; j < tabs.length && !active; j++) if (tabs[j].getAttribute("aria-selected") === "true" || tabs[j].getAttribute("data-state") === "active") active = tabs[j];
      var label = textOf(active || tabs[0]);
      if (tl.__tsel.getAttribute("data-label") !== label) {
        tl.__tsel.setAttribute("data-label", label);
        tl.__tsel.innerHTML = "";
        var txt = el("span");
        txt.appendChild(el("small", "", "Showing"));
        txt.appendChild(document.createTextNode(label));
        tl.__tsel.appendChild(txt);
        tl.__tsel.insertAdjacentHTML("beforeend", CHEVRON);
      }
    }
    // Buttons whose tab list went away go too.
    document.querySelectorAll(".tsel").forEach(function (b) {
      var keep = false;
      lists.forEach(function (tl) { if (tl.__tsel === b) keep = true; });
      if (!keep) b.remove();
    });
  };

  /* ---- the branch picked in the app = the institute the portal shows ---- */
  // On a computer the institute is chosen in the portal's top bar; the phone
  // layout hides that selector, so a super admin stayed on "all schools" and
  // modules failed to load. The app selects the picked branch the same way
  // the portal's selector does (POST /auth/select-institute, then the
  // person's role and permissions in that institute), then opens its home.
  var TRY_KEY = "edureone.app.institute-try";
  var busy = null, selecting = false;
  var showBusy = function (text) {
    if (busy || !document.body) return;
    busy = el("div", "edureone-busy");
    busy.appendChild(el("i"));
    busy.appendChild(el("span", "", text));
    document.body.appendChild(busy);
  };
  var hideBusy = function () { if (busy) { busy.remove(); busy = null; } };
  var note = function (text) {
    if (!document.body) return;
    var n = el("div", "edureone-note", text);
    document.body.appendChild(n);
    setTimeout(function () { n.remove(); }, 6000);
  };
  var homeFor = function (role) {
    role = String(role || "").toUpperCase();
    if (role === "SUPER_ADMIN") return "/super/dashboard";
    if (role === "TEACHER" || role === "PROFESSOR") return "/teacher/dashboard";
    return "/dashboard";
  };
  var mainRole = function (codes, fallback) {
    var list = (Array.isArray(codes) ? codes : []).map(function (c) { return String(c || "").trim().toUpperCase(); }).filter(Boolean);
    if (list.indexOf("TEACHER") >= 0) return "TEACHER";
    var c = list[0] || String(fallback || "ADMIN").toUpperCase();
    var k = c.replace(/[^A-Z0-9]/g, "");
    if (k === "COORDINATOR" || k === "COORDINATORROLE") return "COORDINATOR";
    if (["ACCOUNTHEAD", "ACCOUNTHEADROLE", "ACCOUNTSHEAD", "ACCOUNTSHEADROLE"].indexOf(k) >= 0) return "ACCOUNTS_HEAD";
    return c;
  };
  var instId = function (m) { return m && (m.institute_uuid || m.uuid || m.id); };
  // No branch known to the app (e.g. a school whose branches are not listed
  // yet): show the portal's own institute selector in the top bar instead,
  // for super admins who have not picked one.
  var showPicker = function () {
    var user = null, current = "";
    try { user = JSON.parse(localStorage.getItem("user") || "null"); current = localStorage.getItem("active_institute_uuid") || ""; } catch (e) { return; }
    if (!user) return;
    var role = String(user.role_code || user.role || "").toUpperCase();
    var superAdmin = !!user.is_super_admin || role === "SUPER_ADMIN" || role === "SUPERADMIN";
    var list = document.querySelectorAll(".app-topbar button[role=combobox]");
    var shown = false;
    for (var i = 0; i < list.length; i++) {
      if (/\\d{4}/.test(textOf(list[i]))) continue;
      var on = superAdmin && (!current || current === "__all__");
      list[i].classList.toggle("edureone-show", on);
      shown = shown || on;
    }
    document.documentElement.classList.toggle("eapp-picker", shown);
  };
  var ensureInstitute = function () {
    var want = brand.institute, api = brand.api;
    if (!want || !api) { showPicker(); return; }
    if (selecting) return;
    var p = location.pathname;
    if (/^\\/(login|signup|forgot|otp|verify|reset|select-student)/.test(p)) {
      if (/^\\/login/.test(p)) { try { sessionStorage.removeItem(TRY_KEY); } catch (e) {} }
      return;
    }
    var token = null, user = null, current = "";
    try {
      token = localStorage.getItem("access_token");
      user = JSON.parse(localStorage.getItem("user") || "null");
      current = localStorage.getItem("active_institute_uuid") || "";
    } catch (e) { return; }
    if (!token || !user || user.account_type === "student") return;
    if ((current || user.selected_institute_uuid) === want) return;
    var tried = null;
    try { tried = sessionStorage.getItem(TRY_KEY); } catch (e) {}
    if (tried === want) return;
    try { sessionStorage.setItem(TRY_KEY, want); } catch (e) {}
    var role = String(user.role_code || user.role || "").toUpperCase();
    var superAdmin = !!user.is_super_admin || ["SUPERADMIN", "SUPER_ADMIN", "SUPER ADMIN"].indexOf(role) >= 0;
    var memberships = Array.isArray(user.institutes) ? user.institutes : [];
    var mine = memberships.filter(function (m) { return instId(m) === want; })[0] || null;
    if (!superAdmin && memberships.length && !mine) {
      note("Your login is not linked to " + (brand.branch || "this branch") + ". Showing the branch your login belongs to. Use Switch branch in More to pick another.");
      return;
    }
    selecting = true;
    showBusy("Opening " + (brand.branch || "your branch") + "\u2026");
    if (superAdmin) {
      // Same as the portal: keep the all-schools session to return to.
      try {
        if (!sessionStorage.getItem("edureone.superadmin.global.session")) {
          sessionStorage.setItem("edureone.superadmin.global.session", JSON.stringify({ accessToken: token, refreshToken: localStorage.getItem("refresh_token") }));
        }
      } catch (e) {}
    }
    var body = mine && mine.membership_uuid && !superAdmin ? { membership_uuid: mine.membership_uuid } : { institute_uuid: want };
    // An app opened after a while has an expired access token: renew it with
    // the refresh token (as the portal does) and try once more.
    var renew = function () {
      var rt = localStorage.getItem("refresh_token");
      if (!rt) return Promise.reject(new Error("no refresh token"));
      return fetch(api + "/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refresh_token: rt })
      }).then(function (r) {
        if (!r.ok) throw new Error("refresh " + r.status);
        return r.json();
      }).then(function (res) {
        if (!res.access_token) throw new Error("refresh: no token");
        token = res.access_token;
        localStorage.setItem("access_token", token);
        if (res.refresh_token) localStorage.setItem("refresh_token", res.refresh_token);
        if (superAdmin) {
          try {
            sessionStorage.setItem("edureone.superadmin.global.session", JSON.stringify({ accessToken: token, refreshToken: localStorage.getItem("refresh_token") }));
          } catch (e) {}
        }
      });
    };
    var pick = function (again) {
      return fetch(api + "/auth/select-institute", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (r.status === 401 && again) return renew().then(function () { return pick(false); });
        if (!r.ok) throw new Error("select-institute " + r.status);
        return r.json();
      });
    };
    pick(true).then(function (res) {
      var t2 = res.access_token || token;
      var id = res.institute_uuid || want;
      return fetch(api + "/authorization/context", { headers: { Authorization: "Bearer " + t2, "X-Institute-UUID": id } })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; })
        .then(function (ctx) {
          ctx = ctx || {};
          var codes = ctx.role_codes || res.role_codes || (mine && mine.roles ? mine.roles.map(function (x) { return x.role_code; }) : null) || user.role_codes;
          var pr = mainRole(codes, user.role_code || user.role);
          var next = Object.assign({}, user, {
            role: pr, role_code: pr, role_codes: codes || [pr],
            permissions: ctx.permissions || res.permissions || [],
            role_permissions: ctx.role_permissions || [],
            temporary_permissions: ctx.temporary_permissions || [],
            override_allowed_permissions: ctx.override_allowed_permissions || [],
            override_denied_permissions: ctx.override_denied_permissions || [],
            staff_permissions: ctx.staff_permissions,
            selected_institute_uuid: id,
            active_institute: Object.assign({}, mine || {}, {
              institute_uuid: id,
              institute_name: res.institute_name || (mine && mine.institute_name) || brand.branch || "",
              membership_uuid: res.membership_uuid || (mine && mine.membership_uuid) || undefined
            })
          });
          if (res.access_token) localStorage.setItem("access_token", res.access_token);
          if (res.refresh_token) localStorage.setItem("refresh_token", res.refresh_token);
          localStorage.setItem("user", JSON.stringify(next));
          localStorage.setItem("edureone.auth.user", JSON.stringify(next));
          localStorage.setItem("active_institute_uuid", id);
          localStorage.setItem("auth-storage", JSON.stringify({ state: { instituteUUID: id }, version: 0 }));
          localStorage.setItem("institute-storage", JSON.stringify({ state: { activeInstituteId: id }, version: 0 }));
          location.replace(homeFor(pr));
        });
    }).catch(function (e) {
      selecting = false;
      hideBusy();
      note("Could not open " + (brand.branch || "the branch") + " automatically. Pick it from the institute list in the menu.");
      post({ type: "error", message: String(e) });
    });
  };

  /* ---- stay current: reload when the school deploys a new portal version ---- */
  // A new module (e.g. a new sidebar entry) arrives as a new portal build. The
  // page checks the live index.html on open, when the app comes back to the
  // front and every 5 minutes; if its main script changed, the page reloads
  // itself at a quiet moment (no typing, no popup or menu open).
  (function () {
    var KEY = "edureone.app.ver";
    var mainOf = function (html) {
      var m = /[/]assets[/]index-[A-Za-z0-9_-]+[.]js/.exec(html || "");
      return m ? m[0] : "";
    };
    var current = function () {
      var s = document.querySelector("script[type=module][src*='/assets/index-']");
      return s ? mainOf(s.getAttribute("src")) : "";
    };
    var pending = "", last = 0, hiddenAt = 0;
    var quiet = function () {
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
      if (document.querySelector("[role=dialog][data-state=open],[role=alertdialog],.edureone-sheet,.edureone-confirm")) return false;
      return document.visibilityState === "visible";
    };
    var apply = function () {
      if (!pending || !quiet()) return;
      try {
        if (sessionStorage.getItem(KEY) === pending) return; // tried once already; don't loop on a stale cache
        sessionStorage.setItem(KEY, pending);
      } catch (e) {}
      location.reload();
    };
    var check = function () {
      var now = Date.now();
      if (now - last < 20000) { apply(); return; }
      last = now;
      var mine = current();
      if (!mine || !window.fetch) return;
      fetch(location.origin + "/?_v=" + now, { cache: "no-store", credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.text() : ""; })
        .then(function (html) {
          var live = mainOf(html);
          if (live && live !== mine) { pending = live; apply(); }
        })
        .catch(function () {});
    };
    var resume = function (away) {
      // Back after a long break: fresh page, so menus and data are current.
      if (away > 30 * 60 * 1000 && quiet()) { location.reload(); return; }
      last = 0;
      check();
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt) { var away = Date.now() - hiddenAt; hiddenAt = 0; resume(away); }
    });
    // The app tells the page when it returns to the front (Android WebViews
    // don't always fire visibilitychange).
    window.__edureoneResume = function (away) { hiddenAt = 0; resume(away || 0); };
    setInterval(function () { if (document.visibilityState === "visible") check(); }, 5 * 60 * 1000);
    setInterval(function () { if (pending) apply(); }, 15000);
    if (document.readyState === "complete") setTimeout(check, 4000);
    else window.addEventListener("load", function () { setTimeout(check, 4000); });
  })();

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
    // While the menu is read out of sight it does not count as covering the page.
    // Only something that really covers the page counts: a small popover next to
    // a button, or a dialog left hidden in the page, keeps the tab bar.
    var overlay = false;
    if (!scanning) {
      if (q(".app-mobile-sidebar[data-state=open],.edureone-sheet,.edureone-confirm")) overlay = true;
      else document.querySelectorAll("[role=dialog][data-state=open],[role=alertdialog][data-state=open]").forEach(function (d) {
        if (overlay || d.closest("[data-radix-popper-content-wrapper]")) return;
        var r = d.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== "hidden") overlay = true;
      });
    }
    if (overlay !== lastOverlay) { lastOverlay = overlay; post({ type: "overlay", open: overlay }); }
    var dark = document.documentElement.classList.contains("dark");
    if (dark !== lastDark && document.body) { lastDark = dark; post({ type: "theme", dark: dark, bg: bgColor() }); }
    ensureBrand();
    fixMenuIcon();
    hideCards();
    timetable();
    tableCards();
    quickActions();
    if (menuOpen() && !scanning) readMenuNow();
    markKpis();
    homeSections();
    markBranch();
    tabSelects();
    ensureInstitute();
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
    childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "class", "disabled", "aria-checked", "checked"]
  });
  window.addEventListener("load", schedule);

  /* ---- back: the app keeps its own list of pages ---- */
  // The browser history of a single-page portal also holds login and student
  // selection steps that bounce straight back, which made back gestures loop.
  // The app goes back through the pages the person actually saw instead.
  var STACK_KEY = "edureone.app.stack";
  var stack = [];
  try { stack = JSON.parse(sessionStorage.getItem(STACK_KEY) || "[]") || []; } catch (e) {}
  var saveStack = function () { try { sessionStorage.setItem(STACK_KEY, JSON.stringify(stack)); } catch (e) {} };
  var SKIP_PAGES = /^\\/($|login|select-student|select-institute|forgot|otp|verify)/;
  var trackPage = function (p) {
    if (SKIP_PAGES.test(p)) { if (/^\\/login/.test(p)) stack = []; saveStack(); return; }
    if (stack.length > 1 && stack[stack.length - 2] === p) stack.pop();
    else if (stack[stack.length - 1] !== p) stack.push(p);
    if (stack.length > 30) stack = stack.slice(-30);
    saveStack();
  };
  var canBack = function () { return stack.length > 1; };
  window.__edureoneBack = function () {
    if (closeMenu()) return true;
    if (q(".edureone-sheet")) { closeSheet(); return true; }
    if (!canBack()) return false;
    stack.pop();
    saveStack();
    var to = stack[stack.length - 1];
    var idx = (history.state && typeof history.state.idx === "number") ? history.state.idx : 0;
    history.replaceState({ usr: null, key: Math.random().toString(36).slice(2, 10), idx: idx }, "", to);
    window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    return true;
  };
  if (brand.edgeBack) {
    var eb = null, arrow = null;
    var dropArrow = function () { if (arrow) { arrow.remove(); arrow = null; } };
    document.addEventListener("touchstart", function (e) {
      eb = null;
      if (e.touches.length !== 1 || e.touches[0].clientX > 22 || !canBack()) return;
      if (q("[role=dialog][data-state=open],[role=alertdialog],[role=menu],.edureone-sheet,.edureone-confirm")) return;
      eb = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 };
    }, { passive: true, capture: true });
    document.addEventListener("touchmove", function (e) {
      if (!eb || !e.touches.length) return;
      var dx = e.touches[0].clientX - eb.x, dy = Math.abs(e.touches[0].clientY - eb.y);
      if (dy > 40 && dy > dx) { eb = null; dropArrow(); return; }
      eb.dx = dx;
      if (dx > 8) {
        if (!arrow) {
          arrow = document.createElement("div");
          arrow.className = "edureone-back";
          arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"></path></svg>';
          document.body.appendChild(arrow);
        }
        arrow.style.top = (eb.y - 22) + "px";
        arrow.style.transform = "translateX(" + Math.min(dx, 90) * 0.7 + "px)";
        arrow.style.opacity = String(Math.min(1, dx / 80));
        arrow.classList.toggle("go", dx > 80);
      }
    }, { passive: true, capture: true });
    var endBack = function () {
      if (eb && eb.dx > 80) window.__edureoneBack();
      eb = null;
      dropArrow();
    };
    document.addEventListener("touchend", endBack, { passive: true, capture: true });
    document.addEventListener("touchcancel", function () { eb = null; dropArrow(); }, { passive: true, capture: true });
  }

  /* ---- route changes ---- */
  var lastPath = null;
  var reportRoute = function () {
    var p = location.pathname || "/";
    // The student login is not part of the staff app.
    if (p === "/login/student") { location.replace("/login"); return; }
    if (p === lastPath) return;
    lastPath = p;
    document.documentElement.setAttribute("data-edureone-page", (p.split("/")[1] || "home").replace(/[^a-z0-9-]/gi, ""));
    closeMenu();
    trackPage(p);
    post({ type: "route", path: p, title: document.title, canBack: canBack() });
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
  setInterval(function () { reportSession(); reportRoute(); window.__edureoneReadMenu(false); }, 1500);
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
    var page = (location.pathname.split("/").pop() || "edureone").replace(/[^a-z0-9-]/gi, "") || "edureone";
    return page + "-" + new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-") + extFor(mime);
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
  // The shell calls this when the page tries to navigate to a blob: / data: file.
  window.__edureoneSendBlob = function (href) { sendBlob(href, null); };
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
  // window.open("") + document.write(...) + print(): print and receipt pages.
  // In the app there is no second window, so this stand-in collects the page
  // and hands it to the phone's print screen (or opens the file it is sent to)
  // while the portal stays where it was.
  var fakeWindow = function () {
    var html = "", timer = null, done = false;
    var flush = function () {
      clearTimeout(timer);
      if (done || !html.trim()) return;
      done = true;
      var base = '<base href="' + location.origin + '/">';
      var out = /<head[^>]*>/i.test(html) ? html.replace(/<head([^>]*)>/i, "<head$1>" + base) : base + html;
      out = out.replace(/<script[\\s\\S]*?<\\/script>/gi, "");
      var t = html.match(/<title>([^<]*)/i);
      post({ type: "print", html: out, title: t ? t[1] : "" });
    };
    var doc = {
      title: "",
      write: function () { html += Array.prototype.join.call(arguments, ""); clearTimeout(timer); timer = setTimeout(flush, 500); },
      writeln: function () { doc.write(Array.prototype.join.call(arguments, "") + "\\n"); },
      open: function () { html = ""; return doc; },
      close: function () { clearTimeout(timer); timer = setTimeout(flush, 80); }
    };
    var w = {
      document: doc, closed: false, opener: window, location: {},
      focus: function () {}, blur: function () {},
      print: function () { flush(); },
      close: function () { w.closed = true; },
      addEventListener: function () {}, removeEventListener: function () {}
    };
    Object.defineProperty(w.location, "href", {
      get: function () { return "about:blank"; },
      set: function (u) { done = true; clearTimeout(timer); window.open(String(u), "_blank"); }
    });
    w.location.assign = w.location.replace = function (u) { w.location.href = u; };
    return w;
  };
  var origOpen = window.open.bind(window);
  window.open = function (url, target, features) {
    var href = typeof url === "string" ? url : (url && url.toString ? url.toString() : "");
    if (!href || href === "about:blank") return fakeWindow();
    // A stand-in window, so the portal does not fall back to replacing the page.
    if (isLocal(href)) { sendBlob(href, null); return fakeWindow(); }
    if (/^https?:/i.test(href) && !sameOrigin(href)) { post({ type: "external", url: href }); return null; }
    return origOpen(url, target === "_blank" ? "_self" : target, features);
  };
})(); true;`;
