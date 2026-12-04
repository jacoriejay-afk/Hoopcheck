import type { SupabaseClient } from "@supabase/supabase-js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const pageSize=100,maxRows=5000,maxPages=100;
type Page={data:unknown;error:unknown};
async function completeIds(read:(after:string|null)=>PromiseLike<Page>,allowed?:Set<string>):Promise<string[]>{
 const ids:string[]=[];let after:string|null=null;
 for(let page=0;page<maxPages;page++){
  const result=await read(after);
  if(result.error||!Array.isArray(result.data)||result.data.length>pageSize)throw Error("Trust alert recipients unavailable.");
  if(!result.data.length)return ids;
  for(const row of result.data){
   const id=row?.user_id;
   if(typeof id!=="string"||!uuid.test(id)||after!==null&&id<=after||allowed&&!allowed.has(id)||ids.length>=maxRows)throw Error("Invalid trust alert recipient page.");
   ids.push(id);after=id;
  }
 }
 throw Error("Trust alert recipient collection incomplete.");
}
// Both held producers use the same explicit follow, mute, alert and global
// notification preference checks. Keyset reads continue to an empty page,
// including when PostgREST returns fewer than the requested number.
export async function readTrustAlertRecipients(db:SupabaseClient,targetType:unknown,targetId:string):Promise<string[]>{
 if((targetType!=="team"&&targetType!=="coach")||!uuid.test(targetId))throw Error("Invalid trust alert target.");
 const watchers=await completeIds(after=>{
  let q=db.from("user_watchlists").select("user_id").eq("target_type",targetType).eq("target_id",targetId).eq("follow",true).eq("alert_trust_score",true).eq("muted",false).order("user_id",{ascending:true}).limit(pageSize);
  if(after!==null)q=q.gt("user_id",after);return q;
 });
 const recipients:string[]=[];
 for(let i=0;i<watchers.length;i+=pageSize){
  const batch=watchers.slice(i,i+pageSize),allowed=new Set(batch);
  const enabled=await completeIds(after=>{
   let q=db.from("user_preferences").select("user_id").in("user_id",batch).eq("notifications_enabled",true).order("user_id",{ascending:true}).limit(pageSize);
   if(after!==null)q=q.gt("user_id",after);return q;
  },allowed);
  recipients.push(...enabled);
 }
 return recipients;
}
