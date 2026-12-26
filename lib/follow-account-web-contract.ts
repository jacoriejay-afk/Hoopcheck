export type Mode = "public" | "private";
export type Relationship = "none" | "requested" | "following";
export type Action = "follow" | "withdraw" | "unfollow" | "approve" | "decline" | "approve_all";
export const followAccountsEnabled = process.env.NEXT_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED === "true";
export const isPersonFollow = (type: string) => ["player","fan","account"].includes(type);
const count = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const object = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : null;
const mode = (v: unknown): Mode | null => v === "private" || v === "public" ? v : null;
const relationship = (v: unknown): Relationship | null => v === "none" || v === "requested" || v === "following" ? v : null;
function verified(v: unknown) {
  const d = object(v);
  if (!d || d.enabled !== true || d.status !== "ok") throw Error("Follow accounts unavailable");
  return d;
}
export function parseAccountMode(v: unknown) {
  const d=verified(v), m=mode(d.mode), pending=count(d.pending_count);
  if (!m || pending===null) throw Error("Invalid follow mode");
  return {mode:m,pending_count:pending};
}
export function parseRelationship(v: unknown, action?: Action) {
  const d=verified(v), target_mode=mode(d.target_mode), rel=relationship(d.relationship);
  const pending_count=count(d.pending_count);
  if(action && (typeof d.changed!=="boolean" || pending_count===null))throw Error("Invalid follow change");
  // Incoming request actions acknowledge the request operation, not an outgoing follow edge.
  if(action==="approve"||action==="decline"||action==="approve_all"){
    if(!target_mode||(rel!=="none"&&rel!=="following")||(action==="approve_all"&&(rel!=="none"||pending_count!==0)))throw Error("Invalid request action");
    return {target_mode:null,relationship:null,pending_count};
  }
  // Only a successful removal can make the previous target opaque. Do not accept
  // undefined/invalid mode strings as the explicit NULL after an actual change.
  const removing=action==="withdraw"||action==="unfollow";
  const opaque=d.target_mode===null&&d.changed===true&&rel==="none"&&removing&&d.content_allowed===false;
  if(!rel||(!target_mode&&!opaque)||(target_mode==="public"&&rel==="requested")||(action==="follow"&&rel==="none")||(removing&&rel!=="none"))throw Error("Invalid follow relationship");
  return {target_mode,relationship:rel,pending_count};
}
export function parseAccountView(v: unknown, own=false, anonymous=false) {
  const d=verified(v), target_mode=mode(d.target_mode), rel=relationship(d.relationship);
  if(!target_mode||!rel||typeof d.content_allowed!=="boolean"||(target_mode==="public"&&rel==="requested")
    ||(own&&rel!=="none")||(anonymous&&rel!=="none")
    ||(!own&&d.content_allowed&&target_mode==="private"&&rel!=="following"))throw Error("Invalid account view");
  const followers_count=count(d.followers_count),following_count=count(d.following_count),posts_count=count(d.posts_count);
  if(anonymous&&(followers_count!==null||following_count!==null||posts_count!==null))throw Error("Invalid anonymous counts");
  // An explicit negative new-gate decision stays negative; a positive decision
  // never substitutes for the existing profile visibility/membership/role gate.
  return {target_mode,relationship:rel,content_allowed:d.content_allowed,followers_count,following_count,posts_count};
}
export const lockAccountContent=(view:ReturnType<typeof parseAccountView>|null)=>!view||!view.content_allowed;
export function followAction(rel:Relationship):Action {return rel==="requested"?"withdraw":rel==="following"?"unfollow":"follow";}
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function parseRequests(v:unknown,limit=50) {
  const d=verified(v), pending=count(d.pending_count);
  if(pending===null||!Array.isArray(d.rows)||d.rows.length>limit||d.rows.length>pending||typeof d.has_more!=="boolean")throw Error("Invalid follow requests");
  const rows=d.rows.map(value=>{
    const r=object(value);
    if(!r||typeof r.requester_id!=="string"||!uuid.test(r.requester_id)||typeof r.requested_at!=="string"||!Number.isFinite(Date.parse(r.requested_at)))throw Error("Invalid request row");
    return {requester_id:r.requester_id,requested_at:r.requested_at,display_name:typeof r.display_name==="string"?r.display_name:null,avatar_url:typeof r.avatar_url==="string"?r.avatar_url:null,account_type:typeof r.account_type==="string"?r.account_type:null};
  });
  if(new Set(rows.map(r=>r.requester_id)).size!==rows.length||(d.has_more&&rows.length===0))throw Error("Invalid request page");
  return {rows,pending_count:pending,has_more:d.has_more};
}
