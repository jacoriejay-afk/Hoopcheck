// Explicit review policy for automated club-logo publishing.
// Directory data and a matching image are not sufficient proof of usage rights.
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validExternalHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      !url.hostname.endsWith(".local") && url.hostname !== "localhost" &&
      !/^\d+(?:\.\d+){3}$/.test(url.hostname) && !url.hostname.includes(":");
  } catch { return false; }
}

// Only a byte-pinned PNG derivative of its exact file-specific Commons SVG.
export function validReviewedWikimediaThumbnail(entry) {
  try {
    const thumb = new URL(entry.imageUrl), original = new URL(entry.originalSvgUrl);
    const clean = url => url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.search && !url.hash;
    if (!clean(thumb) || !clean(original) || thumb.hostname !== 'thumb.wikimedia.org' || original.hostname !== 'upload.wikimedia.org') return false;
    const match = original.pathname.match(/^\/wikipedia\/commons\/([a-f0-9])\/([a-f0-9]{2})\/([^/]+\.svg)$/i);
    if (!match || match[1] !== match[2][0]) return false;
    const [, a, ab, filename] = match;
    if (thumb.pathname !== '/wikipedia/commons/thumb/' + a + '/' + ab + '/' + filename + '/330px-' + filename + '.png') return false;
    const decoded = decodeURIComponent(filename);
    if (decoded.includes('/') || decoded.includes('\\')) return false;
    const source = new URL(entry.sourcePage), rights = new URL(entry.rightsEvidenceUrl);
    const expected = '/wiki/File:' + decoded;
    if (![source, rights].every(url => clean(url) && url.hostname === 'commons.wikimedia.org' && decodeURIComponent(url.pathname) === expected)) return false;
    return /^[a-f0-9]{40}$/.test(entry.originalSvgSha1 || '') && /^[a-f0-9]{64}$/.test(entry.assetSha256 || '');
  } catch { return false; }
}

export function reviewedEntryFor(row, manifest) {
  if (!manifest || !Array.isArray(manifest.entries)) return null;
  const matching = manifest.entries.filter(entry => entry?.table === row.__table && entry?.teamId === row.id);
  // Conflicting reviews must be resolved before publication.
  if (matching.length !== 1) return null;
  const entry = matching[0];
  if (!uuidPattern.test(entry.teamId)) return null;
  if (!["teams", "womens_teams", "leagues", "womens_leagues"].includes(entry.table)) return null;
  if (entry.teamName !== row.name || entry.country !== (row.country ?? null)) return null;
  if (!["public-domain", "written-permission"].includes(entry.rights)) return null;
  if (entry.approved !== true || typeof entry.reviewedBy !== "string" || entry.reviewedBy.trim().length < 2) return null;
  if (typeof entry.reviewedAt !== "string" || !/^\d{4}-\d\d-\d\d$/.test(entry.reviewedAt) || Number.isNaN(Date.parse(entry.reviewedAt))) return null;
  if (![entry.imageUrl, entry.sourcePage, entry.rightsEvidenceUrl].every(validExternalHttps)) return null;
  // Never copy an unchecked SVG, third-party script, or unrelated image format
  // into a public club-logo bucket; use a reviewed PNG/JPG/WebP asset.
  if (!/\.(png|jpe?g|webp)(?:\?|$)/i.test(new URL(entry.imageUrl).pathname)) return null;
  if (entry.rights === "public-domain" && new URL(entry.rightsEvidenceUrl).hostname !== "commons.wikimedia.org") return null;
  const pins = [entry.assetSha256, entry.assetWidth, entry.assetHeight, entry.assetBytes];
  if (pins.some(value => value !== undefined) && (!/^[a-f0-9]{64}$/.test(entry.assetSha256 || '') || !Number.isSafeInteger(entry.assetWidth) || entry.assetWidth < 64 || !Number.isSafeInteger(entry.assetHeight) || entry.assetHeight < 64 || !Number.isSafeInteger(entry.assetBytes) || entry.assetBytes < 1024 || entry.assetBytes > 5 * 1024 * 1024)) return null;
  if (new URL(entry.imageUrl).hostname === "thumb.wikimedia.org" && !validReviewedWikimediaThumbnail(entry)) return null;
  return entry;
}
