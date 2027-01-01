import {rankReels} from "../../../../lib/hoopreels/video-source.ts";
import type {CuratedNativeReel} from "./nativeReelCatalog.ts";
export type ReelDiscovery={following:string[];checks:Record<string,number>;ready:boolean;rankedAt:number};
export type ReelDiscoveryTab="for-you"|"following";
export function reelDiscoveryOrder(posts:readonly CuratedNativeReel[],discovery:ReelDiscovery,tab:ReelDiscoveryTab):CuratedNativeReel[]{
 const followed=new Set(discovery.following);
 if(tab==="following"){
  if(!discovery.ready)return [];
  return posts.filter(p=>followed.has(p.id)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
 }
 // Use post IDs as the affinity key, so a team/account UUID collision cannot
 // accidentally grant a follow boost across different relationship types.
 const rows=posts.map(post=>({id:post.id,created_at:post.createdAt,author_id:post.id,post}));
 return rankReels(rows,discovery.checks,followed,discovery.rankedAt).map(row=>row.post);
}
export function followedReelIds(posts:readonly CuratedNativeReel[],rows:unknown,allowAccounts=false):string[]{
 if(!Array.isArray(rows)||rows.length>100)throw Error("Following unavailable.");
 const accountIds=new Set(posts.map(p=>p.authorId)),teams=new Set(posts.flatMap(p=>p.teamIds??[]));
 const users=new Set<string>(),clubs=new Set<string>();
 const types=allowAccounts?["player","fan","team","account"]:["player","fan","team"];
 for(const row of rows){
  if(!row||typeof row.target_id!=="string"||!types.includes(row.target_type))throw Error("Following unavailable.");
  if(row.target_type==="team"){if(!teams.has(row.target_id)&&!accountIds.has(row.target_id))throw Error("Following unavailable.");clubs.add(row.target_id);}
  else {if(!accountIds.has(row.target_id)&&!teams.has(row.target_id))throw Error("Following unavailable.");users.add(row.target_id);}
 }
 return posts.filter(p=>users.has(p.authorId)||(p.teamIds??[]).some(id=>clubs.has(id))).map(p=>p.id);
}
