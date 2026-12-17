"use client";

import { useEffect,useState } from "react";
import { supabase } from "../lib/supabase";
import { readFoundingMember, readPublicFoundingMember } from "../apps/mobile/src/native/foundingMember";
import { sameAuthSessionToken } from "../lib/auth/mfa-core";

export default function FoundingMemberBadge({userId,publicProfile=false}:{userId:string;publicProfile?:boolean}){
 const [owner,setOwner]=useState<string|null>(null);
 const scope=(publicProfile?"profile:":"account:")+userId;
 useEffect(()=>{
  if(process.env.NEXT_PUBLIC_HOOPCHECK_FOUNDING_MEMBER_ENABLED!=="true"||!userId)return;
  let active=true;const abort=new AbortController(),deadline=setTimeout(()=>abort.abort(),8000);
  let viewerId:string|null=null;
  void (async()=>{
   try{
    const {data,error}=await supabase.auth.getSession();const session=data.session;
    if(error||!session||(!publicProfile&&session.user.id!==userId)||!active||abort.signal.aborted)return;
    viewerId=session.user.id;
    const eligible=publicProfile
      ? await readPublicFoundingMember(supabase,userId,session.access_token,abort.signal)
      : await readFoundingMember("/api/account/founding-member",session.access_token,abort.signal);
    const current=await supabase.auth.getSession();
    if(active&&!abort.signal.aborted&&!current.error&&current.data.session&&current.data.session.user.id===viewerId&&
      sameAuthSessionToken(session.access_token,current.data.session.access_token))setOwner(eligible?scope:null);
   }catch{}finally{clearTimeout(deadline);}
  })();
  const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(!session||(viewerId&&session.user.id!==viewerId)){active=false;abort.abort();setOwner(null);}
  });
  return()=>{active=false;abort.abort();clearTimeout(deadline);listener.subscription.unsubscribe();};
 },[userId,publicProfile,scope]);
 return owner===scope?<span className="muted" title="Early account recognition, not professional verification or paid access">★ Founder</span>:null;
}
