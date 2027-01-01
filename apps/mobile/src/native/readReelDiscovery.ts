import type {SupabaseClient} from "@supabase/supabase-js";
import type {CuratedNativeReel} from "./nativeReelCatalog";
import {awaitAbortable} from "./awaitAbortable";
import {readFeedChecks} from "./feedClient";
import {followedReelIds,type ReelDiscovery} from "./reelDiscovery";
export async function readReelDiscovery(client:SupabaseClient,owner:string,posts:CuratedNativeReel[],signal:AbortSignal,current:()=>boolean,allowAccounts=process.env.EXPO_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED==="true"):Promise<ReelDiscovery>{
 const fail=()=>Error("Reel discovery unavailable.");
 const bounded=<T,>(task:()=>PromiseLike<T>)=>awaitAbortable(task,signal,"Reel discovery unavailable.");
 const before=await bounded(()=>client.auth.getSession()),token=before.data.session?.access_token;
 if(before.error||before.data.session?.user.id!==owner||!token||!current()||signal.aborted||posts.length>10)throw fail();
 const rankedAt=Date.now();
 if(!posts.length)return {following:[],checks:{},ready:true,rankedAt};
 const ids=[...new Set(posts.flatMap(p=>[p.authorId,...(p.teamIds??[])]))];
 const [follows,checks]=await Promise.all([
  bounded(()=>client.from("follow_relationships").select("target_id,target_type").eq("follower_id",owner).in("target_id",ids).in("target_type",allowAccounts?["player","fan","team","account"]:["player","fan","team"]).limit(101).setHeader("Authorization","Bearer "+token).abortSignal(signal)),
  bounded(()=>readFeedChecks(client,posts.map(p=>p.id),owner)),
 ]);
 if(follows.error)throw fail();
 const following=followedReelIds(posts,follows.data,allowAccounts);
 const after=await bounded(()=>client.auth.getSession());
 if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token||!current()||signal.aborted)throw fail();
 return {following,checks:Object.fromEntries(checks.map(row=>[row.post_id,row.checks_count])),ready:true,rankedAt};
}
