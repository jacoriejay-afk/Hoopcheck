import {groupCreditLines,type GroupCreditRow} from "./group-credit-display.ts";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const signed=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const headers={"Cache-Control":"private, no-store","Vary":"Authorization"};
export type GroupPostCreditScope=Readonly<{p_space:string;p_channel:string;p_post:string}>;
export type ScopedGroupCreditReader=(authorization:string,scope:GroupPostCreditScope,signal:AbortSignal)=>Promise<Readonly<{data:unknown;error:unknown}>>;
type Bindings=Readonly<{accepted:boolean;readAsCaller:ScopedGroupCreditReader}>;

// Experimental adapter, not a routed endpoint. The binding must use only the
// caller's bearer and a publishable key, never an admin/service-role fallback.
// A structurally valid bearer is not proof of identity: the SQL boundary must
// re-check authenticated session, membership, exact scope and all blocks.
export async function readGroupPostCredits(request:Request,bindings:Bindings):Promise<Response> {
 const respond=(status:number,body:unknown)=>Response.json(body,{status,headers});
 const unavailable=()=>respond(503,{error:"Group credits unavailable"});
 if(!bindings.accepted)return unavailable();
 if(request.method!=="GET")return new Response(null,{status:405,headers:{...headers,Allow:"GET"}});
 const authorization=request.headers.get("Authorization");
 if(!authorization||authorization.length>8192||!signed.test(authorization))return respond(401,{error:"Sign in required"});
 const params=new URL(request.url).searchParams,names=["spaceId","channelId","postId"];
 if([...params.keys()].length!==names.length||names.some(name=>params.getAll(name).length!==1||!uuid.test(params.get(name)??"")))return respond(400,{error:"Invalid group post scope"});
 const scope={p_space:params.get("spaceId")!,p_channel:params.get("channelId")!,p_post:params.get("postId")!};
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 request.signal.addEventListener("abort",cancel,{once:true});
 const timer=setTimeout(cancel,5000);
 try{
  if(request.signal.aborted)return unavailable();
  const aborted=new Promise<never>((_,reject)=>controller.signal.addEventListener("abort",()=>reject(Error("Group credits request cancelled")),{once:true}));
  const result=await Promise.race([aborted,bindings.readAsCaller(authorization,scope,controller.signal)]);
  if(controller.signal.aborted||result.error||!Array.isArray(result.data))return unavailable();
  if(result.data.length&&!groupCreditLines(result.data).length)return unavailable();
  const rows:GroupCreditRow[]=result.data.map(({kind,displayName})=>({kind,displayName}));
  return respond(200,{rows});
 }catch{return unavailable();}
 finally{clearTimeout(timer);request.signal.removeEventListener("abort",cancel);}
}
