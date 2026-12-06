// Offline adapter contract for a single leased private-chat push. No network
// provider, activation, scheduler or real credential is configured here.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const token=/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$/;
import {ticketIdPattern} from "./expo-private-chat-push-provider.mjs";
const message=Object.freeze({title:"HoopCheck",body:"You have a new update.",data:Object.freeze({path:"/notifications"})});
export async function deliverPrivateChatPush(client,provider){
 const claim=await client.rpc("claim_private_chat_push");
 if(claim.error)throw Error("Push claim unavailable.");
 const c=claim.data;
 if(["disabled","idle"].includes(c?.state))return c.state;
 if(c?.state!=="leased"||![c.notice_id,c.device_id,c.fence].every(v=>typeof v==="string"&&uuid.test(v)))throw Error("Invalid push lease.");
 const args={p_notice:c.notice_id,p_device:c.device_id,p_fence:c.fence};
 const resolved=await client.rpc("resolve_private_chat_push",args);
 if(resolved.error)throw Error("Push authorization unavailable.");
 let outcome="cancelled",ticketId=null;
 if(resolved.data!==null){
  const d=resolved.data;
  if(!d||!["ios","android"].includes(d.platform)||typeof d.token!=="string"||!token.test(d.token))throw Error("Invalid push recipient.");
  try{
   // Never transmit the lease, notice, owner, sender, or conversation ID.
   const result=await provider.send({token:d.token,platform:d.platform,message});
   // Retry ONLY if the provider explicitly proves it did not accept the message.
   if(result?.status==="accepted"&&typeof result.ticketId==="string"&&ticketIdPattern.test(result.ticketId)){ticketId=result.ticketId;outcome="sent";}
   else outcome=result==="accepted"?"sent":result==="not_accepted"?"retry":result==="invalid_token"?"invalid_token":"uncertain";
  }catch{outcome="uncertain";}
 }
 const ack=ticketId?await client.rpc("finish_private_chat_push_ticket",{...args,p_ticket:ticketId}):await client.rpc("finish_private_chat_push",{...args,p_outcome:outcome});
 if(ack.error||ack.data!==true)throw Error("Push outcome unconfirmed; do not replay automatically.");
 return outcome;
}
export function createOfflinePushProvider(outcome="accepted"){
 const receipts=[];
 return {receipts,async send(input){receipts.push(structuredClone(input.message));return outcome;}};
}

export async function reconcilePrivateChatPushReceipt(client,provider){
 const claim=await client.rpc("claim_private_chat_push_receipt");
 if(claim.error)throw Error("Receipt claim unavailable");
 if(claim.data?.state==="idle")return "idle";
 const c=claim.data;
 if(c?.state!=="leased"||typeof c.ticket_id!=="string"||!ticketIdPattern.test(c.ticket_id)||typeof c.fence!=="string"||!uuid.test(c.fence))throw Error("Invalid receipt lease");
 let outcome="pending";
 try{const r=await provider.receipt(c.ticket_id);if(["pending","provider_received","provider_error","invalid_token"].includes(r))outcome=r;}catch{/* Receipt lookup may be retried; never resend a notification. */}
 const ack=await client.rpc("finish_private_chat_push_receipt",{p_ticket:c.ticket_id,p_fence:c.fence,p_outcome:outcome});
 if(ack.error||ack.data!==true)throw Error("Receipt outcome unconfirmed");
 return outcome;
}
