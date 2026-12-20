import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import {useCallback,useEffect,useRef,useState} from "react";
import { ScrollView, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Stack,useFocusEffect,useLocalSearchParams,useRouter} from "expo-router";
import {CurrentTeamPicker} from "../../components/CurrentTeamPicker";
import {useNetwork} from "../../src/native/network";
import {saveOwnSignupCurrentTeam} from "../../src/native/signupCurrentTeam";
import {SafeAreaView} from "react-native-safe-area-context";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {supabase} from "../../src/lib/supabase";
import {VerifiedClubChanges} from "../../components/VerifiedClubChanges";
import {VerifiedClubRoster} from "../../components/VerifiedClubRoster";
import {nativeVerifiedRosterEnabled} from "../../src/native/verifiedClubRoster";
import {nativeCareerClaimsEnabled,requestCareer,careerTimeline,careerHistoryPage,confirmCareerClaim,verifiedCareerPassport,verifiedClubReviewLinks,type Club,type History,type DirectoryClub} from "../../src/native/careerClaims";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {readOwnProfile,type OwnProfile} from "../../src/native/profileEditor";
import {countryFlag} from "../../src/countryFlag";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
export default function CareerClaimsScreen(){
 const t=useEntryTheme(),{account,loading}=useNativeAccount(),router=useRouter();
 const setup=useLocalSearchParams<{setup?:string}>().setup==="1";
 const [teamSaving,setTeamSaving]=useState(false);
 const finishSetup=setup?()=>router.replace("/dashboard"):undefined;
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:t.background}}>
  <Stack.Screen options={{title:"Career Passport"}}/>
  {loading&&!account?<Text style={{color:t.muted,padding:16}}>Checking account…</Text>:account?.user.accountType!=="player"?<Text style={{color:t.muted,padding:16}}>Career Passport is available to signed-in players.</Text>:nativeCareerClaimsEnabled?<Intake key={account.user.id} userId={account.user.id} finishSetup={finishSetup} teamSaving={teamSaving} setTeamSaving={setTeamSaving}/>:<ScrollView contentContainerStyle={{padding:16,paddingBottom:100,gap:12}}><CurrentCareerPassport key={account.user.id} owner={account.user.id} setup={setup} onSaving={setTeamSaving}/>{nativeVerifiedRosterEnabled?<VerifiedClubRoster/>:null}<Text style={{color:t.muted}}>Past-team claims are unavailable in this build. You can add them later when available.</Text>{finishSetup?<Button secondary disabled={teamSaving} onPress={finishSetup}>Continue to HoopCheck</Button>:null}</ScrollView>}
 </SafeAreaView>;
}
function CurrentCareerPassport({owner,setup=false,onSaving}:{owner:string;setup?:boolean;onSaving?:(value:boolean)=>void}){
 const t=useEntryTheme(),router=useRouter(),{offline}=useNetwork();
 const saveRequest=useRef<AbortController|null>(null);
 const [savingTeam,setSavingTeam]=useState(false),[saveStatus,setSaveStatus]=useState("");
 const [profile,setProfile]=useState<OwnProfile|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useFocusEffect(useCallback(()=>{
  let current=true;
  setFailed(false);
  void readOwnProfile(supabase,owner).then(value=>{
   if(!current)return;
   if(value.id!==owner||value.account_type!=="player")throw Error("Player profile unavailable.");
   setProfile(value);
  }).catch(()=>{if(current){setProfile(null);setFailed(true);}});
  return()=>{current=false;saveRequest.current?.abort();saveRequest.current=null;setSavingTeam(false);onSaving?.(false);};
 },[owner,attempt,onSaving]));
 async function chooseInitialTeam(team:string){
  if(!setup||!profile||profile.current_team||profile.free_agent||saveRequest.current||offline)return;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  saveRequest.current=controller;setSavingTeam(true);onSaving?.(true);setSaveStatus("");
  try{
   const saved=await awaitAbortable(()=>saveOwnSignupCurrentTeam(supabase,owner,team,controller.signal,readOwnProfile),controller.signal,"Current team could not be confirmed.");
   if(saveRequest.current===controller){
    setProfile(saved);setSaveStatus("Current team saved as self-reported. This doesn’t add you to the club’s official roster or unlock reviews.");
   }
  }catch{
   if(saveRequest.current===controller)setSaveStatus("Current team could not be confirmed. Reopen career history to check what was saved before trying again.");
  }finally{
   clearTimeout(timeout);
   if(saveRequest.current===controller){saveRequest.current=null;setSavingTeam(false);onSaving?.(false);}
  }
 }
 const nationality=profile?.nationality;
 return <GlassCard style={{gap:10}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>My Career Passport</Text>
  {profile ? <>
   <Text style={{color:t.foreground,fontWeight:"700"}}>{[countryFlag(nationality),profile.display_name || profile.username].filter(Boolean).join(" ")}</Text>
   <Text style={{color:t.foreground}}>{profile.free_agent?"Free agent":profile.current_team||"Current team not set"}</Text>
   <Text style={{color:t.muted}}>Current team is self-reported.</Text>
   {profile.position?<Text style={{color:t.muted}}>Position · {profile.position}</Text>:null}
  </> : <Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{failed?"Your career details couldn’t load.":"Loading career details…"}</Text>}
  {failed?<Button secondary onPress={()=>setAttempt(value=>value+1)}>Retry career details</Button>:null}
  {setup&&profile&&!profile.current_team&&!profile.free_agent?<View style={{gap:8}}>
   <Text style={{color:t.muted}}>Pick your current team to save it on your HoopCheck profile. You can skip this if you aren’t on a team.</Text>
   <CurrentTeamPicker disabled={savingTeam} offline={offline} currentTeam="" onSelect={name=>void chooseInitialTeam(name)}/>
  </View>:null}
  {saveStatus?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{saveStatus}</Text>:null}
  <Button disabled={savingTeam} onPress={()=>router.push({pathname:"/account/edit",params:{section:"career"}})}>Choose or edit current team</Button>
  <Button secondary onPress={()=>router.push({pathname:"/players/[id]",params:{id:owner,section:"passport"}})}>View my Passport</Button>
  <Button secondary onPress={()=>router.push("/account/verification")}>Verification Center</Button>
 </GlassCard>;
}
function Intake({userId,finishSetup,teamSaving,setTeamSaving}:{userId:string;finishSetup?:()=>void;teamSaving:boolean;setTeamSaving:(value:boolean)=>void}){
 const t=useEntryTheme(),router=useRouter();
 const [name,setName]=useState(""),[season,setSeason]=useState(""),[category,setCategory]=useState<"mens"|"womens">("mens");
 const [country,setCountry]=useState(""),[city,setCity]=useState(""),[league,setLeague]=useState(""),[division,setDivision]=useState("");
 const [results,setResults]=useState<Club[]>([]),[searched,setSearched]=useState(false),[more,setMore]=useState(false),[missing,setMissing]=useState(false),[offset,setOffset]=useState(0);
 const [directoryResults,setDirectoryResults]=useState<DirectoryClub[]>([]);
 const [history,setHistory]=useState<History|null>(null),[historyOffset,setHistoryOffset]=useState(0),[historyError,setHistoryError]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const active=useRef(false),lock=useRef(false),version=useRef(0);
 const requests=useRef(new Set<AbortController>());
 const cancelRequests=()=>{for(const controller of requests.current)controller.abort();requests.current.clear();};
 const [sessionInvalidated,setSessionInvalidated]=useState(false);
 async function api<T>(path:"claims"|"historical-clubs",options:{query?:URLSearchParams;body?:object}={}){
  const epoch=version.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  requests.current.add(controller);
  const interrupted=options.body?"Claim confirmation interrupted. Reload saved claims before retrying.":"Career history did not finish loading.";
  try{
   const {data:{session},error:sessionError}=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,interrupted);
   if(sessionError||!session?.access_token||!active.current||epoch!==version.current||session?.user.id!==userId)throw Error("Your session changed.");
   const data=await requestCareer<T>(origin,session.access_token,path,{...options,signal:controller.signal},firstPartyJsonFetch);
   const after=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,interrupted);
   if(controller.signal.aborted||after.error||!active.current||epoch!==version.current||after.data.session?.user.id!==userId||after.data.session.access_token!==session.access_token)throw Error("Your session changed.");
   return data;
  }finally{clearTimeout(timer);requests.current.delete(controller);}
 }
 async function refresh(page=0){
  try{const data=await api<History>("claims",{query:careerHistoryPage(page)});if(active.current){setHistory(data);setHistoryOffset(page);setHistoryError("");return data;}return null;}
  catch{if(active.current){setHistoryError("Saved claims could not load.");}return null;}
 }
 useEffect(()=>{
  active.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==userId){active.current=false;version.current++;setSessionInvalidated(true);cancelRequests();setHistory(null);setResults([]);setDirectoryResults([]);setSearched(false);setMore(false);setOffset(0);setMissing(false);setName("");setSeason("");setCountry("");setCity("");setLeague("");setDivision("");setCategory("mens");setMessage("");setError("");setHistoryError("");setBusy(false);}
  });
  void refresh();return()=>{active.current=false;version.current++;cancelRequests();subscription.unsubscribe();};
 // The parent remounts this component on account changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[userId]);
 async function perform(action:()=>Promise<void>){
  if(lock.current)return;if(!active.current)return;lock.current=true;setBusy(true);setError("");setMessage("");
  try{await action();}catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to complete the request.");}finally{lock.current=false;if(active.current)setBusy(false);}
 }
 function reset(){setResults([]);setDirectoryResults([]);setSearched(false);setMore(false);setOffset(0);setMessage("");setError("");}
 async function search(nextOffset=0){await perform(async()=>{setResults([]);setDirectoryResults([]);setSearched(false);const data=await api<{results:Club[];hasMore:boolean;directoryResults?:DirectoryClub[]}>("historical-clubs",{query:new URLSearchParams({q:name,season,basketballType:category,offset:String(nextOffset)})});setResults(data.results);setDirectoryResults(data.directoryResults||[]);setOffset(nextOffset);setMore(data.hasMore);setSearched(true);});}
 async function save(body:object){await perform(async()=>{const ack=await api<{id:string;kind:string;status:string}>("claims",{body});const saved=await refresh();if(!confirmCareerClaim(body,ack,saved))throw Error("Claim could not be confirmed. Reload saved history before retrying.");setMessage("Saved privately. Verification is pending; reviews are not unlocked.");});}
 const label=(row:{season_start_year:number;season_end_year:number})=>row.season_start_year===row.season_end_year?String(row.season_start_year):row.season_start_year+"–"+row.season_end_year;
 const field=(title:string,value:string,change:(v:string)=>void,maxLength=100,placeholder="")=><View style={{gap:5}}><Text style={{color:t.foreground,fontWeight:"600"}}>{title}</Text><TextInput accessibilityLabel={title} value={value} onChangeText={change} editable={!busy} maxLength={maxLength} placeholder={placeholder} placeholderTextColor={t.muted} style={{...t.type.ui,...t.type.body,minHeight:t.touch.prominent,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.hero.radius,padding:t.spacing.md,color:t.foreground,backgroundColor:t.input}}/></View>;
 if(sessionInvalidated)return <Text accessibilityRole="alert" style={{color:t.muted,padding:16}}>Your session changed. Reopen career history.</Text>;
 const passport=history?verifiedCareerPassport(history.claims,history.hasMore||historyOffset>0):null;
 const reviewClubs=history?verifiedClubReviewLinks(history.claims):[];
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:t.spacing.lg,paddingBottom:110,gap:t.spacing.lg,maxWidth:680,width:"100%",alignSelf:"center"}}>
  <CurrentCareerPassport owner={userId} setup={Boolean(finishSetup)} onSaving={setTeamSaving}/>
  <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>{finishSetup?"Past teams (optional)":"Your playing history"}</Text>
  {finishSetup?<><Text style={{color:t.muted}}>Add the club and the season you actually played. HoopCheck requires independent verification and checks existing review eligibility separately.</Text><Button secondary disabled={busy||teamSaving} onPress={finishSetup}>Continue to HoopCheck</Button></>:null}
  <VerifiedClubRoster/>
  {reviewClubs.length ? <View style={{gap:8,padding:t.spacing.md,backgroundColor:t.accentSurface,borderRadius:t.radius.card}}>
    <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Review a club you played for</Text>
    <Text style={{...t.type.body,color:t.foreground}}>Choose one of your verified clubs. HoopCheck checks which seasons you can review before you can write.</Text>
    {reviewClubs.map(club=><Button key={club.directory+":"+club.id} secondary accessibilityLabel={"Open player reviews for "+club.name+(club.directory==="women"?" (women’s)":" (men’s)")} onPress={()=>router.push({pathname:club.directory==="women"?"/womens/[id]":"/teams/[id]",params:{id:club.id,tab:"reviews"}})}>{club.name+" · "+(club.directory==="women"?"Women’s":"Men’s")}</Button>)}
  </View> : null}
  <Text style={{color:t.muted}}>Search by the club name and season you played, including renamed, relegated or archived clubs. Claims are private and require separate verification.</Text>
  <View style={{flexDirection:"row",gap:8}}><Button secondary={category!=="mens"} disabled={busy} onPress={()=>{setCategory("mens");reset();}}>Men’s</Button><Button secondary={category!=="womens"} disabled={busy} onPress={()=>{setCategory("womens");reset();}}>Women’s</Button></View>
  {field("Team name at the time",name,v=>{setName(v);reset();},160)}
  {field("Season",season,v=>{setSeason(v);reset();},24,"2023-24")}
  <Button disabled={busy||name.trim().length<2||!season.trim()} onPress={()=>void search()}>Search historical teams</Button>
  {searched?<View style={{gap:10}}>{results.length?results.map(row=><View key={row.id} style={{gap:5,paddingVertical:8,borderBottomWidth:1,borderColor:t.border}}><Text style={{color:t.foreground,fontWeight:"800"}}>{row.historical_name}</Text><Text style={{color:t.muted}}>{[row.historical_league,row.historical_division,row.historical_country,row.club_state==="archived"?"Archived":row.club_state==="renamed"?"Renamed":""].filter(Boolean).join(" · ")}</Text><Button secondary disabled={busy} onPress={()=>void save({kind:"claim",id:row.team_id||row.womens_team_id,source:row.team_id?"teams":"womens_teams",season})}>Add pending claim</Button></View>):<Text style={{color:t.muted}}>No exact historical match.</Text>}{directoryResults.length>0?<View style={{gap:8}}><Text style={{color:t.muted}}>Current directory matches (not verified for this season)</Text>{directoryResults.map(row=><View key={row.source+":"+row.id} style={{gap:5}}><Text style={{color:t.foreground,fontWeight:"800"}}>{row.name}</Text><Text style={{color:t.muted}}>{[row.league_name,row.country].filter(Boolean).join(" · ")}</Text><Button secondary disabled={busy} onPress={()=>void save({kind:"claim",id:row.id,source:row.source,season})}>Add pending claim</Button></View>)}</View>:null}<Button secondary disabled={busy||offset===0} onPress={()=>void search(Math.max(0,offset-30))}>Previous results</Button><Button secondary disabled={busy||!more} onPress={()=>void search(offset+30)}>Next results</Button>{offset>=3000?<Text style={{color:t.muted}}>Search limit reached. Refine the name.</Text>:null}</View>:null}
  <Button secondary disabled={busy} onPress={()=>setMissing(v=>!v)}>{missing?"Hide club request":"Team not listed? Request a club"}</Button>
  {missing?<View style={{gap:10}}>{field("Country",country,setCountry)}{field("City (optional)",city,setCity)}{field("League at the time",league,setLeague,160)}{field("Division (optional)",division,setDivision)}<Button disabled={busy||!name.trim()||!country.trim()||!league.trim()||!season.trim()} onPress={()=>void save({kind:"missing_club",name,country,city,league,division,basketballType:category,season})}>Request historical club</Button></View>:null}
  {busy?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Working…</Text>:null}{error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{error}</Text>:null}{message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
  {passport?<View style={{gap:t.spacing.md,padding:t.spacing.md,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.card.radius}}>
   <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>My Career Passport</Text>
   <Text style={{color:t.muted}}>Private summary of separately verified club-season records. Pending or revoked claims do not count. This is not a government passport.</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:14}}>{[{label:"Verified clubs",value:passport.clubs},{label:"Club-season records",value:passport.seasons},{label:"Recorded countries",value:passport.countries.length}].map(item=><View key={item.label} style={{flexGrow:1,minWidth:88,gap:4}}><Text style={{color:t.foreground,fontSize:22,fontWeight:"800"}}>{item.value}</Text><Text style={{color:t.muted}}>{item.label}</Text></View>)}</View>
   {passport.countries.length?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{passport.countries.map(country=><View key={country} style={{padding:8,borderWidth:1,borderColor:t.border,borderRadius:10,maxWidth:"100%"}}><Text style={{color:t.foreground,fontWeight:"700"}}>{[countryFlag(country),country].filter(Boolean).join(" ")}</Text></View>)}</View>:<Text style={{color:t.muted}}>No verified country records to display.</Text>}
   {passport.partial||passport.unresolved>0?<Text style={{color:t.muted}}>This summary is incomplete. Some historical records or labels are unavailable.</Text>:null}
  </View>:null}
  {history?<VerifiedClubChanges claims={history.claims} partial={history.hasMore||historyOffset>0}/>:null}
  <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Saved career claims</Text>
  {historyError?<><Text style={{color:t.muted}}>{historyError}</Text><Button secondary disabled={busy} onPress={()=>void perform(async()=>{await refresh(historyOffset);})}>Retry history</Button></>:null}
  {history?<>{!history.claims.length&&!history.missingClubs.length?<Text style={{color:t.muted}}>No claims yet.</Text>:null}{careerTimeline(history.claims).map(row=><View key={row.id} style={{gap:4,paddingVertical:8,borderBottomWidth:1,borderColor:t.border}}><Text style={{color:t.foreground,fontWeight:"800"}}>{row.name}</Text><Text style={{color:t.muted}}>{row.detail}</Text><Text style={{color:t.foreground}}>{row.status}</Text></View>)}{history.missingClubs.map(row=><Text key={row.id} style={{color:t.foreground}}>{row.historical_name} · {label(row)} · {row.status}</Text>)}{historyOffset>0||history.hasMore?<View style={{gap:t.spacing.sm}}><Button secondary disabled={busy||historyOffset===0} onPress={()=>void perform(async()=>{await refresh(historyOffset-100);})}>Newer claims</Button><Button secondary disabled={busy||!history.hasMore} onPress={()=>void perform(async()=>{await refresh(historyOffset+100);})}>Older claims</Button></View>:null}</>:null}
 </ScrollView>;
}
