import type {SupabaseClient} from "@supabase/supabase-js";
import {sameAuthSessionToken} from "../auth/mfa-core.ts";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export type CareerFollow={player_id:string;display_name:string|null;team_name:string|null;available:boolean};
type Operation={action:"list"}|{action:"follow";username:string}|{action:"unfollow";playerId:string};
export async function careerFollowing(client:SupabaseClient,owner:string,op:Operation,signal:AbortSignal):Promise<CareerFollow[]>{
 const username=op.action==="follow"?op.username.trim().replace(/^@/,"").toLowerCase():null;
 if(!uuid(owner)||signal.aborted||(op.action==="follow"&&!/^[a-z0-9_.-]{1,50}$/.test(username??""))||(op.action==="unfollow"&&!uuid(op.playerId)))throw Error("Invalid career request");
 const initial=await client.auth.getSession(),session=initial.data.session;
 if(initial.error||!session||session.user.id!==owner||!session.access_token||signal.aborted)throw Error("Verify account");
 const token=session.access_token;
 const check=async()=>{const now=await client.auth.getSession();if(signal.aborted||now.error||now.data.session?.user.id!==owner||!sameAuthSessionToken(token,now.data.session?.access_token??""))throw Error("Account changed");};
 const identity=await client.auth.getUser(token);
 if(identity.error||identity.data.user?.id!==owner)throw Error("Verify account");
 await check();
 const result=await client.rpc("fan_career_execute",{p_action:op.action,p_username:username,p_player:op.action==="unfollow"?op.playerId:null}).setHeader("Authorization","Bearer "+token).abortSignal(signal);
 await check();
 if(result.error||!Array.isArray(result.data)||result.data.length>100)throw Error("Career list unavailable");
 const ids=new Set<string>(),rows:CareerFollow[]=[];
 for(const r of result.data){
  if(!r||typeof r!=="object"||!uuid(r.player_id)||ids.has(r.player_id)||typeof r.available!=="boolean"||
   (r.display_name!==null&&(typeof r.display_name!=="string"||r.display_name.length>200))||
   (r.team_name!==null&&(typeof r.team_name!=="string"||r.team_name.length>200))||
   (!r.available&&(r.display_name!==null||r.team_name!==null)))throw Error("Invalid career list");
  ids.add(r.player_id);rows.push({player_id:r.player_id,display_name:r.display_name,team_name:r.team_name,available:r.available});
 }
 if(op.action==="unfollow"&&ids.has(op.playerId))throw Error("Unfollow not confirmed");
 return rows;
}
