export const COMMENT_DRAFT_TTL_MS=30*24*60*60*1000;
export const COMMENT_DRAFT_LIMIT=12;
export const COMMENT_DRAFT_WARNING_MS=3*24*60*60*1000;
type Entry={text:string;expiresAt:number};
export type CommentDrafts={owner:string;entries:ReadonlyMap<string,Entry>};
// Native timers use signed 32-bit millisecond delays; a 30-day TTL exceeds that range.
export function commentDraftExpiryDelay(expiry:number, now:number):number {
  return Math.max(1,Math.min(24*60*60*1000,expiry-now));
}
export function isExpiredCommentDraft(entry: Entry, now = Date.now()): boolean {
  return entry.expiresAt <= now;
}
export function emptyCommentDrafts(owner=""):CommentDrafts {
  return {owner,entries:new Map()};
}
export function pruneCommentDrafts(current:CommentDrafts,owner:string,now:number):CommentDrafts {
  if(current.owner!==owner)return emptyCommentDrafts(owner);
  const entries=new Map([...current.entries].filter(([,entry])=>entry.expiresAt>now));
  return entries.size===current.entries.size?current:{owner,entries};
}
export function changeCommentDraft(current:CommentDrafts,owner:string,post:string,now:number,change:(text:string)=>string):CommentDrafts {
  if(!owner||!post||current.owner!==owner)return current;
  const clean=pruneCommentDrafts(current,owner,now);
  const prior=clean.entries.get(post)?.text??"";
  const text=change(prior);
  if(text===prior||text.length>1000||(!prior&&text&&clean.entries.size>=COMMENT_DRAFT_LIMIT))return clean;
  const entries=new Map(clean.entries);
  entries.delete(post);
  if(text)entries.set(post,{text,expiresAt:now+COMMENT_DRAFT_TTL_MS});
  return {owner,entries};
}
export function clearConfirmedCommentDraft(current:CommentDrafts,owner:string,post:string,submitted:Entry):CommentDrafts {
  if(current.owner!==owner||current.entries.get(post)!==submitted)return current;
  const entries=new Map(current.entries);
  entries.delete(post);
  return {owner,entries};
}
