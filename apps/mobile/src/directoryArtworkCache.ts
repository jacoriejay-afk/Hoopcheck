// Disk caching is explicitly reserved for known public directory artwork.
export function directoryArtworkCachePolicy(url: string | null, publicDirectoryLogo?: boolean): "memory-disk" | "none" {
  if (!publicDirectoryLogo || !url) return "none";
  try {
    const source = new URL(url);
    if (source.protocol !== "https:" || source.username || source.password || source.search || source.hash) return "none";
    // Signed or authenticated provider paths never opt into disk caching, even
    // when a caller accidentally labels them as public and omits the query token.
    const path = decodeURIComponent(source.pathname);
    return /(?:^|\/)(?:sign|signed|auth|authenticated|private|token)(?:\/|$)/i.test(path) ? "none" : "memory-disk";
  } catch { return "none"; }
}
