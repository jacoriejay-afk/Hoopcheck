#!/usr/bin/env node
/**
 * Conservative team-crest backfill.
 *
 * Dry-run is the default. It downloads candidates only to validate source/type/dimensions
 * and prints a report; it never writes to Storage or Postgres. Production writes require
 * --apply --approved-sample, an exact reviewed manifest with usage-rights evidence,
 * AND HOOPCHECK_LOGO_BACKFILL_APPROVED=YES. Scraped matches are review candidates only.
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { reviewedEntryFor } from "./team-logo-review-policy.mjs";
import { loadPinnedLogo } from "./load-pinned-logo.mjs";

const APPLY = process.argv.includes("--apply");
const REVIEWED_ONLY = APPLY || process.argv.includes("--reviewed-only");
const APPROVED_SAMPLE = process.argv.includes("--approved-sample");
const LIMIT = Math.max(1, Number(process.argv.find((arg) => arg.startsWith("--limit="))?.split("=")[1] || 10));
const OFFSET = Math.max(0, Number(process.argv.find((arg) => arg.startsWith("--offset="))?.split("=")[1] || 0));
const SAMPLE = process.argv.includes("--sample");
const TABLE_ARG = process.argv.find(arg => arg.startsWith("--table="))?.split("=")[1] || "all";
const COUNTRY = process.argv.find(arg => arg.startsWith("--country="))?.slice("--country=".length) || "";
const MANIFEST_PATH = process.argv.find(arg => arg.startsWith("--manifest="))?.slice("--manifest=".length);
if (!["all", "teams", "womens_teams", "leagues", "womens_leagues"].includes(TABLE_ARG)) throw new Error("Invalid --table. Use all, teams, womens_teams, leagues, or womens_leagues.");
if (REVIEWED_ONLY && !MANIFEST_PATH) throw new Error("Publishing requires --manifest=<reviewed JSON>. Scraped matches are never automatically published.");
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = process.env.HOOPCHECK_TEAM_LOGO_BUCKET || "team-logos";
const MAX_BYTES = 5 * 1024 * 1024;
const MIN_DIMENSION = 64;
const HINTS_PATH = new URL("./team-logo-source-hints.json", import.meta.url);

if (!SUPABASE_URL || !(SERVICE_KEY || process.env.SUPABASE_ANON_KEY)) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or a Supabase key.");
  process.exit(1);
}
if (APPLY && !SERVICE_KEY) {
  console.error("Production writes require SUPABASE_SERVICE_ROLE_KEY; an anon/publishable key is read-only.");
  process.exit(2);
}
if (APPLY && (!APPROVED_SAMPLE || process.env.HOOPCHECK_LOGO_BACKFILL_APPROVED !== "YES")) {
  console.error("Refusing production writes. Supply --apply --approved-sample and HOOPCHECK_LOGO_BACKFILL_APPROVED=YES after reviewing the dry-run report.");
  process.exit(2);
}
const supabase = createClient(SUPABASE_URL, SERVICE_KEY || process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const report = [];
const approvedManifest = MANIFEST_PATH
  ? JSON.parse(await fs.readFile(MANIFEST_PATH, "utf8"))
  : { entries: [] };
if (!Array.isArray(approvedManifest.entries)) throw new Error("Reviewed manifest requires an entries array.");

function normalize(value = "") { return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
const hints = Object.fromEntries(Object.entries(JSON.parse(await fs.readFile(HINTS_PATH, "utf8"))).map(([name, url]) => [normalize(name), url]));
function tokens(value) { return normalize(value).split(/\s+/).filter((part) => part.length > 2 && !["basket","basketball","club","team","bc","the"].includes(part)); }
function resolveUrl(value, base) { try { return new URL(value, base); } catch { return null; } }
function getAttr(tag, name) { const match = tag.match(new RegExp(name + "\\s*=\\s*['\"]([^'\"]+)['\"]", "i")); return match?.[1] || ""; }
function dimensions(buffer, mime) {
  if (mime.includes("svg") || buffer.subarray(0, 200).toString("utf8").includes("<svg")) {
    const text = buffer.subarray(0, 20000).toString("utf8");
    const tag = text.match(/<svg\b[^>]*>/i)?.[0] || "";
    const w = Number(getAttr(tag, "width").replace(/[^0-9.]/g, ""));
    const h = Number(getAttr(tag, "height").replace(/[^0-9.]/g, ""));
    const view = getAttr(tag, "viewBox").split(/[ ,]+/).map(Number);
    return { width: w || view[2] || 0, height: h || view[3] || 0 };
  }
  if (buffer[0] === 0x89 && buffer.toString("ascii", 1, 4) === "PNG") return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (buffer.toString("ascii", 0, 3) === "GIF") return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  if (buffer.length >= 30 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    const kind = buffer.toString("ascii", 12, 16);
    if (kind === "VP8X") return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    if (kind === "VP8L" && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
    }
    if (kind === "VP8 " && buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a)
      return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let i = 2;
    while (i < buffer.length - 9) {
      if (buffer[i] !== 0xff) { i++; continue; }
      const marker = buffer[i + 1]; const len = buffer.readUInt16BE(i + 2);
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 0, height: 0 };
}
async function fetchBytes(url) {
  const response = await fetch(url, { redirect: "follow", headers: { "user-agent": "HoopCheckTeamLogoBackfill/1.0 (+https://hoopcheck.online)" } });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const mime = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 1024 || buffer.length > MAX_BYTES) throw new Error("image size outside 1KB–5MB");
  if (!mime.startsWith("image/") && !mime.includes("svg")) throw new Error("source is not an image (" + mime + ")");
  const size = dimensions(buffer, mime);
  if (size.width < MIN_DIMENSION || size.height < MIN_DIMENSION) throw new Error("image too small or dimensions could not be verified");
  return { buffer, mime, ...size, finalUrl: response.url };
}
function imageCandidates(html, pageUrl, teamName) {
  const nameTokens = tokens(teamName);
  const candidates = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const src = getAttr(tag, "src") || getAttr(tag, "data-src") || getAttr(tag, "data-lazy-src");
    const alt = getAttr(tag, "alt");
    const cls = getAttr(tag, "class");
    const title = getAttr(tag, "title");
    const url = resolveUrl(src, pageUrl);
    if (!url || !/^https?:$/.test(url.protocol)) continue;
    const metadata = normalize([src, alt, cls, title].join(" "));
    const logoSignal = /logo|crest|badge|emblem|coat of arms/.test(metadata);
    const matchingTokens = nameTokens.filter((token) => metadata.includes(token)).length;
    if (!logoSignal || (nameTokens.length && matchingTokens === 0)) continue;
    candidates.push({ url: url.toString(), label: [alt, title, cls].filter(Boolean).join(" ") || url.pathname, matchingTokens, pageUrl });
  }
  return candidates.sort((a,b)=>b.matchingTokens-a.matchingTokens);
}
async function findOnSite(pageUrl, teamName, sourceType) {
  const page = await fetch(pageUrl, { redirect: "follow", headers: { "user-agent": "HoopCheckTeamLogoBackfill/1.0" } });
  if (!page.ok) return null;
  const finalPageUrl = page.url;
  const html = await page.text();
  const candidates = imageCandidates(html, finalPageUrl, teamName);
  for (const candidate of candidates.slice(0, 8)) {
    try {
      const asset = await fetchBytes(candidate.url);
      return { ...asset, source: sourceType, pageUrl: finalPageUrl, candidateLabel: candidate.label };
    } catch { /* keep searching; tiny/invalid assets are intentionally ignored */ }
  }
  return null;
}
async function findOnWikimedia(teamName) {
  const q = encodeURIComponent(teamName + " basketball logo");
  const api = "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=" + q + "&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url%7Csize%7Cmime";
  const response = await fetch(api, { headers: { "user-agent": "HoopCheckTeamLogoBackfill/1.0 (https://hoopcheck.online)" } });
  if (!response.ok) return null;
  const payload = await response.json();
  const pages = Object.values(payload?.query?.pages || {});
  const expected = normalize(teamName);
  for (const page of pages) {
    const title = normalize(page.title || "");
    const overlap = tokens(teamName).filter((token) => title.includes(token)).length;
    if (!title.includes(expected) && overlap < Math.min(2, tokens(teamName).length)) continue;
    const info = page.imageinfo?.[0];
    if (!info?.url || info.width < MIN_DIMENSION || info.height < MIN_DIMENSION) continue;
    try {
      const asset = await fetchBytes(info.url);
      return { ...asset, source: "Wikimedia Commons", pageUrl: "https://commons.wikimedia.org/wiki/" + encodeURIComponent(page.title), candidateLabel: page.title };
    } catch { /* invalid/tiny image: skip */ }
  }
  return null;
}
async function getRows(table) {
  const fields = table === "leagues" || table === "womens_leagues"
    ? "id,name,country,logo_url" + (table === "leagues" ? ",website" : "")
    : "id,name,country,city,league_id,league_name,logo_url" + (table === "teams" ? ",website,source" : "");
  let query = supabase.from(table).select(fields).eq("active", true).or("logo_url.is.null,logo_url.eq.");
  if (table === "teams") query = query.or("source.is.null,source.neq.womens_teams_mirror");
  if (REVIEWED_ONLY) {
    const ids = [...new Set(approvedManifest.entries.filter(entry => entry?.table === table && (!COUNTRY || entry.country === COUNTRY) && typeof entry.teamId === "string" && /^[0-9a-f-]{36}$/i.test(entry.teamId)).map(entry => entry.teamId))].slice(OFFSET, OFFSET + LIMIT);
    if (!ids.length) return [];
    query = query.in("id", ids);
  } else {
    query = query.range(OFFSET, OFFSET + LIMIT - 1);
  }
  query = query.order("name").order("id");
  if (COUNTRY) query = query.eq("country", COUNTRY);
  const { data, error } = await query;
  if (error) throw new Error(table + ": " + error.message);
  return (data || []).filter(row => table !== "teams" || row.source !== "womens_teams_mirror")
    .map((row) => ({ ...row, __table: table }));
}
async function main() {
  const tables = TABLE_ARG === "all"
    ? (SAMPLE ? ["teams"] : ["teams", "womens_teams", "leagues", "womens_leagues"])
    : [TABLE_ARG];
  const rows = [];
  for (const table of tables) rows.push(...await getRows(table));
  const chosen = rows;
  for (const row of chosen) {
    const key = normalize(row.name);
    let candidate = null;
    const sources = [];
    const reviewed = reviewedEntryFor(row, approvedManifest);
    if (REVIEWED_ONLY && !reviewed) {
      report.push({ table: row.__table, team: row.name, teamId: row.id, status: "SKIP", reason: "No exact human-reviewed source and usage-rights entry in the approved manifest" });
      continue;
    }
    if (reviewed) {
      try {
        const asset = reviewed.assetSha256 ? await loadPinnedLogo(reviewed) : await fetchBytes(reviewed.imageUrl);
        const decodedSize = dimensions(asset.buffer, asset.mime);
        if (decodedSize.width !== asset.width || decodedSize.height !== asset.height) throw new Error("Reviewed asset dimensions mismatch");
        if (!["image/png", "image/jpeg", "image/webp"].includes(asset.mime)) throw new Error("Reviewed bulk assets must be PNG, JPG, or WebP");
        if (asset.finalUrl !== reviewed.imageUrl) throw new Error("Reviewed URL unexpectedly redirected");
        if (reviewed.assetSha256 && (createHash("sha256").update(asset.buffer).digest("hex") !== reviewed.assetSha256 || asset.width !== reviewed.assetWidth || asset.height !== reviewed.assetHeight || asset.buffer.length !== reviewed.assetBytes)) throw new Error("Reviewed asset bytes changed; holding publication");
        candidate = { ...asset, source: "Reviewed image + usage rights", pageUrl: reviewed.sourcePage, candidateLabel: reviewed.rightsEvidenceUrl };
      } catch (error) {
        report.push({ table: row.__table, team: row.name, teamId: row.id, status: "SKIP", reason: "Reviewed image failed verification: " + String(error) });
        continue;
      }
    }
    const officialUrl = row.website || hints[key];
    if (!candidate && officialUrl) {
      sources.push({ url: officialUrl, type: "Official team site" });
      try { candidate = await findOnSite(officialUrl, row.name, "Official team site"); } catch { /* skip this source */ }
    }
    if (!candidate && row.__table !== "leagues" && row.league_id) {
      try {
        const { data: league } = await supabase.from("leagues").select("id,name,website").eq("id", row.league_id).maybeSingle();
        if (league?.website) {
          sources.push({ url: league.website, type: "Official league site" });
          candidate = await findOnSite(league.website, row.name, "Official league site");
        }
      } catch { /* website field may not exist; never treat this as a candidate */ }
    }
    if (!candidate) {
      try { candidate = await findOnWikimedia(row.name); } catch { /* fail closed */ }
    }
    if (!candidate) {
      report.push({ table: row.__table, team: row.name, teamId: row.id, source: sources.map((s)=>s.type).join(" → ") || "Wikimedia Commons", status: "SKIP", reason: "No plausible asset found; keep initials placeholder" });
      continue;
    }
    const extension = candidate.mime.includes("svg") ? "svg" : candidate.mime.includes("png") ? "png" : candidate.mime.includes("gif") ? "gif" : candidate.mime.includes("webp") ? "webp" : "jpg";
    const sourceLabel = candidate.source + " — " + candidate.pageUrl;
    if (!APPLY) {
      report.push({ table: row.__table, team: row.name, teamId: row.id, source: sourceLabel,
        country: row.country, imageUrl: candidate.finalUrl, sourcePage: candidate.pageUrl, candidateLabel: candidate.candidateLabel,
        status: reviewed ? "REVIEWED (dry-run)" : "NEEDS MANUAL RIGHTS AND IDENTITY REVIEW",
        dimensions: candidate.width + "×" + candidate.height, bytes: candidate.buffer.length,
        reason: "Image dimensions alone never authorize publishing. No upload or database write performed." });
      continue;
    }
    const objectPath = row.__table + "/" + row.id + "." + extension;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(objectPath, candidate.buffer, { contentType: candidate.mime, upsert: false, cacheControl: "31536000" });
    if (uploadError) {
      report.push({ table: row.__table, team: row.name, source: sourceLabel, status: "SKIP", reason: "Storage upload failed: " + uploadError.message });
      continue;
    }
    const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
    const { data: updated, error: updateError } = await supabase.from(row.__table).update({ logo_url: publicData.publicUrl }).eq("id", row.id).eq("active", true).or("logo_url.is.null,logo_url.eq.").select("id");
    if (updateError || updated?.length !== 1) {
      report.push({ table: row.__table, team: row.name, source: sourceLabel, status: "ERROR", reason: "Uploaded but database update failed; object path: " + objectPath + "; " + (updateError?.message || "Record changed concurrently; existing logo preserved") });
      continue;
    }
    report.push({ table: row.__table, team: row.name, teamId: row.id, source: sourceLabel, status: "SUCCESS", dimensions: candidate.width + "×" + candidate.height, storedUrl: publicData.publicUrl });
  }
  console.log(JSON.stringify({ mode: APPLY ? "APPLY" : "DRY RUN", writesEnabled: APPLY, report }, null, 2));
}
main().catch((error) => { console.error(error); process.exit(1); });
