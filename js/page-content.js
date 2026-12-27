/**
 * page-content.js — shows the page text, images and layout saved from
 * /admin/pages.html.
 *
 * Each page has three editable regions: #site-top (contact bar + menu),
 * <main>, and #site-bottom (footer + WhatsApp button). The HTML file already
 * holds a recent copy (data/snapshot.mjs refreshes it every few hours); this
 * script applies anything newer. If the database is down, nothing changes.
 *
 * Must load after content-safe.js and supabase-config.js, and BEFORE main.js.
 */
(function () {
  var page = document.documentElement.getAttribute("data-page");
  if (!page || typeof SUPABASE_URL === "undefined") return;

  var regions = { _top: document.getElementById("site-top"), _bottom: document.getElementById("site-bottom") };
  regions[page] = document.querySelector("main");

  // Small words the scripts add by themselves ("Gold", "Result"...), editable in admin
  var labels = (window.SITE_SNAPSHOT && SITE_SNAPSHOT.labels) || {};
  var labelsVersion = (window.SITE_SNAPSHOT && SITE_SNAPSHOT.labels_version) || "";
  window.siteLabel = function (text) { return labels[text] || text; };

  function time(v) { return v ? Date.parse(v) || 0 : 0; }
  function cached(key) {
    try { return JSON.parse(localStorage.getItem("page_" + key)); } catch (e) { return null; }
  }
  function remember(row) {
    try { localStorage.setItem("page_" + row.page, JSON.stringify(row)); } catch (e) { /* storage off or full */ }
  }

  function apply(row) {
    if (!row || !row.html) return false;
    if (row.page === "_labels") {
      if (time(row.updated_at) <= time(labelsVersion)) return false;
      try { labels = JSON.parse(row.html); } catch (e) { return false; }
      labelsVersion = row.updated_at;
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

  var keys = Object.keys(regions).concat("_labels");
  keys.forEach(function (k) { apply(cached(k)); });

  function get(query) {
    return fetch(SUPABASE_URL + "/rest/v1/page_content?" + query, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function versionOf(k) { return k === "_labels" ? labelsVersion : regions[k] && regions[k].getAttribute("data-v"); }

  get("select=page,updated_at&page=in.(" + keys.join(",") + ")").then(function (rows) {
    var newer = rows.filter(function (r) { return time(r.updated_at) > time(versionOf(r.page)); }).map(function (r) { return r.page; });
    if (!newer.length) return;
    return get("select=*&page=in.(" + newer.join(",") + ")").then(function (full) {
      full.forEach(remember);
      var show = function () {
        var changed = full.filter(apply).map(function (r) { return r.page === page ? "main" : r.page; });
        // The other scripts listen for this and wire up the new content
        if (changed.length) document.dispatchEvent(new CustomEvent("content:applied", { detail: changed }));
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
    });
  }).catch(function () { /* database unreachable: keep the copy already on the page */ });
})();
