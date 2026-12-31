// Immutable reviewed raster assets are stored by SHA-256, not live CDN URLs.
import fs from "node:fs/promises";
import { createHash } from "node:crypto";

export async function loadPinnedLogo(entry) {
  if (!/^[a-f0-9]{64}$/.test(entry.assetSha256 || "")) throw Error("Invalid reviewed asset digest");
  const url = new URL(entry.imageUrl);
  const png = /\.png$/i.test(url.pathname);
  const jpeg = /\.jpe?g$/i.test(url.pathname);
  if (!png && !jpeg) throw Error("Pinned logos must be PNG or JPEG");
  const extension = png ? "png" : "jpg";
  const buffer = await fs.readFile(new URL("./reviewed-team-logo-assets/" + entry.assetSha256 + "." + extension, import.meta.url));
  if (buffer.length !== entry.assetBytes || buffer.length < 1024 || buffer.length > 5*1024*1024 || createHash("sha256").update(buffer).digest("hex") !== entry.assetSha256) throw Error("Exact pinned asset bytes changed");
  if (png && (buffer.length < 24 || !buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || buffer.toString("ascii",12,16) !== "IHDR" || buffer.readUInt32BE(16) !== entry.assetWidth || buffer.readUInt32BE(20) !== entry.assetHeight)) throw Error("Pinned PNG type/dimensions mismatch");
  if (jpeg && !buffer.subarray(0,3).equals(Buffer.from([255,216,255]))) throw Error("Pinned JPEG type mismatch");
  return { buffer, mime: png ? "image/png" : "image/jpeg", width: entry.assetWidth, height: entry.assetHeight, finalUrl: entry.imageUrl };
}
