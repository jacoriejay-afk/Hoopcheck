import {useRouter} from "expo-router";
import {useEffect,useState} from "react";
import { ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {supabase} from "../../src/lib/supabase";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {firstPartyJsonFetch} from "../../src/native/firstPartyJsonFetch";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {clubOverviewSessionAction,clubOverviewText,parseClubOverview,type ClubOverviewCopyKey,type ClubOverviewRow} from "../../../../lib/team-hq/premium-club-overview";

export default function ClubAdminOverviewScreen(){
 const t=useEntryTheme(),{account}=useNativeAccount(), active=useActiveScreen();
 const {language}=useNativeLanguage();
 const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW==="true";
 return enabled&&active&&account?.user.accountType==="club_admin"&&account.hasPaidMembership&&account.tier==="premium"
  ? <ClubOverview key={account.user.id} owner={account.user.id}/>
  : <View style={{padding:16}}><Text style={{color:t.foreground}}>{clubOverviewText(language,"unavailable")}</Text></View>;
}
function ClubOverview({owner}:{owner:string}){
 const t=useEntryTheme(),{language}=useNativeLanguage(),router=useRouter();
 const copy=(key:ClubOverviewCopyKey)=>clubOverviewText(language,key);
 const format=new Intl.NumberFormat(language);
 const [rows,setRows]=useState<ClubOverviewRow[]|null>(null),[message,setMessage]=useState<ClubOverviewCopyKey|"">("checking"),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let live=true;
  const c=new AbortController();
  const timeout=setTimeout(()=>{c.abort();if(live)setMessage("timeout");},15000);
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   const action=clubOverviewSessionAction(event,session?.user.id??null,owner);
   if(!live||action==="keep")return;
   live=false;c.abort();clearTimeout(timeout);setRows(null);
   setMessage(action==="reload"?"checking":"changed");
   if(action==="reload")setRevision(n=>n+1);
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
   }catch{if(live&&!c.signal.aborted)setMessage("invalid");}
   finally{clearTimeout(timeout);}
  })();
  return()=>{live=false;c.abort();clearTimeout(timeout);data.subscription.unsubscribe();};
 },[owner,revision]);
 return <ScrollView style={{backgroundColor:t.background}} contentContainerStyle={{padding:16,paddingBottom:48,gap:12,direction:nativeDirection(language)}}>
  <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>{copy("title")}</Text>
  <Text style={{color:t.muted}}>{copy("description")}</Text>
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{copy(message)}</Text>:null}
  <Button secondary onPress={()=>{setRows(null);setMessage("checking");setRevision(n=>n+1);}}>{copy("refresh")}</Button>
  {rows?.length?rows.map(club=><GlassCard key={club.id} style={{gap:6}}>
   <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{club.name}</Text>
   {[[copy("members"),club.fanMembers],[copy("posts"),club.publishedWeek],[copy("joins"),club.pendingJoins],[copy("reports"),club.openReports]].map(([label,count])=><Text key={label} style={{color:t.muted}}>{label}: {typeof count==="number"?format.format(count):copy("missing")}</Text>)}
   <Button secondary onPress={()=>router.push({pathname:"/teams/[id]",params:{id:club.id}})}>View team</Button>
  </GlassCard>):rows?<Text style={{color:t.muted}}>{copy("empty")}</Text>:null}
 </ScrollView>;
}
