/** style-form.js — the "Colours & Fonts" screen, with a live preview. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var KEYS = ["main", "accent", "dark", "light", "heading", "body"], saved = null;
  var PRESETS = {
    "Original red": SiteConfig.DEFAULTS.theme,
    "Navy and gold": { main: "#2D66C4", accent: "#C9A23A", dark: "#0E1626", light: "#F3F5F9", heading: "Montserrat", body: "Inter" },
    "Bold orange": { main: "#C2410C", accent: "#E0A02B", dark: "#161412", light: "#FAF5EF", heading: "Oswald", body: "Roboto" },
    "Forest green": { main: "#22784E", accent: "#B9963F", dark: "#101713", light: "#F3F5EE", heading: "Playfair Display", body: "Lato" }
  };
  window.showMessage = function (text, type) {
    $("page-message").innerHTML = '<div class="admin-message ' + type + '">' + escapeHtml(text) + "</div>";
    window.scrollTo(0, 0);
  };
  function form() { var t = {}; KEYS.forEach(function (k) { t[k] = $("t-" + k).value; }); return SiteConfig.theme(t); }
  function fill(t) { KEYS.forEach(function (k) { $("t-" + k).value = /^#/.test(t[k]) ? t[k].toLowerCase() : t[k]; }); paint(); }

  function paint() {
    var t = form(), d = $("preview").contentDocument, hard = [];
    if (SiteConfig.contrast(t.main, "#ffffff") < 4.5) hard.push("white words on the main colour");
    if (SiteConfig.contrast(t.main, t.dark) < 2.4) hard.push("small titles in the main colour on the dark background");
    if (SiteConfig.contrast(t.dark, t.light) < 7) hard.push("words on the dark and light backgrounds");
    $("contrast").hidden = !hard.length;
    $("contrast").textContent = "Hard to read: " + hard.join(", and ") + ". Pick colours that are further apart, one darker and one lighter.";
    if (!d || !d.head) return;
    var s = d.getElementById("ed-theme"), f = d.getElementById("site-fonts");
    if (!s) { s = d.createElement("style"); s.id = "ed-theme"; }
    s.textContent = SiteConfig.css(t);
    d.head.appendChild(s);
    if (f && f.getAttribute("href") !== SiteConfig.fontUrl(t)) f.setAttribute("href", SiteConfig.fontUrl(t));
  }

  ["heading", "body"].forEach(function (k) {
    Object.keys(SiteConfig.FONTS).forEach(function (f) {
      if (k === "body" && /Cinzel|Bebas|Oswald|Playfair/.test(f)) return; // hard to read in small sizes
      var o = document.createElement("option");
      o.textContent = o.value = f;
      $("t-" + k).appendChild(o);
    });
  });
  Object.keys(PRESETS).forEach(function (n) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "admin-btn secondary";
    b.textContent = n;
    b.onclick = function () { fill(PRESETS[n]); };
    $("presets").appendChild(b);
  });
  KEYS.forEach(function (k) { $("t-" + k).addEventListener("input", paint); });
  $("preview").onload = paint;
  $("save").onclick = async function () {
    var b = $("save"), t = form();
    b.disabled = true;
    b.textContent = "Publishing…";
    try {
      await SiteData.saveSite("theme", t);
      saved = JSON.stringify(t);
      showMessage("Published. Your website has the new look now.", "success");
    } catch (err) {
      showMessage("Not published: " + err.message, "error");
    }
    b.disabled = false;
    b.textContent = "Save and publish";
  };
  window.addEventListener("beforeunload", function (e) { if (saved && JSON.stringify(form()) !== saved) e.preventDefault(); });

  (async function () {
    if (!(await requireAdminLogin())) return;
    try {
      var t = SiteConfig.theme((await SiteData.readSite()).theme);
      fill(t);
      saved = JSON.stringify(form());
      $("preview").src = "../index.html";
    } catch (err) {
      $("save").disabled = true;
      showMessage("Your colours could not be loaded: " + err.message, "error");
    }
  })();
})();
