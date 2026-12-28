// Browser-only CORS proof. Inputs contain only synthetic actor access tokens and the public anon key.
import {withDm2WebNotificationCapability} from "/compat.mjs";
const PROJECT="https://oibsppyngtbfaitlxlvl.supabase.co";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hold=v=>{if(!v)throw Error("browser proof held");};
const select="id,target_type,target_id,notification_type,title,body,read_at,created_at";
function clientFor(anon,mode){
 const raw=globalThis.fetch.bind(globalThis);
 const fetchImpl=mode==="web"?withDm2WebNotificationCapability(PROJECT,raw):mode==="wrong"?((input,init)=>{const h=new Headers(init?.headers);h.set("x-client-info","old-hoopcheck-client");return raw(input,{...init,headers:h});}):raw;
 return globalThis.supabase.createClient(PROJECT,anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:fetchImpl}});
}
export async function runCompatibilityProbe({anon,actors,message,conversation}){
 try{
  hold(location.origin.startsWith("http://127.0.0.1:")&&location.origin!==PROJECT&&UUID.test(message)&&UUID.test(conversation)&&typeof anon==="string"&&actors.length===3);
  const by=Object.fromEntries(actors.map(a=>[a.slot,a]));hold(["A","B","C"].every(s=>UUID.test(by[s]?.owner??"")&&typeof by[s].accessToken==="string"));
  const scope=(query,a)=>query.setHeader("Authorization","Bearer "+a.accessToken).abortSignal(AbortSignal.timeout(10000));
  const list=async(client,a,targetOwner=a.owner)=>{const r=await scope(client.from("notifications").select(select).eq("user_id",targetOwner).eq("id",message),a);hold(!r.error&&Array.isArray(r.data));return r.data;};
  const count=async(client,a,targetOwner=a.owner)=>{const r=await scope(client.from("notifications").select("id",{count:"exact",head:true}).eq("user_id",targetOwner).is("read_at",null),a);hold(!r.error&&Number.isSafeInteger(r.count)&&r.count>=0);return r.count;};
  const mark=async(client,a,targetOwner=a.owner)=>{const r=await scope(client.from("notifications").update({read_at:new Date().toISOString()}).eq("user_id",targetOwner).eq("id",message).is("read_at",null).select("id"),a);hold(!r.error&&Array.isArray(r.data));return r.data;};
  const absent=async(client,a,targetOwner=a.owner)=>{hold((await list(client,a,targetOwner)).length===0&&await count(client,a,targetOwner)===0&&(await mark(client,a,targetOwner)).length===0);};
  const old=clientFor(anon,"old"),wrong=clientFor(anon,"wrong"),web=clientFor(anon,"web");
  await absent(old,by.B);await absent(wrong,by.B);await absent(web,by.A,by.B.owner);await absent(web,by.C,by.B.owner);
  const rows=await list(web,by.B);hold(rows.length===1&&rows[0].id===message&&rows[0].target_id===conversation&&rows[0].target_type==="dm2_conversation"&&rows[0].notification_type==="dm2_request"&&rows[0].title==="New message request"&&rows[0].body==="Open HoopChat to view your activity."&&rows[0].read_at===null);
  hold(await count(web,by.B)===1);
  const updated=await mark(web,by.B);hold(updated.length===1&&updated[0].id===message&&await count(web,by.B)===0);
  const after=await list(web,by.B);hold(after.length===1&&typeof after[0].read_at==="string");
  await absent(old,by.B);await absent(wrong,by.B);
  return {state:"actual_browser_cors_header_recipient_badge_mark_pass"};
 }catch{return {state:"held_browser_compatibility"};}
}
globalThis.runCompatibilityProbe=runCompatibilityProbe;
