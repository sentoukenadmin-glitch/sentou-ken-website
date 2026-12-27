/**
 * page-editor.js — the "Edit Pages" screen. Shows a page exactly as visitors
 * see it; click anything to change, move, copy, hide or delete it.
 * Saves the whole region (page body, header or footer) to page_content, and
 * a copy to page_history so any earlier version can be brought back.
 */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var REGIONS = [
    ["index", "Home"], ["about", "About"], ["classes", "Classes"], ["achievements", "Achievements"],
    ["tournaments", "Tournaments"], ["gallery", "Gallery"], ["members", "Members"], ["contact", "Contact"],
    ["_top", "Header and menu (all pages)"], ["_bottom", "Footer and WhatsApp button (all pages)"],
    ["_labels", "Small automatic words"]
  ];
  var LABELS = ["Gold", "Silver", "Bronze", "medals", "Result:", "Date & Venue:", "out of", "students who competed", "Important",
    "Photo to be added", "via", "rated on Google", "reviews", "Member profiles will be added here soon.",
    "The members list is taking a break right now. Please check back soon."];
  // Filled in from other admin screens: shown as a note here, not editable in place
  var MANAGED = {
    "#gallery-grid": ["Gallery photos", "galleries.html"], "#tournament-list": ["Tournament results", "tournaments.html"],
    "#featured-result-title": ["Latest result title", "tournaments.html"], "#featured-result-card": ["Latest result", "tournaments.html"],
    "#announcements-strip": ["Announcements (hidden until you add one)", "announcements.html"],
    "#cms-achievements-grid": ["Awards (hidden until you add one)", "achievements.html"],
    "#google-reviews-grid": ["Reviews (hidden until you add one)", "reviews.html"],
    "#cms-team-grid": ["Team members", "team.html"], "#cms-members-grid": ["Members", "members.html"],
    "#hours-cards": ["Class timings", "settings.html"], "#hours-list": ["Class timings", "settings.html"],
    "#google-rating-text": ["Google rating", "settings.html"], "[data-current-year]": ["This year, updates by itself", ""]
  };
  var MANAGED_SEL = Object.keys(MANAGED).join(",");
  var TEXT_TAGS = /^(H[1-6]|P|LI|A|BUTTON|LABEL|FIGCAPTION|BLOCKQUOTE)$/;
  var INLINE = /^(SPAN|STRONG|EM|B|I|U|BR|SMALL|A|SVG|FONT)$/i;

  var stage = $("stage"), side = $("side"), doc = null, root = null;
  var key = "", meta = { title: "", description: "" }, selected = null, range = null;
  var original = "", past = [], future = [], current = "", typing = null, original_texts = new WeakMap(), starting = null, themeCss = "", themeFonts = "";

  window.showMessage = function (text, type) {
    $("page-message").innerHTML = text ? '<div class="admin-message ' + type + '">' + escapeHtml(text) + "</div>" : "";
  };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (k === "text") el.textContent = attrs[k];
      else if (k in el && k !== "list" && k !== "form") el[k] = attrs[k];
      else el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  function btn(text, fn, kind) { return h("button", { type: "button", className: "admin-btn " + (kind || "secondary"), text: text, onclick: fn }); }
  function field(label, input) {
    input.id = "f" + Math.random().toString(36).slice(2);
    return h("div", { className: "admin-field" }, [h("label", { text: label, htmlFor: input.id }), input]);
  }
  function row(kids) { return h("div", { className: "ed-row" }, kids); }

  // ---------- Loading ----------
  async function load(k) {
    showMessage("");
    $("ed-status").textContent = "Loading…";
    side.textContent = "";
    $("save").disabled = true;
    try {
      var data = await SiteData.read(k), siteNow = await SiteData.readSite();
      starting = data.saved ? null : data;
      themeCss = siteNow.theme ? SiteConfig.css(siteNow.theme) : "";
      themeFonts = SiteConfig.fontUrl(siteNow.theme);
      $("view-page").href = "../" + (k.charAt(0) === "_" ? "index" : k) + ".html";
      key = k;
      meta = { title: data.title || "", description: data.description || "" };
      if (k === "_labels") return showLabels(data.html);
      $("labels-form").hidden = true;
      stage.hidden = false;
      await draw(cleanContent(data.html));
      original = current = html();
      past = []; future = [];
      refresh();
      panel();
    } catch (err) {
      $("ed-status").textContent = "";
      showMessage("This page could not be loaded: " + err.message, "error");
    }
  }

  function draw(content) {
    return new Promise(function (done) {
      var base = new URL("../", location.href).href;
      stage.onload = function () {
        doc = stage.contentDocument;
        root = doc.getElementById("ed-root");
        wire();
        mark();
        done();
      };
      stage.srcdoc = '<!DOCTYPE html><html lang="en"><head><base href="' + base + '">' +
        '<link rel="stylesheet" href="' + escapeHtml(themeFonts) + '">' +
        '<link rel="stylesheet" href="css/style.css"><link rel="stylesheet" href="css/components.css"><link rel="stylesheet" href="css/responsive.css">' +
        "<style>" + themeCss + ".reveal{opacity:1!important;transform:none!important}iframe,select,input,textarea{pointer-events:none}" +
        "[data-hide],[hidden]{display:block!important;opacity:.4;outline:2px dashed #888}[data-ed-host]{cursor:text;outline:none}" +
        ".gallery-grid figure:hover img{transform:none}.whatsapp-fab{position:static!important;margin:20px}.site-header{position:static!important}.nav{flex-wrap:wrap}" +
        ".nav-links{position:static!important;display:flex!important;flex-flow:row wrap!important;opacity:1!important;transform:none!important;pointer-events:auto!important;max-height:none!important;border:0!important}" +
        "[data-ed-over]{outline:1px dashed #0969DA!important;outline-offset:2px}[data-ed-on]{outline:3px solid #0969DA!important;outline-offset:2px}" +
        "[data-ed-note]::after{content:attr(data-ed-note);display:block;padding:18px;border:2px dashed #888;font:14px sans-serif;color:#888;text-align:center}" +
        "span[data-ed-note]::after,h2[data-ed-note]::after{display:inline;padding:2px 6px;border-width:1px}[data-ed-note]{cursor:pointer}</style>" +
        '</head><body><' + (key.charAt(0) === "_" ? "div" : "main") + ' id="ed-root">' + content + "</" + (key.charAt(0) === "_" ? "div" : "main") + "></body></html>";
    });
  }

  // ---------- What can be typed into ----------
  function inlineOnly(el) { return Array.from(el.children).every(function (c) { return INLINE.test(c.tagName) && (c.tagName.toLowerCase() === "svg" || inlineOnly(c)); }); }
  function hasText(el) { return Array.from(el.childNodes).some(function (n) { return n.nodeType === 3 && n.nodeValue.trim(); }); }

  function mark() {
    Object.keys(MANAGED).forEach(function (sel) {
      root.querySelectorAll(sel).forEach(function (el) {
        el.innerHTML = "";
        el.setAttribute("data-ed-note", MANAGED[sel][0]);
      });
    });
    (function walk(el) {
      Array.from(el.children).forEach(function (c) {
        var tag = c.tagName.toUpperCase();
        if (c.matches("[data-ed-note]") || /^(SVG|IFRAME|IMG|SELECT|INPUT|TEXTAREA|NOSCRIPT|BUTTON)$/.test(tag)) return;
        if (inlineOnly(c) && !c.querySelector("[data-ed-note]") && (hasText(c) || (TEXT_TAGS.test(tag) && c.textContent.trim() && !c.querySelector("a")))) {
          c.setAttribute("data-ed-host", "");
          c.setAttribute("contenteditable", "true");
        } else if (hasText(c) && c.querySelector("[data-ed-note]")) {
          // Text around a value that updates by itself: lock only the value
          c.setAttribute("data-ed-host", "");
          c.setAttribute("contenteditable", "true");
          c.querySelectorAll("[data-ed-note]").forEach(function (n) { n.setAttribute("contenteditable", "false"); });
        } else walk(c);
      });
    })(root);
    root.querySelectorAll("[data-dynamic],[data-count]").forEach(function (el) { original_texts.set(el, el.textContent); });
  }

  // The clean HTML to save
  function html() {
    // A number typed over by hand stops updating by itself
    root.querySelectorAll("[data-dynamic],[data-count]").forEach(function (el) {
      var before = original_texts.get(el), now = el.textContent;
      if (before === undefined || before === now) return;
      el.removeAttribute("data-dynamic");
      if (/^\d+$/.test(now.trim())) { if (el.hasAttribute("data-count")) el.setAttribute("data-count", now.trim()); }
      else el.removeAttribute("data-count");
      original_texts.set(el, now);
    });
    return cleanContent(root.innerHTML);
  }

  // ---------- Undo ----------
  function changed() {
    clearTimeout(typing);
    typing = null;
    var now = html();
    if (now === current) return refresh();
    past.push(current);
    if (past.length > 60) past.shift();
    future = [];
    current = now;
    refresh();
  }
  function step(from, to) {
    if (typing) changed();
    if (!from.length) return;
    to.push(current);
    current = from.pop();
    select(null);
    root.innerHTML = current;
    mark();
    refresh();
  }
  var metaChanged = false;
  function dirty() { return metaChanged || (key === "_labels" ? labelsDirty : current !== original); }
  function refresh() {
    $("undo").disabled = !past.length;
    $("redo").disabled = !future.length;
    $("save").disabled = !dirty();
    $("ed-status").textContent = dirty() ? "Not published yet" : "Everything is published";
  }

  // ---------- Selecting ----------
  function wire() {
    doc.addEventListener("click", function (e) {
      e.preventDefault();
      var t = e.target;
      if (t === doc.body || t === doc.documentElement || t === root) return select(null);
      var svg = t.closest("svg");
      if (svg) t = svg.parentElement;
      select(t.closest("[data-ed-note]") || t.closest(".form-field") || t.closest("a,img,button") || t.closest("[data-ed-host]") || t);
    }, true);
    doc.addEventListener("submit", function (e) { e.preventDefault(); });
    doc.addEventListener("mouseover", function (e) {
      doc.querySelectorAll("[data-ed-over]").forEach(function (x) { x.removeAttribute("data-ed-over"); });
      if (root.contains(e.target) && e.target !== root) e.target.setAttribute("data-ed-over", "");
    });
    doc.addEventListener("input", function () { clearTimeout(typing); typing = setTimeout(changed, 500); $("save").disabled = false; $("ed-status").textContent = "Not published yet"; });
    doc.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
        e.preventDefault();
        if (e.key.toLowerCase() === "y" || e.shiftKey) step(future, past); else step(past, future);
      } else if (e.key === "Enter" && e.target.closest("[data-ed-host]")) {
        e.preventDefault();
        doc.execCommand("insertLineBreak");
      }
    });
    doc.addEventListener("paste", function (e) {
      e.preventDefault();
      doc.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
    });
    doc.addEventListener("drop", function (e) { e.preventDefault(); });
    doc.addEventListener("selectionchange", function () {
      var s = doc.getSelection();
      if (s.rangeCount && root.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange();
    });
  }
  function select(el) {
    if (doc) doc.querySelectorAll("[data-ed-on]").forEach(function (x) { x.removeAttribute("data-ed-on"); });
    selected = el && root.contains(el) && el !== root ? el : null;
    if (selected) selected.setAttribute("data-ed-on", "");
    panel();
  }
  function restoreRange() {
    if (!range) return false;
    stage.contentWindow.focus();
    var s = doc.getSelection();
    s.removeAllRanges();
    s.addRange(range);
    return true;
  }

  // ---------- Actions on the selected item ----------
  // Things that only make sense as a pair move and delete together
  function unit(el) {
    var p = el.parentElement;
    if (p && p !== root && p.children.length === 1 && !hasText(p) && /^(FIGURE|LI)$/.test(p.tagName)) return p;
    return el;
  }
  function move(dir) {
    var el = unit(selected), other = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
    if (!other) return showMessage("It is already at the " + (dir < 0 ? "top" : "bottom") + " of its area. Choose \"Select the area around it\" to move the whole area.", "info");
    showMessage("");
    el.parentElement.insertBefore(dir < 0 ? el : other, dir < 0 ? other : el);
    selected.scrollIntoView({ block: "center" });
    changed();
  }
  function duplicate() {
    var el = unit(selected), copy = el.cloneNode(true);
    [copy].concat(Array.from(copy.querySelectorAll("*"))).forEach(function (n) {
      n.removeAttribute("data-ed-on");
      if (!n.id) return;
      if (n.matches("input,select,textarea")) {
        var id = n.id + "-" + Date.now().toString(36), lab = copy.querySelector('label[for="' + n.id + '"]');
        if (lab) lab.setAttribute("for", id);
        n.id = id;
      } else n.removeAttribute("id");
    });
    if (copy.matches(".filter-btn")) { copy.setAttribute("data-filter", "group-" + Date.now().toString(36)); copy.setAttribute("aria-pressed", "false"); }
    el.after(copy);
    select(copy.matches("li,figure") && copy.firstElementChild ? copy.firstElementChild : copy);
    changed();
  }
  function remove() {
    var el = unit(selected);
    if (el.matches(MANAGED_SEL) || el.querySelector(MANAGED_SEL)) {
      if (!confirm("This area shows content from another admin screen. If you delete it, you can only bring it back with Undo or Earlier versions. Delete it?")) return;
    }
    select(null);
    el.remove();
    changed();
  }

  var ADD = {
    "Heading": "<h2>New heading</h2>",
    "Text": "<p>Type your text here.</p>",
    "Button": '<p><a class="btn btn-primary" href="contact.html">New button</a></p>',
    "Bullet list": "<ul><li>First point</li><li>Second point</li></ul>",
    "Picture": '<img src="images/logo/og-banner.png" alt="" style="width:100%;">',
    "Video": '<div class="video-wrap"><iframe src="https://www.youtube-nocookie.com/embed/videoseries?list=UUtNn58Zdth2PmKgcNrNkACg" title="Video" allowfullscreen loading="lazy"></iframe></div>',
    "Box": '<div class="card"><h3>New box</h3><p>Type your text here.</p></div>',
    "Row of boxes": '<div class="card-grid"><div class="card"><h3>Box one</h3><p>Type your text here.</p></div><div class="card"><h3>Box two</h3><p>Type your text here.</p></div><div class="card"><h3>Box three</h3><p>Type your text here.</p></div></div>'
  };
  var SECTIONS = {
    "Title and text": '<section><div class="container section-head"><div class="eyebrow">Small title</div><h2>New section</h2><div class="belt-divider"></div><p style="margin:0 auto;">Type your text here.</p></div></section>',
    "Picture and text": '<section><div class="container founder-grid" style="align-items:center;"><img src="images/logo/og-banner.png" alt="" style="width:100%;"><div><div class="eyebrow">Small title</div><h2>New section</h2><div class="belt-divider left"></div><p>Type your text here.</p></div></div></section>',
    "Three boxes": '<section><div class="container section-head"><div class="eyebrow">Small title</div><h2>New section</h2><div class="belt-divider"></div></div><div class="container">' + ADD["Row of boxes"] + "</div></section>"
  };
  function add(markup, isSection) {
    var t = doc.createElement("template");
    t.innerHTML = markup;
    var el = t.content.firstElementChild, at = selected;
    if (isSection) {
      while (at && at.parentElement !== root) at = at.parentElement;
      if (at) at.after(el); else root.appendChild(el);
    } else if (!at) {
      showMessage("First click the place on the page where you want it, then add it.", "info");
      return;
    } else if (at.matches("section,.container,.card,main")) {
      (at.matches("section") ? at.querySelector(":scope > .container:last-of-type") || at : at).appendChild(el);
    } else {
      at = unit(at);
      while (at.parentElement !== root && (/^(P|UL|OL|A|H[1-6]|LABEL)$/.test(at.parentElement.tagName) || at.parentElement.matches(".btn-row"))) at = at.parentElement;
      at.after(el);
    }
    showMessage("");
    mark();
    select(el.matches("p") && el.firstElementChild ? el.firstElementChild : el);
    el.scrollIntoView({ block: "center" });
    changed();
  }

  // ---------- Pictures ----------
  function pickPicture(img) {
    var input = $("file");
    input.value = "";
    input.onchange = async function () {
      if (!input.files[0]) return;
      $("ed-status").textContent = "Uploading picture…";
      try {
        var up = await uploadPhotoToStorage(input.files[0], "pages");
        img.src = up.url;
        ["srcset", "width", "height"].forEach(function (a) { img.removeAttribute(a); });
        changed();
        panel();
      } catch (err) {
        showMessage("The picture was not uploaded: " + err.message, "error");
        refresh();
      }
    };
    input.click();
  }

  function videoUrl(text) {
    var m;
    text = text.trim();
    if ((m = text.match(/[?&]list=([\w-]+)/)) && !/[?&]v=/.test(text)) return "https://www.youtube-nocookie.com/embed/videoseries?list=" + m[1];
    if ((m = text.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/))) return "https://www.youtube-nocookie.com/embed/" + m[1];
    return null;
  }
  function tidyLink(v) {
    v = v.trim();
    if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(v)) return "mailto:" + v;
    if (/^\+?[\d\s-]{8,16}$/.test(v)) { var d = v.replace(/[^\d+]/g, ""); return "tel:" + (d.length === 10 ? "+91" + d : d); }
    if (/^(https?:|tel:|mailto:|#|[\w-]+\.html)/i.test(v)) return v;
    return /^[\w-]+(\.[\w-]+)+/.test(v) ? "https://" + v : v;
  }

  // ---------- Side panel ----------
  function panel() {
    side.textContent = "";
    if (key === "_labels") { side.appendChild(h("p", { text: "These words are added by the website itself, for example next to medal counts." })); return; }
    var add_ = function () { Array.from(arguments).forEach(function (x) { if (x) side.appendChild(x); }); };
    var el = selected;

    if (!el) {
      add_(h("h2", { text: "Click anything on the page" }), h("p", { text: "Click text to type over it. Click a picture, button or box to change, move, copy or delete it." }));
      if (key.charAt(0) !== "_") {
        var t = h("input", { type: "text", value: meta.title }), d = h("textarea", { value: meta.description, maxLength: 200 });
        t.oninput = function () { meta.title = t.value; metaChanged = true; refresh(); };
        d.oninput = function () { meta.description = d.value; metaChanged = true; refresh(); };
        add_(h("h3", { text: "How Google shows this page" }), field("Title", t), field("Description, about 150 letters", d));
      }
      if (customs.some(function (c) { return c[0] === key; })) add_(h("h3", { text: "This page" }), h("p", { text: "Web address ends with /" + key + ".html" }), row([btn("Delete this page", deletePage, "danger")]));
      add_(h("h3", { text: "Add a new section" }), row(Object.keys(SECTIONS).map(function (n) { return btn(n, function () { add(SECTIONS[n], true); }); })));
      return;
    }

    var managed = Object.keys(MANAGED).filter(function (s) { return el.matches(s); })[0];
    var link = el.closest("a"), host = el.closest("[data-ed-host]"), section = el.closest("section");
    if (link && !root.contains(link)) link = null;

    if (managed) {
      add_(h("h2", { text: MANAGED[managed][0] }));
      if (MANAGED[managed][1]) add_(h("p", { text: "This content has its own screen." }), h("a", { className: "admin-btn", href: MANAGED[managed][1], text: "Open that screen" }));
    } else if (el.tagName === "IMG") {
      var alt = h("input", { type: "text", value: el.alt }), size = h("select", {}, ["100%", "75%", "50%", "33%"].map(function (w) { return h("option", { value: w, text: w === "100%" ? "Full width" : w }); }));
      size.value = el.style.width || "100%";
      alt.onchange = function () { el.alt = alt.value; changed(); };
      size.onchange = function () { el.style.width = size.value; changed(); };
      add_(h("h2", { text: "Picture" }), h("img", { className: "thumb", src: el.src, alt: "" }), row([btn("Change picture", function () { pickPicture(el); }, "primary")]),
        field("What the picture shows", alt), field("Size", size));
    } else if (el.querySelector(":scope > iframe")) {
      var frame = el.querySelector("iframe"), isMap = /google\.com\/maps/.test(frame.src), src = h("input", { type: "text", placeholder: isMap ? "Type the full address" : "Paste a YouTube link" });
      add_(h("h2", { text: isMap ? "Map" : "Video" }), field(isMap ? "New address for the map" : "New YouTube video or playlist link", src), row([btn("Use this", function () {
        var u = isMap ? (src.value.trim() && "https://www.google.com/maps?q=" + encodeURIComponent(src.value.trim()) + "&output=embed") : videoUrl(src.value);
        if (!u) return showMessage(isMap ? "Type an address first." : "That is not a YouTube link. Copy it from the video's Share button.", "error");
        showMessage("");
        frame.setAttribute("src", u);
        changed();
      }, "primary")]));
    } else if (el.matches(".form-field")) {
      var ctl = el.querySelector("input,select,textarea"), lab = el.querySelector("label");
      add_(h("h2", { text: "Enquiry form question" }));
      var q = h("input", { type: "text", value: lab ? lab.textContent : "" });
      q.onchange = function () { if (lab) lab.textContent = q.value; if (ctl) ctl.name = q.value; changed(); };
      add_(field("Question", q));
      if (ctl && ctl.tagName === "SELECT") {
        var opts = h("textarea", { value: Array.from(ctl.options).map(function (o) { return o.text; }).join("\n") });
        opts.onchange = function () {
          ctl.innerHTML = "";
          opts.value.split("\n").filter(function (x) { return x.trim(); }).forEach(function (x) { var o = doc.createElement("option"); o.value = o.textContent = x.trim(); ctl.appendChild(o); });
          changed();
        };
        add_(field("Choices, one per line", opts));
      } else if (ctl) {
        var ph = h("input", { type: "text", value: ctl.placeholder || "" });
        ph.onchange = function () { ctl.setAttribute("placeholder", ph.value); changed(); };
        add_(field("Grey hint text", ph));
      }
      if (ctl) {
        var must = h("input", { type: "checkbox", checked: ctl.hasAttribute("required") });
        must.onchange = function () { ctl.toggleAttribute("required", must.checked); changed(); };
        add_(h("label", { className: "ed-check" }, [must, h("span", { text: "Must be answered" })]));
      }
    } else if (el.tagName === "BUTTON") {
      var bt = h("input", { type: "text", value: el.textContent.trim() });
      bt.onchange = function () { el.textContent = bt.value; changed(); };
      add_(h("h2", { text: "Button" }), field("Words on the button", bt));
    } else {
      add_(h("h2", { text: link ? "Link or button" : host ? "Text" : section === el ? "Section" : "Area" }));
    }

    if (link && el.tagName !== "IMG" || (link && el.tagName === "IMG")) {
      var to = h("input", { type: "text", value: (link.getAttribute("href") || "").replace(/^(tel|mailto):/, ""), list: "page-links" }), tab = h("input", { type: "checkbox", checked: link.target === "_blank" });
      to.setAttribute("list", "page-links");
      to.onchange = function () { link.setAttribute("href", tidyLink(to.value)); changed(); };
      tab.onchange = function () { if (tab.checked) { link.target = "_blank"; link.rel = "noopener"; } else { link.removeAttribute("target"); } changed(); };
      add_(field("Opens: page, web address, phone or email", to), h("datalist", { id: "page-links" }, allPages().map(function (r) { return h("option", { value: r[0] + ".html", text: r[1] }); })),
        h("label", { className: "ed-check" }, [tab, h("span", { text: "Open in a new tab" })]));
    }

    var form = el.closest("form") || el.querySelector("form");
    if (form) {
      var mail = h("input", { type: "email", value: (form.getAttribute("action") || "").split("/").pop() });
      mail.onchange = function () {
        if (!/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(mail.value.trim())) return showMessage("Type a full email address.", "error");
        showMessage("");
        form.setAttribute("action", "https://formsubmit.co/" + mail.value.trim());
        changed();
      };
      add_(h("h3", { text: "Enquiries" }), field("Send enquiries to this email", mail));
    }

    if (host && !managed) {
      var cmd = function (c, v) { return function () { if (restoreRange()) { doc.execCommand("styleWithCSS", false, false); doc.execCommand(c, false, v); changed(); } }; };
      var sizeSel = h("select", {}, [["", "Normal"], ["0.85em", "Small"], ["1.25em", "Large"], ["1.6em", "Extra large"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      var colour = h("select", {}, [["", "Normal"], ["var(--crimson)", "Red"], ["var(--bronze)", "Gold"], ["#ffffff", "White"], ["#14110f", "Black"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      sizeSel.value = host.style.fontSize; colour.value = host.style.color && colour.querySelector('option[value="' + host.style.color + '"]') ? host.style.color : "";
      sizeSel.onchange = function () { host.style.fontSize = sizeSel.value; changed(); };
      colour.onchange = function () { host.style.color = colour.value; changed(); };
      add_(h("h3", { text: "Text style" }), h("p", { text: "For bold, italic or a link, first select the words on the page." }),
        row([btn("Bold", cmd("bold")), btn("Italic", cmd("italic")), btn("Add link", function () {
          if (!range || range.collapsed) return showMessage("First select the words that should become a link.", "info");
          var u = prompt("Page, web address, phone or email:");
          if (u) cmd("createLink", tidyLink(u))();
        })]),
        row(["left", "center", "right"].map(function (a) { return btn(a.charAt(0).toUpperCase() + a.slice(1), function () { host.style.textAlign = a; changed(); }); })),
        field("Text size", sizeSel), field("Text colour", colour));
    }

    if (section === el) {
      add_(h("h3", { text: "Background" }), row([btn("Switch light or dark", function () { el.classList.toggle("section-alt"); changed(); })]));
    }

    var hidden = el.hasAttribute("data-hide");
    add_(h("h3", { text: "Arrange" }), row([btn("Move up", function () { move(-1); }), btn("Move down", function () { move(1); }), btn("Copy", duplicate),
      btn(hidden ? "Show" : "Hide", function () { el.toggleAttribute("data-hide"); changed(); panel(); }), btn("Delete", remove, "danger")]));
    if (el.parentElement !== root) add_(row([btn("Select the area around it", function () { select(el.parentElement); })]));
    add_(h("h3", { text: "Add below this" }), row(Object.keys(ADD).map(function (n) { return btn(n, function () { add(ADD[n]); }); })));
    add_(h("h3", { text: "Add a new section after this one" }), row(Object.keys(SECTIONS).map(function (n) { return btn(n, function () { add(SECTIONS[n], true); }); })));
  }

  // ---------- Small automatic words ----------
  var labelsDirty = false;
  function showLabels(json) {
    var saved = {};
    try { saved = JSON.parse(json); } catch (e) { /* start fresh */ }
    stage.hidden = true;
    selected = null; past = []; future = [];
    var box = $("labels-form");
    box.hidden = false;
    box.textContent = "";
    box.appendChild(h("h2", { text: "Small automatic words", style: "margin-top:0;font-size:1.1rem;" }));
    LABELS.forEach(function (l) {
      var i = h("input", { type: "text", value: saved[l] || l });
      i.dataset.label = l;
      i.oninput = function () { labelsDirty = true; refresh(); };
      box.appendChild(field(l, i));
    });
    labelsDirty = false;
    refresh();
    panel();
  }
  function labelsJson() {
    var out = {};
    $("labels-form").querySelectorAll("input").forEach(function (i) { if (i.value.trim() && i.value !== i.dataset.label) out[i.dataset.label] = i.value.trim(); });
    return JSON.stringify(out);
  }

  // ---------- Saving ----------
  async function save() {
    if (typing) changed();
    var b = $("save"), content = key === "_labels" ? labelsJson() : html();
    if (key !== "_labels" && !root.textContent.trim() && !confirm("This page is empty. Publish it anyway?")) return;
    b.disabled = true;
    b.textContent = "Publishing…";
    try {
      await SiteData.write(key, { html: content, title: meta.title, description: meta.description }, key === "_labels" ? null : starting);
      starting = null;
      metaChanged = false;
      labelsDirty = false;
      original = current;
      showMessage("Published. Your website shows it now.", "success");
    } catch (err) {
      showMessage("Not published: " + err.message, "error");
    }
    b.textContent = "Save and publish";
    refresh();
  }

  async function history() {
    select(null);
    side.textContent = "";
    side.appendChild(h("h2", { text: "Earlier versions" }));
    var res = await supabaseClient.from("page_history").select("id,saved_at").eq("page", key).order("id", { ascending: false }).limit(40);
    if (res.error) return showMessage("Earlier versions could not be loaded: " + res.error.message, "error");
    if (!res.data.length) side.appendChild(h("p", { text: "Nothing yet. A copy is kept each time you publish." }));
    else side.appendChild(h("p", { text: "Opening one does not change the website until you publish it." }));
    res.data.forEach(function (v) {
      side.appendChild(h("div", { className: "ed-version" }, [h("span", { text: new Date(v.saved_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) }), btn("Open", async function () {
        var one = await supabaseClient.from("page_history").select("*").eq("id", v.id).single();
        if (one.error) return showMessage("That version could not be opened: " + one.error.message, "error");
        if (key === "_labels") { showLabels(one.data.html); labelsDirty = true; return refresh(); }
        root.innerHTML = cleanContent(one.data.html);
        meta = { title: one.data.title || meta.title, description: one.data.description || meta.description };
        metaChanged = true;
        mark();
        changed();
        showMessage("This is an earlier version. Choose Save and publish to put it back on the website.", "info");
      })]));
    });
    side.appendChild(row([btn("Close", panel)]));
  }

  // ---------- Pages made in admin ----------
  var customs = [];
  function allPages() { return REGIONS.slice(0, 8).concat(customs); }
  async function listPages(choose) {
    customs = await SiteData.customPages();
    var pick = $("page-pick");
    pick.textContent = "";
    allPages().concat(REGIONS.slice(8)).forEach(function (r) { pick.appendChild(h("option", { value: r[0], text: r[1] })); });
    if (choose) pick.value = choose;
  }
  async function menuChange(region, change) {
    var r = await SiteData.read(region), d = new DOMParser().parseFromString("<body>" + r.html + "</body>", "text/html");
    if (!change(d)) return;
    await SiteData.write(region, { html: cleanContent(d.body.innerHTML) }, r.saved ? null : r);
  }
  function newPage() {
    if (dirty() && !confirm("You have changes that are not published. Leave them?")) return;
    select(null);
    side.textContent = "";
    var name = h("input", { type: "text", maxLength: 40, placeholder: "For example: Yoga Classes" }), menu = h("input", { type: "checkbox", checked: true });
    var create = btn("Create page", async function () {
      var title = name.value.trim(), slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (!title) return showMessage("Type a name for the page.", "error");
      if (!slug) return showMessage("Use at least one English letter or number in the name, because it becomes the web address.", "error");
      if (allPages().some(function (p) { return p[0] === slug; }) || /^(admin|404|google.*)$/.test(slug)) return showMessage("There is already a page with that name.", "error");
      create.disabled = true;
      try {
        var site = SiteConfig.business((await SiteData.readSite()).business);
        await SiteData.write(slug, {
          html: '<section><div class="container"><div class="eyebrow">' + escapeHtml(site.name.split(" ")[0]) + "</div><h1>" + escapeHtml(title) + '</h1><div class="belt-divider left"></div><p style="max-width:60ch;">Type your text here.</p></div></section>',
          title: title + " | " + site.name, description: title + " at " + site.name + ", Chennai."
        });
        if (menu.checked) await menuChange("_top", function (d) {
          var ul = d.querySelector(".nav-links");
          if (!ul) return false;
          var li = d.createElement("li"), a = d.createElement("a");
          a.href = slug + ".html";
          a.textContent = title;
          li.appendChild(a);
          ul.insertBefore(li, ul.lastElementChild);
          return true;
        });
        metaChanged = labelsDirty = false;
        await listPages(slug);
        await load(slug);
        showMessage("Your new page is live. Now add your content, then Save and publish.", "success");
      } catch (err) {
        create.disabled = false;
        showMessage("The page was not created: " + err.message, "error");
      }
    }, "primary");
    side.append(h("h2", { text: "New page" }), field("Page name", name), h("label", { className: "ed-check" }, [menu, h("span", { text: "Add it to the menu" })]), h("p"), row([create, btn("Cancel", panel)]));
    name.focus();
  }
  async function deletePage() {
    var gone = key;
    if (!confirm("Delete this page from the website? This can't be undone.")) return;
    try {
      var res = await supabaseClient.from("page_content").delete().eq("page", gone).select("page");
      if (res.error) throw res.error;
      if (!res.data.length) throw new Error("your login has expired. Please log in again.");
      var unlink = function (d) {
        var links = d.querySelectorAll('a[href="' + gone + '.html"]');
        links.forEach(function (a) { (a.closest("li") || a).remove(); });
        return links.length;
      };
      await menuChange("_top", unlink);
      await menuChange("_bottom", unlink);
      metaChanged = false; key = "";
      await listPages("index");
      await load("index");
      showMessage("Page deleted.", "success");
    } catch (err) {
      showMessage("The page was not deleted: " + err.message, "error");
    }
  }

  // ---------- Start ----------
  $("new-page").onclick = newPage;
  $("save").onclick = save;
  $("undo").onclick = function () { step(past, future); };
  $("redo").onclick = function () { step(future, past); };
  $("show-history").onclick = history;
  $("phone-view").onclick = function () {
    var on = document.querySelector(".ed-stage").classList.toggle("phone");
    $("phone-view").setAttribute("aria-pressed", on);
    $("phone-view").textContent = on ? "Computer view" : "Phone view";
  };
  window.addEventListener("beforeunload", function (e) { if (key && dirty()) e.preventDefault(); });
  var pick = $("page-pick");
  pick.onchange = function () {
    if (key && dirty() && !confirm("You have changes that are not published. Leave them?")) { pick.value = key; return; }
    metaChanged = false; labelsDirty = false;
    load(pick.value);
  };
  (async function () {
    if (!(await requireAdminLogin())) return;
    var want = new URLSearchParams(location.search).get("page");
    try { await listPages(want); } catch (err) { return showMessage("The pages could not be loaded: " + err.message, "error"); }
    if (!pick.value) pick.value = "index";
    load(pick.value);
  })();
})();
