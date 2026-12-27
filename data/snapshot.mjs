// Reads all public content from Supabase and saves it to data/site-snapshot.js.
// Run by .github/workflows/keep-site-awake.yml. Any failure exits non-zero
// and leaves the last good snapshot untouched.
// The members table is only pinged, never saved: git history is permanent, so
// a person removed in the admin panel would otherwise stay in it.
import { readFileSync, writeFileSync } from "node:fs";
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
};
const snap = {};
for (const [table, q] of Object.entries(queries)) {
  const res = await fetch(`${url}/rest/v1/${table}?${q}`, { headers: { apikey: key }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
  const rows = await res.json();
  if (table !== "members") snap[table] = rows;
}
writeFileSync("data/site-snapshot.js",
  "// Backup copy of the admin-panel content. Refreshed automatically by data/snapshot.mjs — do not edit by hand.\n" +
  "window.SITE_SNAPSHOT = " + JSON.stringify(snap, null, 1) + ";\n");
console.log(Object.entries(snap).map(([t, r]) => `${t}: ${r.length}`).join(", "));

// Fails the run (GitHub then emails the repo owner) if any public page is down.
const site = readFileSync("robots.txt", "utf8").match(/Sitemap: (\S+)sitemap\.xml/)[1];
for (const page of ["", "about.html", "classes.html", "achievements.html", "tournaments.html", "gallery.html", "members.html", "contact.html", "admin/login.html"]) {
  const res = await fetch(site + page, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${page || "home"}: HTTP ${res.status}`);
}
console.log("all pages up");
