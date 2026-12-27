/**
 * business-form.js — "Academy Details" on the Settings screen. Saving changes
 * the old detail to the new one on every page, then stores the new details.
 */
var savedBusiness = null;
var byId = function (id) { return document.getElementById(id); };
var PHONES = ["phone1", "phone2", "whatsapp"], TEXTS = ["name", "email", "address", "pincode"];

async function loadBusiness() {
  try {
    savedBusiness = SiteConfig.business((await SiteData.readSite()).business);
  } catch (err) {
    byId("business-save").disabled = true;
    return showMessage("The academy details could not be loaded: " + err.message, "error");
  }
  TEXTS.forEach(function (k) { byId("b-" + k).value = savedBusiness[k]; });
  PHONES.forEach(function (k) { byId("b-" + k).value = SiteConfig.phone(savedBusiness[k]); });
  SiteConfig.DAYS.forEach(function (d) {
    var h = savedBusiness.hours[d], on = byId("open-" + d);
    on.checked = !!h;
    byId("from-" + d).value = h ? h[0] : "";
    byId("to-" + d).value = h ? h[1] : "";
    on.onchange = function () { byId("from-" + d).disabled = byId("to-" + d).disabled = !on.checked; };
    on.onchange();
  });
}

function readBusinessForm() {
  var b = { hours: {} };
  TEXTS.forEach(function (k) { b[k] = byId("b-" + k).value.replace(/\s+/g, " ").trim(); });
  PHONES.forEach(function (k) {
    var digits = byId("b-" + k).value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (digits.length !== 10 && !(k === "phone2" && !digits)) throw new Error("Phone numbers need 10 digits.");
    b[k] = digits;
  });
  if (!b.phone2 && savedBusiness.phone2) throw new Error("To remove the second phone, delete it in Edit Pages, on Contact. Here you can only change it.");
  SiteConfig.DAYS.forEach(function (d) {
    if (!byId("open-" + d).checked) return;
    var from = byId("from-" + d).value, to = byId("to-" + d).value;
    if (!from || !to || from >= to) throw new Error("Check the timings for " + d + ". The closing time must be after the opening time.");
    b.hours[d] = [from, to];
  });
  return b;
}

byId("business-form").addEventListener("submit", async function (e) {
  e.preventDefault();
  var btn = byId("business-save");
  btn.disabled = true;
  try {
    var next = readBusinessForm();
    var changed = await SiteData.changeEverywhere(savedBusiness, next, function (i, n) { btn.textContent = "Updating " + i + " of " + n + "…"; });
    await SiteData.saveSite("business", next);
    savedBusiness = next;
    showMessage("Saved. Your website shows it now" + (changed.length ? ", in " + changed.length + (changed.length === 1 ? " place." : " places.") : ".") + " Google picks it up on its next visit.", "success");
  } catch (err) {
    showMessage("Not saved: " + err.message, "error");
  }
  btn.disabled = false;
  btn.textContent = "Save Details";
});
