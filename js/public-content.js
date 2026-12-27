/**
 * public-content.js — makes admin-uploaded content (via the /admin panel)
 * appear automatically on the public website.
 *
 * RESILIENCE: pages first show saved content (this browser's last good copy,
 * or data/site-snapshot.js which ships with the site), then swap in live data
 * from Supabase. If the database is down, visitors still see full pages.
 * The snapshot is refreshed by .github/workflows/keep-site-awake.yml.
 *
 * Include this AFTER data/academy.js and gallery.js/tournaments.js, and
 * AFTER the Supabase CDN script + js/supabase-config.js.
 */
(function () {
  if (typeof academy === "undefined") return;
  // The database can be unreachable or unconfigured: pages must still fill
  // from the saved copy (data/site-snapshot.js), so never stop here.
  var db = (typeof supabaseClient !== "undefined") ? supabaseClient : null;
  var snapshot = window.SITE_SNAPSHOT || {};

  // ---------- Small helpers: local cache + a timeout so a hung request can't leave the page waiting forever ----------
  function cacheGet(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  function cacheSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // localStorage unavailable (private browsing, storage full, etc.) — fine, just skip caching
    }
  }

  // Races a Supabase query against a timeout. If the query hasn't settled in
  // time, we treat it like an error so the caller falls back to cache — but
  // if the real request finishes late anyway, it's simply ignored.
  function withTimeout(queryPromise, ms) {
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        resolve({ data: null, error: new Error("timed out") });
      }, ms);
      Promise.resolve(queryPromise).then(
        function (result) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        },
        function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ data: null, error: err });
        }
      );
    });
  }

  // Shows saved content straight away, then swaps in live data when it
  // arrives. Saved content = this browser's last good copy, or else the copy
  // shipped with the site. A failed request changes nothing on screen; a
  // genuinely empty live result does replace the saved copy.
  async function loadSection(table, makeQuery, render) {
    var cacheKey = "cms_" + table;
    var saved = cacheGet(cacheKey) || snapshot[table] || null;
    if (saved) render(saved);
    var result = db ? await withTimeout(makeQuery(), 8000) : { error: new Error("not configured") };
    if (result.error) {
      if (!saved) render(null);
      return;
    }
    var fresh = result.data || [];
    cacheSet(cacheKey, fresh);
    if (!saved || JSON.stringify(saved) !== JSON.stringify(fresh)) render(fresh);
  }

  // Basic HTML-escaping for any admin-entered text we insert with innerHTML,
  // so a stray "<" or "&" in a review/achievement typed into the admin panel
  // can never be interpreted as markup on the public site.
  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Launch photos were saved with the site's old full address. Using the part
  // after it keeps them working on any domain the site moves to.
  function localUrl(url) {
    return String(url || "").replace("https://sentoukenadmin-glitch.github.io/sentou-ken-website/", "");
  }

  // Content injected here after DOMContentLoaded arrives too late for
  // main.js's scroll-reveal setup (it only observes ".reveal" elements that
  // already existed at page load) — without this, cards added by CMS
  // loaders below would stay invisible (opacity: 0) forever. Making them
  // visible immediately is simpler and safer than re-wiring the observer.
  function revealNow(container) {
    if (!container) return;
    container.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("is-visible"); });
  }

  // Orders by sort_order first (set from the admin panel's Move Up/Down
  // buttons). If this Supabase project hasn't had the one-time
  // supabase/migration-add-sort-order.sql run yet, that column won't exist
  // on every table — in that case this quietly falls back to the original
  // ordering instead of breaking the section.
  async function queryOrderedBySortOrder(table, selectCols, fallbackCol, fallbackAscending, limit) {
    var withSortQuery = db.from(table).select(selectCols)
      .order("sort_order", { ascending: true })
      .order(fallbackCol, { ascending: fallbackAscending });
    if (limit) withSortQuery = withSortQuery.limit(limit);
    var withSort = await withSortQuery;
    if (!withSort.error) return withSort;

    var fallbackQuery = db.from(table).select(selectCols).order(fallbackCol, { ascending: fallbackAscending });
    if (limit) fallbackQuery = fallbackQuery.limit(limit);
    return await fallbackQuery;
  }

  function label(text) { return esc(window.siteLabel ? siteLabel(text) : text); }

  function starString(rating) {
    var n = Math.max(0, Math.min(5, parseInt(rating, 10) || 0));
    return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
  }

  async function loadTournamentsFromCMS() {
    await loadSection("tournaments", function () {
      return db.from("tournaments").select("*").order("created_at", { ascending: false });
    }, function (data) {
    academy.tournamentResults.length = 0;
    (data || []).forEach(function (t) {
      academy.tournamentResults.push({
        id: "cms-" + t.id,
        eyebrowLabel: t.eyebrow_label || "",
        title: t.title,
        dateVenue: t.date_venue || "",
        studentsCompeted: t.students_competed,
        medals: (t.medals_gold || t.medals_silver || t.medals_bronze)
          ? { gold: t.medals_gold || 0, silver: t.medals_silver || 0, bronze: t.medals_bronze || 0 }
          : null,
        notes: t.notes || "",
        featured: !!t.featured
      });
    });

    if (typeof window.renderTournaments === "function") window.renderTournaments();
    });
  }

  async function loadGalleryFromCMS() {
    // Ordered by sort_order (set from /admin/galleries.html's Move Up/Down
    // buttons) so photos appear in the order the admin arranged them, not
    // upload order. created_at is only a tiebreaker for photos that were
    // never explicitly reordered (identical sort_order).
    await loadSection("gallery_photos", function () {
      return db.from("gallery_photos").select("photo_url, caption, category, is_portrait, sort_order")
        .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    }, function (data) {
    academy.galleryPhotos.length = 0;
    (data || []).forEach(function (p) {
      var photo = {
        src: localUrl(p.photo_url),
        alt: p.caption || "Academy photo",
        category: p.category || "tournaments"
      };
      if (p.is_portrait) photo.portrait = true;
      academy.galleryPhotos.push(photo);
    });

    if (typeof window.renderGalleryGrid === "function") window.renderGalleryGrid();
    });
  }

  async function loadAnnouncementsFromCMS() {
    var container = document.querySelector("#announcements-strip");
    if (!container) return; // homepage only

    await loadSection("announcements", function () {
      return queryOrderedBySortOrder("announcements", "*", "announcement_date", false, 3);
    }, function (data) {
    if (!data || !data.length) { container.closest("section").hidden = true; return; } // hidden when empty

    container.innerHTML = data.map(function (a) {
      return '<div class="card reveal" style="margin-bottom: var(--space-2);">' +
        (a.is_important ? '<span class="badge-todo" style="background:color-mix(in srgb, var(--crimson) 12%, transparent); color:var(--crimson); border-color:color-mix(in srgb, var(--crimson) 40%, transparent);">' + label("Important") + '</span>' : '') +
        (a.image_url ? '<img src="' + esc(a.image_url) + '" alt="" style="width:100%; margin-top:8px;">' : '') +
        '<h3 style="margin:8px 0 4px;">' + esc(a.title) + '</h3>' +
        (a.description ? '<p style="margin:0;">' + esc(a.description) + '</p>' : '') +
        '</div>';
    }).join("");
    revealNow(container);
    container.closest("section").hidden = false;
    });
  }

  // ---------- Achievements (standalone recognitions added in /admin/achievements.html) ----------
  async function loadAchievementsFromCMS() {
    var container = document.querySelector("#cms-achievements-grid");
    if (!container) return; // achievements.html only

    await loadSection("achievements", function () {
      return queryOrderedBySortOrder("achievements", "*", "created_at", false);
    }, function (data) {
    if (!data || !data.length) { container.closest("section").hidden = true; return; } // hidden when empty

    container.innerHTML = data.map(function (a) {
      var html = '<div class="card reveal">';
      if (a.image_url) html += '<img src="' + esc(a.image_url) + '" alt="" style="width:100%; aspect-ratio:4/3; object-fit:cover; margin-bottom:12px; border:1px solid rgba(20,17,15,0.15);">';
      html += '<h3 style="margin:0 0 4px;">' + esc(a.title) + '</h3>';
      if (a.year) html += '<p class="eyebrow" style="margin:0 0 8px;">' + esc(a.year) + '</p>';
      if (a.result) html += '<p>' + esc(a.result) + '</p>';
      if (a.medal_count) html += '<p><strong>' + esc(a.medal_count) + '</strong> ' + label("medals") + '</p>';
      if (a.student_names) html += '<p style="margin:0; color: var(--bone-dim);">' + esc(a.student_names) + '</p>';
      html += '</div>';
      return html;
    }).join("");
    revealNow(container);

    var section = container.closest("section");
    if (section) section.hidden = false;
    });
  }

  // ---------- Google Reviews (added in /admin/reviews.html, shown on the homepage) ----------
  async function loadReviewsFromCMS() {
    var container = document.querySelector("#google-reviews-grid");
    if (!container) return; // homepage only

    await loadSection("reviews", function () {
      return db.from("reviews").select("*").order("review_date", { ascending: false }).limit(6);
    }, function (data) {
    if (!data || !data.length) { container.closest("section").hidden = true; return; } // hidden when empty

    container.innerHTML = data.map(function (r) {
      return '<div class="card reveal">' +
        '<div style="color:var(--bronze); letter-spacing:0.1em;">' + starString(r.rating) + '</div>' +
        (r.review_text ? '<p style="margin:10px 0;">“' + esc(r.review_text) + '”</p>' : '') +
        '<p style="margin:0; font-weight:600;">' + esc(r.reviewer_name) + '</p>' +
        '<p style="margin:0; font-size:0.85rem; color:var(--bone-dim);">' + label("via") + ' ' + esc(r.source || "Google") + '</p>' +
        '</div>';
    }).join("");
    revealNow(container);

    var section = container.closest("section");
    if (section) section.hidden = false;
    });
  }

  // ---------- Team (added/edited in /admin/team.html, shown on the About page) ----------
  async function loadTeamFromCMS() {
    var container = document.querySelector("#cms-team-grid");
    if (!container) return; // about.html only

    await loadSection("team_members", function () {
      return db.from("team_members").select("*").order("sort_order", { ascending: true });
    }, function (data) {
    if (!data || !data.length) { container.innerHTML = ""; return; }

    container.innerHTML = data.map(function (m) {
      var photoHtml = m.photo_url
        ? '<img loading="lazy" src="' + esc(localUrl(m.photo_url)) + '" alt="' + esc(m.name) + '" style="width:110px; height:110px; object-fit:cover; object-position: top center; border:1px solid var(--line); flex-shrink:0;">'
        : '<div style="width:110px; height:110px; background:var(--charcoal); border:1px solid var(--line); flex-shrink:0; display:flex; align-items:center; justify-content:center; font-size:0.7rem; color:var(--bone-dim); text-align:center;">' + label("Photo to be added") + '</div>';
      return '<div class="card reveal" style="display:flex; gap:var(--space-3); align-items:flex-start;">' +
        photoHtml +
        '<div><h3 style="margin-bottom:2px;">' + esc(m.name) + '</h3>' +
        (m.role ? '<p class="eyebrow" style="margin-bottom:0;">' + esc(m.role) + '</p>' : '') +
        '</div></div>';
    }).join("");
    revealNow(container);
    });
  }

  // ---------- Members (added/edited in /admin/members.html, shown on members.html) ----------
  async function loadMembersFromCMS() {
    var container = document.querySelector("#cms-members-grid");
    if (!container) return; // members.html only

    await loadSection("members", function () {
      return queryOrderedBySortOrder("members", "*", "created_at", true);
    }, function (data) {
    if (!data) { container.innerHTML = "<p>" + label("The members list is taking a break right now. Please check back soon.") + "</p>"; return; }

    if (!data.length) { container.innerHTML = "<p>" + label("Member profiles will be added here soon.") + "</p>"; return; }

    container.innerHTML = data.map(function (m) {
      var photoHtml = m.photo_url
        ? '<img loading="lazy" class="member-photo" src="' + esc(localUrl(m.photo_url)) + '" alt="' + esc(m.name) + '">'
        : '<div class="member-photo-placeholder">' + label("Photo to be added") + '</div>';
      return '<div class="card reveal member-row">' + photoHtml + '<h3 style="margin:0;">' + esc(m.name) + '</h3></div>';
    }).join("");
    revealNow(container);
    });
  }

  // ---------- Site Settings (edited in /admin/settings.html) ----------
  async function loadSiteSettingsFromCMS() {
    var el = document.querySelector("#google-rating-text");
    if (!el) return; // homepage only

    await loadSection("site_settings", function () {
      return db.from("site_settings").select("key, value").in("key", ["google_rating", "google_review_count"]);
    }, function (data) {
    if (!data || !data.length) return;

    var map = {};
    data.forEach(function (row) { map[row.key] = row.value; });
    if (map.google_rating && map.google_review_count) {
      el.textContent = map.google_rating + " " + (window.siteLabel ? siteLabel("rated on Google") : "rated on Google") + " · " + map.google_review_count + " " + (window.siteLabel ? siteLabel("reviews") : "reviews");
    }
    });
  }

  // Uploaded photos live in Supabase storage. If one can't load, hide it
  // rather than show a broken-image icon.
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || img.src.indexOf(".supabase.co/") === -1) return;
    var tile = img.closest(".gallery-item");
    if (tile) tile.remove(); else img.style.visibility = "hidden";
  }, true);

  function loadAll() {
    loadTournamentsFromCMS();
    loadGalleryFromCMS();
    loadAnnouncementsFromCMS();
    loadAchievementsFromCMS();
    loadReviewsFromCMS();
    loadSiteSettingsFromCMS();
    loadTeamFromCMS();
    loadMembersFromCMS();
  }
  document.addEventListener("DOMContentLoaded", loadAll);
  document.addEventListener("content:applied", function (e) {
    if (e.detail.indexOf("main") !== -1 || e.detail.indexOf("_labels") !== -1) loadAll();
  });
})();
