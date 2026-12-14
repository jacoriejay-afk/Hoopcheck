// Only the application's existing immutable, moderated public-avatar key shape
// is eligible for persistent caching. Never persist signed or unknown sources.
const publicAvatar = /^\/storage\/v1\/object\/public\/profile-avatars\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/avatar-\d{10,17}-[a-z0-9]{1,12}\.jpg$/i;

export function avatarCachePolicy(source: string, project: string | undefined): "memory-disk" | "none" {
  try {
    if (!project) return "none";
    const image = new URL(source), service = new URL(project);
    return service.protocol === "https:" && service.pathname === "/" && !service.username && !service.password && !service.search && !service.hash &&
      image.origin === service.origin && !image.username && !image.password && !image.search && !image.hash && publicAvatar.test(image.pathname)
      ? "memory-disk" : "none";
  } catch {
    return "none";
  }
}

export function visibleAvatarPrefetchUrls(
  posts: readonly { profiles?: { avatar_url?: string | null; avatar_moderation_status?: string | null } | null }[],
  project: string | undefined
): string[] {
  const urls = new Set<string>();
  for (const { profiles } of posts.slice(0, 4)) {
    const url = profiles?.avatar_url;
    if (profiles?.avatar_moderation_status === "approved" && url && avatarCachePolicy(url, project) === "memory-disk") urls.add(url);
  }
  return [...urls];
}
