// No production UI is allowed to wire the command until the mounted client
// and signed, privacy-scoped backend have been accepted together.
export const groupCreditCommandsAccepted = false;
const origin = "https://hoopcheck.online";
const endpoints = { group: "/api/hoopgroups/credits", fan: "/api/team-hq/fan-group-credits" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const status = { invite: "pending", accept: "accepted", decline: "declined", revoke: "revoked" };
const exact = (value, fields) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
const exactId = (a, b) => typeof a === "string" && typeof b === "string" && uuid.test(a) && uuid.test(b) && a.toLowerCase() === b.toLowerCase();
const id = value => typeof value === "string" && uuid.test(value);
function commandScope(surface, view, command) {
  const fan=surface==="fan";
  const fields=fan?["directory","clubId","groupId","postId"]:["spaceId","channelId",...(command.action==="invite"?["postId"]:[])];
  const expectedFields=fan?fields:["spaceId","channelId",...(command.action==="invite"?["postId"]:[])];
  if(!exact(view,expectedFields)||!fields.every(key=>key==="directory"
    ? (view.directory==="men"||view.directory==="women")&&view.directory===command.directory
    : exactId(view[key],command[key]))) throw Error("Group scope changed.");
  return fields;
}
function sanitize(surface,view,command) {
  if((surface!=="group"&&surface!=="fan")||!command||!Object.hasOwn(status,command.action)
    ||(surface==="group"&&command.action==="revoke"))throw Error("Invalid group credit action.");
  const invitation=command.action==="invite";
  const scoped=commandScope(surface,view,command);
  const fields=["action",...scoped,...(invitation?["targetId","kind"]:["inviteToken"])];
  if(!exact(command,fields))throw Error("Invalid group credit action.");
  if(invitation ? !id(command.targetId)||!(command.kind==="collaboration"||(surface==="group"&&command.kind==="tag"))
    : !id(command.inviteToken))throw Error("Invalid group credit action.");
  return Object.fromEntries(fields.map(key=>[key,command[key]]));
}
function matchSession(session,owner) {
  return session && exactId(session.userId,owner) && typeof session.accessToken==="string"
    && session.accessToken.length<=8192 && jwt.test(session.accessToken);
}
export function createGroupCreditCommandClient({accepted=false,request=fetch,readSession}) {
  return async function run({surface,view,owner,command,active,signal}) {
    if(accepted!==true)throw Error("Group credit actions aren’t available.");
    if(!id(owner)||typeof active!=="function"||!signal||signal.aborted||!active())throw Error("Group session changed.");
    const body=sanitize(surface,view,command);
    if(body.action==="invite"&&exactId(owner,body.targetId))throw Error("You can’t invite your own account.");
    const url=origin+endpoints[surface], controller=new AbortController();
    const abort=()=>controller.abort();
    signal.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,12000);
    const live=()=>!signal.aborted&&!controller.signal.aborted&&active();
    let attempted=false;
    const cancelled=new Promise((_,reject)=>controller.signal.addEventListener("abort",()=>reject(Error("Group credit request canceled.")),{once:true}));
    try{
      const before=await Promise.race([readSession(),cancelled]);
      if(!live()||!matchSession(before,owner))throw Error("Group session changed.");
      const token=before.accessToken;
      attempted=true;
      const response=await Promise.race([request(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify(body),cache:"no-store",redirect:"error",credentials:"omit",signal:controller.signal}),cancelled]);
      if(!live()||!response?.ok||response.redirected||response.url!==url)throw Error("Unconfirmed");
      const result=await Promise.race([response.json(),cancelled]);
      if(!exact(result,["ok","state"])||result.ok!==true||result.state!==status[body.action])throw Error("Unconfirmed");
      const after=await Promise.race([readSession(),cancelled]);
      if(!live()||!matchSession(after,owner)||after.accessToken!==token)throw Error("Unconfirmed");
      return {state:result.state};
    }catch(error){
      if(attempted)throw Error("Action not confirmed. Refresh this group before trying again.");
      throw error;
    }finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
  };
}

function pendingRow(row,surface,now) {
  if(!exact(row,["inviteToken","kind","authorLabel","expiresAt"])||!id(row.inviteToken)
    ||!(row.kind==="collaboration"||(surface==="group"&&row.kind==="tag"))) return null;
  if(typeof row.authorLabel!=="string"||row.authorLabel!==row.authorLabel.trim()||Array.from(row.authorLabel).length<1
    ||Array.from(row.authorLabel).length>80||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(row.authorLabel)
    ||id(row.authorLabel)||/https?:|www\.|[^\s@]+@[^\s@]+\.[^\s@]+/iu.test(row.authorLabel))return null;
  if(typeof row.expiresAt!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(row.expiresAt))return null;
  const until=Date.parse(row.expiresAt);
  if(!Number.isFinite(until)||until<=now||until-now>(surface==="fan"?8*24:25)*3600_000)return null;
  return {inviteToken:row.inviteToken,kind:row.kind,authorLabel:row.authorLabel,expiresAt:row.expiresAt};
}
export function createGroupCreditInboxClient({accepted=false,request=fetch,readSession}) {
  return async function read({surface,view,owner,active,signal}){
    if(accepted!==true)throw Error("Group credit invitations aren’t available.");
    if(!id(owner)||typeof active!=="function"||!signal||signal.aborted||!active())throw Error("Group session changed.");
    if(surface!=="group"&&surface!=="fan")throw Error("Invalid group scope.");
    const fields=commandScope(surface,view,{...view,action:"accept"});
    const url=origin+endpoints[surface]+"?"+new URLSearchParams(fields.map(key=>[key,view[key]])).toString();
    const controller=new AbortController();
    const abort=()=>controller.abort();
    signal.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,12000);
    const live=()=>!signal.aborted&&!controller.signal.aborted&&active();
    const cancelled=new Promise((_,reject)=>controller.signal.addEventListener("abort",()=>reject(Error("Group credit request canceled.")),{once:true}));
    try{
      const before=await Promise.race([readSession(),cancelled]);
      if(!live()||!matchSession(before,owner))throw Error("Invalid session");
      const token=before.accessToken;
      const response=await Promise.race([request(url,{method:"GET",headers:{Authorization:"Bearer "+token},
        cache:"no-store",redirect:"error",credentials:"omit",signal:controller.signal}),cancelled]);
      if(!live()||!response?.ok||response.redirected||response.url!==url)throw Error("Unconfirmed");
      const result=await Promise.race([response.json(),cancelled]);
      const isFan=surface==="fan", field=isFan?"invite":"invites";
      if(!exact(result,["ok",field])||result.ok!==true)throw Error("Unconfirmed");
      const items=isFan?(result.invite===null?[]:[result.invite]):result.invites;
      if(!Array.isArray(items)||items.length>20)throw Error("Unconfirmed");
      const after=await Promise.race([readSession(),cancelled]);
      if(!live()||!matchSession(after,owner)||after.accessToken!==token)throw Error("Unconfirmed");
      const rows=items.map(item=>pendingRow(item,surface,Date.now()));
      if(rows.some(row=>!row)||new Set(rows.map(row=>row.inviteToken.toLowerCase())).size!==rows.length)throw Error("Unconfirmed");
      return rows;
    }catch{throw Error("Group invitations weren’t confirmed.");}
    finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
  };
}
