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
    ["dues", "/student-dues"], ["payments", "/payments"]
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
  var activeInstitute = function () { try { return localStorage.getItem("active_institute_uuid") || ""; } catch (e) { return ""; } };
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
  var schoolLine = function () {
    var name = brand.name || "";
    if (!name) { var img = q("[data-sidebar=header] img"); name = (img && img.alt) || ""; }
    if (brand.branch && name && name.indexOf(brand.branch) < 0) name += ", " + brand.branch;
    return name;
  };
  var greeting = function (box) {
    var d = api.data.dashboard && api.data.dashboard.body;
    var st = (d && d.student) || {};
    var u = userInfo();
    var full = String(st.full_name || u.full_name || u.name || "").replace(/\s+/g, " ").trim();
    var cls = st.class_name ? "Class " + String(st.class_name).replace(/^class\s+/i, "") : "";
    var sec = st.section_name ? "Section " + String(st.section_name).replace(/^section\s+/i, "") : "";
    var sig = [full, cls, sec, schoolLine()].join("|");
    var g = box.querySelector(".eh-hello");
    if (g && g.getAttribute("data-sig") === sig) return;
    if (!g) { g = el("div", "eh-hello"); box.insertBefore(g, box.firstChild); }
    g.setAttribute("data-sig", sig);
    g.innerHTML = "";
    g.appendChild(el("div", "eh-hi", "Hi, " + (full || "Student")));
    if (schoolLine()) g.appendChild(el("div", "eh-school", schoolLine()));
    var cs = [cls, sec].filter(Boolean).join(" · ");
    if (cs) g.appendChild(el("div", "eh-class", cs));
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
    rows = rows.filter(function (r) { return NOT_NOTICES.indexOf(String(noticeCategory(r)).toLowerCase()) < 0; });
    var inst = activeInstitute();
    // Only this school (branch): drop anything that says it belongs elsewhere.
    rows = rows.filter(function (r) { return !r.institute_uuid || !inst || r.institute_uuid === inst; });
    var when = function (r) { var d = dateOf(pick(r, ["start_date", "published_at", "created_at", "date"])); return d ? d.getTime() : 0; };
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
    var atts = Array.isArray(r.attachments) ? r.attachments : [];
    if (atts.length) c.appendChild(el("div", "nb-att", atts.length + (atts.length === 1 ? " attachment" : " attachments")));
    c.addEventListener("click", function () { openNotice(r); });
    return c;
  };
  var openNotice = function (r) {
    var body = el("div", "es-body nb-detail");
    body.appendChild(el("div", "nb-dtitle", pick(r, ["title", "subject", "notice_title"]) || "Notice"));
    var d = pick(r, ["start_date", "published_at", "created_at", "date"]);
    body.appendChild(el("div", "nb-dmeta", [noticeCategory(r), d ? fmtDate(d) : ""].filter(Boolean).join(" · ")));
    var text = pick(r, ["description", "body", "content", "message"]);
    if (text) body.appendChild(el("div", "nb-dtext", String(text).replace(/<[^>]+>/g, " ")));
    var acts = [];
    (Array.isArray(r.attachments) ? r.attachments : []).forEach(function (a) {
      var url = a.file_url || a.url, name = a.original_file_name || a.name || "Attachment";
      if (url) acts.push({ label: "Open " + name, main: false, run: function () { post({ type: "external", url: new URL(url, location.href).href }); } });
    });
    acts.push({ label: "All notices", main: false, run: function () { window.__edureoneNavigate("/student/notices"); } });
    showSheet("Notice Board", body, acts);
  };
  var buildNotices = function () {
    var sec = el("section", "eh-sec eh-notices");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "Notice Board"));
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
    var next = Math.min(rows.length, shown === 0 ? 3 : shown + NOTICE_STEP);
    for (var i = shown; i < next; i++) sec.__list.appendChild(noticeCard(rows[i]));
    sec.__shown = next;
    var more = sec.__list.querySelector(".nb-more"); if (more) more.remove();
    if (next < rows.length) sec.__list.appendChild(el("div", "nb-more", "Scroll for older notices"));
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
  var loadAlbum = function (uuid, strip) {
    if (gallery.media[uuid]) return;
    var key = gallery.key;
    gallery.media[uuid] = "loading";
    var qs = api.sessionYear ? "?session_year=" + encodeURIComponent(api.sessionYear) : "";
    apiFetch("/gallery/portal/albums/" + encodeURIComponent(uuid) + qs).then(function (b) {
      if (gallery.key !== key) return;
      var d = (b && b.data) || b || {};
      gallery.media[uuid] = Array.isArray(d.media) ? d.media : [];
      fillStrip(strip, uuid);
    }).catch(function () {
      gallery.media[uuid] = [];
      fillStrip(strip, uuid);
    });
  };
  var fillStrip = function (strip, uuid) {
    var media = gallery.media[uuid];
    if (!Array.isArray(media)) return;
    strip.innerHTML = "";
    if (!media.length) { strip.appendChild(el("div", "eg-none", "No photos in this event yet.")); return; }
    media.forEach(function (m, idx) {
      var url = m.file_url || m.url;
      if (!url) return;
      var t = el("button", "eg-ph"); t.type = "button";
      if (isVideo(m)) {
        var v = document.createElement("video"); v.src = url; v.muted = true; v.preload = "metadata"; v.setAttribute("playsinline", "");
        t.appendChild(v); t.appendChild(el("span", "eg-play", "▶"));
      } else {
        var im = document.createElement("img"); im.src = url; im.alt = m.title || ""; im.loading = "lazy"; im.decoding = "async";
        t.appendChild(im);
      }
      t.addEventListener("click", function () { openPhoto(media, idx); });
      strip.appendChild(t);
    });
  };
  var openPhoto = function (media, idx) {
    var wrap = el("div", "eg-view");
    var close = el("button", "eg-x", "×"); close.type = "button"; close.setAttribute("aria-label", "Close");
    var track = el("div", "eg-track");
    media.forEach(function (m) {
      var url = m.file_url || m.url; if (!url) return;
      var slide = el("div", "eg-slide");
      if (isVideo(m)) { var v = document.createElement("video"); v.src = url; v.controls = true; v.setAttribute("playsinline", ""); slide.appendChild(v); }
      else { var im = document.createElement("img"); im.src = url; im.alt = m.title || ""; slide.appendChild(im); }
      if (m.title) slide.appendChild(el("div", "eg-cap", m.title));
      track.appendChild(slide);
    });
    wrap.appendChild(track); wrap.appendChild(close);
    close.addEventListener("click", function (e) { e.stopPropagation(); wrap.remove(); schedule(); });
    guardLayer(wrap);
    document.body.appendChild(wrap);
    track.scrollLeft = track.clientWidth * idx;
    schedule();
  };
  var buildGallery = function () {
    var sec = el("section", "eh-sec eh-gallery");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "Event Gallery"));
    var all = el("button", "eh-link", "View all"); all.type = "button";
    all.addEventListener("click", function () { window.__edureoneNavigate("/student/gallery"); });
    head.appendChild(all);
    sec.appendChild(head);
    sec.__list = el("div", "eg-list");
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
    var io = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); loadAlbum(en.target.__uuid, en.target); } });
    }, { root: list, rootMargin: "200px 0px" }) : null;
    gallery.albums.forEach(function (a) {
      var ev = el("div", "eg-event");
      var top = el("div", "eg-head");
      top.appendChild(el("div", "eg-name", a.title || "Event"));
      var meta = [a.album_date ? fmtDate(a.album_date) : "", a.media_count != null ? a.media_count + (a.media_count === 1 ? " item" : " items") : ""].filter(Boolean).join(" · ");
      if (meta) top.appendChild(el("div", "eg-meta", meta));
      ev.appendChild(top);
      var strip = el("div", "eg-strip");
      strip.__uuid = a.album_uuid;
      var cover = a.cover_media && a.cover_media.file_url;
      if (cover && !isVideo(a.cover_media)) {
        var ph = el("div", "eg-ph eg-wait"); var im = document.createElement("img"); im.src = cover; im.alt = ""; ph.appendChild(im); strip.appendChild(ph);
      } else strip.appendChild(el("div", "eg-ph eg-wait"));
      ev.appendChild(strip);
      list.appendChild(ev);
      if (!a.album_uuid) return;
      if (io) io.observe(strip); else loadAlbum(a.album_uuid, strip);
    });
  };

  /* ================= home: social media ================= */
  var social = { key: null, links: null };
  var SOCIAL = [
    ["facebook", "Facebook", "#1877F2", '<path fill="currentColor" stroke="none" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z"/>'],
    ["instagram", "Instagram", "#E1306C", '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/>'],
    ["youtube", "YouTube", "#FF0000", '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path fill="currentColor" stroke="none" d="M10 9v6l5.2-3z"/>'],
    ["website", "Website", "#0F766E", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>']
  ];
  var loadSocial = function () {
    var inst = activeInstitute();
    if (!inst || !apiBase()) return;
    if (social.key === inst) return;
    social = { key: inst, links: null };
    apiFetch("/branding/app-links?institute_uuid=" + encodeURIComponent(inst), { noAuth: true }).then(function (b) {
      if (social.key !== inst) return;
      social.links = (b && b.data) || {};
      schedule();
    }).catch(function () { if (social.key === inst) { social.links = {}; schedule(); } });
  };
  var buildSocial = function () {
    var sec = el("section", "eh-sec eh-social");
    var head = el("div", "eh-sechead");
    head.appendChild(el("h3", "eh-title", "Follow us"));
    sec.appendChild(head);
    sec.__row = el("div", "so-row");
    sec.appendChild(sec.__row);
    return sec;
  };
  var paintSocial = function (sec) {
    loadSocial();
    var links = social.links || {};
    var have = SOCIAL.filter(function (s) { return /^https?:\/\//i.test(String(links[s[0]] || "")); });
    var sig = social.key + ":" + have.map(function (s) { return links[s[0]]; }).join("|");
    if (sec.getAttribute("data-sig") === sig) return;
    sec.setAttribute("data-sig", sig);
    sec.classList.toggle("edureone-hidden", !have.length);
    var row = sec.__row;
    row.innerHTML = "";
    have.forEach(function (s) {
      var b = el("button", "so-btn"); b.type = "button";
      var ic = el("span", "so-ic"); ic.style.background = s[2];
      ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + s[3] + "</svg>";
      b.appendChild(ic);
      b.appendChild(el("span", "so-label", s[1]));
      b.addEventListener("click", function () { post({ type: "external", url: String(links[s[0]]) }); });
      row.appendChild(b);
    });
  };

  /* ================= home: put it together ================= */
  var homeExtras = function () {
    if (location.pathname.indexOf("/student/dashboard") !== 0) return;
    var box = document.getElementById("edureone-home");
    if (!box) return;
    hidePortalHeader();
    greeting(box);
    var extra = box.querySelector(".eh-extra");
    if (!extra) {
      extra = el("div", "eh-extra");
      extra.__n = buildNotices(); extra.__g = buildGallery(); extra.__s = buildSocial();
      extra.appendChild(extra.__n); extra.appendChild(extra.__g); extra.appendChild(extra.__s);
      var heading = box.querySelector(".eh-heading");
      box.insertBefore(extra, heading || null);
    }
    paintNotices(extra.__n);
    paintGallery(extra.__g);
    paintSocial(extra.__s);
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
        var tx = el("div", "ef-tx");
        var dl = document.createElement("dl");
        var add = function (a, b) { if (b == null || b === "") return; dl.appendChild(el("dt", "", a)); dl.appendChild(el("dd", "", String(b))); };
        add("Paid on", fmtDate(pick(p, ["payment_date", "created_at"])));
        add("Amount", inr(it.amount));
        add("Receipt no.", p.receipt_no);
        add("Mode", pick(p, ["payment_mode", "payment_method", "mode"]));
        add("Transaction", pick(p, ["transaction_reference", "razorpay_payment_id", "gateway_transaction_id"]));
        add("Fees", it.comps.join(", "));
        tx.appendChild(dl);
        if (p.transaction_uuid && p.receipt_available !== false) {
          var dlb = el("button", "ef-ghost", "Download receipt"); dlb.type = "button";
          dlb.addEventListener("click", function () { downloadReceipt(p, dlb); });
          tx.appendChild(dlb);
        }
        card.appendChild(tx);
      });
      body.appendChild(card);
    });
  };
  var downloadReceipt = function (p, btn) {
    btn.disabled = true; btn.textContent = "Preparing receipt…";
    apiFetch("/payments/" + encodeURIComponent(p.transaction_uuid) + "/receipt", { blob: true }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      sendBlob(url, String(p.receipt_no || p.transaction_uuid || "fee-receipt").replace(/[^A-Za-z0-9._-]+/g, "-") + ".pdf");
    }).catch(function (e) { toast(errText(e, "The receipt could not be downloaded.")); })
      .then(function () { btn.disabled = false; btn.textContent = "Download receipt"; });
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
  // Event gallery: events scroll down, photos scroll across
  '.eg-list{max-height:420px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:14px;padding:0 0 2px}' +
  '.eg-event{min-width:0}' +
  '.eg-head{padding:0 14px 6px}.eg-name{font-size:14.5px;font-weight:650;line-height:1.3;overflow-wrap:anywhere}' +
  '.eg-meta{font-size:12px;color:var(--muted-foreground);margin-top:1px}' +
  '.eg-strip{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding:0 14px 4px;scrollbar-width:none}' +
  '.eg-strip::-webkit-scrollbar{display:none}' +
  '.eg-ph{position:relative;flex:0 0 auto;width:148px;height:110px;border-radius:12px;overflow:hidden;border:0;padding:0;background:var(--muted);scroll-snap-align:start}' +
  '.eg-ph img,.eg-ph video{width:100%;height:100%;object-fit:cover;display:block}' +
  '.eg-wait{opacity:.7}' +
  '.eg-play{position:absolute;inset:auto auto 8px 8px;width:26px;height:26px;border-radius:13px;background:rgba(0,0,0,.55);color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center}' +
  '.eg-none{font-size:12.5px;color:var(--muted-foreground);padding:6px 0}' +
  '.eg-view{position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;flex-direction:column}' +
  '.eg-track{flex:1 1 auto;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
  '.eg-track::-webkit-scrollbar{display:none}' +
  '.eg-slide{flex:0 0 100%;width:100%;height:100%;scroll-snap-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}' +
  '.eg-slide img,.eg-slide video{max-width:100%;max-height:80vh;object-fit:contain}' +
  '.eg-cap{color:#fff;font-size:14px;padding:0 20px;text-align:center}' +
  '.eg-x{position:absolute;top:calc(env(safe-area-inset-top) + 12px);right:14px;width:40px;height:40px;border-radius:20px;border:0;background:rgba(255,255,255,.18);color:#fff;font-size:24px;line-height:40px}' +
  // Social
  '.so-row{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:0 12px}' +
  '.so-btn{display:flex;flex-direction:column;align-items:center;gap:6px;border:0;background:none;padding:4px 0;color:var(--foreground);font-family:inherit}' +
  '.so-btn:active{transform:scale(.94)}' +
  '.so-ic{width:46px;height:46px;border-radius:15px;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 6px 14px -8px rgba(16,24,48,.5)}' +
  '.so-ic svg{width:24px;height:24px}' +
  '.so-label{font-size:12px;font-weight:600}' +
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
  '.ef-tx{border-top:1px dashed var(--border);padding:10px 14px 12px}' +
  '.ef-tx dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0 0 10px;font-size:13px}' +
  '.ef-tx dt{color:var(--muted-foreground)}.ef-tx dd{margin:0;font-weight:600;overflow-wrap:anywhere;text-align:right}' +
  '.ef-clear{border:1px solid var(--border);border-radius:16px;background:var(--card);padding:22px 16px;text-align:center}' +
  '.ef-clear-t{font-size:16px;font-weight:700}.ef-clear-s{font-size:13px;color:var(--muted-foreground);margin-top:4px}';
