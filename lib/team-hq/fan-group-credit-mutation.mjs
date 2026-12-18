const uuid=value=>typeof value==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const opaqueCapability=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value);
const exact=(value,keys)=>value!==null&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const states={invite:["pending","accepted"],accept:["accepted"],decline:["declined"],revoke:["revoked"]};
const common=["action","directory","clubId","groupId","postId"];
export function parseFanGroupCreditMutation(value){
 const action=value?.action;
 if(typeof action!=="string"||!Object.hasOwn(states,action)||
  !exact(value,action==="invite"?[...common,"recipientCapability","kind"]:[...common,"inviteToken"])||
  !["men","women"].includes(value.directory)||![value.clubId,value.groupId,value.postId].every(uuid)||
  (action==="invite"?(value.kind!=="collaboration"||!opaqueCapability(value.recipientCapability)):!uuid(value.inviteToken)))return null;
 const scope={p_directory:value.directory,p_club:value.clubId,p_group:value.groupId,p_post:value.postId};
 return action==="invite"?{...scope,p_action:action,p_recipient_capability:value.recipientCapability}:
  {...scope,p_action:action,p_target:null,p_expected_invite:value.inviteToken};
}
const fail=(status,error)=>({status,body:{ok:false,error}});
export async function executeFanGroupCreditMutation({enabled,token,payload,signal,authorize,rpc}){
 if(enabled!==true)return fail(503,"Fan Group credits are not available yet.");
 if(typeof token!=="string"||!token||token.length>8192||/\s/.test(token))return fail(401,"Sign in to continue.");
 const args=parseFanGroupCreditMutation(payload);
 if(!args)return fail(400,"Invalid Fan Group request.");
 const unconfirmed=()=>fail(503,"Fan Group request could not be confirmed.");
 try{
  if(signal.aborted)return unconfirmed();
  if(await authorize(token)!==true)return fail(403,"Fan Group action unavailable.");
  if(signal.aborted)return unconfirmed();
  const result=await rpc(args,token,signal);
  if(signal.aborted)return unconfirmed();
  if(result?.error)return result.error.code==="42501"?fail(403,"Fan Group action unavailable."):unconfirmed();
  const data=result?.data;
  if(!exact(data,["ok","state"])||data.ok!==true||!states[args.p_action].includes(data.state))return unconfirmed();
  // A successful write is not permission to retain or expose a receipt
  // after the member loses their first-party session.
  if(await authorize(token)!==true)return fail(403,"Fan Group action unavailable.");
  if(signal.aborted)return unconfirmed();
  return {status:200,body:{ok:true,state:data.state}};
 }catch{return unconfirmed();}
}

export function parseFanGroupPendingQuery(url){
 const params=new URL(url).searchParams;
 const keys=["directory","clubId","groupId","postId"];
 if([...params.keys()].length!==keys.length||keys.some(key=>params.getAll(key).length!==1))return null;
 const [directory,club,group,post]=keys.map(key=>params.get(key));
 return ["men","women"].includes(directory)&&[club,group,post].every(uuid)
  ?{p_directory:directory,p_club:club,p_group:group,p_post:post}:null;
}
export function confirmedFanGroupPending(value,now=Date.now()){
 if(!exact(value,["ok","invite"])||value.ok!==true)return null;
 const invite=value.invite;
 if(invite===null)return {ok:true,invite:null};
 if(!exact(invite,["inviteToken","kind","authorLabel","expiresAt"])||!uuid(invite.inviteToken)||invite.kind!=="collaboration"||
  typeof invite.authorLabel!=="string"||!/^[a-z0-9_]{3,30}$/.test(invite.authorLabel)||
  typeof invite.expiresAt!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(invite.expiresAt)||
  !Number.isFinite(Date.parse(invite.expiresAt))||Date.parse(invite.expiresAt)<=now)return null;
 return {ok:true,invite:{inviteToken:invite.inviteToken,kind:invite.kind,authorLabel:invite.authorLabel,expiresAt:invite.expiresAt}};
}
