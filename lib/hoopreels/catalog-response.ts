import { isReelId, resolveVideoSource, type ReelVideoSource } from "./video-source.ts";

const maxRows = 10;
type Row = Record<string, unknown>;
type ReelDirectoryTag={id:string;kind:"team"|"league";women:boolean;name:string};
export type CuratedNativeReel = { id: string; authorId: string; caption: string | null; createdAt: string; creator?:{name:string;username:string|null;player:boolean}; teamIds?:string[]; tag?:ReelDirectoryTag; source: ReelVideoSource };
export type NativeReelCatalog = { configured: boolean; posts: CuratedNativeReel[] };
const object = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const invalid = () => new Error("Reels catalog unavailable.");

export function parseNativeReelCatalog(input: unknown, now = Date.now(), requested: string | null = null): NativeReelCatalog {
  if (!Number.isFinite(now) || !object(input) || typeof input.configured !== "boolean" || !Array.isArray(input.posts) || input.posts.length > maxRows || (!input.configured && input.posts.length)) throw invalid();
  const seen = new Set<string>();
  const posts: CuratedNativeReel[] = [];
  for (const row of input.posts) {
    if (!object(row) || !isReelId(row.id) || !isReelId(row.author_id) || seen.has(row.id.toLowerCase()) ||
      row.status !== "approved" || row.expires_at !== null || row.shared_post_id !== null ||
      (row.post_kind !== null && (typeof row.post_kind !== "string" || row.post_kind === "story")) ||
      row.video_url !== null || row.image_url !== null || row.image_urls !== null ||
      typeof row.created_at !== "string" || !Number.isFinite(Date.parse(row.created_at)) ||
      (row.body !== null && (typeof row.body !== "string" || row.body.length > 10000))) throw invalid();
    if (requested !== null && row.id.toLowerCase() !== requested.toLowerCase()) throw invalid();
    const source = resolveVideoSource(row.reel_source, now);
    if (!source || source.postId !== row.id || (source.provider === "storage" && source.ownerId !== row.author_id)) throw invalid();
    seen.add(row.id.toLowerCase());
    const profile=object(row.profiles)?row.profiles:null;
    const creator=profile&&typeof profile.display_name==="string"&&profile.display_name.trim()&&profile.display_name.length<=120?{name:profile.display_name,username:typeof profile.username==="string"&&/^[a-z0-9_]{3,20}$/i.test(profile.username)?profile.username:null,player:profile.account_type==="player"}:undefined;
    const teamIds=[row.club_id,row.womens_club_id].filter(isReelId);
    const team=object(row.reel_team)?row.reel_team:null;
    const teamTag:ReelDirectoryTag|undefined=team&&isReelId(team.id)&&typeof team.name==="string"&&team.name.trim()&&team.name.length<=120&&typeof team.women==="boolean"&&team.id===(team.women?row.womens_club_id:row.club_id)?
      {id:team.id,kind:"team",women:team.women,name:team.name.trim()}:undefined;
    const tag:ReelDirectoryTag|undefined=teamTag??(isReelId(row.league_id)?{id:row.league_id,kind:"league",women:false,name:"League"}:isReelId(row.womens_league_id)?{id:row.womens_league_id,kind:"league",women:true,name:"League"}:undefined);
    posts.push({ ...(creator?{creator}:{}), ...(tag?{tag}:{}), ...(teamIds.length?{teamIds}:{}), id: row.id, authorId: row.author_id, caption: row.body as string | null, createdAt: row.created_at, source });
  }
  return { configured: input.configured, posts };
}
