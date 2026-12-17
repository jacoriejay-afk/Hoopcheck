import {useEffect,useRef,useState} from "react";
import { ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Stack,useRouter} from "expo-router";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {firstPartyJsonFetch} from "../../src/native/firstPartyJsonFetch";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {nativeTeamFixtureIntakeEnabled,teamFixtureIntakeRole} from "../../src/native/teamFixtureIntake";
import {nativeArenaClubEnabled,readArenaClubSetup,clubSetupLabels,type ClubSetupGame} from "../../src/native/arenaClubSetup";
import {Button} from "../../src/primitives";
import {arenaEnrollmentRoute} from "../../../../lib/team-hq/arena-enrollment-request";
type Club={id:string;name:string};
type State={owner:string;clubs:Club[]|null;teamId:string;games:ClubSetupGame[]|null;limited:boolean;message:string};
const empty=(owner:string):State=>({owner,clubs:null,teamId:"",games:null,limited:false,message:""});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export default function ArenaClubSetupScreen(){
 const t=useEntryTheme(),router=useRouter(),{account}=useNativeAccount(),active=useActiveScreen();
 const owner=account?.user.id??"";
 const allowed=nativeArenaClubEnabled&&active&&!!account&&["coach","manager","club_admin","admin"].includes(account.user.accountType);
 const [state,setState]=useState<State>(()=>empty(owner)),[busy,setBusy]=useState(false);
 const request=useRef<AbortController|null>(null),generation=useRef(0);
 const value=state.owner===owner?state:empty(owner);
 useEffect(()=>{
  const reset=()=>{generation.current++;request.current?.abort();request.current=null;setState(empty(owner));setBusy(false);};
  reset();const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")reset();});
  return()=>{generation.current++;request.current?.abort();request.current=null;data.subscription.unsubscribe();};
 },[owner,allowed]);
 async function load(teamId?:string){
  if(!allowed||request.current||(teamId&&!value.clubs?.some(c=>c.id===teamId)))return;
  const controller=new AbortController(),signal=controller.signal,epoch=generation.current,timer=setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);
  setState(old=>({...old,owner,teamId:teamId??"",games:null,message:"",...(teamId?{}:{clubs:null})}));
  const current=()=>generation.current===epoch&&request.current===controller;
  try{
   const session=await awaitAbortable(()=>supabase.auth.getSession(),signal,"Unavailable"),token=session.data.session?.access_token;
   if(session.error||session.data.session?.user.id!==owner||!token||!current()||signal.aborted)throw Error("Session changed");
   async function assertCurrent(){
    const next=await awaitAbortable(()=>supabase.auth.getSession(),signal,"Unavailable");
    if(next.error||next.data.session?.user.id!==owner||next.data.session?.access_token!==token||!current()||signal.aborted)throw Error("Session changed");
   }
   if(teamId){
    const result=await readArenaClubSetup(teamId,token,signal,firstPartyJsonFetch);await assertCurrent();
    setState(old=>({...old,owner,teamId,games:result.games,limited:result.limited}));return;
   }
   const claims=await awaitAbortable(()=>supabase.from("profile_claim_requests").select("entity_id,team_directory").eq("requester_id",owner).eq("entity_type","team").eq("team_directory","men").eq("status","approved").limit(100).setHeader("Authorization","Bearer "+token).abortSignal(signal),signal,"Unavailable");
   if(claims.error||!Array.isArray(claims.data))throw Error("Unavailable");
   const ids=Array.from(new Set(claims.data.filter(c=>c.team_directory==="men").map(c=>c.entity_id).filter((id):id is string=>typeof id==="string"&&uuid.test(id))));
   const clubs:Club[]=[];
   if(ids.length){
    const teams=await awaitAbortable(()=>supabase.from("teams").select("id,name,active,basketball_type").eq("active",true).eq("basketball_type","mens").in("id",ids).order("name").setHeader("Authorization","Bearer "+token).abortSignal(signal),signal,"Unavailable");
    if(teams.error||!Array.isArray(teams.data))throw Error("Unavailable");
    for(const c of teams.data)if(ids.includes(c.id)&&c.active===true&&c.basketball_type==="mens"&&typeof c.name==="string")clubs.push({id:c.id,name:c.name.slice(0,200)});
   }
   await assertCurrent();setState({...empty(owner),clubs});
  }catch{if(current())setState(old=>({...old,owner,games:null,message:"Club venue setup status is unavailable."}));}
  finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12}}>
  <Stack.Screen options={{title:"Arena club setup"}}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>Arena club setup</Text>
  <Text style={{color:t.muted}}>Home fixture status and requests for approved men’s-directory clubs. Approved club claims do not grant attendance verification authority. Individual attendance is never shown.</Text>
  {allowed?<><Button secondary disabled={busy} onPress={()=>void load()}>Load my approved clubs</Button>
   {value.clubs!==null&&(value.clubs.length?value.clubs.map(c=><Button key={c.id} secondary disabled={busy} onPress={()=>void load(c.id)}>{c.name}</Button>):<Text style={{color:t.muted}}>No approved clubs found.</Text>)}
   {value.games!==null&&<View style={{gap:8}}>
    <Text style={{color:t.foreground,fontWeight:"700"}}>{value.clubs?.find(c=>c.id===value.teamId)?.name??"Club"} · Home fixtures</Text>
    {nativeTeamFixtureIntakeEnabled&&teamFixtureIntakeRole(account?.user.accountType)?<Button secondary onPress={()=>router.push({pathname:"/account/team-fixtures",params:{teamId:value.teamId}})}>Team fixture proposals</Button>:null}
    <Text style={{color:t.muted}}>{value.limited?"First 50 fixtures.":"Upcoming seven days."}</Text>
    {value.games.length?value.games.map(g=>{const params=arenaEnrollmentRoute(value.teamId,g.gameId,g.setup);return <View key={g.gameId} style={{padding:10,borderWidth:1,borderColor:t.border,borderRadius:12,gap:4}}><Text style={{color:t.foreground,fontWeight:"700"}}>vs {g.opponentName}</Text><Text style={{color:t.muted}}>{new Date(g.scheduledAt).toLocaleString()}</Text><Text style={{color:t.foreground}}>{clubSetupLabels[g.setup]}</Text>{params?<Button secondary disabled={busy} onPress={()=>router.push({pathname:"/account/support",params})}>{g.setup==="venue_required"?"Request venue review":"Request issuer review"}</Button>:null}</View>}):<Text style={{color:t.muted}}>No upcoming home fixtures found.</Text>}
   </View>}
  </>:<Text style={{color:t.muted}}>Club setup unavailable for this account.</Text>}
  {value.message?<Text accessibilityRole="alert" style={{color:t.muted}}>{value.message}</Text>:null}
  <Text style={{color:t.muted}}>Venue and verifier enrollment requires separate HoopCheck approval.</Text>
  <Button secondary onPress={()=>router.push("/account/support")}>Contact support</Button>
 </ScrollView>;
}
