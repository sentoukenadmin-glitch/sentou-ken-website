/**
 * site-data.js — shared by Edit Pages, Settings and Colours & Fonts: reads
 * and saves page_content rows, and changes a detail everywhere it appears.
 */
var SiteData = (function () {
  var PAGES = ["index", "about", "classes", "achievements", "tournaments", "gallery", "members", "contact"];

  async function fromFile(k) {
    var res = await fetch("../" + (k.charAt(0) === "_" ? "index" : k) + ".html", { cache: "no-store" });
    if (!res.ok) throw new Error("the page file could not be loaded.");
    var d = new DOMParser().parseFromString(await res.text(), "text/html");
    var el = k === "_top" ? d.getElementById("site-top") : k === "_bottom" ? d.getElementById("site-bottom") : d.querySelector("main");
    var desc = d.querySelector('meta[name="description"]');
    return { html: cleanContent(el.innerHTML), title: d.title, description: desc ? desc.getAttribute("content") : "" };
  }

  // { saved: is it in the database yet, html, title, description }
  async function read(k) {
    var res = await supabaseClient.from("page_content").select("*").eq("page", k).maybeSingle();
    if (res.error) throw res.error;
    if (res.data) return Object.assign({ saved: true }, res.data);
    if (k === "_labels" || k === "_site") return { saved: false, html: "{}" };
    return Object.assign({ saved: false }, await fromFile(k));
  }

  // Publishes a page and keeps a copy in history. `before` is kept too the first time.
  async function write(k, data, before) {
    var record = { page: k, html: data.html, title: data.title || null, description: data.description || null };
    var entries = [record];
    if (before && before.title !== undefined) entries.unshift({ page: k, html: before.html, title: before.title || null, description: before.description || null });
    for (var i = 0; i < entries.length; i++) {
      var hist = await supabaseClient.from("page_history").insert(entries[i]);
      if (hist.error) throw hist.error;
    }
    var res = await supabaseClient.from("page_content").upsert(record).select("page");
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error("your login has expired. Please log in again.");
  }

  async function customPages() {
    var res = await supabaseClient.from("page_content").select("page,title").order("page");
    if (res.error) throw res.error;
    return res.data.filter(function (r) { return r.page.charAt(0) !== "_" && PAGES.indexOf(r.page) === -1; })
      .map(function (r) { return [r.page, (r.title || r.page).split(" | ")[0]]; });
  }

  async function readSite() {
    var row = await read("_site");
    return JSON.parse(row.html);
  }
  async function saveSite(part, value) {
    var all = await readSite();
    all[part] = value;
    await write("_site", { html: JSON.stringify(all) });
  }

  // ---------- Change a detail everywhere ----------
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function loose(digits) { return digits.split("").join("[\\s\\u00a0-]?"); }

  function swapper(from, to) {
    var rules = [], add = function (re, value) { rules.push([re, value]); };
    var differ = function (k) { return from[k] && to[k] && from[k] !== to[k]; };
    // WhatsApp links first: their number can equal one of the phone numbers
    if (from.whatsapp && to.whatsapp) add(new RegExp("(wa\\.me/91)" + from.whatsapp, "g"), function (m, a) { return a + to.whatsapp; });
    ["phone1", "phone2"].forEach(function (k) {
      if (!differ(k)) return;
      add(new RegExp("(\\+91[\\s-]?|wa\\.me/91)?" + loose(from[k]), "g"), function (m, prefix) {
        if (prefix && prefix.indexOf("wa.me") === 0) return m;
        return (prefix || "") + (/[\s\u00a0-]/.test(m.slice((prefix || "").length)) || !prefix ? SiteConfig.phone(to[k]) : to[k]);
      });
    });
    if (differ("email")) add(new RegExp(escapeRe(from.email), "gi"), function () { return to.email; });
    if (differ("name")) add(new RegExp(escapeRe(from.name), "g"), function () { return to.name; });
    if (differ("address")) {
      add(new RegExp(escapeRe(from.address), "g"), function () { return to.address; });
      add(new RegExp(escapeRe(from.address.replace(/ /g, "+")), "g"), function () { return encodeURIComponent(to.address).replace(/%20/g, "+"); });
    }
    if (differ("pincode")) add(new RegExp("\\b" + from.pincode + "\\b", "g"), function () { return to.pincode; });
    return function (text) {
      if (!text) return text;
      // Two passes, so swapping two numbers with each other works
      var kept = [];
      rules.forEach(function (r) {
        text = text.replace(r[0], function () { kept.push(r[1].apply(null, arguments)); return "\uE000" + (kept.length - 1) + "\uE001"; });
      });
      return text.replace(/\uE000(\d+)\uE001/g, function (m, i) { return kept[i]; });
    };
  }

  function changeHtml(html, swap, from, to) {
    var d = new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");
    var brand = d.querySelector(".brand-text"), small = brand && brand.querySelector("span");
    if (small && from.name !== to.name && brand.textContent.replace(/\s+/g, " ").trim().replace(small.textContent.trim(), " " + small.textContent.trim()).replace(/\s+/g, " ") === from.name) {
      var words = to.name.split(" ");
      brand.firstChild.nodeValue = words[0];
      small.textContent = words.slice(1).join(" ");
    }
    var walk = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      var n = walk.currentNode, v = swap(n.nodeValue);
      if (v !== n.nodeValue) n.nodeValue = v;
    }
    d.body.querySelectorAll("*").forEach(function (el) {
      ["href", "src", "alt", "title", "action", "value", "placeholder", "aria-label"].forEach(function (a) {
        if (!el.hasAttribute(a)) return;
        var old = el.getAttribute(a), now = swap(old);
        if (/^tel:/.test(now)) now = now.replace(/[\s\u00a0-]/g, "");
        if (now !== old) el.setAttribute(a, now);
      });
    });
    return cleanContent(d.body.innerHTML);
  }

  async function changeEverywhere(from, to, progress) {
    var swap = swapper(from, to), changed = [];
    var keys = PAGES.concat(["_top", "_bottom"], (await customPages()).map(function (p) { return p[0]; }));
    for (var i = 0; i < keys.length; i++) {
      if (progress) progress(i + 1, keys.length);
      var row = await read(keys[i]);
      var next = { html: changeHtml(row.html, swap, from, to), title: swap(row.title), description: swap(row.description) };
      var before = changeHtml(row.html, function (t) { return t; }, to, to);
      if (next.html === before && next.title === row.title && next.description === row.description) continue;
      await write(keys[i], next, row.saved ? null : row);
      changed.push(keys[i]);
    }
    return changed;
  }

  return { PAGES: PAGES, read: read, write: write, customPages: customPages, readSite: readSite, saveSite: saveSite, changeEverywhere: changeEverywhere, changeHtml: changeHtml, swapper: swapper };
})();
