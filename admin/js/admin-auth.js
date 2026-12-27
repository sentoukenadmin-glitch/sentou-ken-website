/**
 * admin-auth.js — shared login/logout/route-protection logic for every admin
 * page. Include this AFTER supabase-config.js and the Supabase CDN script.
 */

// Redirects to the login page if not logged in. Call this at the top of
// every protected admin page (dashboard, galleries, tournaments, etc).
async function requireAdminLogin() {
  if (!supabaseClient) {
    showConfigWarning();
    return null;
  }
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return null;
  }
  return session;
}

// Call this on login.html itself — if already logged in, skip straight to
// the dashboard instead of showing the login form again.
async function redirectIfAlreadyLoggedIn() {
  if (!supabaseClient) {
    showConfigWarning();
    return;
  }
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) window.location.href = "dashboard.html";
}

async function adminLogin(email, password) {
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  return { data, error };
}

// Emails the admin login's own address after each sign-in. Waits 2.5 seconds at
// most, and a failure is ignored, so it can never stop anyone signing in.
// FormSubmit sends an "Activate" email the first time; click it once.
async function sendLoginAlert(email) {
  var ua = navigator.userAgent;
  var device = (/Android/.test(ua) ? "Android phone or tablet" : /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Windows/.test(ua) ? "Windows computer" : /Mac/.test(ua) ? "Mac" : "Other device") +
    ", " + (/Edg\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "other browser");
  var send = fetch("https://formsubmit.co/ajax/" + encodeURIComponent(email), {
    method: "POST", keepalive: true,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      _subject: "Someone signed in to the Sentou-Ken admin panel",
      _template: "table",
      Time: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" }) + " (India time)",
      Device: device,
      "Was this you?": "If yes, do nothing. If not, open the admin login page, click Forgot password and choose a new password now."
    })
  }).catch(function () {});
  await Promise.race([send, new Promise(function (done) { setTimeout(done, 2500); })]);
}

async function adminLogout() {
  await supabaseClient.auth.signOut();
  window.location.href = "login.html";
}

function showConfigWarning() {
  document.body.innerHTML =
    '<div style="max-width:560px;margin:80px auto;padding:32px;font-family:sans-serif;' +
    'background:#fff3cd;border:1px solid #d4a017;border-radius:8px;color:#3a2e00;">' +
    "<h2 style=\"margin-top:0;\">Supabase not configured yet</h2>" +
    "<p>The admin panel needs your Supabase project URL and public key before it can work. " +
    "Open <code>js/supabase-config.js</code> and fill in the two placeholder values — " +
    "instructions are in the comments at the top of that file, and in HOW-TO-EDIT.md.</p>" +
    "</div>";
}

// Wire up logout buttons automatically on any page that has one
document.addEventListener("DOMContentLoaded", function () {
  var logoutBtn = document.querySelector("#admin-logout");
  if (logoutBtn) logoutBtn.addEventListener("click", adminLogout);
});

// Says plainly when the problem is the database, not the password.
function friendlyAuthError(error) {
  var msg = (error && error.message) || "";
  if (/fetch|network|timed? ?out|50\d|540/i.test(msg) || error.name === "AuthRetryableFetchError") {
    return "The website database is not responding, so nobody can sign in right now. Your password is not the problem. " +
      "Open supabase.com/dashboard, choose the sentou-ken-academy project and check whether it says Paused.";
  }
  if (/invalid login/i.test(msg)) return "That email or password is not correct.";
  return msg || "Sign in failed. Please try again.";
}

// Makes any text safe to place inside HTML. Use it on every value that comes
// from the database before adding it to a page.
function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
