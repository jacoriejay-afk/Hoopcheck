import {parseState,parseDisplay,rewardsProfileId,type Display,type RewardAction,type RewardsState} from "./volume01.ts";
type Session={user:{id:string};access_token:string};
export type ReadSession=()=>PromiseLike<{data:{session:Session|null};error:unknown}>;
export async function rewardsRequest(args:{endpoint:string;owner:string;profile?:string;action?:RewardAction;signal:AbortSignal;getSession:ReadSession;fetcher?:typeof fetch}):Promise<unknown>{
 const {endpoint,owner,profile,action,signal,getSession,fetcher=fetch}=args;
 if(!rewardsProfileId.test(owner)||profile&&!rewardsProfileId.test(profile)||profile&&action||signal.aborted)throw Error("Invalid rewards request.");
 const target=new URL(endpoint);
 if(target.protocol!=="https:"||target.username||target.password||target.port||target.pathname!=="/api/rewards"||target.search||target.hash)throw Error("Invalid rewards service.");
 if(profile)target.searchParams.set("profileId",profile);
 const before=await getSession(),token=before.data.session?.access_token;
 if(before.error||before.data.session?.user.id!==owner||!token||token.length>16384||/\s/.test(token)||signal.aborted)throw Error("Session changed.");
 const response=await fetcher(target.href,{method:action?"POST":"GET",headers:{Authorization:"Bearer "+token,...(action?{"Content-Type":"application/json"}:{})},body:action?JSON.stringify(action):undefined,signal,redirect:"error",cache:"no-store"});
 if(!response.ok||response.redirected||(response.url&&response.url!==target.href))throw Error("Rewards unavailable.");
 const raw=await response.text();
 if(raw.length>(action?.action==="export"?200_000:16_384))throw Error("Invalid rewards result.");
 const after=await getSession();
 if(signal.aborted||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token)throw Error("Session changed.");
 return JSON.parse(raw);
}
export async function ownerRewards(args:Parameters<typeof rewardsRequest>[0]):Promise<RewardsState>{
 const state=parseState(await rewardsRequest(args));if(!state)throw Error("Invalid rewards result.");return state;
}
export async function publicRewards(args:Parameters<typeof rewardsRequest>[0]):Promise<Display|null>{
 const raw=await rewardsRequest(args);
 if(!raw||typeof raw!=="object"||!("display" in raw))throw Error("Invalid profile rewards.");
 if(raw.display===null)return null;
 const data=parseDisplay(raw.display);if(!data)throw Error("Invalid profile rewards.");return data;
}
