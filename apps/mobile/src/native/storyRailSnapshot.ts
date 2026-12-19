import { avatarCachePolicy } from "./avatarCachePolicy.ts";

type RailStory={id:string;author_id:string;expires_at:string};

/** Return the first visible story per author and the next real expiry boundary. */
export function storyRailSnapshot<T extends RailStory>(rows:readonly T[],now:number,blockedIds:readonly string[],viewed?:ReadonlyMap<string,number>){
 const blocked=new Set(blockedIds),seen=new Set<string>();
 const authors:T[]=[];
 const storyCounts=new Map<string,number>();
 const firstUnseen=new Map<string,T>();
 let nextExpiry:number|null=null;
 for(const row of rows){
  if(blocked.has(row.author_id))continue;
  const expiry=Date.parse(row.expires_at);
  if(!Number.isFinite(expiry)||expiry<=now)continue;
  if(nextExpiry===null||expiry<nextExpiry)nextExpiry=expiry;
  storyCounts.set(row.author_id,(storyCounts.get(row.author_id)??0)+1);
  if(viewed?.get(row.id)!==expiry&&!firstUnseen.has(row.author_id))firstUnseen.set(row.author_id,row);
  if(seen.has(row.author_id))continue;
  seen.add(row.author_id);authors.push(row);
 }
 return {authors,nextExpiry,storyCounts,firstUnseen};
}

/** Keep the owner first and preserve the server order within both network groups. */
export function orderStoryRail<T extends RailStory>(authors:readonly T[],owner:string,firstUnseen:ReadonlyMap<string,T>){
 const own=authors.find(row=>row.author_id===owner);
 const unseen:T[]=[],viewed:T[]=[];
 for(const row of authors){
  if(row.author_id!==owner)(firstUnseen.has(row.author_id)?unseen:viewed).push(row);
 }
 return {own,network:[...unseen,...viewed]};
}

/** Match the existing moderated public avatar policy, and require the Story author to own the object. */
export function storyRailAvatarUrl(owner:string,profile:{avatar_url?:unknown;avatar_moderation_status?:unknown},project:string|undefined):string|null{
 const url=profile.avatar_url;
 if(profile.avatar_moderation_status!=="approved"||typeof url!=="string"||avatarCachePolicy(url,project)!=="memory-disk")return null;
 const expected="/storage/v1/object/public/profile-avatars/"+owner.toLowerCase()+"/";
 return new URL(url).pathname.toLowerCase().startsWith(expected)?url:null;
}
