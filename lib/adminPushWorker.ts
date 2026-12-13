import { sendAdminPush, checkAdminPushReceipt } from './adminPushDelivery.ts';
type Rpc = (name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
/** Called only by an authorized server scheduler; no scheduler or activation included. */
export async function runAdminPushTick(rpc:Rpc, secret:string, transport:typeof fetch=fetch, maxPerKind=10) {
  if (!secret.trim()) return {state:'disabled', sends:0, receipts:0};
  async function call(name:string,args:Record<string,unknown>={}) {
    const response=await rpc(name,args); if(response.error)throw Error('Admin push queue unavailable'); return response.data;
  }
  if (!Number.isInteger(maxPerKind)||maxPerKind<1||maxPerKind>10) throw Error('Invalid tick limit');
  let sends=0,receipts=0;
  await call('hc_admin_push_enqueue');
  for(const receipt of [false,true]){
    for(let i=0;i<maxPerKind;i++){
      const raw=await call('hc_admin_push_claim',{p_receipt:receipt});
      if(raw===null)break;
      const row=raw as {id?:unknown;fence?:unknown;ticket?:unknown};
      if(typeof row.id!=='string'||!uuid.test(row.id)||typeof row.fence!=='string'||!uuid.test(row.fence))throw Error('Invalid lease');
      const args={p_id:row.id,p_fence:row.fence};
      let state:string, ticket:string|null=null;
      if(receipt){
        if(typeof row.ticket!=='string'||!uuid.test(row.ticket))throw Error('Invalid receipt lease');
        state=await checkAdminPushReceipt(row.ticket,secret,transport);
      }else{
        const destination=await call('hc_admin_push_destination',args);
        const outcome=typeof destination==='string'?await sendAdminPush(destination,secret,transport):{state:'cancelled' as const};
        state=outcome.state;ticket=outcome.state==='accepted'?outcome.ticket:null;
      }
      if(await call('hc_admin_push_finish',{...args,p_state:state,p_ticket:ticket})!==true)throw Error('Admin push outcome unconfirmed');
      if(receipt)receipts++;else sends++;
    }
  }
  return {state:'processed',sends,receipts};
}
