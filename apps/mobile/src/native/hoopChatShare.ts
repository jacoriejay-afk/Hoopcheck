/**
 * A directory card is presentation for one exact, canonical HoopCheck URL.
 * It is not an access token, preview API or a grant. No names, photos or
 * restricted metadata leave the destination; its normal checks still run.
 */
const ORIGIN = "https://hoopcheck.online";
const canonical = /^https:\/\/hoopcheck\.online\/(teams|womens(?:\/leagues)?|leagues|players)\/([A-Za-z0-9][A-Za-z0-9_-]{0,99})$/;
const profileId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export type HoopChatShare = {
  kind: "mens-team" | "womens-team" | "mens-league" | "womens-league" | "player";
  path: `/teams/${string}` | `/womens/${string}` | `/leagues/${string}` | `/players/${string}`;
  url: string;
};

export function parseHoopChatShare(value: unknown): HoopChatShare | null {
  if (typeof value !== "string" || value.length > 180) return null;
  const url = value.trim();
  const match = canonical.exec(url);
  if (!match) return null;
  const [, section, id] = match;
  switch (section) {
    case "teams": return { kind: "mens-team", path: `/teams/${id}`, url };
    case "womens": {
      // /womens/leagues is a directory index rather than a team entity.
      if (id === "leagues") return null;
      return { kind: "womens-team", path: `/womens/${id}`, url };
    }
    case "leagues": return { kind: "mens-league", path: `/leagues/${id}`, url };
    case "womens/leagues": return { kind: "womens-league", path: `/womens/leagues/${id}`, url };
    case "players": return profileId.test(id) ? { kind: "player", path: `/players/${id}`, url } : null;
    default: return null;
  }
}

/** Produces plain text understood by older clients and the web app. */
export function hoopChatShareUrl(path: string): string | null {
  return parseHoopChatShare(ORIGIN + path)?.url ?? null;
}
