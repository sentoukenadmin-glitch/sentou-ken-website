/**
 * site-config.js — the academy's details, and the colours and fonts of the
 * site. The values here are only the starting point: admin > Settings and
 * admin > Colours & Fonts save newer ones, which win.
 * Used by the public pages, the admin screens and data/snapshot.mjs.
 */
(function (g) {
  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var DEFAULTS = {
    business: {
      name: "Sentou-Ken International Martial Arts Academy",
      phone1: "9840540985", phone2: "9677246635", whatsapp: "9677246635",
      email: "sentouken.admin@gmail.com",
      address: "10 Gandhi Street, Sudharsan Nagar, Madambakkam Main Rd, Madambakkam, Chennai",
      pincode: "600073",
      hours: { Saturday: ["17:00", "20:00"], Sunday: ["10:30", "13:00"] }
    },
    theme: { main: "#A61B2B", accent: "#B08B3F", dark: "#14110F", light: "#F6F2EA", heading: "Cinzel", body: "Inter" }
  };
  // name: [Google Fonts weights, fallback]
  var FONTS = {
    "Cinzel": ["400;500;600;700", "serif"], "Playfair Display": ["400;500;600;700", "serif"], "Merriweather": ["400;700", "serif"],
    "Oswald": ["400;500;600;700", "sans-serif"], "Bebas Neue": ["400", "sans-serif"], "Montserrat": ["400;500;600;700", "sans-serif"],
    "Poppins": ["400;500;600;700", "sans-serif"], "Inter": ["400;500;600;700", "sans-serif"], "Roboto": ["400;500;600;700", "sans-serif"],
    "Open Sans": ["400;500;600;700", "sans-serif"], "Lato": ["400;700", "sans-serif"], "Nunito": ["400;500;600;700", "sans-serif"]
  };

  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }); }
  function blend(a, b, part) {
    var x = rgb(a), y = rgb(b);
    return "#" + x.map(function (v, i) { return Math.round(v + (y[i] - v) * part).toString(16).padStart(2, "0"); }).join("");
  }
  function light(hex) {
    var c = rgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // Only real colours and listed fonts get through, so saved settings can't inject code
  function theme(t) {
    var out = {};
    Object.keys(DEFAULTS.theme).forEach(function (k) {
      var v = t && t[k];
      out[k] = (k === "heading" || k === "body" ? FONTS[v] : /^#[0-9a-f]{6}$/i.test(v || "")) ? v : DEFAULTS.theme[k];
    });
    return out;
  }

  g.SiteConfig = {
    DAYS: DAYS, FONTS: FONTS, DEFAULTS: DEFAULTS, theme: theme,
    business: function (b) { return Object.assign({}, DEFAULTS.business, b || {}); },
    contrast: function (a, b) { var x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); },
    css: function (saved) {
      var t = theme(saved), l = rgb(t.light).join(",");
      return ":root{--crimson:" + t.main + ";--crimson-dim:" + blend(t.main, "#000000", 0.26) + ";--bronze:" + t.accent + ";--ink:" + t.dark +
        ";--ink-raised:" + blend(t.dark, t.light, 0.05) + ";--charcoal:" + blend(t.dark, t.light, 0.12) + ";--bone:" + t.light +
        ";--bone-dim:" + blend(t.light, "#8A7650", 0.17) + ";--line:rgba(" + l + ",0.14);--font-display:'" + t.heading + "'," + FONTS[t.heading][1] +
        ";--font-body:'" + t.body + "'," + FONTS[t.body][1] + ";--font-ui:'" + t.body + "'," + FONTS[t.body][1] + "}";
    },
    fontUrl: function (saved) {
      var t = theme(saved);
      return "https://fonts.googleapis.com/css2?" + [t.heading, t.body].filter(function (f, i, a) { return a.indexOf(f) === i; })
        .map(function (f) { return "family=" + f.replace(/ /g, "+") + ":wght@" + FONTS[f][0]; }).join("&") + "&display=swap";
    },
    clock: function (t) {
      var p = String(t).split(":"), hour = +p[0];
      return (hour % 12 || 12) + ":" + ("0" + (+p[1] || 0)).slice(-2) + (hour < 12 ? " AM" : " PM");
    },
    // [["Saturday", "5:00 PM – 8:00 PM"], ...]
    openDays: function (b) {
      return DAYS.filter(function (d) { return b.hours && b.hours[d]; })
        .map(function (d) { return [d, g.SiteConfig.clock(b.hours[d][0]) + " – " + g.SiteConfig.clock(b.hours[d][1])]; });
    },
    hoursHtml: function (b, cards) {
      var days = g.SiteConfig.openDays(b);
      if (!days.length) return "<p>Please call us for class timings.</p>";
      return days.map(function (d) {
        return cards ? '<div class="card"><h3>' + d[0] + "</h3><p>" + d[1] + "</p></div>" : "<p>" + d[0] + ": " + d[1] + "</p>";
      }).join("");
    },
    phone: function (d) { return /^\d{10}$/.test(d) ? d.slice(0, 5) + " " + d.slice(5) : d; }
  };
})(globalThis);
