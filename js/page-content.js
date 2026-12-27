/**
 * page-content.js — shows everything saved from admin: page text and layout
 * (Edit Pages), academy details (Settings) and colours and fonts.
 *
 * Each page has three editable regions: #site-top (contact bar + menu),
 * <main>, and #site-bottom (footer + WhatsApp button). The HTML files already
 * hold a recent copy (data/snapshot.mjs refreshes them every few hours); this
 * script applies anything newer. If the database is down, nothing changes.
 *
 * 404.html runs this too: GitHub Pages serves it for a page created in admin
 * minutes ago, whose own file does not exist yet.
 *
 * Must load after site-config.js, content-safe.js and supabase-config.js, and
 * BEFORE main.js.
 */
(function () {
  var root = document.documentElement;
  var page = root.getAttribute("data-page");
  if (!page || typeof SUPABASE_URL === "undefined") return;
  var custom = page === "*" || root.hasAttribute("data-custom");
  if (page === "*") {
    page = (location.pathname.split("/").pop() || "").replace(/\.html$/, "").toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(page)) page = "not-a-page";
    root.setAttribute("data-page", page);
  }

  var regions = { _top: document.getElementById("site-top"), _bottom: document.getElementById("site-bottom") };
  regions[page] = document.querySelector("main");

  // Small words the scripts add by themselves ("Gold", "Result"...), editable in admin
  var snap = window.SITE_SNAPSHOT || {};
  var labels = snap.labels || {}, labelsVersion = snap.labels_version || "";
  var site = snap.site || {}, siteVersion = snap.site_version || "";
  window.siteLabel = function (text) { return labels[text] || text; };

  function time(v) { return v ? Date.parse(v) || 0 : 0; }
  function cached(key) {
    try { return JSON.parse(localStorage.getItem("page_" + key)); } catch (e) { return null; }
  }
  function remember(row) {
    try { localStorage.setItem("page_" + row.page, JSON.stringify(row)); } catch (e) { /* storage off or full */ }
  }

  // Colours, fonts and class timings
  function showSite() {
    var style = document.getElementById("site-theme"), fonts = document.getElementById("site-fonts");
    if (site.theme) {
      if (!style) { style = document.createElement("style"); style.id = "site-theme"; document.head.appendChild(style); }
      var css = SiteConfig.css(site.theme), url = SiteConfig.fontUrl(site.theme);
      if (style.textContent !== css) style.textContent = css;
      if (fonts && fonts.getAttribute("href") !== url) fonts.setAttribute("href", url);
    }
    var b = SiteConfig.business(site.business);
    var cards = document.getElementById("hours-cards"), list = document.getElementById("hours-list");
    if (cards) cards.innerHTML = SiteConfig.hoursHtml(b, true);
    if (list) list.innerHTML = SiteConfig.hoursHtml(b, false);
  }

  function notFound() {
    regions[page].innerHTML = '<section style="text-align:center;"><div class="container"><h1>Page not found</h1><div class="belt-divider"></div>' +
      '<p style="margin:0 auto var(--space-3);">This page does not exist or has been removed.</p><a class="btn btn-primary" href="index.html">Go to the home page</a></div></section>';
    document.title = "Page not found";
  }

  function apply(row) {
    if (!row || !row.html) return false;
    if (row.page === "_labels" || row.page === "_site") {
      var isSite = row.page === "_site", data;
      if (time(row.updated_at) <= time(isSite ? siteVersion : labelsVersion)) return false;
      try { data = JSON.parse(row.html); } catch (e) { return false; }
      if (isSite) { site = data; siteVersion = row.updated_at; } else { labels = data; labelsVersion = row.updated_at; }
      return true;
    }
    var el = regions[row.page];
    if (!el || time(row.updated_at) <= time(el.getAttribute("data-v"))) return false;
    // Never wipe an enquiry someone is in the middle of typing
    if (row.page === page && Array.from(el.querySelectorAll("form input:not([type=hidden]), form textarea")).some(function (i) { return i.value; })) return false;
    el.innerHTML = cleanContent(row.html);
    el.setAttribute("data-v", row.updated_at);
    if (row.page === page) {
      if (row.title) document.title = row.title;
      var d = document.querySelector('meta[name="description"]');
      if (d && row.description) d.setAttribute("content", row.description);
    }
    return true;
  }

  var keys = Object.keys(regions).concat("_labels", "_site");
  keys.forEach(function (k) { apply(cached(k)); });
  showSite();

  function get(query) {
    return fetch(SUPABASE_URL + "/rest/v1/page_content?" + query, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function versionOf(k) { return k === "_labels" ? labelsVersion : k === "_site" ? siteVersion : regions[k] && regions[k].getAttribute("data-v"); }

  get("select=page,updated_at&page=in.(" + keys.join(",") + ")").then(function (rows) {
    if (custom && !rows.some(function (r) { return r.page === page; })) {
      try { localStorage.removeItem("page_" + page); } catch (e) { /* storage off */ }
      notFound();
    }
    var newer = rows.filter(function (r) { return time(r.updated_at) > time(versionOf(r.page)); }).map(function (r) { return r.page; });
    if (!newer.length) return;
    return get("select=*&page=in.(" + newer.join(",") + ")").then(function (full) {
      full.forEach(remember);
      var show = function () {
        var changed = full.filter(apply).map(function (r) { return r.page === page ? "main" : r.page; });
        if (!changed.length) return;
        showSite();
        // The other scripts listen for this and wire up the new content
        document.dispatchEvent(new CustomEvent("content:applied", { detail: changed }));
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
    });
  }).catch(function () {
    // Database unreachable: keep the copy already on the page
    if (custom && !regions[page].getAttribute("data-v")) notFound();
  });
})();
