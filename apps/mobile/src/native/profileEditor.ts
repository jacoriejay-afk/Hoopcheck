import { guardNativeRawHttp } from "./reviewRawEffects.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { getReviewOwnProfile } from "./reviewOwnProfile.ts";
import { getOwnProfile } from "../../../../lib/auth/own-profile.ts";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles = ["player", "coach", "fan", "agent", "scout", "club_admin", "manager"];
export const profileCovers = [
  { id: "court", label: "Court", color: "#ff790b" }, { id: "rose", label: "Rose", color: "#ef77af" },
  { id: "violet", label: "Violet", color: "#9d89f5" }, { id: "ocean", label: "Ocean", color: "#59b8cf" },
  { id: "forest", label: "Forest", color: "#2fa67b" }, { id: "gold", label: "Gold", color: "#e5b84c" },
  { id: "midnight", label: "Midnight", color: "#5266b5" }, { id: "coral", label: "Coral", color: "#ef745c" },
  { id: "ice", label: "Ice", color: "#8bd8f2" }, { id: "sunset", label: "Sunset", color: "#ff9b4a" }, { id: "graphite", label: "Graphite", color: "#687080" }, { id: "neon", label: "Neon", color: "#b6e953" },
] as const;
export type ProfileCover = typeof profileCovers[number]["id"];
export const profileCover = (value: unknown): ProfileCover => profileCovers.find(item => item.id === value)?.id ?? "court";
export const privateProfileRole = (role: string) => ["fan", "agent", "scout"].includes(role);
export type EditableProfile = {
  display_name: string; bio: string; hometown: string; nationality: string; favorite_teams: string;
  favorite_leagues: string; interests: string; experience_summary: string; position: string;
  height: string; current_country: string; current_team: string; free_agent: boolean;
  current_country_public: boolean; profile_visibility: ProfileVisibility;
};
export type OwnProfile = EditableProfile & { id: string; account_type: string; first_name: string; last_name: string; years_pro: string; username: string };
export type ProfileVisibility = "public" | "players_only" | "private";
export type ProfileVisibilityIntent = Readonly<{ ownerId: string; from: ProfileVisibility; to: "public" | "players_only" }>;
// Only a deliberate selection on the current editor may write visibility. Old
// persisted text drafts had no intent field and may contain a coerced private value.
function validVisibilityIntent(intent: ProfileVisibilityIntent | null | undefined, profile: OwnProfile): intent is ProfileVisibilityIntent {
  return Boolean(intent && intent.ownerId === profile.id && intent.from === profile.profile_visibility &&
    (intent.to === "public" || intent.to === "players_only") && intent.to !== intent.from && !privateProfileRole(profile.account_type));
}
export function createProfileVisibilityIntent(profile: OwnProfile, choice: ProfileVisibility): ProfileVisibilityIntent | null {
  if (choice !== "public" && choice !== "players_only") return null;
  const intent = { ownerId: profile.id, from: profile.profile_visibility, to: choice } as const;
  return validVisibilityIntent(intent, profile) ? intent : null;
}
export function resolveProfileEditDraft(input: unknown, profile: OwnProfile, intent?: ProfileVisibilityIntent | null): EditableProfile | null {
  const draft = parseProfileDraft(input) ?? parseProfileDraft(profile);
  return draft ? { ...draft, profile_visibility: validVisibilityIntent(intent, profile) ? intent.to : profile.profile_visibility } : null;
}
// Match existing UTF-16 input limits without cutting a Unicode surrogate pair.
const text = (value: unknown, max: number) => {
  if (typeof value !== "string") return "";
  let end = Math.min(value.length, max);
  if (end > 0 && end < value.length) {
    const before = value.charCodeAt(end - 1);
    const after = value.charCodeAt(end);
    if (before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff) end--;
  }
  return value.slice(0, end);
};
const limits = { display_name: 80, bio: 500, hometown: 120, nationality: 80, favorite_teams: 500, favorite_leagues: 500, interests: 500, experience_summary: 1000, position: 30, height: 24, current_country: 120, current_team: 160 } as const;
export function parseProfileDraft(input: unknown): EditableProfile | null {
  if (!input || typeof input !== "object") return null;
  const source = input as Record<string, unknown>;
  if (Object.keys(limits).some(key => typeof source[key] !== "string") || typeof source.free_agent !== "boolean" || typeof source.current_country_public !== "boolean" || !["public", "players_only", "private"].includes(String(source.profile_visibility))) return null;
  return { ...Object.fromEntries(Object.entries(limits).map(([key, limit]) => [key, text(source[key], limit)])), free_agent: source.free_agent, current_country_public: source.current_country_public, profile_visibility: source.profile_visibility } as EditableProfile;
}
async function deadline<T>(work: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work(controller.signal), new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("Request could not be confirmed. Try again.")); }, 15000); })]); } finally { clearTimeout(timer); }
}
export async function readOwnProfile(client: SupabaseClient, userId: string): Promise<OwnProfile> {
  if (!uuid.test(userId)) throw new Error("Invalid profile owner");
  const { data, error } = nativeEnvironment().review ? await getReviewOwnProfile(client,userId) : await guardNativeRawHttp(()=>getOwnProfile(client, userId, { origin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online" }));
  if (error || !data || data.id !== userId || !roles.includes(data.account_type)) throw new Error("Your profile could not be verified. Try again.");
  const fields = Object.fromEntries(Object.entries(limits).map(([key, limit]) => [key, text(data[key as keyof typeof limits], limit)]));
  return { ...fields, id: userId, account_type: data.account_type, first_name: text(data.first_name, 100), last_name: text(data.last_name, 100), username: text(data.username, 100), years_pro: typeof data.years_pro === "number" && Number.isSafeInteger(data.years_pro) && data.years_pro >= 0 ? String(data.years_pro) : "", free_agent: data.free_agent === true, current_country_public: data.current_country_public === true, profile_visibility: data.profile_visibility === "public" || data.profile_visibility === "players_only" ? data.profile_visibility : "private" } as OwnProfile;
}
export async function saveOwnProfile(client: SupabaseClient, userId: string, draft: EditableProfile, visibilityIntent?: ProfileVisibilityIntent | null) {
  const initialSession = visibilityIntent ? await deadline(() => client.auth.getSession()) : null;
  if (initialSession && (initialSession.error || initialSession.data.session?.user.id !== userId)) throw new Error("Your account changed. Verify it before saving.");
  const profile = await readOwnProfile(client, userId); // Current server role, never editable input/metadata.
  const valid = parseProfileDraft(draft); if (!valid) throw new Error("Invalid profile values");
  const changeVisibility = validVisibilityIntent(visibilityIntent, profile);
  if (visibilityIntent && !privateProfileRole(profile.account_type) && (!changeVisibility || valid.profile_visibility !== visibilityIntent.to))
    throw new Error("Profile visibility changed. Refresh and select your visibility again.");
  const clean = (key: keyof typeof limits) => text(valid[key].trim(), limits[key]) || null;
  const values = {
    display_name: clean("display_name"), bio: clean("bio"), hometown: clean("hometown"), nationality: clean("nationality"),
    favorite_teams: clean("favorite_teams"), favorite_leagues: clean("favorite_leagues"), interests: clean("interests"),
    ...(profile.account_type === "coach" ? { experience_summary: clean("experience_summary") } : {}),
    ...(profile.account_type === "player" ? { position: clean("position"), height: clean("height"), current_country: clean("current_country"), current_team: valid.free_agent ? null : clean("current_team"), free_agent: valid.free_agent, current_country_public: valid.current_country_public } : {}),
    ...(changeVisibility ? { profile_visibility: visibilityIntent.to } : {}),
  };
  const session = await deadline(() => client.auth.getSession());
  if (session.error || session.data.session?.user.id !== userId) throw new Error("Your account changed. Verify it before saving.");
  const token = session.data.session.access_token;
  const initialToken = initialSession?.data.session?.access_token;
  if (initialSession && (!initialToken || !sameAuthSessionToken(initialToken, token))) throw new Error("Your account changed. Verify it before saving.");
  const { data, error } = await deadline(signal => {
    const ownUpdate = client.from("profiles").update(values).eq("id", userId);
    const update = changeVisibility ? ownUpdate.eq("profile_visibility", visibilityIntent.from).eq("account_type", profile.account_type) : ownUpdate;
    return update.select("id").setHeader("Authorization", `Bearer ${token}`).abortSignal(signal).maybeSingle();
  });
  if (error?.code === "P0001" && /Player position and years pro are locked/i.test(error.message))
    throw new Error("The server is still locking playing position. Your draft is retained; try again after the profile correction.");
  if (error || data?.id !== userId) throw new Error("Profile save could not be confirmed. Your draft is unchanged.");
  const verifyPlayerFields = profile.account_type === "player" &&
      (profile.free_agent !== values.free_agent || (profile.current_team || null) !== values.current_team || (profile.position || null) !== values.position);
  if (changeVisibility || verifyPlayerFields) {
    const persisted = await readOwnProfile(client, userId);
    if (changeVisibility && persisted.profile_visibility !== visibilityIntent.to) throw new Error("Profile visibility could not be confirmed. Your draft is unchanged.");
    if (verifyPlayerFields && (persisted.account_type !== "player" || persisted.free_agent !== values.free_agent ||
        (persisted.current_team || null) !== values.current_team)) {
      throw new Error("Your current team could not be confirmed. Your draft is unchanged.");
    }
    if (verifyPlayerFields && (persisted.position || null) !== values.position) throw new Error("Your playing position could not be confirmed. Your draft is unchanged.");
    return persisted;
  }
  // Use the accepted values, not raw text or hidden role fields, as the next editor baseline.
  const saved = {...profile, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? ""]))};
  return {...profile, ...parseProfileDraft(saved)};
}
export async function readOwnCover(client: SupabaseClient, userId: string) {
  const { data, error } = await deadline(() => client.auth.getUser());
  if (error || !uuid.test(userId) || data.user?.id !== userId) throw new Error("Profile appearance could not be verified");
  return profileCover(data.user.user_metadata?.hoopcheck_profile_cover);
}
export async function saveOwnCover(client: SupabaseClient, userId: string, cover: ProfileCover, projectOrigin: string, publishableKey: string, request: typeof fetch = fetch) {
  if (!profileCovers.some(item => item.id === cover)) throw new Error("Invalid profile cover");
  const url = new URL(projectOrigin);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash || !publishableKey) throw new Error("Invalid appearance configuration");
  const { data: session, error: sessionError } = await deadline(() => client.auth.getSession());
  if (sessionError || !uuid.test(userId) || session.session?.user.id !== userId) throw new Error("Your account changed. Verify it before saving.");
  const token = session.session.access_token;
  const verified = await deadline(() => client.auth.getUser(token));
  if (verified.error || verified.data.user?.id !== userId) throw new Error("Your account could not be verified");
  // A fixed token binds the Auth write to the verified owner even if another
  // account signs in while this request is in flight. updateUser() reads mutable
  // session state and cannot express an explicit target user ID.
  url.pathname = "/auth/v1/user";
  const result = await deadline(signal => request(url.toString(), { method: "PUT", headers: { Authorization: `Bearer ${token}`, apikey: publishableKey, "Content-Type": "application/json" }, body: JSON.stringify({ data: { hoopcheck_profile_cover: cover } }), cache: "no-store", redirect: "error", signal }));
  const user = await result.json().catch(() => null);
  if (!result.ok || user?.id !== userId || user.user_metadata?.hoopcheck_profile_cover !== cover) throw new Error("Cover save could not be confirmed. Refresh before trying again.");
}

export const profileLayouts = ["standard","compact","showcase"] as const;
export type ProfileLayout = typeof profileLayouts[number];
export const profileSocialFields = [{key:"instagram",label:"Instagram",host:"instagram.com"},{key:"tiktok",label:"TikTok",host:"tiktok.com"},{key:"youtube",label:"YouTube",host:"youtube.com"},{key:"website",label:"Website",host:""}] as const;
export type ProfileSocialKey = typeof profileSocialFields[number]["key"];
export type ProfileAppearance = {cover:ProfileCover;layout:ProfileLayout;links:Record<ProfileSocialKey,string>};
export function validProfileSocialUrl(value:string,key:ProfileSocialKey) {
  if(!value)return true;
  try {
    const url=new URL(value),host=profileSocialFields.find(field=>field.key===key)?.host;
    return value.length<=250&&url.protocol==="https:"&&!url.username&&!url.password&&!!url.hostname&&(!host||url.hostname===host||url.hostname==="www."+host||(key==="youtube"&&url.hostname==="youtu.be"));
  }catch{return false;}
}
export function parseProfileAppearance(metadata:unknown):ProfileAppearance {
  const source=metadata&&typeof metadata==="object"?metadata as Record<string,unknown>:{};
  const stored=source.hoopcheck_social_links;
  const links={instagram:"",tiktok:"",youtube:"",website:""};
  if(stored&&typeof stored==="object")for(const field of profileSocialFields){
    const value=(stored as Record<string,unknown>)[field.key];
    if(typeof value==="string"&&validProfileSocialUrl(value.trim(),field.key))links[field.key]=value.trim();
  }
  return {cover:profileCover(source.hoopcheck_profile_cover),layout:profileLayouts.find(value=>value===source.hoopcheck_profile_layout)??"standard",links};
}
export async function readOwnAppearance(client:SupabaseClient,userId:string):Promise<ProfileAppearance>{
  const {data,error}=await deadline(()=>client.auth.getUser());
  if(error||!uuid.test(userId)||data.user?.id!==userId)throw new Error("Profile appearance could not be verified");
  return parseProfileAppearance(data.user.user_metadata);
}
export async function saveOwnAppearance(client:SupabaseClient,userId:string,appearance:ProfileAppearance,projectOrigin:string,publishableKey:string,request:typeof fetch=fetch){
  if(!profileCovers.some(item=>item.id===appearance.cover)||!profileLayouts.includes(appearance.layout))throw new Error("Invalid profile appearance");
  const links={instagram:"",tiktok:"",youtube:"",website:""};
  for(const field of profileSocialFields){
    const value=appearance.links[field.key];
    if(typeof value!=="string"||!validProfileSocialUrl(value.trim(),field.key))throw new Error("Enter a valid HTTPS "+field.label+" URL.");
    links[field.key]=value.trim();
  }
  const url=new URL(projectOrigin);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!publishableKey)throw new Error("Invalid appearance configuration");
  const {data:session,error:sessionError}=await deadline(()=>client.auth.getSession());
  if(sessionError||!uuid.test(userId)||session.session?.user.id!==userId)throw new Error("Your account changed. Verify it before saving.");
  const token=session.session.access_token;
  const verified=await deadline(()=>client.auth.getUser(token));
  if(verified.error||verified.data.user?.id!==userId)throw new Error("Your account could not be verified");
  url.pathname="/auth/v1/user";
  const metadata={hoopcheck_profile_cover:appearance.cover,hoopcheck_profile_layout:appearance.layout,hoopcheck_social_links:links};
  const result=await deadline(signal=>request(url.toString(),{method:"PUT",headers:{Authorization:`Bearer ${token}`,apikey:publishableKey,"Content-Type":"application/json"},body:JSON.stringify({data:metadata}),cache:"no-store",redirect:"error",signal}));
  const user=await result.json().catch(()=>null),returned=user?.user_metadata;
  if(!result.ok||user?.id!==userId||returned?.hoopcheck_profile_cover!==appearance.cover||returned?.hoopcheck_profile_layout!==appearance.layout||!profileSocialFields.every(field=>returned?.hoopcheck_social_links?.[field.key]===links[field.key]))throw new Error("Appearance save could not be confirmed. Refresh before trying again.");
  return {cover:appearance.cover,layout:appearance.layout,links};
}
