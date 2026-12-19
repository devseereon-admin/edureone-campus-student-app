/**
 * Student home and fees, drawn by the app on top of the portal pages.
 *
 * This script is pasted inside the bridge (see bridge.ts) and uses its helpers
 * (q, el, textOf, svgOf, schedule, post, brand, sendBlob...). It adds:
 *
 *   - home: "Hi, <full name>" with school, class and section under it
 *   - home: Notice Board (latest 3, older ones load as you scroll inside it)
 *   - home: Event Gallery (events scroll down, each event's photos scroll across)
 *   - home: the school's Facebook / Instagram / YouTube / website buttons
 *   - fees: Unpaid and Paid tabs. A month is always paid whole (every fee of
 *     that month together), several months or all at once, late fee shown
 *     apart, total and Pay Now (the school's own online gateway), receipts.
 *
 * Data: the answers the portal itself fetches (dashboard, notices, dues,
 * payments) are kept as they pass by; gallery, social links, the gateway and
 * receipts are asked for with the same headers the portal sends. Payments go
 * through the same gateway sessions as the website, so the portal's own
 * return page verifies them and moves the months to Paid.
 *
 * Plain ES5 in a String.raw: no backticks and no dollar-brace in here.
 */
export const HOME_FEES_JS = String.raw`
  /* ================= portal API: headers and answers ================= */
  var api = { base: null, headers: {}, data: {}, sessionYear: null };
  var KEEP = [
    // Student logins (mobile + OTP) use /student-auth/dashboard; parent and
    // staff-made logins use /student-portal/dashboard. Same answer either way.
    ["dashboard", "/student-portal/dashboard"], ["dashboard", "/student-auth/dashboard"], ["notices", "/student-portal/notices"],
    ["dues", "/student-dues"], ["payments", "/payments"],
    // The portal's Social Media page: its answer also feeds the home widget.
    ["social", "/social-media/links"]
  ];
  var HDRS = ["authorization", "x-institute-uuid", "x-session-year", "x-student-uuid"];
  var apiPath = function (abs) {
    var i = abs.indexOf("/api/v1/");
    if (i < 0) return null;
    return { base: abs.slice(0, i + 7), path: abs.slice(i + 7).split("?")[0].split("#")[0], query: abs.split("?")[1] || "" };
  };
  var queryParam = function (qs, name) {
    var parts = (qs || "").split("#")[0].split("&");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split("=");
      if (decodeURIComponent(kv[0] || "") === name) return decodeURIComponent((kv[1] || "").replace(/\+/g, " "));
    }
    return null;
  };
  (function () {
    var X = XMLHttpRequest.prototype, xOpen = X.open, xSet = X.setRequestHeader, xSend = X.send;
    X.open = function (m, url) {
      this.__eu = { m: String(m || "GET").toUpperCase(), url: String(url || ""), h: {} };
      return xOpen.apply(this, arguments);
    };
    X.setRequestHeader = function (k, v) {
      if (this.__eu) this.__eu.h[String(k).toLowerCase()] = v;
      return xSet.apply(this, arguments);
    };
    X.send = function () {
      var info = this.__eu, xhr = this;
      if (info && info.m === "GET") {
        var abs = info.url;
        try { abs = new URL(info.url, location.href).href; } catch (e) {}
        var p = apiPath(abs), key = null;
        if (p) for (var i = 0; i < KEEP.length; i++) if (p.path === KEEP[i][1]) key = KEEP[i][0];
        if (key) {
          api.base = p.base;
          var h = {};
          HDRS.forEach(function (k) { if (info.h[k]) h[k] = info.h[k]; });
          api.headers = h;
          var sy = queryParam(p.query, "session_year") || queryParam(p.query, "academic_year") || h["x-session-year"];
          if (sy) api.sessionYear = sy;
          var sentAt = Date.now();
          xhr.addEventListener("load", function () {
            if (xhr.status < 200 || xhr.status >= 300) { api.data[key] = { at: sentAt, error: xhr.status }; schedule(); return; }
            var body = null;
            try { body = xhr.responseType === "json" ? xhr.response : JSON.parse(xhr.responseText); } catch (e) {}
            api.data[key] = { at: sentAt, body: body, query: p.query };
            var st = key === "dashboard" && body && body.student;
            if (st && st.session_year && !sy) api.sessionYear = st.session_year;
            schedule();
          });
          xhr.addEventListener("error", function () { api.data[key] = { at: sentAt, error: 0 }; schedule(); });
        }
      }
      return xSend.apply(this, arguments);
    };
  })();
  var apiBase = function () {
    if (api.base) return api.base;
    var b = String(brand.api || "").replace(/\/+$/, "");
    if (!b) return null;
    return /\/api\/v1$/.test(b) ? b : b + "/api/v1";
  };
  var apiFetch = function (path, opts) {
    opts = opts || {};
    var base = apiBase();
    if (!base) return Promise.reject(new Error("no api"));
    var h = {};
    for (var k in api.headers) h[k] = api.headers[k];
    var token = null;
    try { token = localStorage.getItem("access_token"); } catch (e) {}
    if (token) h["authorization"] = "Bearer " + token;
    if (!h["x-institute-uuid"]) { try { var inst = localStorage.getItem("active_institute_uuid"); if (inst) h["x-institute-uuid"] = inst; } catch (e) {} }
    if (opts.body) h["content-type"] = "application/json";
    if (opts.noAuth) h = {};
    return fetch(base + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        if (!r.ok) return r.json().catch(function () { return {}; }).then(function (b) { var err = new Error("HTTP " + r.status); err.status = r.status; err.body = b; throw err; });
        return opts.blob ? r.blob() : r.json();
      });
  };
  var errText = function (err, fallback) {
    var b = err && err.body, d = b && (b.detail || b.message);
    if (d && typeof d === "object") d = d.message || d.detail;
    return typeof d === "string" && d ? d : fallback;
  };
  var listOf = function (body) {
    if (Array.isArray(body)) return body;
    if (body && Array.isArray(body.data)) return body.data;
    if (body && body.data && Array.isArray(body.data.items)) return body.data.items;
    return [];
  };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var inr = function (v) { return "₹" + Math.round(num(v)).toLocaleString("en-IN"); };
  var dateOf = function (v) { var d = v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d : null; };
  var fmtDate = function (v) {
    var d = dateOf(v);
    return d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : (v ? String(v) : "");
  };
  var fmtMonth = function (v) {
    var d = dateOf(v);
    return d ? d.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : (v ? String(v) : "Other fees");
  };
  var pick = function (o, keys) { for (var i = 0; i < keys.length; i++) if (o && o[keys[i]] != null && o[keys[i]] !== "") return o[keys[i]]; return null; };
  // The branch (institute) the portal is showing. Staff and parent logins keep
  // it in active_institute_uuid; the student mobile + OTP login only keeps it
  // in the portal's stores and request headers, so look there too.
  var activeInstitute = function () {
    var read = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
    var json = function (k) { try { return JSON.parse(read(k) || "null"); } catch (e) { return null; } };
    var st = function (o) { return (o && o.state) || {}; };
    var u = json("user") || json("edureone.auth.user") || {};
    var c = [
      read("active_institute_uuid"),
      api.headers && api.headers["x-institute-uuid"],
      st(json("institute-storage")).activeInstituteId, st(json("institute-storage")).activeInstitute && st(json("institute-storage")).activeInstitute.institute_uuid,
      st(json("auth-storage")).instituteUUID,
      u.institute_uuid, u.selected_institute_uuid
    ];
    for (var i = 0; i < c.length; i++) if (c[i] && typeof c[i] === "string") return c[i];
    return "";
  };
  var toast = function (msg) {
    var t = el("div", "eh-toast", msg);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("off"); }, 2600);
    setTimeout(function () { t.remove(); }, 3000);
  };
  // A bottom sheet with any content (notice details, photos, pay confirm).
  var showSheet = function (kicker, body, actions) {
    var old = q(".edureone-sheet"); if (old) old.remove();
    var wrap = el("div", "edureone-sheet");
    var panel = el("div", "es-panel");
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
    var head = el("div", "es-head");
    head.appendChild(el("div", "es-kicker", kicker));
    var x = el("button", "es-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Close");
    head.appendChild(x);
    panel.appendChild(el("div", "es-grab"));
    panel.appendChild(head);
    panel.appendChild(body);
    var close = function () { wrap.remove(); schedule(); };
    if (actions && actions.length) {
      var acts = el("div", "es-actions");
      actions.forEach(function (a, i) {
        var b = el("button", i === 0 && a.main !== false ? "es-main" : "", a.label); b.type = "button";
        b.addEventListener("click", function () { if (a.keep !== true) close(); a.run(); });
        acts.appendChild(b);
      });
      panel.appendChild(acts);
    }
    wrap.appendChild(panel);
    var shownAt = Date.now();
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      if (Date.now() - shownAt < 400) return;
      if (e.target === wrap || e.target === x) close();
    });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
    return close;
  };

  /* ================= home: greeting ================= */
  var userInfo = function () { try { return JSON.parse(localStorage.getItem("user") || "null") || {}; } catch (e) { return {}; } };
  // "Mother's Public School" + branch "Mothers Public School Unit - 1" -> "Mother's Public School, Unit - 1"
  var schoolLine = function () {
    var name = brand.name || "";
    if (!name) { var img = q("[data-sidebar=header] img"); name = (img && img.alt) || ""; }
    var branch = branchShort(name);
    return branch ? (name ? name + ", " + branch : branch) : name;
  };
  var classLine = function (st) {
    var cls = String(st.class_name || "").replace(/^\s*class\s*/i, "").trim();
    var sec = String(st.section_name || "").replace(/^\s*section\s*/i, "").trim();
    if (!cls) return "";
    return "Class " + cls + (sec ? "-" + sec : "");
  };
  var dash = function () { var d = api.data.dashboard; return (d && !d.error && d.body) || null; };
  var greeting = function (box) {
    var d = dash();
    var st = (d && d.student) || {};
    var u = userInfo();
    var full = String(st.full_name || u.full_name || u.name || "").replace(/\s+/g, " ").trim();
    var sig = [full, classLine(st), schoolLine()].join("|");
    var g = box.querySelector(".eh-hello");
    if (!g) { g = el("div", "eh-hello"); box.insertBefore(g, box.firstChild); }
    if (g.getAttribute("data-sig") === sig) return;
    g.setAttribute("data-sig", sig);
    g.innerHTML = "";
    g.appendChild(el("div", "eh-hi", "Hi, " + (full || "Student")));
    if (schoolLine()) g.appendChild(el("div", "eh-school", schoolLine()));
    if (classLine(st)) g.appendChild(el("div", "eh-class", classLine(st)));
  };
  // The portal's own "Hi <first name>" header is replaced by the one above.
  var hidePortalHeader = function () {
    var h1 = q("main h1");
    if (!h1 || !/^hi\b/i.test(textOf(h1))) return;
    var head = h1.parentElement && h1.parentElement.parentElement;
    if (head && head.tagName !== "MAIN" && !head.classList.contains("edureone-hidden")) head.classList.add("edureone-hidden");
  };

  /* ================= home: notice board ================= */
  var NOTICE_STEP = 5;
  // Calendar entries (events, holidays) have their own pages; the board shows notices.
  var NOT_NOTICES = ["event", "events", "calendar", "holiday", "holidays"];
  var noticeSource = function () {
    var n = api.data.notices, d = api.data.dashboard;
    if (n && !n.error) return n;
    if (d && !d.error) {
      var b = d.body || {};
      var rows = Array.isArray(b.communication_notes) && b.communication_notes.length ? b.communication_notes : (Array.isArray(b.notices) ? b.notices : (Array.isArray(b.notes) ? b.notes : []));
      return { at: d.at, body: rows };
    }
    return n || d || null;
  };
  var noticeRows = function () {
    var rows = listOf((noticeSource() || {}).body);
    // Simple layout: everything is a notice (no separate calendar entries).
    if (!isSimple()) rows = rows.filter(function (r) { return NOT_NOTICES.indexOf(String(noticeCategory(r)).toLowerCase()) < 0; });
    var inst = activeInstitute();
    // Only this school (branch): drop anything that says it belongs elsewhere.
    rows = rows.filter(function (r) { return !r.institute_uuid || !inst || r.institute_uuid === inst; });
    // Simple layout shows the latest notice: the one posted last (a holiday
    // posted early for a later date should not stay on top).
    var keys = isSimple() ? ["published_at", "created_at", "start_date", "date"] : ["start_date", "published_at", "created_at", "date"];
    var when = function (r) { var d = dateOf(pick(r, keys)); return d ? d.getTime() : 0; };
    return rows.slice().sort(function (a, b) { return when(b) - when(a); });
  };
  var noticeCategory = function (r) {
    var c = r.category;
    return (c && typeof c === "object" ? c.name : c) || r.category_name || "General";
  };
  var noticeCard = function (r) {
    var c = el("button", "nb-card"); c.type = "button";
    var top = el("div", "nb-top");
    top.appendChild(el("span", "nb-cat", noticeCategory(r)));
    var d = pick(r, ["start_date", "published_at", "created_at", "date"]);
    if (d) top.appendChild(el("span", "nb-date", fmtDate(d)));
    c.appendChild(top);
    c.appendChild(el("div", "nb-title", pick(r, ["title", "subject", "notice_title"]) || "Notice"));
    var body = pick(r, ["description", "body", "content", "message"]);
    if (body) c.appendChild(el("div", "nb-text", String(body).replace(/<[^>]+>/g, " ")));
    var atts = noticeFiles(r);
    if (atts.length) c.appendChild(el("div", "nb-att", atts.length + (atts.length === 1 ? " attachment" : " attachments")));
    c.addEventListener("click", function () { openNotice(r); });
    return c;
  };
  // Attachments: a list (attachments / files) or a single file field.
  var noticeFiles = function (r) {
    var out = [];
    [r.attachments, r.files, r.documents].forEach(function (l) {
      (Array.isArray(l) ? l : []).forEach(function (a) {
        if (typeof a === "string") a = { file_url: a };
        var url = a && (a.file_url || a.url || a.download_url || a.path);
        if (url) out.push({ url: url, name: a.original_file_name || a.file_name || a.name || "" });
      });
    });
    var one = pick(r, ["attachment_url", "file_url", "attachment"]);
    if (typeof one === "string" && one) out.push({ url: one, name: pick(r, ["attachment_name", "file_name"]) || "" });
    return out.filter(function (f, i) { return out.findIndex(function (g) { return g.url === f.url; }) === i; });
  };
  var openNotice = function (r) {
    var body = el("div", "es-body nb-detail");
    body.appendChild(el("div", "nb-dtitle", pick(r, ["title", "subject", "notice_title"]) || "Notice"));
    var d = pick(r, ["start_date", "published_at", "created_at", "date"]);
    body.appendChild(el("div", "nb-dmeta", [noticeCategory(r), d ? fmtDate(d) : ""].filter(Boolean).join(" · ")));
    var text = pick(r, ["description", "body", "content", "message"]);
    if (text) body.appendChild(el("div", "nb-dtext", String(text).replace(/<[^>]+>/g, " ")));
    var acts = [];
    var files = noticeFiles(r);
    files.forEach(function (f, i) {
      var name = f.name || (files.length > 1 ? "attachment " + (i + 1) : "attachment");
      acts.push({ label: "Open " + name, main: !!isSimple() && i === 0, run: function () { post({ type: "external", url: new URL(f.url, location.href).href }); } });
    });
    acts.push({ label: "All notices", main: false, run: function () { window.__edureoneNavigate("/student/notices"); } });
    showSheet(isSimple() ? "Notice" : "Notice Board", body, acts);
  };
  var buildNotices = function () {
    var sec = el("section", "eh-sec eh-notices");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", isSimple() ? "Latest Notice" : "Notice Board"));
    var all = el("button", "eh-link", "View all"); all.type = "button";
    all.addEventListener("click", function () { window.__edureoneNavigate("/student/notices"); });
    head.appendChild(all);
    sec.appendChild(head);
    var list = el("div", "nb-list");
    sec.appendChild(list);
    sec.__list = list;
    list.addEventListener("scroll", function () {
      if (list.scrollTop + list.clientHeight >= list.scrollHeight - 60) moreNotices(sec);
    }, { passive: true });
    return sec;
  };
  var moreNotices = function (sec) {
    var rows = sec.__rows || [], shown = sec.__shown || 0;
    if (shown >= rows.length) return;
    // Simple layout: only the latest notice is shown on the home page.
    if (isSimple() && shown >= 1) return;
    var next = isSimple() ? Math.min(rows.length, 1) : Math.min(rows.length, shown === 0 ? 3 : shown + NOTICE_STEP);
    for (var i = shown; i < next; i++) sec.__list.appendChild(noticeCard(rows[i]));
    sec.__shown = next;
    var more = sec.__list.querySelector(".nb-more"); if (more) more.remove();
    if (next < rows.length && !isSimple()) sec.__list.appendChild(el("div", "nb-more", "Scroll for older notices"));
  };
  var paintNotices = function (sec) {
    var got = noticeSource();
    var rows = got && !got.error ? noticeRows() : null;
    var sig = got ? (got.error ? "err" : rows.length + ":" + (rows[0] ? (rows[0].notes_uuid || rows[0].uuid || pick(rows[0], ["title"])) : "") + ":" + got.at) : "wait";
    if (sec.getAttribute("data-sig") === sig) return;
    sec.setAttribute("data-sig", sig);
    var list = sec.__list;
    list.innerHTML = "";
    sec.__shown = 0;
    if (!got) { list.appendChild(el("div", "eh-empty", "Loading notices…")); return; }
    if (got.error) { list.appendChild(el("div", "eh-empty", "Notices could not be loaded.")); return; }
    sec.__rows = rows;
    if (!rows.length) { list.appendChild(el("div", "eh-empty", "No notices yet.")); return; }
    moreNotices(sec);
    // Fill the box if the first three are short, so scrolling can begin.
    if (list.scrollHeight <= list.clientHeight + 4) moreNotices(sec);
  };

  /* ================= home: event gallery ================= */
  var gallery = { key: null, albums: null, error: false, media: {}, loading: false };
  var isVideo = function (m) { return String((m && m.media_type) || "").toUpperCase() === "VIDEO" || String((m && m.mime_type) || "").indexOf("video/") === 0; };
  var galleryKey = function () { return [activeInstitute(), api.headers["x-student-uuid"] || "", api.sessionYear || ""].join("|"); };
  var loadGallery = function () {
    var key = galleryKey();
    if (gallery.key === key && (gallery.albums || gallery.loading || gallery.error)) return;
    if (!apiBase() || !api.data.dashboard) return; // wait until the portal has spoken to its API
    gallery = { key: key, albums: null, error: false, media: {}, loading: true };
    var qs = "?page=1&page_size=30" + (api.sessionYear ? "&session_year=" + encodeURIComponent(api.sessionYear) : "");
    apiFetch("/gallery/portal/albums" + qs).then(function (b) {
      if (gallery.key !== key) return;
      gallery.albums = listOf(b);
      gallery.loading = false;
      schedule();
    }).catch(function () {
      if (gallery.key !== key) return;
      gallery.error = true; gallery.loading = false; schedule();
    });
  };
  var albumMedia = function (uuid) {
    if (gallery.media[uuid]) return Promise.resolve(gallery.media[uuid]);
    var qs = api.sessionYear ? "?session_year=" + encodeURIComponent(api.sessionYear) : "";
    return apiFetch("/gallery/portal/albums/" + encodeURIComponent(uuid) + qs).then(function (b) {
      var d = (b && b.data) || b || {};
      var list = (Array.isArray(d.media) ? d.media : []).filter(function (m) { return m && (m.file_url || m.url); });
      gallery.media[uuid] = list;
      return list;
    });
  };
  var fileName = function (m, i, title) {
    var url = String(m.file_url || m.url || "");
    var last = url.split("?")[0].split("/").pop() || "";
    if (/\.[a-z0-9]{2,5}$/i.test(last)) return decodeURIComponent(last);
    return (String(title || "photo").replace(/[^A-Za-z0-9]+/g, "-") + "-" + (i + 1) + (isVideo(m) ? ".mp4" : ".jpg"));
  };
  // Popup: the event's photos, swiped sideways, each one can be downloaded.
  var openAlbum = function (a) {
    var wrap = el("div", "eg-view");
    var head = el("div", "eg-vhead");
    var htext = el("div", "eg-vtext");
    htext.appendChild(el("div", "eg-vtitle", a.title || "Event"));
    var count = el("div", "eg-vcount", a.album_date ? fmtDate(a.album_date) : "");
    htext.appendChild(count);
    head.appendChild(htext);
    var close = el("button", "eg-x", "×"); close.type = "button"; close.setAttribute("aria-label", "Close");
    head.appendChild(close);
    var track = el("div", "eg-track");
    track.appendChild(el("div", "eg-slide eg-loading", "Loading photos…"));
    var foot = el("div", "eg-vfoot");
    var dl = el("button", "eg-dl", "Download"); dl.type = "button"; dl.disabled = true;
    foot.appendChild(dl);
    wrap.appendChild(head); wrap.appendChild(track); wrap.appendChild(foot);
    var shut = function () { wrap.remove(); schedule(); };
    close.addEventListener("click", function (e) { e.stopPropagation(); shut(); });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
    var media = [], idx = 0;
    var show = function () {
      var w = track.clientWidth || 1;
      idx = Math.max(0, Math.min(media.length - 1, Math.round(track.scrollLeft / w)));
      count.textContent = (a.album_date ? fmtDate(a.album_date) + " · " : "") + (media.length ? (idx + 1) + " of " + media.length : "");
    };
    track.addEventListener("scroll", show, { passive: true });
    dl.addEventListener("click", function () {
      var m = media[idx]; if (!m) return;
      var url = new URL(m.file_url || m.url, location.href).href;
      // The sign-in token goes only to the school's own API, never to another host.
      var token = null, base = apiBase();
      try { if (base && new URL(url).origin === new URL(base).origin) token = localStorage.getItem("access_token"); } catch (e) {}
      post({ type: "downloadUrl", url: url, name: fileName(m, idx, a.title), token: token });
    });
    albumMedia(a.album_uuid).then(function (list) {
      media = list;
      track.innerHTML = "";
      if (!list.length) { track.appendChild(el("div", "eg-slide eg-loading", "No photos in this event yet.")); return; }
      list.forEach(function (m) {
        var slide = el("div", "eg-slide");
        var url = m.file_url || m.url;
        if (isVideo(m)) { var v = document.createElement("video"); v.src = url; v.controls = true; v.setAttribute("playsinline", ""); slide.appendChild(v); }
        else { var im = document.createElement("img"); im.src = url; im.alt = m.title || ""; im.decoding = "async"; slide.appendChild(im); }
        if (m.title) slide.appendChild(el("div", "eg-cap", m.title));
        track.appendChild(slide);
      });
      dl.disabled = false;
      show();
    }).catch(function () {
      track.innerHTML = "";
      track.appendChild(el("div", "eg-slide eg-loading", "The photos could not be loaded."));
    });
  };
  var buildGallery = function () {
    var sec = el("section", "eh-sec eh-gallery");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "Event Gallery"));
    var all = el("button", "eh-link", "View all"); all.type = "button";
    all.addEventListener("click", function () { window.__edureoneNavigate("/student/gallery"); });
    head.appendChild(all);
    sec.appendChild(head);
    sec.__list = el("div", "eg-row");
    sec.appendChild(sec.__list);
    return sec;
  };
  var paintGallery = function (sec) {
    loadGallery();
    var sig = gallery.key + ":" + (gallery.error ? "err" : gallery.albums ? gallery.albums.length : "wait");
    if (sec.getAttribute("data-sig") === sig) return;
    sec.setAttribute("data-sig", sig);
    var list = sec.__list;
    list.innerHTML = "";
    if (gallery.error) { list.appendChild(el("div", "eh-empty", "The gallery could not be loaded.")); return; }
    if (!gallery.albums) { list.appendChild(el("div", "eh-empty", "Loading events…")); return; }
    if (!gallery.albums.length) { list.appendChild(el("div", "eh-empty", "No event photos yet.")); return; }
    gallery.albums.forEach(function (a) {
      var card = el("button", "eg-card"); card.type = "button";
      var pic = el("div", "eg-pic");
      var cover = a.cover_media && (a.cover_media.file_url || a.cover_media.url);
      if (cover && !isVideo(a.cover_media)) { var im = document.createElement("img"); im.src = cover; im.alt = ""; im.loading = "lazy"; pic.appendChild(im); }
      else pic.appendChild(el("span", "eg-ph-ic", "📷"));
      if (a.media_count) pic.appendChild(el("span", "eg-n", a.media_count + (a.media_count === 1 ? " photo" : " photos")));
      card.appendChild(pic);
      card.appendChild(el("div", "eg-name", a.title || "Event"));
      if (a.album_date) card.appendChild(el("div", "eg-meta", fmtDate(a.album_date)));
      card.addEventListener("click", function () { if (a.album_uuid) openAlbum(a); });
      list.appendChild(card);
    });
  };

  /* ================= home: school calendar ================= */
  var cal = { month: null, day: null };
  var dayKey = function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
  var calEvents = function () {
    var d = dash();
    var rows = d && Array.isArray(d.calendar) && d.calendar.length ? d.calendar : [];
    if (!rows.length && d) {
      var notes = Array.isArray(d.communication_notes) ? d.communication_notes : [];
      rows = notes.filter(function (n) { return NOT_NOTICES.indexOf(String(noticeCategory(n)).toLowerCase()) >= 0; });
    }
    var out = [];
    rows.forEach(function (r) {
      var s = dateOf(pick(r, ["start_date", "date", "event_date", "holiday_date"]));
      if (!s) return;
      var e = dateOf(pick(r, ["end_date"])) || s;
      if (e < s) e = s;
      var cat = String((r.category && typeof r.category === "object" ? r.category.name : r.category) || r.type || "Event");
      out.push({ title: pick(r, ["title", "name", "event_name", "holiday_name"]) || "Event", start: s, end: e,
        kind: /holiday/i.test(cat) ? "h" : /exam|academic/i.test(cat) ? "a" : "e", cat: /holiday/i.test(cat) ? "Holiday" : cat.charAt(0) + cat.slice(1).toLowerCase(), text: pick(r, ["description", "notes", "details"]) });
    });
    return out.sort(function (x, y) { return x.start - y.start; });
  };
  var eventsOn = function (list, d) {
    var k = dayKey(d);
    return list.filter(function (ev) { return dayKey(ev.start) <= k && k <= dayKey(ev.end); });
  };
  var buildCalendar = function () {
    var sec = el("section", "eh-sec eh-cal");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "School Calendar"));
    var all = el("button", "eh-link", "View all"); all.type = "button";
    all.addEventListener("click", function () { window.__edureoneNavigate("/student/calendar"); });
    head.appendChild(all);
    sec.appendChild(head);
    sec.__body = el("div", "cal-body");
    sec.appendChild(sec.__body);
    return sec;
  };
  var paintCalendar = function (sec) {
    var list = calEvents();
    var now = new Date();
    if (!cal.month) cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
    var m = cal.month;
    var sig = (api.data.dashboard ? api.data.dashboard.at : 0) + "|" + dayKey(m) + "|" + (cal.day ? dayKey(cal.day) : "");
    if (sec.getAttribute("data-sig") === sig) return;
    sec.setAttribute("data-sig", sig);
    var body = sec.__body;
    body.innerHTML = "";
    var nav = el("div", "cal-nav");
    var prev = el("button", "cal-arrow", "‹"); prev.type = "button"; prev.setAttribute("aria-label", "Previous month");
    var next = el("button", "cal-arrow", "›"); next.type = "button"; next.setAttribute("aria-label", "Next month");
    nav.appendChild(prev);
    nav.appendChild(el("div", "cal-month", m.toLocaleDateString("en-IN", { month: "long", year: "numeric" })));
    nav.appendChild(next);
    prev.addEventListener("click", function () { cal.month = new Date(m.getFullYear(), m.getMonth() - 1, 1); cal.day = null; schedule(); });
    next.addEventListener("click", function () { cal.month = new Date(m.getFullYear(), m.getMonth() + 1, 1); cal.day = null; schedule(); });
    body.appendChild(nav);
    var grid = el("div", "cal-grid");
    ["S", "M", "T", "W", "T", "F", "S"].forEach(function (w) { grid.appendChild(el("div", "cal-wd", w)); });
    var first = m.getDay(), days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    for (var i = 0; i < first; i++) grid.appendChild(el("div", "cal-blank"));
    for (var dd = 1; dd <= days; dd++) {
      var date = new Date(m.getFullYear(), m.getMonth(), dd);
      var evs = eventsOn(list, date);
      var c = el("button", "cal-day"); c.type = "button";
      if (dayKey(date) === dayKey(now)) c.classList.add("today");
      if (cal.day && dayKey(date) === dayKey(cal.day)) c.classList.add("on");
      if (date.getDay() === 0) c.classList.add("sun");
      if (evs.some(function (e) { return e.kind === "h"; })) c.classList.add("hol");
      c.appendChild(el("span", "cal-n", String(dd)));
      if (evs.length) {
        var dots = el("span", "cal-dots");
        evs.slice(0, 3).forEach(function (e) { dots.appendChild(el("i", "cal-dot k-" + e.kind)); });
        c.appendChild(dots);
      }
      c.addEventListener("click", (function (dt) { return function () { cal.day = cal.day && dayKey(cal.day) === dayKey(dt) ? null : dt; schedule(); }; })(date));
      grid.appendChild(c);
    }
    body.appendChild(grid);
    var legend = el("div", "cal-legend");
    [["h", "Holiday"], ["e", "Event"], ["a", "Exam / academic"]].forEach(function (l) { var s = el("span", ""); s.appendChild(el("i", "cal-dot k-" + l[0])); s.appendChild(document.createTextNode(l[1])); legend.appendChild(s); });
    body.appendChild(legend);
    var shown;
    if (cal.day) shown = eventsOn(list, cal.day);
    else {
      var mEnd = new Date(m.getFullYear(), m.getMonth() + 1, 0, 23, 59);
      shown = list.filter(function (e) { return e.end >= m && e.start <= mEnd; });
    }
    var lst = el("div", "cal-list");
    lst.appendChild(el("div", "cal-lhead", cal.day ? fmtDate(cal.day) : "This month"));
    if (!shown.length) lst.appendChild(el("div", "cal-none", cal.day ? "Nothing on this day." : "No holidays or events this month."));
    shown.forEach(function (e) {
      var row = el("div", "cal-item k-" + e.kind);
      var dbox = el("div", "cal-date");
      dbox.appendChild(el("b", "", String(e.start.getDate())));
      dbox.appendChild(el("span", "", e.start.toLocaleDateString("en-IN", { month: "short" })));
      row.appendChild(dbox);
      var t = el("div", "cal-text");
      t.appendChild(el("div", "cal-title", e.title));
      var when = dayKey(e.start) === dayKey(e.end) ? e.cat : e.cat + " · till " + fmtDate(e.end);
      t.appendChild(el("div", "cal-sub", when));
      row.appendChild(t);
      lst.appendChild(row);
    });
    body.appendChild(lst);
  };

  /* ================= home: social media ================= */
  var social = { key: null, links: null, ids: {}, tab: null, tries: 0 };
  var NETS = [
    ["facebook", "Facebook", "#1877F2", '<path fill="currentColor" stroke="none" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z"/>'],
    ["instagram", "Instagram", "#E1306C", '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/>'],
    ["x", "X", "#111111", '<path fill="currentColor" stroke="none" transform="translate(2.4 2.4) scale(.8)" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>'],
    ["youtube", "YouTube", "#FF0000", '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path fill="currentColor" stroke="none" d="M10 9v6l5.2-3z"/>']
  ];
  var LINKS_ONLY = [["website", "Website", "#0F766E", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>']];
  // https:// in front of bare addresses ("www.facebook.com/x", "facebook.com/x").
  var fullUrl = function (u) {
    u = String(u || "").trim();
    if (!u) return "";
    if (/^\/\//.test(u)) u = "https:" + u;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
    return /^https?:\/\//i.test(u) ? u.replace(/^http:/i, "https:") : "";
  };
  var socialFrom = function (rows) {
    var d = {}, ids = {};
    rows.forEach(function (r) {
      if (!r || r.is_active === false || r.active === false) return;
      var k = String(r.platform || r.type || "").toLowerCase().replace(/[^a-z]/g, "");
      if (k === "twitter" || k === "xtwitter") k = "x";
      if (k === "schoolwebsite" || k === "web") k = "website";
      if (!k || d[k]) return;
      var id = r.platform_id ? String(r.platform_id).trim().replace(/^@/, "") : "";
      var u = fullUrl(r.url || r.link);
      if (!u && id) {
        if (k === "facebook") u = "https://www.facebook.com/" + id;
        else if (k === "instagram") u = "https://www.instagram.com/" + id;
        else if (k === "x") u = "https://x.com/" + id;
        else if (k === "youtube" && /^UC/.test(id)) u = "https://www.youtube.com/channel/" + id;
      }
      if (!u) return;
      d[k] = u;
      if (id) ids[k] = id;
    });
    return { links: d, ids: ids };
  };
  var SOCIAL_CACHE = "edureone.app.social.";
  var loadSocial = function () {
    // Not tied to knowing the branch: the API answers for the signed-in one.
    var inst = activeInstitute() || "current";
    if (!apiBase()) return;
    // The portal's own Social Media page loaded these: use its answer.
    var seen = api.data.social;
    if (seen && seen.body && (!social.at || seen.at > social.at)) {
      var got = socialFrom(listOf(seen.body));
      social = { key: inst, links: got.links, ids: got.ids, tab: social.key === inst ? social.tab : null, at: seen.at, busy: false, tries: 0 };
      try { localStorage.setItem(SOCIAL_CACHE + inst, JSON.stringify(got)); } catch (e) {}
      return;
    }
    var now = Date.now();
    if (social.key === inst && (social.busy || now < (social.next || 0))) return;
    if (social.key !== inst) {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(SOCIAL_CACHE + inst) || "null"); } catch (e) {}
      social = { key: inst, links: cached ? cached.links : null, ids: cached ? cached.ids || {} : {}, tab: null, tries: 0 };
    }
    social.busy = true;
    var finish = function (got, ok) {
      if (social.key !== inst) return;
      social.busy = false;
      if (ok) {
        social.links = got.links; social.ids = got.ids; social.tries = 0;
        social.next = Date.now() + 5 * 60 * 1000; // refresh at most every 5 minutes
        try { localStorage.setItem(SOCIAL_CACHE + inst, JSON.stringify(got)); } catch (e) {}
      } else {
        // Network hiccup or the page's sign-in not ready yet: try again soon.
        social.tries = (social.tries || 0) + 1;
        social.next = Date.now() + Math.min(60000, 3000 * social.tries);
        if (!social.links) social.links = {};
      }
      schedule();
    };
    // The portal's own Social Media module (admin > Social Media) first; the
    // older app-links add-on only when the school API has no such module.
    var addon = function () {
      if (inst === "current") { finish({ links: {}, ids: {} }, true); return; }
      apiFetch("/branding/app-links?institute_uuid=" + encodeURIComponent(inst), { noAuth: true }).then(function (b) {
        var d = (b && b.data) || {}, rows = [];
        for (var k in d) if (d[k]) rows.push({ platform: k, url: d[k] });
        finish(socialFrom(rows), true);
      }).catch(function (err) { finish(null, err && err.status === 404); });
    };
    apiFetch("/social-media/links").then(function (b) {
      var rows = listOf(b);
      if (rows.length) finish(socialFrom(rows), true); else addon();
    }).catch(function (err) {
      if (err && (err.status === 404 || err.status === 405)) addon();
      else finish(null, false);
    });
  };
  var handleOf = function (url) {
    try { return new URL(url).pathname.split("/").filter(Boolean)[0] || ""; } catch (e) { return ""; }
  };
  // What goes inside the widget for each network (each scrolls inside itself).
  var feedFrame = function (net, url, width, id) {
    var h = 520, src = null;
    var handle = (id && id.replace(/^@/, "")) || handleOf(url);
    if (net === "facebook") src = "https://www.facebook.com/plugins/page.php?href=" + encodeURIComponent(id ? "https://www.facebook.com/" + id : url) + "&tabs=timeline&width=" + Math.min(500, Math.max(180, width)) + "&height=" + h + "&small_header=true&adapt_container_width=true&hide_cover=false&show_facepile=false";
    else if (net === "instagram" && handle) src = "https://www.instagram.com/" + encodeURIComponent(handle) + "/embed/";
    else if (net === "x" && handle) src = "https://syndication.twitter.com/srv/timeline-profile/screen-name/" + encodeURIComponent(handle) + "?dnt=true&showHeader=true&showReplies=false";
    else if (net === "youtube") {
      var m = (id && /^(UC|PL|UU)[A-Za-z0-9_-]+$/.test(id) && [0, id]) || /[?&]list=([A-Za-z0-9_-]+)/.exec(url) || /\/channel\/(UC[A-Za-z0-9_-]+)/.exec(url);
      if (m) src = "https://www.youtube-nocookie.com/embed/videoseries?list=" + encodeURIComponent(m[1].indexOf("UC") === 0 ? "UU" + m[1].slice(2) : m[1]);
    }
    if (!src) return null;
    var f = document.createElement("iframe");
    f.src = src; f.className = "so-frame"; f.setAttribute("loading", "lazy");
    f.setAttribute("title", net + " updates");
    f.setAttribute("allow", "encrypted-media; picture-in-picture");
    f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    return f;
  };
  var buildSocial = function () {
    var sec = el("section", "eh-sec eh-social");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "Social Media"));
    sec.__site = el("button", "so-site"); sec.__site.type = "button";
    head.appendChild(sec.__site);
    sec.appendChild(head);
    sec.__tabs = el("div", "so-seg");
    sec.__feed = el("div", "so-feed");
    sec.appendChild(sec.__tabs); sec.appendChild(sec.__feed);
    return sec;
  };
  var socialIcon = function (n) {
    var ic = el("span", "so-tic");
    ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + n[3] + "</svg>";
    return ic;
  };
  // Clean segmented tabs (one per network the school added), a sliding
  // highlight, and the chosen network's live feed scrolling inside the card.
  var paintSocial = function (sec) {
    loadSocial();
    var links = social.links || {};
    var ok = function (n) { return /^https:\/\//i.test(String(links[n[0]] || "")); };
    var nets = NETS.filter(ok), extra = LINKS_ONLY.filter(ok);
    if (nets.length && !nets.some(function (n) { return n[0] === social.tab; })) social.tab = nets[0][0];
    sec.classList.toggle("edureone-hidden", !nets.length && !extra.length);

    // Website: a small link in the header.
    var site = extra[0];
    var siteSig = site ? links[site[0]] : "";
    if (sec.__site.getAttribute("data-sig") !== siteSig) {
      sec.__site.setAttribute("data-sig", siteSig);
      sec.__site.innerHTML = "";
      sec.__site.classList.toggle("edureone-hidden", !site);
      if (site) {
        sec.__site.appendChild(socialIcon(site));
        sec.__site.appendChild(el("span", "", "Website"));
        sec.__site.onclick = function () { post({ type: "external", url: String(links[site[0]]) }); };
      }
    }

    // Tabs: rebuilt only when the set of networks changes.
    var tabs = sec.__tabs;
    var tabSig = social.key + ":" + nets.map(function (n) { return n[0] + "=" + links[n[0]] + "#" + (social.ids[n[0]] || ""); }).join("|");
    if (tabs.getAttribute("data-sig") !== tabSig) {
      tabs.setAttribute("data-sig", tabSig);
      tabs.innerHTML = "";
      tabs.style.setProperty("--n", String(Math.max(1, nets.length)));
      tabs.appendChild(el("span", "so-ind"));
      nets.forEach(function (n) {
        var t = el("button", "so-tab"); t.type = "button";
        t.setAttribute("role", "tab"); t.setAttribute("data-net", n[0]);
        t.style.setProperty("--c", n[2]);
        t.appendChild(socialIcon(n)); t.appendChild(el("span", "so-tl", n[1]));
        t.addEventListener("click", function () {
          if (social.tab === n[0]) return;
          social.tab = n[0];
          try { if (navigator.vibrate) navigator.vibrate(5); } catch (e) {}
          schedule();
        });
        tabs.appendChild(t);
      });
      sec.__feed.removeAttribute("data-sig");
    }
    tabs.classList.toggle("edureone-hidden", nets.length < 2);
    var idx = 0;
    Array.prototype.forEach.call(tabs.querySelectorAll(".so-tab"), function (t, i) {
      var on = t.getAttribute("data-net") === social.tab;
      if (on) idx = i;
      t.classList.toggle("on", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    var ind = tabs.querySelector(".so-ind");
    if (ind) ind.style.transform = "translateX(" + (idx * 100) + "%)";

    // Feed for the chosen tab.
    var feed = sec.__feed;
    var cur = nets.filter(function (n) { return n[0] === social.tab; })[0];
    var feedSig = cur ? tabSig + ">" + cur[0] : "";
    feed.classList.toggle("edureone-hidden", !cur);
    if (feed.getAttribute("data-sig") === feedSig) return;
    feed.setAttribute("data-sig", feedSig);
    feed.innerHTML = "";
    if (!cur) return;
    var url = String(links[cur[0]]);
    var box = el("div", "so-box");
    var frame = feedFrame(cur[0], url, (sec.clientWidth || 340) - 26, social.ids[cur[0]]);
    if (frame) {
      box.classList.add("loading");
      frame.addEventListener("load", function () { box.classList.remove("loading"); });
      setTimeout(function () { box.classList.remove("loading"); }, 6000);
      box.appendChild(frame);
    } else {
      var empty = el("div", "so-empty");
      empty.appendChild(socialIcon(cur));
      empty.appendChild(el("div", "", "See the latest " + cur[1] + " posts from your school."));
      box.appendChild(empty);
    }
    feed.appendChild(box);
    var open = el("button", "so-open"); open.type = "button";
    open.appendChild(el("span", "", "Open in " + cur[1]));
    open.appendChild(el("span", "so-arrow", "↗"));
    open.addEventListener("click", function () { post({ type: "external", url: url }); });
    feed.appendChild(open);
  };

  /* ================= simple layout: page and menu ================= */
  // The portal's "Viewing student" strip: in the Simple layout the student is
  // changed from the profile menu instead.
  var hideViewingStudent = function () {
    if (!isSimple()) return;
    Array.prototype.forEach.call(document.querySelectorAll("p.text-xs"), function (p) {
      if (!/^viewing student$/i.test(textOf(p))) return;
      var bar = p.parentElement && p.parentElement.parentElement;
      if (bar && bar.classList.contains("border-b") && !bar.classList.contains("edureone-hidden")) bar.classList.add("edureone-hidden");
    });
  };
  // Names (MPS, 19 Dec): the portal's menu and page titles say Notices,
  // Calendar and Event Gallery too, so the whole app uses one name for each.
  var SIMPLE_NAMES = { "/student/assignments": "Homework", "/student/notices": "Notices", "/student/calendar": "Calendar", "/student/gallery": "Event Gallery" };
  var setLabel = function (node, name) {
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var t, first = null;
    while ((t = walker.nextNode())) { if (t.nodeValue.trim()) { if (!first) first = t; else t.nodeValue = ""; } }
    if (first && first.nodeValue.trim() !== name) first.nodeValue = name;
  };
  var simpleNames = function () {
    if (!isSimple()) return;
    Object.keys(SIMPLE_NAMES).forEach(function (path) {
      var name = SIMPLE_NAMES[path];
      document.querySelectorAll(".app-mobile-sidebar a[href='" + path + "'],[data-sidebar=sidebar] a[href='" + path + "']").forEach(function (a) {
        if (textOf(a) !== name) setLabel(a, name);
      });
      if (location.pathname === path) {
        var h1 = q("main h1");
        if (h1 && textOf(h1) !== name) setLabel(h1, name);
      }
    });
  };
  // Profile menu: "Change student" just above "Sign out".
  var profileMenu = function () {
    if (!isSimple()) return;
    var menu = q("[role=menu][data-state=open]");
    if (!menu || menu.querySelector(".eapp-change-student")) return;
    var items = menu.querySelectorAll("[role=menuitem]");
    var out = null;
    Array.prototype.forEach.call(items, function (it) { if (/^(sign|log) ?out$/i.test(textOf(it))) out = it; });
    if (!out) return;
    var item = out.cloneNode(false);
    item.className = out.className + " eapp-change-student";
    item.removeAttribute("id");
    item.removeAttribute("data-highlighted");
    item.removeAttribute("aria-disabled");
    item.removeAttribute("data-disabled");
    item.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7"/></svg><span>Change student</span>';
    item.style.color = "inherit";
    item.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      setTimeout(function () { window.__edureoneNavigate("/select-student"); }, 120);
    }, true);
    out.parentNode.insertBefore(item, out);
  };

  // The school's own menu (read by the bridge): a home section whose module
  // the school switched off on its website is left out too.
  var WEB_MENU_KEY = "edureone.app.webmenu";
  var webMenu = function () { try { return JSON.parse(localStorage.getItem(WEB_MENU_KEY) || "null"); } catch (e) { return null; } };
  var moduleOn = function (path) {
    var m = webMenu();
    return !Array.isArray(m) || !m.length || m.indexOf(path) >= 0;
  };
  var showSection = function (sec, path) { if (sec) sec.style.display = moduleOn(path) ? "" : "none"; };

  /* ================= home: put it together ================= */
  var homeExtras = function () {
    if (location.pathname.indexOf("/student/dashboard") !== 0) return;
    var box = document.getElementById("edureone-home");
    if (!box) return;
    hidePortalHeader();
    greeting(box);
    // Modern (Dev, 14 Dec): groups, Event Gallery, Notice Board, School Calendar, Social Media.
    // Simple (MPS, 17 Dec): Latest Notice, Event Gallery, Social Media.
    var extra = box.querySelector(".eh-extra");
    if (!extra) {
      extra = el("div", "eh-extra");
      extra.__n = buildNotices(); extra.__g = buildGallery(); extra.__s = buildSocial();
      if (!isSimple()) extra.__c = buildCalendar();
      (isSimple() ? [extra.__n, extra.__g, extra.__s] : [extra.__g, extra.__n, extra.__c, extra.__s]).forEach(function (x) { extra.appendChild(x); });
      box.appendChild(extra);
    }
    paintNotices(extra.__n);
    paintGallery(extra.__g);
    if (extra.__c) paintCalendar(extra.__c);
    paintSocial(extra.__s);
    showSection(extra.__n, "/student/notices");
    showSection(extra.__c, "/student/notices");
    showSection(extra.__g, "/student/gallery");
    showSection(extra.__s, "/student/social-media");
  };


  /* ================= syllabus (drawn by the app) ================= */
  var SY_STATUS = { COMPLETED: ["Completed", "ok"], IN_PROGRESS: ["In progress", "warn"], STARTED: ["In progress", "warn"], NOT_STARTED: ["Not started", ""] };
  var openSyllabus = function () {
    var old = q(".sy-view"); if (old) old.remove();
    var wrap = el("div", "sy-view");
    var head = el("div", "sy-head");
    var back = el("button", "sy-back", "‹"); back.type = "button"; back.setAttribute("aria-label", "Back");
    head.appendChild(back);
    var ht = el("div", "sy-htext");
    ht.appendChild(el("div", "sy-title", "Syllabus"));
    var sub = el("div", "sy-sub", "");
    ht.appendChild(sub);
    head.appendChild(ht);
    var body = el("div", "sy-body");
    body.appendChild(el("div", "eh-empty", "Loading syllabus…"));
    wrap.appendChild(head); wrap.appendChild(body);
    back.addEventListener("click", function () { wrap.remove(); schedule(); });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    schedule();
    apiFetch("/student-portal/syllabus").then(function (b) {
      var d = (b && b.data) || {};
      var subs = Array.isArray(d.subjects) ? d.subjects : [];
      sub.textContent = d.session_year ? "Academic year " + d.session_year : "";
      body.innerHTML = "";
      if (!subs.length) { body.appendChild(el("div", "eh-empty", "The syllabus for your class has not been published yet.")); return; }
      subs.forEach(function (s, i) {
        var card = el("div", "sy-card" + (i === 0 ? " open" : ""));
        var top = el("button", "sy-top"); top.type = "button";
        var tt = el("div", "sy-ttext");
        tt.appendChild(el("div", "sy-subj", s.subject_name || "Subject"));
        var units = Array.isArray(s.units) ? s.units : [];
        tt.appendChild(el("div", "sy-meta", units.length + (units.length === 1 ? " unit" : " units") + " · " + (s.completed || 0) + " completed"));
        var bar = el("div", "sy-bar"); var fill = el("i", ""); fill.style.width = Math.max(0, Math.min(100, num(s.percent))) + "%"; bar.appendChild(fill);
        tt.appendChild(bar);
        top.appendChild(tt);
        top.appendChild(el("span", "sy-pct", Math.round(num(s.percent)) + "%"));
        top.addEventListener("click", function () { card.classList.toggle("open"); });
        card.appendChild(top);
        var list = el("div", "sy-units");
        units.forEach(function (u) {
          var row = el("div", "sy-unit");
          var no = el("div", "sy-no", u.unit_no != null ? String(u.unit_no) : "•");
          row.appendChild(no);
          var ut = el("div", "sy-utext");
          ut.appendChild(el("div", "sy-utitle", u.title || "Unit"));
          var topics = Array.isArray(u.topics) ? u.topics.map(function (t) { return typeof t === "string" ? t : (t && (t.title || t.name)) || ""; }).filter(Boolean) : (u.topics ? [String(u.topics)] : []);
          if (topics.length) ut.appendChild(el("div", "sy-topics", topics.join(" · ")));
          var when = [u.term ? String(u.term) : "", u.planned_start ? fmtDate(u.planned_start) + (u.planned_end ? " – " + fmtDate(u.planned_end) : "") : "", u.weightage_marks ? u.weightage_marks + " marks" : ""].filter(Boolean).join(" · ");
          if (when) ut.appendChild(el("div", "sy-when", when));
          row.appendChild(ut);
          var st = SY_STATUS[String(u.status || "NOT_STARTED").toUpperCase()] || [String(u.status), ""];
          row.appendChild(el("span", "et-pill " + st[1], st[0]));
          list.appendChild(row);
        });
        card.appendChild(list);
        body.appendChild(card);
      });
    }).catch(function (e) {
      body.innerHTML = "";
      body.appendChild(el("div", "eh-empty", e && (e.status === 403 || e.status === 404) ? "The syllabus is not available for your school yet." : "The syllabus could not be loaded. Please try again."));
    });
  };

  /* ================= fees: Unpaid / Paid ================= */
  var fees = { tab: "unpaid", sel: {}, enteredAt: 0, busy: false, fallback: false };
  var duesStatus = function (d) {
    var s = String((d && (d.status || d.payment_status)) || "").toUpperCase();
    if (s === "PAID" || s === "COMPLETED") return "PAID";
    if (s.indexOf("ADVANCE") === 0) return "ADVANCE";
    if (s === "OVERDUE" || s === "LATE") return "OVERDUE";
    return "DUE";
  };
  var monthKey = function (m) { return m ? String(m).slice(0, 10) : "other"; };
  var unpaidMonths = function (dues) {
    var map = {}, order = [];
    dues.forEach(function (d) {
      if (!d || !d.due_uuid || duesStatus(d) === "ADVANCE" || num(d.balance_amount) <= 0) return;
      var k = monthKey(d.fee_month);
      if (!map[k]) { map[k] = { key: k, month: d.fee_month, dues: [], fee: 0, late: 0, total: 0, overdue: false, due: null }; order.push(k); }
      var m = map[k], bal = Math.max(0, num(d.balance_amount)), late = Math.min(bal, Math.max(0, num(d.late_fee)));
      m.dues.push(d); m.total += bal; m.late += late; m.fee += bal - late;
      if (duesStatus(d) === "OVERDUE") m.overdue = true;
      var dd = dateOf(d.due_date); if (dd && (!m.due || dd < m.due)) m.due = dd;
    });
    return order.map(function (k) { return map[k]; }).sort(function (a, b) {
      var x = dateOf(a.month), y = dateOf(b.month);
      return (x ? x.getTime() : 9e15) - (y ? y.getTime() : 9e15);
    });
  };
  var paidMonths = function (payments) {
    var map = {}, order = [];
    payments.forEach(function (p) {
      var st = String(p.transaction_status || "SUCCESS").toUpperCase();
      if (st !== "SUCCESS" && st !== "COMPLETED" && st !== "PAID") return;
      var details = Array.isArray(p.details) && p.details.length ? p.details : [{ fee_month: p.advance_for_month || null, paid_amount: pick(p, ["paid_amount", "amount", "total_amount"]), component_name: null }];
      var per = {};
      details.forEach(function (d) {
        var k = monthKey(d.fee_month);
        if (!per[k]) per[k] = { month: d.fee_month, amount: 0, comps: [] };
        per[k].amount += num(d.paid_amount != null ? d.paid_amount : d.amount);
        if (d.component_name && per[k].comps.indexOf(d.component_name) < 0) per[k].comps.push(d.component_name);
      });
      Object.keys(per).forEach(function (k) {
        if (!map[k]) { map[k] = { key: k, month: per[k].month, total: 0, items: [] }; order.push(k); }
        map[k].total += per[k].amount;
        map[k].items.push({ p: p, amount: per[k].amount, comps: per[k].comps });
      });
    });
    return order.map(function (k) { return map[k]; }).sort(function (a, b) {
      var x = dateOf(a.month), y = dateOf(b.month);
      return (y ? y.getTime() : -1) - (x ? x.getTime() : -1);
    });
  };
  // Answers from before this visit are used only if the page does not ask again.
  var freshFor = function (key) {
    var d = api.data[key];
    if (!d) return null;
    return d.at >= fees.enteredAt - 2000 || Date.now() - fees.enteredAt > 6000 ? d : null;
  };
  var CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
  var LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var buildFees = function () {
    var box = el("div", "ef-box");
    box.id = "edureone-fees";
    var head = el("div", "ef-head");
    head.appendChild(el("h1", "ef-h1", "Fees"));
    head.appendChild(el("div", "ef-sub", ""));
    box.appendChild(head);
    var tabs = el("div", "ef-tabs");
    [["unpaid", "Unpaid Fees"], ["paid", "Paid Fees"]].forEach(function (t) {
      var b = el("button", "ef-tab", t[1]); b.type = "button"; b.setAttribute("data-tab", t[0]);
      b.addEventListener("click", function () { fees.tab = t[0]; box.removeAttribute("data-sig"); schedule(); });
      tabs.appendChild(b);
    });
    box.appendChild(tabs);
    box.__body = el("div", "ef-body");
    box.appendChild(box.__body);
    return box;
  };
  var feesPage = function () {
    var on = location.pathname.indexOf("/student/fees") === 0 && !fees.fallback;
    var html = document.documentElement;
    var box = document.getElementById("edureone-fees");
    if (!on) {
      if (location.pathname.indexOf("/student/fees") !== 0) { fees.enteredAt = 0; fees.fallback = false; }
      html.classList.remove("ef-on");
      if (box) box.remove();
      return;
    }
    if (!fees.enteredAt) {
      fees.enteredAt = Date.now(); fees.sel = {}; fees.tab = "unpaid";
      setTimeout(schedule, 6500);
      // Nothing at all after a while: show the portal's own fees page instead.
      setTimeout(function () {
        if (location.pathname.indexOf("/student/fees") === 0 && !api.data.dues) { fees.fallback = true; schedule(); }
      }, 15000);
    }
    var main = q("main");
    if (!main) return;
    if (!box || box.parentNode !== main) { if (box) box.remove(); box = buildFees(); main.insertBefore(box, main.firstChild); }
    html.classList.add("ef-on");
    paintFees(box);
  };
  var paintFees = function (box) {
    var dues = freshFor("dues"), pays = freshFor("payments");
    var sig = fees.tab + "|" + (dues ? dues.at + (dues.error ? "e" : "") : "-") + "|" + (pays ? pays.at + (pays.error ? "e" : "") : "-") + "|" + Object.keys(fees.sel).sort().join(",") + "|" + fees.busy;
    if (box.getAttribute("data-sig") === sig) return;
    box.setAttribute("data-sig", sig);
    box.querySelectorAll(".ef-tab").forEach(function (t) { t.classList.toggle("on", t.getAttribute("data-tab") === fees.tab); });
    var sub = box.querySelector(".ef-sub");
    sub.textContent = api.sessionYear ? "Academic year " + api.sessionYear : "";
    var body = box.__body;
    body.innerHTML = "";
    if (fees.tab === "unpaid") {
      if (!dues) { body.appendChild(el("div", "eh-empty", "Loading your fees…")); return; }
      if (dues.error) { body.appendChild(feesError()); return; }
      paintUnpaid(body, unpaidMonths(listOf(dues.body)));
    } else {
      if (!pays) { body.appendChild(el("div", "eh-empty", "Loading your payments…")); return; }
      if (pays.error) { body.appendChild(feesError()); return; }
      paintPaid(body, paidMonths(listOf(pays.body)));
    }
  };
  var feesError = function () {
    var w = el("div", "eh-empty");
    w.appendChild(el("div", "", "Your fees could not be loaded."));
    var b = el("button", "ef-ghost", "Open the full fees page"); b.type = "button";
    b.addEventListener("click", function () { fees.fallback = true; schedule(); });
    w.appendChild(b);
    return w;
  };
  var paintUnpaid = function (body, months) {
    // Selection is by month only: picking any fee of a month picks all of it.
    var keys = months.map(function (m) { return m.key; });
    Object.keys(fees.sel).forEach(function (k) { if (keys.indexOf(k) < 0) delete fees.sel[k]; });
    if (!months.length) {
      var ok = el("div", "ef-clear");
      ok.appendChild(el("div", "ef-clear-t", "No unpaid fees"));
      ok.appendChild(el("div", "ef-clear-s", "All fees for this year are paid. Thank you!"));
      body.appendChild(ok);
      return;
    }
    var allOn = months.every(function (m) { return fees.sel[m.key]; });
    var bar = el("button", "ef-all" + (allOn ? " on" : "")); bar.type = "button";
    var c0 = el("span", "ef-check"); c0.innerHTML = CHECK;
    bar.appendChild(c0);
    bar.appendChild(el("span", "", "Select all months"));
    bar.appendChild(el("span", "ef-all-n", months.length + (months.length === 1 ? " month" : " months")));
    bar.addEventListener("click", function () {
      if (allOn) fees.sel = {}; else months.forEach(function (m) { fees.sel[m.key] = 1; });
      schedule();
    });
    body.appendChild(bar);
    months.forEach(function (m) {
      var on = !!fees.sel[m.key];
      var card = el("div", "ef-month" + (on ? " on" : ""));
      var top = el("button", "ef-mtop"); top.type = "button";
      var c = el("span", "ef-check"); c.innerHTML = CHECK;
      top.appendChild(c);
      var t = el("div", "ef-mtext");
      t.appendChild(el("div", "ef-mname", fmtMonth(m.month)));
      var sub = m.dues.length + (m.dues.length === 1 ? " fee" : " fees") + (m.due ? " · due " + fmtDate(m.due) : "");
      t.appendChild(el("div", "ef-msub", sub));
      top.appendChild(t);
      var side = el("div", "ef-mside");
      side.appendChild(el("div", "ef-mamt", inr(m.total)));
      side.appendChild(el("span", "et-pill " + (m.overdue ? "bad" : "warn"), m.overdue ? "Overdue" : "Due"));
      top.appendChild(side);
      top.addEventListener("click", function () { if (fees.sel[m.key]) delete fees.sel[m.key]; else fees.sel[m.key] = 1; schedule(); });
      card.appendChild(top);
      var comps = el("div", "ef-comps");
      m.dues.forEach(function (d) {
        var row = el("div", "ef-comp");
        var cc = el("span", "ef-cbox"); cc.innerHTML = on ? CHECK : "";
        row.appendChild(cc);
        row.appendChild(el("span", "ef-cname", d.component_name || "Fee"));
        var bal = Math.max(0, num(d.balance_amount)), late = Math.min(bal, Math.max(0, num(d.late_fee)));
        row.appendChild(el("span", "ef-camt", inr(bal - late)));
        comps.appendChild(row);
      });
      if (m.late > 0) {
        var lr = el("div", "ef-comp ef-late");
        lr.appendChild(el("span", "ef-cbox", ""));
        lr.appendChild(el("span", "ef-cname", "Late fee"));
        lr.appendChild(el("span", "ef-camt", inr(m.late)));
        comps.appendChild(lr);
      }
      var note = el("div", "ef-lock");
      note.innerHTML = LOCK;
      note.appendChild(el("span", "", "All fees of a month are paid together"));
      comps.appendChild(note);
      // Tapping any fee of the month picks (or drops) the whole month.
      comps.addEventListener("click", function () { if (fees.sel[m.key]) delete fees.sel[m.key]; else fees.sel[m.key] = 1; schedule(); });
      card.appendChild(comps);
      body.appendChild(card);
    });
    var chosen = months.filter(function (m) { return fees.sel[m.key]; });
    var fee = 0, late = 0, total = 0;
    chosen.forEach(function (m) { fee += m.fee; late += m.late; total += m.total; });
    var sum = el("div", "ef-sum");
    var lines = el("div", "ef-lines");
    var line = function (a, b, cls) { var r = el("div", "ef-line " + (cls || "")); r.appendChild(el("span", "", a)); r.appendChild(el("span", "", b)); lines.appendChild(r); };
    line(chosen.length ? chosen.length + (chosen.length === 1 ? " month selected" : " months selected") : "No month selected", "");
    line("Fee amount", inr(fee));
    line("Late fee", inr(late), late > 0 ? "ef-red" : "");
    line("Total payable", inr(total), "ef-total");
    sum.appendChild(lines);
    var pay = el("button", "ef-pay", fees.busy ? "Opening payment…" : (total > 0 ? "Pay Now · " + inr(total) : "Pay Now"));
    pay.type = "button";
    pay.disabled = !chosen.length || fees.busy;
    pay.addEventListener("click", function () { confirmPay(chosen, fee, late, total); });
    sum.appendChild(pay);
    body.appendChild(sum);
  };
  var confirmPay = function (chosen, fee, late, total) {
    if (!chosen.length || fees.busy) return;
    var body = el("div", "es-body");
    var dl = document.createElement("dl");
    chosen.forEach(function (m) {
      dl.appendChild(el("dt", "", fmtMonth(m.month)));
      dl.appendChild(el("dd", "", inr(m.total) + (m.late > 0 ? " (late fee " + inr(m.late) + ")" : "")));
    });
    dl.appendChild(el("dt", "", "Fee amount")); dl.appendChild(el("dd", "", inr(fee)));
    dl.appendChild(el("dt", "", "Late fee")); dl.appendChild(el("dd", "", inr(late)));
    dl.appendChild(el("dt", "", "Total payable")); dl.appendChild(el("dd", "ef-total", inr(total)));
    body.appendChild(dl);
    body.appendChild(el("p", "ef-note", "You will be taken to the school's secure payment page. Fees move to Paid once the payment is confirmed."));
    showSheet("Pay fees", body, [
      { label: "Pay " + inr(total), run: function () { startPayment(chosen, total); } },
      { label: "Cancel", main: false, run: function () {} }
    ]);
  };
  var GATEWAYS = ["worldline", "sabpaisa", "payu", "ccavenue"];
  var startPayment = function (chosen, total) {
    var dues = [];
    chosen.forEach(function (m) { m.dues.forEach(function (d) { dues.push(d); }); });
    var student = dues[0] && dues[0].student_uuid;
    if (!student || dues.some(function (d) { return d.student_uuid !== student; })) { toast("Please pick fees of one student."); return; }
    fees.busy = true; schedule();
    var done = function (msg) { fees.busy = false; if (msg) toast(msg); schedule(); };
    apiFetch("/payments/gateway").then(function (b) {
      var info = (b && b.data) || {};
      if (info.available === false) throw { shown: info.message || "Online payment is not set up for this school yet." };
      var gw = String(info.gateway || "worldline").toLowerCase();
      if (GATEWAYS.indexOf(gw) < 0) gw = "worldline";
      return apiFetch("/payments/" + gw + "/create-session", { method: "POST", body: { student_uuid: student, due_uuids: dues.map(function (d) { return d.due_uuid; }), remarks: null } })
        .then(function (r) { return { gw: gw, data: (r && r.data) || {} }; });
    }).then(function (res) {
      var url = String(res.data.redirect_url || "");
      if (!/^https:\/\//i.test(url)) throw { shown: "The payment page could not be opened." };
      try {
        sessionStorage.setItem("edureon:" + res.gw + ":pending", JSON.stringify({
          merchant_txn_id: res.data.merchant_txn_id, collection: false,
          institute_uuid: activeInstitute(), return_path: "/student/fees"
        }));
      } catch (e) {}
      location.assign(url);
      setTimeout(function () { done(null); }, 8000);
    }).catch(function (e) {
      done((e && e.shown) || errText(e, "Payment could not be started. Please try again."));
    });
  };
  var paintPaid = function (body, months) {
    if (!months.length) { body.appendChild(el("div", "eh-empty", "No payments yet this year.")); return; }
    months.forEach(function (m) {
      var card = el("div", "ef-month ef-paid");
      var top = el("div", "ef-mtop");
      var t = el("div", "ef-mtext");
      t.appendChild(el("div", "ef-mname", m.key === "other" ? "Other payments" : fmtMonth(m.month)));
      t.appendChild(el("div", "ef-msub", m.items.length + (m.items.length === 1 ? " payment" : " payments")));
      top.appendChild(t);
      var side = el("div", "ef-mside");
      side.appendChild(el("div", "ef-mamt", inr(m.total)));
      side.appendChild(el("span", "et-pill ok", "Paid"));
      top.appendChild(side);
      card.appendChild(top);
      m.items.forEach(function (it) {
        var p = it.p;
        var tx = el("div", "ef-rc");
        var r1 = el("div", "ef-rc-top");
        var who = el("div", "ef-rc-who");
        who.appendChild(el("div", "ef-rc-no", p.receipt_no ? "Receipt " + p.receipt_no : "Payment"));
        var when = fmtDate(pick(p, ["payment_date", "created_at"]));
        var mode = pick(p, ["payment_mode", "payment_method", "mode"]);
        who.appendChild(el("div", "ef-rc-meta", [when ? "Paid on " + when : "", mode ? String(mode).replace(/_/g, " ").toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); }) : ""].filter(Boolean).join(" · ")));
        r1.appendChild(who);
        r1.appendChild(el("div", "ef-rc-amt", inr(it.amount)));
        tx.appendChild(r1);
        if (it.comps.length) {
          var chips = el("div", "ef-rc-chips");
          it.comps.forEach(function (c) { chips.appendChild(el("span", "ef-chip", c)); });
          tx.appendChild(chips);
        }
        var ref = pick(p, ["transaction_reference", "razorpay_payment_id", "gateway_transaction_id"]);
        if (ref) {
          var rl = el("div", "ef-rc-ref");
          rl.appendChild(el("span", "", "Transaction ID"));
          rl.appendChild(el("code", "", String(ref)));
          tx.appendChild(rl);
        }
        if (p.transaction_uuid && p.receipt_available !== false) {
          var btns = el("div", "ef-rc-btns");
          var vb = el("button", "ef-btn ef-btn-main", "View receipt"); vb.type = "button";
          var db = el("button", "ef-btn", "Download receipt"); db.type = "button";
          vb.addEventListener("click", function () { getReceipt(p, vb, "view"); });
          db.addEventListener("click", function () { getReceipt(p, db, "download"); });
          btns.appendChild(vb); btns.appendChild(db);
          tx.appendChild(btns);
        }
        card.appendChild(tx);
      });
      body.appendChild(card);
    });
  };
  // "view": the phone's document viewer; "download": save / share the PDF.
  var getReceipt = function (p, btn, how) {
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = "Opening…";
    var name = String(p.receipt_no || p.transaction_uuid || "fee-receipt").replace(/[^A-Za-z0-9._-]+/g, "-") + ".pdf";
    apiFetch("/payments/" + encodeURIComponent(p.transaction_uuid) + "/receipt", { blob: true }).then(function (blob) {
      if (how === "download") { sendBlob(URL.createObjectURL(blob), name); return; }
      var reader = new FileReader();
      reader.onload = function () {
        post({ type: "view", name: name, mime: blob.type || "application/pdf", base64: String(reader.result).split(",")[1] || "" });
      };
      reader.readAsDataURL(blob);
    }).catch(function (e) { toast(errText(e, "The receipt could not be opened.")); })
      .then(function () { setTimeout(function () { btn.disabled = false; btn.textContent = label; }, 800); });
  };
`;

/** Styles for the pieces above (added to the bridge's style sheet). */
export const HOME_FEES_CSS =
  // Greeting
  '.eh-hello{margin:2px 2px 16px}' +
  '.eh-hi{font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-.01em;color:var(--foreground);overflow-wrap:anywhere}' +
  '.eh-school{margin-top:4px;font-size:14px;font-weight:600;color:var(--foreground);opacity:.85}' +
  '.eh-class{margin-top:2px;font-size:13.5px;color:var(--muted-foreground)}' +
  // Sections
  '.eh-extra{display:flex;flex-direction:column;gap:14px;margin-top:16px}' +
  '.eh-sec{border:1px solid var(--border);border-radius:18px;background:color-mix(in oklch,var(--card) 80%,transparent);padding:14px 0 12px;min-width:0}' +
  '.eh-sechead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 14px 10px}' +
  '.eh-title{margin:0;font-size:16px;font-weight:700;color:var(--foreground)}' +
  '.eh-link{border:0;background:none;color:var(--primary);font-size:13px;font-weight:600;padding:4px 0;font-family:inherit}' +
  '.eh-empty{padding:14px;text-align:center;font-size:13px;color:var(--muted-foreground);display:flex;flex-direction:column;align-items:center;gap:10px}' +
  // Notice board: scrolls inside its own box
  '.nb-list{max-height:330px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:8px;padding:0 12px 2px}' +
  '.nb-card{display:block;width:100%;text-align:left;border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--foreground);padding:11px 12px;font-family:inherit;box-shadow:0 1px 2px rgba(16,24,48,.05);flex:0 0 auto}' +
  '.nb-card:active{transform:scale(.985)}' +
  '.nb-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}' +
  '.nb-cat{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--primary);background:color-mix(in oklch,var(--primary) 10%,transparent);padding:2px 8px;border-radius:999px;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  '.nb-date{font-size:11.5px;color:var(--muted-foreground);white-space:nowrap}' +
  '.nb-title{font-size:14.5px;font-weight:650;line-height:1.3;overflow-wrap:anywhere}' +
  '.nb-text{margin-top:3px;font-size:12.5px;line-height:1.4;color:var(--muted-foreground);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}' +
  '.nb-att{margin-top:6px;font-size:11.5px;font-weight:600;color:var(--primary)}' +
  '.nb-more{text-align:center;font-size:11.5px;color:var(--muted-foreground);padding:4px 0 6px}' +
  '.nb-dtitle{font-size:18px;font-weight:700;line-height:1.3;margin-bottom:4px}' +
  '.nb-dmeta{font-size:13px;color:var(--muted-foreground);margin-bottom:12px}' +
  '.nb-dtext{font-size:15px;line-height:1.55;white-space:pre-wrap!important}' +
  // Overview cards
  '.eh-overview .eh-heading{margin:0 2px 10px}' +
  '.ov-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px}' +
  '.ov-card{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;text-align:left;padding:12px 13px;border-radius:16px;border:1px solid var(--border);background:var(--card);color:var(--foreground);font-family:inherit;box-shadow:0 1px 2px rgba(16,24,48,.05)}' +
  '.ov-card:active{transform:scale(.97)}' +
  '.ov-top{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}' +
  '.ov-label{font-size:12.5px;font-weight:600;color:var(--muted-foreground);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  '.ov-ic{width:30px;height:30px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}.ov-ic svg{width:17px;height:17px}' +
  '.ov-g .ov-ic{background:color-mix(in oklch,#16a34a 14%,transparent);color:#16a34a}.ov-o .ov-ic{background:color-mix(in oklch,#ea580c 14%,transparent);color:#ea580c}' +
  '.ov-b .ov-ic{background:color-mix(in oklch,#2563eb 14%,transparent);color:#2563eb}.ov-p .ov-ic{background:color-mix(in oklch,#7c3aed 14%,transparent);color:#7c3aed}' +
  '.ov-val{font-size:21px;font-weight:700;line-height:1.2;margin-top:4px;max-width:100%;overflow-wrap:anywhere}' +
  '.ov-sub{font-size:11.5px;color:var(--muted-foreground);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  // Event gallery: event cards scroll across; popup with swipeable photos
  '.eg-row{display:flex;gap:10px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding:0 14px 4px;scrollbar-width:none}' +
  '.eg-row::-webkit-scrollbar{display:none}' +
  '.eg-row>.eh-empty{flex:1 1 auto}' +
  '.eg-card{flex:0 0 auto;width:150px;border:0;background:none;padding:0;text-align:left;font-family:inherit;color:var(--foreground);scroll-snap-align:start}' +
  '.eg-card:active{transform:scale(.97)}' +
  '.eg-pic{position:relative;width:150px;height:112px;border-radius:14px;overflow:hidden;background:var(--muted);display:flex;align-items:center;justify-content:center}' +
  '.eg-pic img{width:100%;height:100%;object-fit:cover;display:block}.eg-ph-ic{font-size:28px;opacity:.5}' +
  '.eg-n{position:absolute;right:6px;bottom:6px;font-size:10.5px;font-weight:600;color:#fff;background:rgba(0,0,0,.55);padding:2px 7px;border-radius:999px}' +
  '.eg-name{margin-top:6px;font-size:13px;font-weight:650;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
  '.eg-meta{font-size:11.5px;color:var(--muted-foreground);margin-top:1px}' +
  '.eg-view{position:fixed;inset:0;z-index:2147483000;background:#05070d;display:flex;flex-direction:column;color:#fff}' +
  '.eg-vhead{display:flex;align-items:center;gap:12px;padding:calc(var(--eapp-top,0px) + 10px) 14px 10px}' +
  '.eg-vtext{flex:1 1 auto;min-width:0}.eg-vtitle{font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.eg-vcount{font-size:12.5px;opacity:.7;margin-top:1px}' +
  '.eg-x{width:38px;height:38px;border-radius:19px;border:0;background:rgba(255,255,255,.16);color:#fff;font-size:24px;line-height:38px;flex:0 0 auto}' +
  '.eg-track{flex:1 1 auto;min-height:0;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
  '.eg-track::-webkit-scrollbar{display:none}' +
  '.eg-slide{flex:0 0 100%;width:100%;height:100%;scroll-snap-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}' +
  '.eg-slide img,.eg-slide video{max-width:100%;max-height:calc(100% - 40px);object-fit:contain}' +
  '.eg-loading{font-size:14px;opacity:.75}' +
  '.eg-cap{font-size:13.5px;padding:0 20px;text-align:center;opacity:.85}' +
  '.eg-vfoot{display:flex;justify-content:center;padding:10px 16px calc(env(safe-area-inset-bottom) + 14px)}' +
  '.eg-dl{height:44px;min-width:160px;padding:0 20px;border-radius:22px;border:0;background:#fff;color:#0b1220;font-size:15px;font-weight:700;font-family:inherit}.eg-dl:disabled{opacity:.4}' +
  // School calendar
  '.cal-body{padding:0 12px}' +
  '.cal-nav{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}' +
  '.cal-month{font-size:15px;font-weight:700}' +
  '.cal-arrow{width:34px;height:34px;border-radius:17px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:20px;line-height:30px;font-family:inherit}' +
  '.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}' +
  '.cal-wd{text-align:center;font-size:11px;font-weight:700;color:var(--muted-foreground);padding:4px 0}' +
  '.cal-day{position:relative;height:40px;border:0;border-radius:12px;background:none;color:var(--foreground);font-family:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:0}' +
  '.cal-n{font-size:14px;font-weight:500;line-height:1}' +
  '.cal-day.sun .cal-n,.cal-day.hol .cal-n{color:#dc2626}' +
  '.cal-day.today .cal-n{width:26px;height:26px;line-height:26px;border-radius:13px;background:color-mix(in oklch,var(--primary) 14%,transparent);color:var(--primary);font-weight:700}' +
  '.cal-day.on{background:var(--primary)}.cal-day.on .cal-n{color:var(--primary-foreground)!important;background:none!important}' +
  '.cal-dots{display:flex;gap:2px;height:5px}.cal-dot{display:inline-block;width:5px;height:5px;border-radius:3px}' +
  '.k-h.cal-dot,.cal-dot.k-h{background:#dc2626}.cal-dot.k-e{background:#2563eb}.cal-dot.k-a{background:#d97706}' +
  '.cal-day.on .cal-dot{background:var(--primary-foreground)}' +
  '.cal-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;color:var(--muted-foreground);margin:8px 2px 4px}.cal-legend span{display:inline-flex;align-items:center;gap:5px}' +
  '.cal-list{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:240px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}' +
  '.cal-lhead{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted-foreground);margin:2px 2px 0}' +
  '.cal-none{font-size:13px;color:var(--muted-foreground);padding:6px 2px}' +
  '.cal-item{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:12px;background:var(--card);border:1px solid var(--border);border-left-width:4px}' +
  '.cal-item.k-h{border-left-color:#dc2626}.cal-item.k-e{border-left-color:#2563eb}.cal-item.k-a{border-left-color:#d97706}' +
  '.cal-date{width:38px;flex:0 0 auto;text-align:center;display:flex;flex-direction:column;line-height:1.1}.cal-date b{font-size:17px}.cal-date span{font-size:11px;color:var(--muted-foreground);text-transform:uppercase}' +
  '.cal-text{min-width:0}.cal-title{font-size:14px;font-weight:600;overflow-wrap:anywhere}.cal-sub{font-size:12px;color:var(--muted-foreground)}' +
  // School updates (social): tabs per network, the feed scrolls inside
  '.eh-social .eh-sechead{display:flex;align-items:center;justify-content:space-between}' +
  '.so-site{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border-radius:15px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:12.5px;font-weight:600;font-family:inherit;transition:transform .15s ease}' +
  '.so-site:active{transform:scale(.96)}.so-site .so-tic{color:#0F766E}' +
  '.so-seg{position:relative;display:grid;grid-template-columns:repeat(var(--n,1),minmax(0,1fr));margin:0 12px 12px;padding:4px;border-radius:14px;background:color-mix(in oklch,var(--muted,#eef1f6) 85%,transparent);isolation:isolate}' +
  '.so-ind{position:absolute;z-index:0;top:4px;bottom:4px;left:4px;width:calc((100% - 8px) / var(--n,1));border-radius:11px;background:var(--card,#fff);box-shadow:0 1px 3px rgba(16,24,48,.12),0 1px 1px rgba(16,24,48,.04);transition:transform .32s cubic-bezier(.22,.9,.3,1);will-change:transform}' +
  '.so-tab{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;height:52px;padding:0 2px;border:0;background:transparent;color:var(--muted-foreground,#64748b);font-size:11.5px;letter-spacing:.01em;font-weight:600;font-family:inherit;transition:color .2s ease;-webkit-tap-highlight-color:transparent}' +
  '.so-tab.on{color:var(--foreground)}' +
  '.so-tab .so-tic{color:currentColor;transition:color .2s ease}.so-tab.on .so-tic{color:var(--c)}' +
  'html.dark .so-tab.on[data-net=x] .so-tic{color:#fff}' +
  '.so-tl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  '.so-tic{display:inline-flex;flex:0 0 auto}.so-tic svg{width:16px;height:16px}.so-tab .so-tic svg{width:19px;height:19px}' +
  '.so-feed{margin:0 12px;display:flex;flex-direction:column;gap:10px}' +
  '@keyframes so-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}' +
  '.so-box{animation:so-in .28s ease both;position:relative;border-radius:14px;overflow:hidden;border:1px solid var(--border);background:var(--card)}' +
  '.so-box.loading::before{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(148,163,184,.16) 50%,transparent 70%) var(--card);background-size:200% 100%;animation:so-sh 1.2s linear infinite}' +
  '@keyframes so-sh{from{background-position:120% 0}to{background-position:-80% 0}}' +
  '.so-frame{display:block;width:100%;height:440px;border:0;background:transparent}' +
  '.so-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:28px 16px;text-align:center;color:var(--muted-foreground);font-size:13.5px}.so-empty .so-tic svg{width:28px;height:28px}' +
  '.so-open{display:flex;align-items:center;justify-content:center;gap:6px;height:42px;border-radius:12px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:14px;font-weight:600;font-family:inherit;transition:transform .15s ease}' +
  '.so-open:active{transform:scale(.98)}.so-arrow{opacity:.6}' +
  '@media (prefers-reduced-motion:reduce){.so-ind,.so-box{transition:none!important;animation:none!important}}' +
  // Syllabus screen
  '.sy-view{position:fixed;inset:0;z-index:2147482500;background:var(--background);color:var(--foreground);display:flex;flex-direction:column}' +
  '.sy-head{display:flex;align-items:center;gap:10px;padding:calc(var(--eapp-top,0px) + 8px) 12px 10px;border-bottom:1px solid var(--border);background:color-mix(in oklch,var(--background) 85%,transparent)}' +
  '.sy-back{width:38px;height:38px;border-radius:19px;border:0;background:var(--muted);color:var(--foreground);font-size:26px;line-height:34px;flex:0 0 auto}' +
  '.sy-title{font-size:19px;font-weight:700}.sy-sub{font-size:12.5px;color:var(--muted-foreground)}' +
  '.sy-body{flex:1 1 auto;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 14px calc(env(safe-area-inset-bottom) + 24px);display:flex;flex-direction:column;gap:10px}' +
  '.sy-card{border:1px solid var(--border);border-radius:16px;background:var(--card);overflow:hidden}' +
  '.sy-top{display:flex;align-items:center;gap:12px;width:100%;padding:13px 14px;border:0;background:none;color:var(--foreground);font-family:inherit;text-align:left}' +
  '.sy-ttext{flex:1 1 auto;min-width:0}.sy-subj{font-size:15.5px;font-weight:700}.sy-meta{font-size:12.5px;color:var(--muted-foreground);margin-top:2px}' +
  '.sy-bar{height:6px;border-radius:3px;background:var(--muted);margin-top:8px;overflow:hidden}.sy-bar i{display:block;height:100%;background:var(--primary);border-radius:3px}' +
  '.sy-pct{font-size:15px;font-weight:700;color:var(--primary)}' +
  '.sy-units{display:none;border-top:1px dashed var(--border);padding:6px 12px 10px}.sy-card.open .sy-units{display:block}' +
  '.sy-unit{display:flex;align-items:flex-start;gap:10px;padding:9px 2px;border-bottom:1px solid color-mix(in oklch,var(--border) 60%,transparent)}.sy-unit:last-child{border-bottom:0}' +
  '.sy-no{width:26px;height:26px;border-radius:8px;background:color-mix(in oklch,var(--primary) 12%,transparent);color:var(--primary);font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:0 0 auto}' +
  '.sy-utext{flex:1 1 auto;min-width:0}.sy-utitle{font-size:14px;font-weight:600;overflow-wrap:anywhere}' +
  '.sy-topics{font-size:12.5px;color:var(--muted-foreground);margin-top:2px;overflow-wrap:anywhere}.sy-when{font-size:11.5px;color:var(--muted-foreground);margin-top:3px}' +
  // Toast
  '.eh-toast{position:fixed;left:16px;right:16px;bottom:calc(var(--edureone-tabbar,0px) + 16px);z-index:2147483002;background:#111827;color:#fff;font-size:14px;line-height:1.4;padding:12px 14px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:opacity .3s}' +
  '.eh-toast.off{opacity:0}' +
  // Fees page (the portal page stays underneath, hidden)
  'html.ef-on main>:not(#edureone-fees){display:none!important}' +
  '#edureone-fees{padding:16px 14px 8px;max-width:720px;margin:0 auto}' +
  '.ef-h1{margin:0;font-size:24px;font-weight:700;letter-spacing:-.01em}' +
  '.ef-sub{font-size:13px;color:var(--muted-foreground);margin-top:2px}' +
  '.ef-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;margin:14px 0 12px;border-radius:14px;background:color-mix(in oklch,var(--muted) 80%,transparent)}' +
  '.ef-tab{height:38px;border:0;border-radius:11px;background:none;color:var(--muted-foreground);font-size:14px;font-weight:650;font-family:inherit}' +
  '.ef-tab.on{background:var(--card);color:var(--foreground);box-shadow:0 1px 3px rgba(16,24,48,.12)}' +
  '.ef-body{display:flex;flex-direction:column;gap:10px}' +
  '.ef-all{display:flex;align-items:center;gap:10px;padding:6px 4px;border:0;background:none;color:var(--foreground);font-size:14.5px;font-weight:650;font-family:inherit;text-align:left}' +
  '.ef-all-n{margin-left:auto;font-size:12.5px;font-weight:500;color:var(--muted-foreground)}' +
  '.ef-check{width:24px;height:24px;border-radius:8px;border:2px solid color-mix(in oklch,var(--foreground) 28%,transparent);flex:0 0 auto;display:flex;align-items:center;justify-content:center}' +
  '.ef-check svg,.ef-cbox svg{width:15px;height:15px;stroke:var(--primary-foreground);stroke-width:3;fill:none;stroke-linecap:round;stroke-linejoin:round;opacity:0}' +
  '.ef-all.on .ef-check,.ef-month.on .ef-check{background:var(--primary);border-color:var(--primary)}' +
  '.ef-all.on .ef-check svg,.ef-month.on .ef-check svg{opacity:1}' +
  '.ef-month{border:1px solid var(--border);border-radius:16px;background:var(--card);overflow:hidden;transition:border-color .15s,background-color .15s}' +
  '.ef-month.on{border-color:var(--primary);background:color-mix(in oklch,var(--primary) 6%,var(--card))}' +
  '.ef-mtop{display:flex;align-items:center;gap:12px;width:100%;padding:13px 14px;border:0;background:none;color:var(--foreground);font-family:inherit;text-align:left}' +
  '.ef-mtext{flex:1 1 auto;min-width:0}.ef-mname{font-size:15.5px;font-weight:650}' +
  '.ef-msub{font-size:12.5px;color:var(--muted-foreground);margin-top:2px}' +
  '.ef-mside{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:0 0 auto}' +
  '.ef-mamt{font-size:16px;font-weight:700;white-space:nowrap}' +
  '.ef-comps{border-top:1px dashed var(--border);padding:8px 14px 10px 50px;display:flex;flex-direction:column;gap:6px}' +
  '.ef-comp{display:flex;align-items:center;gap:8px;font-size:13.5px}' +
  '.ef-cbox{width:16px;height:16px;border-radius:5px;border:1.5px solid color-mix(in oklch,var(--foreground) 25%,transparent);flex:0 0 auto;display:flex;align-items:center;justify-content:center}' +
  '.ef-month.on .ef-cbox:not(:empty){background:color-mix(in oklch,var(--primary) 70%,transparent);border-color:transparent}' +
  '.ef-month.on .ef-cbox svg{opacity:1;width:11px;height:11px}' +
  '.ef-late .ef-cbox{visibility:hidden}' +
  '.ef-cname{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}.ef-camt{font-weight:600;white-space:nowrap}' +
  '.ef-late{color:#b91c1c}html.dark .ef-late{color:#fca5a5}' +
  '.ef-lock{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted-foreground);margin-top:2px}.ef-lock svg{width:13px;height:13px;flex:0 0 auto}' +
  '.ef-sum{position:sticky;bottom:calc(var(--edureone-tabbar,0px) + 8px);z-index:5;margin-top:4px;border:1px solid var(--border);border-radius:18px;padding:12px 14px;' +
    'background:color-mix(in oklch,var(--card) 88%,transparent);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);box-shadow:0 10px 30px -12px rgba(16,24,48,.3)}' +
  '.ef-lines{display:flex;flex-direction:column;gap:3px;margin-bottom:10px}' +
  '.ef-line{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;color:var(--muted-foreground)}' +
  '.ef-line.ef-red span:last-child{color:#b91c1c}html.dark .ef-line.ef-red span:last-child{color:#fca5a5}' +
  '.ef-line.ef-total{font-size:16px;font-weight:700;color:var(--foreground);margin-top:2px}' +
  '.ef-pay{width:100%;height:48px;border:0;border-radius:14px;background:var(--primary);color:var(--primary-foreground);font-size:16px;font-weight:700;font-family:inherit}' +
  '.ef-pay:disabled{opacity:.45}' +
  '.ef-note{font-size:13px;color:var(--muted-foreground);margin:12px 0 0}' +
  '.edureone-sheet dd.ef-total{font-weight:700}' +
  '.ef-ghost{height:38px;padding:0 14px;border-radius:11px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:13.5px;font-weight:600;font-family:inherit}' +
  '.ef-ghost:disabled{opacity:.6}' +
  '.ef-rc{margin:0 10px 10px;padding:12px;border-radius:14px;background:color-mix(in oklch,var(--muted) 55%,transparent)}' +
  '.ef-rc-top{display:flex;align-items:flex-start;gap:10px}' +
  '.ef-rc-who{flex:1 1 auto;min-width:0}.ef-rc-no{font-size:14.5px;font-weight:700;overflow-wrap:anywhere}' +
  '.ef-rc-meta{font-size:12.5px;color:var(--muted-foreground);margin-top:2px}' +
  '.ef-rc-amt{font-size:16px;font-weight:700;white-space:nowrap;color:#15803d}html.dark .ef-rc-amt{color:#86efac}' +
  '.ef-rc-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}' +
  '.ef-chip{font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--card);border:1px solid var(--border)}' +
  '.ef-rc-ref{display:flex;flex-direction:column;gap:1px;margin-top:8px;font-size:11.5px;color:var(--muted-foreground)}' +
  '.ef-rc-ref code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;color:var(--foreground);overflow-wrap:anywhere}' +
  '.ef-rc-btns{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}' +
  '.ef-btn{height:40px;border-radius:11px;border:1px solid var(--border);background:var(--card);color:var(--foreground);font-size:13.5px;font-weight:650;font-family:inherit;padding:0 8px}' +
  '.ef-btn-main{background:var(--primary);color:var(--primary-foreground);border-color:transparent}.ef-btn:disabled{opacity:.6}' +
  '.ef-clear{border:1px solid var(--border);border-radius:16px;background:var(--card);padding:22px 16px;text-align:center}' +
  '.ef-clear-t{font-size:16px;font-weight:700}.ef-clear-s{font-size:13px;color:var(--muted-foreground);margin-top:4px}';
