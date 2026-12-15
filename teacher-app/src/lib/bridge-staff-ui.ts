/**
 * Phone layouts for the staff portal screens (dashboards, fees, popups).
 *
 * Added to the bridge's style sheet (see bridge.ts). Every rule is scoped to
 * html.in-edureone-app, so the portal in a normal browser is never touched.
 * Rule of thumb on a phone: a tidy card grid, numbers that always fit their
 * card, one column of content, and nothing that scrolls sideways.
 */
const A = 'html.in-edureone-app ';

export const STAFF_UI_CSS = [
  /* ---------- Super admin dashboard ---------- */
  // Stat cards: two per row, all the same height; icon, label, number.
  A + '.sd-kpi-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}',
  A + '.sd-kpi{position:relative;display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:10px!important;' +
    'min-width:0!important;min-height:0!important;height:auto!important;padding:14px!important;border-radius:18px!important;overflow:hidden}',
  A + '.sd-kpi>.sd-icon{width:36px!important;height:36px!important;border-radius:11px!important;flex:0 0 auto}',
  A + '.sd-kpi>.sd-icon svg{width:18px!important;height:18px!important}',
  A + '.sd-kpi>div:not(.sd-mini-bars){min-width:0;width:100%;display:flex;flex-direction:column;gap:2px}',
  A + '.sd-kpi h2{margin:0!important;font-size:12.5px!important;line-height:1.25!important;font-weight:600!important;color:var(--muted-foreground)!important;' +
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  A + '.sd-kpi strong{display:block;font-size:22px!important;line-height:1.15!important;font-weight:750!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  A + '.sd-kpi p{margin:2px 0 0!important;font-size:11px!important;line-height:1.3!important;display:-webkit-box!important;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:normal!important}',
  A + '.sd-kpi p svg{display:none}',
  A + '.sd-kpi>svg.sd-go,' + A + '.sd-kpi>svg:not(.sd-icon svg){position:absolute!important;top:14px;right:12px;width:14px!important;height:14px!important;opacity:.45}',
  A + '.sd-kpi .sd-mini-bars{display:none!important}',
  // An odd last card fills the row, laid out side by side.
  A + '.sd-kpi-grid>.sd-kpi:last-child:nth-child(odd){grid-column:1/-1;flex-direction:row!important;align-items:center!important;gap:12px!important}',
  // Panels: title on its own line, links / pickers on the line below.
  A + '.sd-chart-grid,' + A + '.sd-middle-grid,' + A + '.sd-bottom-grid{display:flex!important;flex-direction:column!important;gap:14px!important}',
  A + '.sd-panel{min-width:0!important;padding:16px!important;border-radius:18px!important}',
  A + '.sd-panel-heading{display:flex!important;flex-wrap:wrap!important;align-items:center!important;justify-content:space-between!important;gap:8px 10px!important;margin-bottom:12px!important}',
  A + '.sd-panel-heading>div:first-child{display:flex!important;align-items:center!important;gap:10px!important;min-width:0;flex:1 1 auto}',
  A + '.sd-panel-heading h2{margin:0!important;font-size:16px!important;line-height:1.25!important;white-space:nowrap}',
  A + '.sd-panel-heading>div:last-child:not(:first-child){display:flex!important;align-items:center!important;gap:10px!important;flex-wrap:nowrap!important}',
  A + '.sd-panel-heading .sd-select{height:34px!important;padding:0 10px!important;font-size:13px!important;border-radius:10px!important;max-width:150px}',
  A + '.sd-link{font-size:13px!important;font-weight:600!important;white-space:nowrap}',
  A + '.sd-chart{min-height:220px!important;height:240px!important}',
  // Fee overview: collected and pending side by side, then the rate with its ring.
  A + '.sd-fee-stats{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;margin-bottom:14px!important}',
  A + '.sd-fee-stats>div:not(.sd-ring){display:flex!important;flex-direction:column-reverse!important;justify-content:flex-end;gap:4px!important;min-width:0;padding:12px!important;' +
    'border-radius:14px!important;background:color-mix(in oklch,var(--muted) 55%,transparent)!important;border:0!important}',
  A + '.sd-fee-stats>div:not(.sd-ring) span{font-size:11.5px!important;line-height:1.3!important;color:var(--muted-foreground)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  A + '.sd-fee-stats>div:not(.sd-ring) strong{font-size:17px!important;line-height:1.2!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  A + '.sd-fee-stats>div:nth-child(3){flex-direction:row-reverse!important;align-items:center!important;justify-content:space-between!important;grid-column:1/-1;padding-right:76px!important;min-height:64px}',
  A + '.sd-fee-stats{position:relative}',
  A + '.sd-fee-stats>.sd-ring{position:absolute!important;right:12px;bottom:8px;width:52px!important;height:52px!important;margin:0!important}',
  A + '.sd-fee-stats>.sd-ring span{font-size:11px!important}',
  A + '.sd-fee-stats>div:nth-child(3) strong{display:none!important}',
  A + '.sd-panel .et-list{padding:0!important}',
  // Academic highlights: a tidy 2 x 2 grid of small tiles.
  A + '.sd-highlights{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}',
  A + '.sd-highlights>div{display:grid!important;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto auto;column-gap:10px;align-items:center;min-width:0;padding:12px!important;' +
    'border-radius:14px!important;background:color-mix(in oklch,var(--muted) 55%,transparent)!important;text-align:left!important}',
  A + '.sd-highlights>div>.sd-icon{grid-row:1/3;width:34px!important;height:34px!important}',
  A + '.sd-highlights>div>strong{font-size:18px!important;line-height:1.1!important}',
  A + '.sd-highlights>div>span:last-child{font-size:11.5px!important;line-height:1.25!important;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  // Recent activity: text first, time underneath, nothing cut on the right.
  A + '.sd-activity-item{display:grid!important;grid-template-columns:auto minmax(0,1fr)!important;gap:4px 12px!important;align-items:start!important}',
  A + '.sd-activity-item>time{grid-column:2;display:flex!important;flex-direction:row!important;gap:6px;font-size:11.5px!important;text-align:left!important}',
  A + '.sd-activity-copy p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  A + '.sd-header h1{font-size:22px!important;line-height:1.25!important}',
  A + '.sd-notice,' + A + '.sd-error{font-size:13px!important}',

  /* ---------- Admin / teacher dashboards (KpiCard) ---------- */
  // Long labels and amounts stay inside the card.
  // Same look as the super admin cards: icon on top, then the label (up to
  // two lines, never cut mid-word), then the number on one line.
  A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child){flex-direction:column-reverse!important;align-items:flex-start!important;justify-content:flex-end!important;gap:10px!important}',
  A + 'main .rounded-xl .flex.justify-between>div.rounded-lg.justify-center:last-child{margin-left:0!important;width:34px!important;height:34px!important;border-radius:11px!important}',
  A + 'main .rounded-xl .flex.justify-between>div.rounded-lg.justify-center:last-child svg{width:18px!important;height:18px!important}',
  A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child)>div:first-child{width:100%;flex:0 0 auto!important}',
  A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child)>div:first-child>*+*{margin-top:4px!important}',
  A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child)>div:first-child>p:first-child,' +
    A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child)>div:first-child>.text-xs:first-child{font-size:11px!important;line-height:1.3!important;letter-spacing:.03em!important;' +
    'white-space:normal!important;display:-webkit-box!important;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.6em;margin:0!important}',
  A + 'main .rounded-xl .flex.justify-between:has(>div.rounded-lg.justify-center:last-child) .text-2xl{white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis;overflow-wrap:normal!important}',

  // Teacher "Today's schedule": time on its own small line above the subject.
  A + 'main .flex.items-center.gap-3.rounded-md.border:has(>.w-28.font-mono){display:grid!important;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;gap:2px 10px!important;padding:10px 12px!important;border-radius:12px!important}',
  A + 'main .flex.items-center.gap-3.rounded-md.border>.w-28.font-mono{width:auto!important;grid-column:1;font-family:inherit!important;font-weight:600;color:var(--primary)!important;font-size:12px!important}',
  A + 'main .flex.items-center.gap-3.rounded-md.border:has(>.w-28.font-mono)>.flex-1{grid-column:1;grid-row:2}',
  A + 'main .flex.items-center.gap-3.rounded-md.border:has(>.w-28.font-mono)>a{grid-column:2;grid-row:1/3;align-self:center}',
  // Short lists on dashboards: titles may take two lines instead of being cut.
  A + 'main .rounded-xl .space-y-2>a .truncate,' + A + 'main .rounded-xl .space-y-2>div .text-sm.font-medium.truncate{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',

  /* ---------- Phone cards made from wide tables ---------- */
  '.et-card{flex-direction:row;align-items:flex-start!important}',
  '.et-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}',
  '.et-head>.et-titles{min-width:0;flex:1 1 auto}',
  '.et-title{overflow-wrap:anywhere}',
  '.et-grid{display:grid;grid-auto-flow:row dense;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px;margin-top:10px;padding-top:10px;border-top:1px dashed color-mix(in oklch,var(--foreground) 12%,transparent)}',
  '.et-grid>div{min-width:0;display:flex;flex-direction:column;gap:1px}',
  '.et-grid>div>span{font-size:11px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.et-grid>div>b{font-size:13.5px;font-weight:600;color:var(--foreground);overflow-wrap:anywhere;line-height:1.3}',
  '.et-grid>div.et-wide{grid-column:1/-1}',
  '.et-sublist{margin-top:10px;border-radius:12px;background:color-mix(in oklch,var(--muted) 55%,transparent);padding:4px 10px}',
  '.et-sublist .et-srow{display:flex;align-items:center;gap:8px;padding:7px 0;font-size:13px;border-bottom:1px solid color-mix(in oklch,var(--foreground) 7%,transparent)}',
  '.et-sublist .et-srow:last-of-type{border-bottom:0}',
  '.et-sublist .et-srow>span:first-child{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.et-sublist .et-srow>b{font-weight:650;white-space:nowrap}',
  '.et-sublist .et-shead{font-size:11px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--muted-foreground);padding:6px 0 2px}',
  '.et-sublist .et-more{display:block;width:100%;border:0;background:none;padding:8px 0 6px;text-align:left;font:inherit;font-size:13px;font-weight:600;color:var(--primary)}',
  '.et-amt small{display:block;font-size:10.5px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--muted-foreground);text-align:right}',
  '.et-btns{margin-top:12px!important}',
  '.et-btns button{flex:1 1 0;min-width:88px;height:36px!important;border-radius:10px!important}',
  '.et-dialog .et-card{cursor:default}',
  '.et-dialog{padding:0!important}',
  A + '[role=dialog] div:has(>.et-list.et-dialog){border:0!important;background:none!important;overflow:visible!important;box-shadow:none!important}',
  // A row's "..." menu opens as a sheet at the bottom of the screen.
  'html.edureone-rowmenu [data-radix-popper-content-wrapper]:has(>[role=menu]){top:auto!important;bottom:calc(var(--edureone-tabbar,0px) + 10px)!important;left:10px!important;right:10px!important}',
  'html.edureone-rowmenu [data-radix-popper-content-wrapper]>[role=menu]{width:auto!important;min-width:0!important}',

  /* ---------- Popups (assign fee, details...) ---------- */
  // Full-width sheet-like popups with roomy padding; two-column forms stack.
  A + '[role=dialog]:not(.app-mobile-sidebar){width:calc(100vw - 16px)!important;padding:18px 16px!important;border-radius:20px!important}',
  /* ---------- Forms in popups ---------- */
  // Form fields one under another on a phone (two side by side squeezed the
  // inputs and let date boxes run into their neighbour). Grids that only show
  // read-only facts keep two columns.
  A + '[role=dialog] .grid:has(input,textarea,select,button[role=combobox]):not(.grid-cols-12):not(.et-grid){grid-template-columns:minmax(0,1fr)!important;row-gap:14px!important}',
  A + '[role=dialog] .grid:has(input,textarea,select,button[role=combobox]):not(.grid-cols-12):not(.et-grid)>*{grid-column:auto!important}',
  // Inputs fill their field; iPhone date / time boxes no longer keep a wide built-in size.
  A + 'input[type=date],' + A + 'input[type=time],' + A + 'input[type=datetime-local],' + A + 'input[type=month]{-webkit-appearance:none;appearance:none;display:block;width:100%!important;min-width:0!important;max-width:100%!important;text-align:left;min-height:40px}',
  A + '[role=dialog] input:not([type=checkbox]):not([type=radio]),' + A + '[role=dialog] select,' + A + '[role=dialog] textarea,' + A + '[role=dialog] button[role=combobox]{width:100%!important;min-width:0!important;max-width:100%!important}',
  A + '[role=dialog] input:not([type=checkbox]):not([type=radio]),' + A + '[role=dialog] select,' + A + '[role=dialog] button[role=combobox]{min-height:40px;font-size:15px!important}',
  // Pickers: the chosen text is cut with "..." and the arrow stays on the same line.
  A + 'button[role=combobox]{flex-wrap:nowrap!important}',
  A + 'button[role=combobox]>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  A + 'button[role=combobox]>svg{flex:0 0 auto}',
  // A tick box with its sentence ("This employee is a reporting manager") grows to fit.
  A + '[role=dialog] .h-9:has(>[role=checkbox]),' + A + 'main .h-9:has(>[role=checkbox]){height:auto!important;min-height:2.25rem;align-items:flex-start!important;padding:6px 0}',
  A + '[role=dialog] .h-9:has(>[role=checkbox])>[role=checkbox]{margin-top:2px;flex:0 0 auto}',
  // Labels: same size everywhere, a little space before the box.
  A + '[role=dialog] label{line-height:1.3}',
  // Rows of many small fields (e.g. Add Subjects / Papers: subject, paper,
  // date, time, duration, marks, room): each row becomes a small card with
  // two fields per line and the subject on its own line.
  A + '[role=dialog] .grid.grid-cols-12{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;padding:12px!important;border-radius:14px;' +
    'background:color-mix(in oklch,var(--muted) 55%,transparent);border:1px solid color-mix(in oklch,var(--foreground) 8%,transparent)}',
  A + '[role=dialog] .grid.grid-cols-12>*{grid-column:auto!important;min-width:0}',
  A + '[role=dialog] .grid.grid-cols-12>.col-span-3,' + A + '[role=dialog] .grid.grid-cols-12>.col-span-4,' + A + '[role=dialog] .grid.grid-cols-12>.col-span-5,' + A + '[role=dialog] .grid.grid-cols-12>.col-span-6{grid-column:1/-1!important}',
  A + '[role=dialog] .grid.grid-cols-12>.col-span-1.flex:last-child{grid-column:1/-1!important;padding-top:0!important;justify-content:flex-end}',
  A + '[role=dialog] .grid.grid-cols-12>.col-span-1.flex:last-child:empty{display:none}',
  A + '[role=dialog] .grid.grid-cols-12 label{font-size:12px!important;margin-bottom:4px;display:block}',
  A + '[role=dialog] .max-w-xs,' + A + '[role=dialog] .w-40{max-width:none!important;width:100%!important}',
  A + '[role=dialog] .flex.items-center.justify-between:has(>.w-40){gap:8px}',
  A + '[role=dialog]:not(.app-mobile-sidebar) .grid>*{min-width:0}',
  A + '[role=dialog]:not(.app-mobile-sidebar) .grid .space-y-1>label+*,' + A + '[role=dialog] input,' + A + '[role=dialog] button[role=combobox]{max-width:100%;min-width:0}',
  // Dialog footers: buttons share the width, the main one last.
  A + '[role=dialog]:not(.app-mobile-sidebar) [class*="sm:justify-end"]{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;gap:8px!important}',
  A + '[role=dialog]:not(.app-mobile-sidebar) [class*="sm:justify-end"]>button,' + A + '[role=dialog]:not(.app-mobile-sidebar) [class*="sm:justify-end"]>a{flex:1 1 0;min-width:120px;height:42px;margin:0!important}',
  // Footers made of two button groups (Cancel / Back ... Save & Continue): main action on its own full-width line.
  A + '[role=dialog] [class*="sm:justify-between"].flex-row:has(>div>button){flex-wrap:wrap!important;gap:8px!important}',
  A + '[role=dialog] [class*="sm:justify-between"].flex-row:has(>div>button)>div{flex:1 1 100%!important;display:flex!important;gap:8px!important}',
  A + '[role=dialog] [class*="sm:justify-between"].flex-row:has(>div>button)>div:last-child{order:-1}',
  A + '[role=dialog] [class*="sm:justify-between"].flex-row:has(>div>button)>div>button{flex:1 1 0!important;height:44px!important;margin:0!important}',
  // Summary rows inside popups: label left, value right, on one line.
  A + '[role=dialog] .flex.justify-between>span:last-child{text-align:right;min-width:0;overflow-wrap:anywhere}',

  /* ---------- Filter rows ---------- */
  // Pickers in a filter row share the width evenly (two per line); search
  // boxes take a whole line.
  A + 'main .flex:has(>button[role=combobox])>button[role=combobox],' + A + 'main .flex:has(>button[role=combobox])>select{flex:1 1 140px!important;width:auto!important;min-width:0!important;height:40px!important;font-size:13px!important}',
  A + 'main .flex:has(>button[role=combobox])>.relative:has(>input),' + A + 'main .flex:has(>button[role=combobox])>input{flex:1 1 100%!important;width:100%!important;max-width:none!important;min-width:0!important}',
  A + 'main .flex:has(>button[role=combobox])>.relative>input,' + A + 'main .flex:has(>button[role=combobox])>input{height:40px!important;width:100%!important;max-width:none!important}',
  A + 'main .flex:has(>button[role=combobox])>button:not([role=combobox]){flex:1 1 auto!important;height:40px!important}',
  A + 'main .flex:has(>button[role=combobox]){flex-wrap:wrap!important;overflow:visible!important}',

  // "Rows 10" (page size) stays one small unit: the word beside its picker.
  A + 'main .flex.items-center:has(>span+button[role=combobox]):not(:has(>input)){flex:0 0 auto!important;flex-wrap:nowrap!important;gap:6px!important;width:auto!important}',
  A + 'main .flex.items-center:has(>span+button[role=combobox])>button[role=combobox]{flex:0 0 76px!important;width:76px!important;height:40px!important}',
  A + 'main .flex.items-center:has(>span+button[role=combobox])>span{white-space:nowrap;font-size:12px}',
  A + 'main .flex.items-center:has(>span+button[role=combobox]>span:empty){display:none!important}',
  A + 'main .flex.items-center:has(>span+button[role=combobox])>button[role=combobox]>span{display:block!important;min-width:1.4em;overflow:visible!important}',

  /* ---------- Create / edit role wizard ---------- */
  // Stepper: four equal steps in one row (icon above a short word), no arrows.
  A + '[role=dialog] .flex.items-center.gap-2:has(>div>button.rounded-full+svg){display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px!important}',
  A + '[role=dialog] .flex.items-center.gap-2:has(>div>button.rounded-full+svg)>div{display:block!important;min-width:0}',
  A + '[role=dialog] .flex.items-center.gap-2:has(>div>button.rounded-full+svg)>div>svg{display:none!important}',
  A + '[role=dialog] .flex.items-center.gap-2:has(>div>button.rounded-full+svg)>div>button{width:100%;height:100%;min-height:52px;flex-direction:column!important;justify-content:center;gap:4px!important;' +
    'padding:6px 4px!important;border-radius:12px!important;font-size:11px!important;line-height:1.15!important;white-space:normal!important;text-align:center}',
  A + '[role=dialog] .flex.items-center.gap-2:has(>div>button.rounded-full+svg)>div>button>svg{width:16px!important;height:16px!important}',
  // Body: no fixed desktop heights.
  A + '[role=dialog] .min-h-\\[420px\\]{min-height:0!important}',
  A + '[role=dialog] .px-6{padding-left:16px!important;padding-right:16px!important}',
  // Tabs & Permissions: modules list on top (a short scrolling list), the chosen module's tabs below.
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]{grid-template-columns:minmax(0,1fr)!important;gap:12px!important;height:auto!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]>div:first-child{height:auto!important;max-height:210px;border-radius:14px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]>div:first-child button{padding:10px 12px!important;border-radius:10px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]>div:last-child{min-height:0!important;border-radius:14px!important;overflow:hidden}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]>div:last-child>.flex.items-center.justify-between:first-child{flex-direction:column!important;align-items:stretch!important;gap:10px;background:color-mix(in oklch,var(--muted) 50%,transparent)}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\]>div:last-child>.flex.items-center.justify-between:first-child>.flex{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .ml-6.flex-wrap{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));margin-left:26px!important;gap:10px 14px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .ml-6.flex-wrap>label{font-size:13px!important;gap:6px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] label>span.text-sm{font-size:14px!important;line-height:1.3}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .divide-y>div>.flex.items-center.justify-between{display:flex!important;flex-wrap:nowrap!important;align-items:flex-start!important;gap:8px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .divide-y>div>.flex.items-center.justify-between>label{display:flex!important;flex:1 1 auto!important;min-width:0;flex-wrap:nowrap!important;align-items:flex-start!important;gap:8px!important}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .divide-y>div>.flex.items-center.justify-between>label>button{flex:0 0 auto;margin-top:2px}',
  A + '[role=dialog] .grid.grid-cols-\\[220px_1fr\\] .divide-y>div>.flex.items-center.justify-between>:last-child:not(label){flex:0 0 auto;white-space:nowrap}',
  // Footer: "Step 1 of 4" on its own line, the buttons below sharing the width.
  A + '[role=dialog]:not(.app-mobile-sidebar) [class*="sm:justify-end"]>div.flex-1{flex:1 1 100%!important;text-align:center!important;order:-1}',
  A + '[role=dialog]:not(.app-mobile-sidebar) [class*="sm:justify-end"]:has(>div.flex-1)>button{min-width:0!important}',

  /* ---------- Communications ---------- */
  // Category rows: the name, then Edit and the bin on the same line.
  A + 'main .flex.items-center.rounded-md.border:has(>input[readonly]+button){flex-wrap:nowrap!important;padding:6px 6px 6px 4px!important;border-radius:12px!important;background:var(--card)}',
  A + 'main .flex.items-center.rounded-md.border:has(>input[readonly]+button)>input{flex:1 1 auto!important;width:auto!important;min-width:0!important;font-size:15px!important;font-weight:600}',
  A + 'main .flex.items-center.rounded-md.border:has(>input[readonly]+button)>button{flex:0 0 auto!important;width:auto!important;height:36px!important}',
  // Small forms that open from a button ("Category name" + Create) show as a
  // full-width card under the top bar instead of hanging off the button.
  A + '[data-radix-popper-content-wrapper]:has(>[role=dialog] input:not([type=checkbox]):not([type=radio])){position:fixed!important;transform:none!important;top:calc(3.5rem + var(--eapp-top,0px) + 10px)!important;left:8px!important;right:8px!important;width:auto!important;min-width:0!important}',
  A + '[data-radix-popper-content-wrapper]:has(>[role=dialog] input:not([type=checkbox]):not([type=radio]))>[role=dialog]{width:100%!important;max-width:none!important;padding:16px!important;border-radius:18px!important;box-shadow:0 18px 50px -12px rgba(10,14,28,.45)!important}',
  A + '[data-radix-popper-content-wrapper]:has(>[role=dialog] input:not([type=checkbox]):not([type=radio]))>[role=dialog] input{height:44px!important;font-size:16px!important}',
  A + '[data-radix-popper-content-wrapper]:has(>[role=dialog] input:not([type=checkbox]):not([type=radio]))>[role=dialog] button{height:44px!important}',

  /* ---------- Quick actions (student page) ---------- */
  A + 'main .eq-acts-h{font-size:12px!important;font-weight:700;letter-spacing:.05em;color:var(--foreground)!important;margin-bottom:4px}',
  A + 'main .grid.eq-acts{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:8px!important}',
  A + 'main .eq-acts>button{height:auto!important;min-height:66px;flex-direction:column!important;gap:6px!important;padding:10px 4px!important;border-radius:14px!important;' +
    'font-size:12px!important;font-weight:600!important;line-height:1.2!important;white-space:normal!important;text-align:center;' +
    'background:color-mix(in oklch,var(--primary) 5%,var(--card))!important;border-color:color-mix(in oklch,var(--primary) 18%,var(--border))!important}',
  A + 'main .eq-acts>button>svg{width:20px!important;height:20px!important;margin:0!important;color:var(--primary)}',

  /* ---------- Row details popup ("Show what X can do") ---------- */
  '.es-detail .es-head{align-items:flex-start}',
  '.es-detail .es-ttl{min-width:0}',
  '.es-detail .es-ttl b{display:block;font-size:18px;font-weight:700;line-height:1.25;color:var(--foreground)}',
  '.es-detail .es-ttl small{display:block;margin-top:2px;font-size:13px;color:var(--muted-foreground);overflow-wrap:anywhere}',
  '.es-detail .es-dbody{display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.45}',
  '.es-detail .es-dbody .grid{display:flex!important;flex-direction:column!important;gap:10px!important}',
  '.es-detail .es-dbody .rounded-lg{border:1px solid var(--border);border-radius:14px;padding:12px 14px;background:var(--background)}',
  '.es-detail .es-dbody .rounded-lg>.flex:first-child{display:flex;justify-content:space-between;align-items:baseline;gap:10px}',
  '.es-detail .es-dbody .rounded-lg>.flex:first-child>span:first-child{font-size:15px;font-weight:700}',
  '.es-detail .es-dbody .rounded-lg>.flex:first-child>span:last-child{flex:0 0 auto;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:999px;background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary)}',
  '.es-detail .es-dbody ul{list-style:none;margin:8px 0 0;padding:0}',
  '.es-detail .es-dbody li{display:flex;flex-direction:column;gap:1px;padding:7px 0;border-top:1px solid color-mix(in oklch,var(--foreground) 8%,transparent)}',
  '.es-detail .es-dbody li>.font-medium{font-size:13.5px;font-weight:600}',
  '.es-detail .es-dbody li>.text-muted-foreground{font-size:12.5px}',
  '.et-grid>div>b{white-space:pre-line}',
  '.et-grid>div>b.et-chips{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;align-items:flex-start;gap:5px!important;margin-top:3px}',
  '.et-chip{display:inline-block!important;flex:0 0 auto!important;width:auto!important;font-style:normal;font-size:12px;font-weight:600;line-height:1.3;padding:3px 9px;border-radius:999px;background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary)}',

  /* ---------- Forms ---------- */
  // Radio choices: the dot beside its label, not above it.
  A + 'main [role=radiogroup]{display:flex!important;flex-direction:column!important;gap:10px!important}',
  A + 'main [role=radiogroup]>div,' + A + 'main [role=radiogroup]>label{display:flex!important;flex-direction:row!important;align-items:center!important;gap:10px!important}',
].join('');
