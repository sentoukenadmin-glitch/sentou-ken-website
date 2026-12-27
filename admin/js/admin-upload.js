/**
 * admin-upload.js — shared helper for uploading images to Supabase Storage.
 * Used by the gallery, announcements, and achievements admin pages.
 */

/**
 * Uploads a single file to the "academy-photos" bucket.
 * Returns the public URL on success, or throws on failure.
 */
async function uploadPhotoToStorage(file, folder) {
  var validTypes = ["image/jpeg", "image/png", "image/webp"];
  if (validTypes.indexOf(file.type) === -1) {
    throw new Error(file.name + " isn't a supported image type (use JPG, PNG, or WEBP).");
  }
  file = await shrinkPhoto(file);
  var maxSizeMB = 8;
  if (file.size > maxSizeMB * 1024 * 1024) {
    throw new Error(file.name + " is larger than " + maxSizeMB + "MB — please use a smaller image.");
  }

  var safeName = Date.now() + "-" + file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  var path = (folder ? folder + "/" : "") + safeName;

  var { error } = await supabaseClient.storage.from("academy-photos").upload(path, file, {
    cacheControl: "3600",
    upsert: false
  });
  if (error) throw error;

  var { data } = supabaseClient.storage.from("academy-photos").getPublicUrl(path);
  return { url: data.publicUrl, path: path };
}

async function deletePhotoFromStorage(path) {
  if (!path) return;
  await supabaseClient.storage.from("academy-photos").remove([path]);
}

// Removes the uploaded files behind these photo links, so a deleted photo is
// really gone. Links to photos stored elsewhere (images/...) are left alone.
async function deletePhotosByUrl(urls) {
  var marker = "/object/public/academy-photos/";
  var paths = (urls || []).filter(function (u) { return u && u.indexOf(marker) !== -1; })
    .map(function (u) { return decodeURIComponent(u.split(marker)[1].split("?")[0]); });
  if (!paths.length) return;
  var { error } = await supabaseClient.storage.from("academy-photos").remove(paths);
  if (error) showMessage("The entry was deleted, but its photo file was not: " + error.message, "error");
}

// Phone photos are often 5MB or more. Makes them web-sized so pages stay fast.
async function shrinkPhoto(file) {
  if (file.size < 400 * 1024) return file;
  try {
    var bmp = await createImageBitmap(file);
    var scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    var c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    var blob = await new Promise(function (r) { c.toBlob(r, "image/webp", 0.85); });
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch (e) {
    return file; // unusual file: upload it as it is
  }
}
