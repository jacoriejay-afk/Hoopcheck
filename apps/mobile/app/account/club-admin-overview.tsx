import {useEffect,useState} from "react";
import {ScrollView,Text,View} from "react-native";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {supabase} from "../../src/lib/supabase";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {firstPartyJsonFetch} from "../../src/native/firstPartyJsonFetch";
import {parseClubOverview,type ClubOverviewRow} from "../../../../lib/team-hq/premium-club-overview";

export default function ClubAdminOverviewScreen(){
 const t=useEntryTheme(),{account}=useNativeAccount(), active=useActiveScreen();
 const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW==="true";
 return enabled&&active&&account?.user.accountType==="club_admin"&&account.hasPaidMembership&&account.tier==="premium"
  ? <ClubOverview key={account.user.id} owner={account.user.id}/>
  : <View style={{padding:16}}><Text style={{color:t.foreground}}>Club Admin overview is unavailable.</Text></View>;
}
function ClubOverview({owner}:{owner:string}){
 const t=useEntryTheme();
 const [rows,setRows]=useState<ClubOverviewRow[]|null>(null),[message,setMessage]=useState("Checking club access…"),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let live=true;
  const c=new AbortController();
  const timeout=setTimeout(()=>{c.abort();if(live)setMessage("Club overview did not load. Try again.");},15000);
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event!=="INITIAL_SESSION"&&event!=="TOKEN_REFRESHED"){
    live=false;c.abort();setRows(null);setMessage("Club access changed. Reopen this screen.");
   }
  });
  void(async()=>{
   try{
    const origin=new URL(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online");
    if(origin.protocol!=="https:"||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)throw Error();
    origin.pathname="/api/team-hq/premium-club-overview";
    const initial=await supabase.auth.getSession(),s=initial.data.session;
    if(initial.error||s?.user.id!==owner||c.signal.aborted)throw Error();
    const r=await firstPartyJsonFetch(origin.href,{headers:{Authorization:"Bearer "+s.access_token},cache:"no-store",redirect:"error",signal:c.signal});
    if(!r.ok||r.redirected||r.url!==origin.href)throw Error();
    const data=parseClubOverview(await r.json(),owner);
    const final=await supabase.auth.getSession();
    if(!data||final.error||final.data.session?.access_token!==s.access_token)throw Error();
    if(live&&!c.signal.aborted){setRows(data);setMessage("");}
   }catch{if(live&&!c.signal.aborted)setMessage("Club overview could not be verified.");}
   finally{clearTimeout(timeout);}
  })();
  return()=>{live=false;c.abort();clearTimeout(timeout);data.subscription.unsubscribe();};
 },[owner,revision]);
 return <ScrollView style={{backgroundColor:t.background}} contentContainerStyle={{padding:16,paddingBottom:48,gap:12}}>
  <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Multi-team overview</Text>
  <Text style={{color:t.muted}}>Community totals for your active, approved men’s clubs. Unavailable counts are not zeros.</Text>
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{message}</Text>:null}
  <Button secondary onPress={()=>{setRows(null);setMessage("Checking club access…");setRevision(n=>n+1);}}>Refresh overview</Button>
  {rows?.length?rows.map(club=><GlassCard key={club.id} style={{gap:6}}>
   <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{club.name}</Text>
   {[["Fan group members",club.fanMembers],["Published community posts, last 7 days",club.publishedWeek],["Pending join requests",club.pendingJoins],["Open reports",club.openReports]].map(([label,count])=><Text key={label} style={{color:t.muted}}>{label}: {count??"Unavailable"}</Text>)}
  </GlassCard>):rows?<Text style={{color:t.muted}}>No active approved men’s club claims.</Text>:null}
 </ScrollView>;
}
