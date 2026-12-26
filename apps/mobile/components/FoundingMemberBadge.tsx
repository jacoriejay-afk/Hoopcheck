import { nativeRawCapabilityAllowed, guardNativeRawHttp } from "../src/native/reviewRawEffects";
import {useEffect,useState} from "react";
import {Text} from "react-native";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {readFoundingMember,readPublicFoundingMember} from "../src/native/foundingMember";
import {readWithDeadline} from "../src/native/readDeadline";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";

export function FoundingMemberBadge({userId,activeScreen,revision,publicProfile=false}:{userId:string;activeScreen:boolean;revision:number;publicProfile?:boolean}){
 const theme=useEntryTheme();const [owner,setOwner]=useState<string|null>(null);
 const scope=(publicProfile?"profile:":"account:")+userId+":"+revision;
 useEffect(()=>{
  if(!nativeRawCapabilityAllowed("first-party-api")||process.env.EXPO_PUBLIC_HOOPCHECK_FOUNDING_MEMBER_ENABLED!=="true"||!userId||!activeScreen)return;
  let active=true;const abort=new AbortController(),deadline=setTimeout(()=>abort.abort(),8000);
  let viewerId:string|null=null;
  void (async()=>{
   try{
    const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());const session=data.session;
    if(error||!session||(!publicProfile&&session.user.id!==userId)||!active||abort.signal.aborted)return;
    viewerId=session.user.id;
    let eligible=false;
    if(publicProfile)eligible=await readPublicFoundingMember(supabase,userId,session.access_token,abort.signal);
    else{
     const configured=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;if(!configured)return;
     const url=new URL(configured);
     if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)return;
     url.pathname="/api/account/founding-member";
     eligible=await guardNativeRawHttp(()=>readFoundingMember(url.toString(),session.access_token,abort.signal));
    }
    const current=await readWithDeadline(()=>supabase.auth.getSession());
    if(active&&!abort.signal.aborted&&!current.error&&current.data.session&&current.data.session.user.id===viewerId&&
       sameAuthSessionToken(session.access_token,current.data.session.access_token))setOwner(eligible?scope:null);
   }catch{}finally{clearTimeout(deadline);}
  })();
  const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(!session||(viewerId&&session.user.id!==viewerId)){active=false;abort.abort();setOwner(null);}
  });
  return()=>{active=false;abort.abort();clearTimeout(deadline);listener.subscription.unsubscribe();};
 },[userId,activeScreen,publicProfile,scope]);
 return activeScreen&&owner===scope?<Text accessibilityLabel="Founder. Early member recognition, not professional verification or paid access." style={{color:theme.accentText,fontWeight:"800",fontSize:12}}>★ FOUNDER</Text>:null;
}
