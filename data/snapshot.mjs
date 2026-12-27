// Reads all public content from Supabase and saves it to data/site-snapshot.js.
// Run by .github/workflows/keep-site-awake.yml. Any failure exits non-zero
// and leaves the last good snapshot untouched.
// The members table is only pinged, never saved: git history is permanent, so
// a person removed in the admin panel would otherwise stay in it.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import "../js/site-config.js";
const cfg = readFileSync("js/supabase-config.js", "utf8");
const url = cfg.match(/SUPABASE_URL = "([^"]+)"/)[1];
const key = cfg.match(/SUPABASE_ANON_KEY = "([^"]+)"/)[1];
const queries = {
  gallery_photos: "select=photo_url,caption,category,is_portrait,sort_order&order=sort_order.asc,created_at.asc",
  tournaments: "select=*&order=created_at.desc",
  team_members: "select=*&order=sort_order.asc",
  announcements: "select=*&order=sort_order.asc,announcement_date.desc&limit=3",
  achievements: "select=*&order=sort_order.asc,created_at.desc",
  reviews: "select=*&order=review_date.desc&limit=6",
  site_settings: "select=key,value&key=in.(google_rating,google_review_count)&order=key.asc",
  members: "select=id&limit=1",
  page_content: "select=*&order=page.asc",
};
const snap = {};

// Writes page edits from /admin/pages.html into the HTML files, so Google and
// first-time visitors get them directly and they survive a database outage.
function bake(rows) {
  const PAGES = ["index", "about", "classes", "achievements", "tournaments", "gallery", "members", "contact"];
  const SHARED = [...PAGES, "404"];
  const edit = (file, change) => writeFileSync(file, change(readFileSync(file, "utf8")));
  const attr = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const social = (text, row) => text
    .replace(/(<meta property="og:title" content=")[^"]*/, (m, a) => a + attr(row.title || ""))
    .replace(/(<meta property="og:description" content=")[^"]*/, (m, a) => a + attr(row.description || ""));
  const region = (file, open, close, row) => {
    const text = readFileSync(file, "utf8");
    const start = text.search(open);
    const end = text.lastIndexOf(close);
    if (start < 0 || end < start) throw new Error(`${file}: editable area not found`);
    const tag = text.slice(start).match(/^<[^>]+>/)[0];
    const fresh = tag.replace(/ data-v="[^"]*"/, "").replace(/>$/, ` data-v="${attr(row.updated_at)}">`);
    writeFileSync(file, text.slice(0, start) + fresh + row.html + text.slice(end));
  };
  // Header, footer and settings first: pages made in admin copy them from 404.html
  const siteRow = rows.find((r) => r.page === "_site");
  const site = siteRow ? JSON.parse(siteRow.html) : {};
  if (siteRow) { snap.site = site; snap.site_version = siteRow.updated_at; }
  const business = SiteConfig.business(site.business);
  const custom = rows.filter((r) => /^[a-z0-9][a-z0-9-]*$/.test(r.page) && !SHARED.includes(r.page));
  const unsafe = (row) => /<script|<\/main|<!--|\son[a-z]+\s*=\s*["']|javascript:/i.test(row.html);
  for (const row of [...rows].sort((a, b) => (b.page[0] === "_") - (a.page[0] === "_"))) {
    if (row.page === "_site" || custom.includes(row)) continue;
    if (row.page === "_labels") { snap.labels = JSON.parse(row.html); snap.labels_version = row.updated_at; continue; }
    // The editor already cleans everything; this refuses anything that slipped past it
    if (unsafe(row)) { console.warn(`skipped ${row.page}: unsafe markup`); continue; }
    if (row.page === "_top") for (const p of SHARED) region(`${p}.html`, /<div id="site-top"/, "<!--/site-top-->", row);
    else if (row.page === "_bottom") for (const p of SHARED) region(`${p}.html`, /<div id="site-bottom"/, "<!--/site-bottom-->", row);
    else if (PAGES.includes(row.page) && existsSync(`${row.page}.html`)) {
      const file = `${row.page}.html`;
      region(file, /<main/, "</main>", row);
      let text = readFileSync(file, "utf8");
      if (row.title) text = text.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(row.title)}</title>`);
      if (row.description) text = text.replace(/(<meta name="description" content=")[^"]*"/, (m, a) => `${a}${attr(row.description)}"`);
      text = social(text, row);
      writeFileSync(file, text);
    }
  }

  // Pages made in admin get their own file, so Google can list them
  const home = readFileSync("robots.txt", "utf8").match(/Sitemap: (\S+)sitemap\.xml/)[1];
  for (const f of readdirSync(".")) {
    if (f.endsWith(".html") && readFileSync(f, "utf8").includes("data-custom") && !custom.some((r) => `${r.page}.html` === f)) unlinkSync(f);
  }
  for (const row of custom) {
    if (unsafe(row)) { console.warn(`skipped ${row.page}: unsafe markup`); continue; }
    const file = `${row.page}.html`;
    if (existsSync(file) && !readFileSync(file, "utf8").includes("data-custom")) { console.warn(`skipped ${row.page}: name in use`); continue; }
    writeFileSync(file, social(readFileSync("404.html", "utf8"), row)
      .replace(/ *<!--404-only-->[\s\S]*?<!--\/404-only-->\n/, "")
      .replace('data-page="*"', `data-page="${row.page}" data-custom`)
      .replace("<!--canonical-->", `<link rel="canonical" href="${home}${file}">`)
      .replace(/<title>[^<]*<\/title>/, () => `<title>${attr(row.title || row.page)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*"/, (m, a) => `${a}${attr(row.description || "")}"`));
    region(file, /<main/, "</main>", row);
  }
  edit("sitemap.xml", (t) => t.replace(/.*<!--custom-->\n/g, "")
    .replace("</urlset>", custom.map((r) => `  <url><loc>${home}${r.page}.html</loc><priority>0.6</priority></url><!--custom-->\n`).join("") + "</urlset>"));

  // Colours, fonts and class timings
  for (const p of [...SHARED, ...custom.map((r) => r.page)]) {
    if (!existsSync(`${p}.html`)) continue;
    edit(`${p}.html`, (t) => {
      if (site.theme) {
        t = t.replace(/ *<style id="site-theme">[^<]*<\/style>\n/, "").replace("</head>", `  <style id="site-theme">${SiteConfig.css(site.theme)}</style>\n</head>`)
          .replace(/(<link id="site-fonts" href=")[^"]*/, (m, a) => a + attr(SiteConfig.fontUrl(site.theme)));
      }
      return t.replace(/(<div[^>]* id="hours-(cards|list)"[^>]*>)<\/div>/g, (m, open, kind) => `${open}${SiteConfig.hoursHtml(business, kind === "cards")}</div>`);
    });
  }
  if (!siteRow) return;

  // What Google and AI assistants read about the academy
  edit("index.html", (t) => t.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (m, open, json, close) => {
    const d = JSON.parse(json);
    d.description = d.description.replaceAll(d.name, business.name);
    d.name = business.name;
    d.telephone = `+91 ${SiteConfig.phone(business.phone1)}`;
    d.email = business.email;
    Object.assign(d.address, { streetAddress: business.address, addressLocality: business.address.split(",").pop().trim(), postalCode: business.pincode });
    d.openingHoursSpecification = SiteConfig.DAYS.filter((x) => business.hours[x])
      .map((x) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: x, opens: business.hours[x][0], closes: business.hours[x][1] }));
    return `${open}\n${JSON.stringify(d, null, 2).replace(/</g, "\\u003c")}\n  ${close}`;
  }));
  edit("llms.txt", (t) => {
    const old = t.match(/^# (.*)$/m)[1];
    return t.replaceAll(old, business.name)
      .replace(/^- Class timings: .*$/m, () => `- Class timings: ${SiteConfig.openDays(business).map((x) => x.join(" ")).join(", ")}`)
      .replace(/^- Address: .*$/m, () => `- Address: ${business.address} – ${business.pincode}`)
      .replace(/^- Phone \/ WhatsApp: .*$/m, () => `- Phone: +91 ${SiteConfig.phone(business.phone1)}, WhatsApp: +91 ${SiteConfig.phone(business.whatsapp)}`)
      .replace(/^- Phone: .*$/m, () => `- Phone: +91 ${SiteConfig.phone(business.phone1)}, WhatsApp: +91 ${SiteConfig.phone(business.whatsapp)}`)
      .replace(/^- Email: .*$/m, () => `- Email: ${business.email}`);
  });
}
for (const [table, q] of Object.entries(queries)) {
  const res = await fetch(`${url}/rest/v1/${table}?${q}`, { headers: { apikey: key }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
  const rows = await res.json();
  if (table === "page_content") bake(rows);
  else if (table !== "members") snap[table] = rows;
}
writeFileSync("data/site-snapshot.js",
  "// Backup copy of the admin-panel content. Refreshed automatically by data/snapshot.mjs — do not edit by hand.\n" +
  "window.SITE_SNAPSHOT = " + JSON.stringify(snap, null, 1) + ";\n");
console.log(Object.entries(snap).filter(([, r]) => Array.isArray(r)).map(([t, r]) => `${t}: ${r.length}`).join(", "));

// On GitHub, publish whatever changed
if (process.env.GITHUB_ACTIONS && execSync("git status --porcelain").toString().trim()) {
  const run = (c) => execSync(c, { stdio: "inherit" });
  run('git config user.name "github-actions[bot]"');
  run('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"');
  run("git add -A");
  run('git commit -m "Refresh saved copy of site content"');
  run("git push");
  run('gh api -X POST "repos/$GITHUB_REPOSITORY/pages/builds"');
}

// Fails the run (GitHub then emails the repo owner) if any public page is down.
const site = readFileSync("robots.txt", "utf8").match(/Sitemap: (\S+)sitemap\.xml/)[1];
for (const page of ["", "about.html", "classes.html", "achievements.html", "tournaments.html", "gallery.html", "members.html", "contact.html", "admin/login.html"]) {
  const res = await fetch(site + page, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${page || "home"}: HTTP ${res.status}`);
}
console.log("all pages up");
