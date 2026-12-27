/**
 * content-safe.js — cleans page HTML saved by the admin editor. Used when
 * saving and again before showing, so saved content can never run code.
 */
(function () {
  var BLOCKED = "script,style,object,embed,link,meta,base,template,foreignObject,animate,animateTransform,animateMotion,set,use";
  var FRAMES = /^https:\/\/(www\.youtube-nocookie\.com\/embed\/|www\.google\.com\/maps[?\/])/;

  function badUrl(value) {
    var v = String(value).replace(/[\u0000-\u0020]/g, "").toLowerCase();
    return /^(javascript|vbscript|data|blob|file):/.test(v);
  }

  window.cleanContent = function (html) {
    var doc = new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");
    doc.querySelectorAll(BLOCKED).forEach(function (el) { el.remove(); });
    doc.querySelectorAll("iframe").forEach(function (f) { if (!FRAMES.test(f.getAttribute("src") || "")) f.remove(); });
    doc.querySelectorAll("form").forEach(function (f) {
      if (!/^https:\/\/formsubmit\.co\//.test(f.getAttribute("action") || "")) f.removeAttribute("action");
    });
    doc.body.querySelectorAll("*").forEach(function (el) {
      Array.from(el.attributes).forEach(function (a) {
        var n = a.name.toLowerCase();
        if (n.indexOf("on") === 0 || n === "srcdoc" || n === "contenteditable" || n === "formaction" || n === "spellcheck" || n.indexOf("data-ed") === 0) el.removeAttribute(a.name);
        else if (/^(href|src|action|xlink:href|poster|srcset)$/.test(n) && badUrl(a.value)) el.removeAttribute(a.name);
      });
    });
    var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT), dead = [];
    while (walker.nextNode()) dead.push(walker.currentNode);
    dead.forEach(function (c) { c.remove(); });
    return doc.body.innerHTML;
  };
})();
