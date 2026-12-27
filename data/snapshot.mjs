// Reads all public content from Supabase and saves it to data/site-snapshot.js.
// Run by .github/workflows/keep-site-awake.yml. Any failure exits non-zero
// and leaves the last good snapshot untouched.
// The members table is only pinged, never saved: git history is permanent, so
// a person removed in the admin panel would otherwise stay in it.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
  const attr = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const region = (file, open, close, row) => {
    const text = readFileSync(file, "utf8");
    const start = text.search(open);
    const end = text.lastIndexOf(close);
    if (start < 0 || end < start) throw new Error(`${file}: editable area not found`);
    const tag = text.slice(start).match(/^<[^>]+>/)[0];
    const fresh = tag.replace(/ data-v="[^"]*"/, "").replace(/>$/, ` data-v="${attr(row.updated_at)}">`);
    writeFileSync(file, text.slice(0, start) + fresh + row.html + text.slice(end));
  };
  for (const row of rows) {
    if (row.page === "_labels") { snap.labels = JSON.parse(row.html); snap.labels_version = row.updated_at; continue; }
    // The editor already cleans everything; this refuses anything that slipped past it
    if (/<script|<\/main|<!--|\son[a-z]+\s*=\s*["']|javascript:/i.test(row.html)) { console.warn(`skipped ${row.page}: unsafe markup`); continue; }
    if (row.page === "_top") for (const p of PAGES) region(`${p}.html`, /<div id="site-top"/, "<!--/site-top-->", row);
    else if (row.page === "_bottom") for (const p of PAGES) region(`${p}.html`, /<div id="site-bottom"/, "<!--/site-bottom-->", row);
    else if (PAGES.includes(row.page) && existsSync(`${row.page}.html`)) {
      const file = `${row.page}.html`;
      region(file, /<main/, "</main>", row);
      let text = readFileSync(file, "utf8");
      if (row.title) text = text.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(row.title)}</title>`);
      if (row.description) text = text.replace(/(<meta name="description" content=")[^"]*"/, (m, a) => `${a}${attr(row.description)}"`);
      writeFileSync(file, text);
    }
  }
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
  run('git commit -am "Refresh saved copy of site content"');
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
