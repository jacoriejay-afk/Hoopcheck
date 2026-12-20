// One-time, owner-keyed presentation only. This never grants an offer or entitlement.
type OfferStore = {getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>;removeItem(key:string):Promise<void>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ttl=7*24*60*60*1000;
const key=(owner:string)=>"hoopcheck:membership-signup:v1:"+owner;
const pending = new Set<string>();

export async function rememberSignupMembership(store:OfferStore,owner:string,now=Date.now()){
  if(!uuid.test(owner))return;
  try { await store.setItem(key(owner),String(now)); } catch { /* An optional screen must never block account creation. */ }
}

export async function consumeSignupMembership(store:OfferStore,owner:string,now=Date.now()){
  if(!uuid.test(owner)||pending.has(owner))return false;
  pending.add(owner);
  try{
    const raw=await store.getItem(key(owner));
    if(raw===null)return false;
    await store.removeItem(key(owner));
    const timestamp=Number(raw);
    return raw.trim()!==""&&Number.isFinite(timestamp)&&timestamp>0&&timestamp<=now&&now-timestamp<=ttl;
  }catch{return false;}
  finally{pending.delete(owner);}
}

export function signupMembershipRoute(careerNext:boolean){
  return {pathname:"/membership" as const,params:{offer:"signup",next:careerNext?"career":"home"}};
}
export function signupMembershipNext(next:unknown,careerAllowed:boolean){
  return next==="career"&&careerAllowed?{pathname:"/account/career-history" as const,params:{setup:"1"}}:"/dashboard" as const;
}
