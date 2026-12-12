import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {parsePayHistory,type PayMonth} from "../../../lib/pre-sign/pay-history";

export function PreSignPayHistory({teamId,owner}:{teamId:string;owner:string}){
 const theme=useEntryTheme(),active=useActiveScreen();
 const [months,setMonths]=useState<PayMonth[]|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  function clear(){pending.current?.abort();pending.current=null;setMonths(null);setMessage("");setBusy(false);}
  clear();
  const {data}=supabase.auth.onAuthStateChange((event)=>{if(event!=="INITIAL_SESSION")clear();});
  return ()=>{data.subscription.unsubscribe();pending.current?.abort();pending.current=null;};
 },[active,owner,teamId]);
 async function load(){
  if(!active||pending.current)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMonths(null);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  const bounded=<T,>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,c.signal,"Payment reports unavailable.");
  async function token(){
   const {data,error}=await bounded(()=>supabase.auth.getSession());
   const s=data.session;
   if(error||s?.user.id!==owner||!s.access_token||s.access_token.length>8192||/\s/.test(s.access_token))throw Error();
   return s.access_token;
  }
  try{
   const bearer=await token(),url="https://hoopcheck.online/api/team-pay-checkins?teamId="+encodeURIComponent(teamId);
   const response=await bounded(()=>firstPartyJsonFetch(url,{method:"GET",headers:{Authorization:"Bearer "+bearer},cache:"no-store",redirect:"error",signal:c.signal}));
   if(response.redirected||response.url!==url||await token()!==bearer||pending.current!==c||c.signal.aborted)throw Error();
   if(response.status===403){setMessage("Payment reports are unavailable for this account.");return;}
   if(!response.ok)throw Error();
   const rows=parsePayHistory(await bounded(()=>response.json()));
   if(await token()!==bearer||pending.current!==c||c.signal.aborted)throw Error();
   setMonths(rows);
  }catch{if(pending.current===c)setMessage("Payment reports could not be loaded. Try again.");}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!active)return null;
 return <View style={{gap:8}}><Button secondary disabled={busy} onPress={()=>void load()}>{busy?"Loading payment reports…":"Read monthly payment reports"}</Button>
 {months?.length===0?<Text style={{color:theme.muted}}>No month has enough reports to display.</Text>:null}
 {months?.map(row=><Text key={row.month} style={{color:theme.foreground}}>{row.month.slice(0,7)} · {row.total} reports · {row.on_time} on time · {row.late} late · {row.missing} missing</Text>)}
 {message?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text>:null}</View>;
}
