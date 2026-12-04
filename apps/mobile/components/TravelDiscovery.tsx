import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {NATIVE2_ENABLED} from "../src/lib/native2/contracts";
import {matchingTravelLabels,travelDirectorySelection,type TravelDirectoryKind} from "../src/native/travelDiscovery";
import {readTeamFacets,teamDirectoryQuery,TEAM_PAGE_SIZE} from "../src/native/teamDirectory";
import {readLeagueCountries,leagueDirectoryQuery} from "../src/native/leagueDirectory";
import {readWithDeadline} from "../src/native/readDeadline";

type Row={id:string;name:string;country:string|null};
const choices:readonly {key:TravelDirectoryKind;label:string}[]=[
 {key:"mens-teams",label:"Men’s teams"},{key:"womens-teams",label:"Women’s teams"},
 {key:"mens-leagues",label:"Men’s leagues"},{key:"womens-leagues",label:"Women’s leagues"},
];
export function TravelDiscovery({countryCode}:{countryCode:string}){
 const t=useEntryTheme(),router=useRouter();
 const [kind,setKind]=useState<TravelDirectoryKind|null>(null),[labels,setLabels]=useState<string[]|null>(null),[label,setLabel]=useState("");
 const [rows,setRows]=useState<Row[]>([]),[partial,setPartial]=useState(false),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const request=useRef<{controller:AbortController;timer:ReturnType<typeof setTimeout>}|null>(null);
 function cancel(){if(request.current){request.current.controller.abort();clearTimeout(request.current.timer);request.current=null;}}
 useEffect(()=>()=>{cancel();},[]);
 function begin(){cancel();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);const current={controller,timer};request.current=current;setBusy(true);setError("");return current;}
 function finish(current:NonNullable<typeof request.current>){clearTimeout(current.timer);current.controller.abort();if(request.current===current){request.current=null;setBusy(false);}}
 async function choose(next:TravelDirectoryKind){
  if(!NATIVE2_ENABLED.travelMode)return;
  const current=begin();setKind(next);setLabels(null);setLabel("");setRows([]);setOffset(0);setMore(false);setPartial(false);
  const {women,league}=travelDirectorySelection(next);
  try{
   const result=await readWithDeadline(async()=>league?await readLeagueCountries(supabase,current.controller.signal,women):await readTeamFacets(supabase,women,current.controller.signal),15000);
   if(request.current!==current)return;
   if(current.controller.signal.aborted)throw Error("Timed out");
   const names=result.countries.map(value=>typeof value==="string"?value:value.country);
   setLabels(matchingTravelLabels(countryCode,names));setPartial(!result.complete);
  }catch{if(request.current===current)setError("Could not load country labels. Choose a directory to retry.");}
  finally{finish(current);}
 }
 async function load(selected:string,start:number){
  if(!NATIVE2_ENABLED.travelMode||!kind||!labels?.includes(selected))return;
  const current=begin();setLabel(selected);setRows([]);setMore(false);setOffset(start);
  const {women,league}=travelDirectorySelection(kind);
  try{
   const query=league?leagueDirectoryQuery(supabase,"",start,selected,women):teamDirectoryQuery(supabase,women,"",start,{country:selected,league:""});
   const result=await readWithDeadline(async()=>await query.abortSignal(current.controller.signal),15000);
   if(request.current!==current)return;
   if(result.error||!Array.isArray(result.data)||current.controller.signal.aborted)throw Error("Directory unavailable");
   const verified:Row[]=result.data.flatMap(row=>typeof row.id==="string"&&typeof row.name==="string"&&row.country===selected?[{id:row.id,name:row.name,country:row.country}]:[]);
   setRows(verified.slice(0,TEAM_PAGE_SIZE));setMore(result.data.length>TEAM_PAGE_SIZE);
  }catch{if(request.current===current)setError("Could not load the selected directory. Try again.");}
  finally{finish(current);}
 }
 if(!NATIVE2_ENABLED.travelMode)return null;
 return <GlassCard>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:20,fontWeight:"800"}}>Basketball in {countryCode}</Text>
  <Text style={{color:t.muted}}>Browse public teams and leagues in your manually selected country. This is not a location check-in.</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{choices.map(choice=><Button key={choice.key} secondary disabled={busy} onPress={()=>void choose(choice.key)}>{choice.label}</Button>)}</View>
  {labels?.length?<View style={{gap:8}}><Text style={{color:t.foreground,fontWeight:"700"}}>Select a catalog country label</Text>{labels.map(value=><Button key={value} secondary disabled={busy} onPress={()=>void load(value,0)}>{value}</Button>)}</View>:labels?<Text style={{color:t.muted}}>No matching country label in the available catalog.</Text>:null}
  {partial?<Text style={{color:t.muted}}>Country label scan is bounded and may be incomplete.</Text>:null}
  {busy?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Loading directory…</Text>:null}
  {error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{error}</Text>:null}
  {label&&!busy&&!error?<><Text style={{color:t.foreground,fontWeight:"700"}}>{label} · page {Math.floor(offset/TEAM_PAGE_SIZE)+1}</Text>
   {rows.length?rows.map(row=><Button key={row.id} secondary onPress={()=>{if(!kind)return;const {women,league}=travelDirectorySelection(kind);const pathname=league?(women?"/womens/leagues/[id]":"/leagues/[id]"):(women?"/womens/[id]":"/teams/[id]");router.push({pathname,params:{id:row.id}});}}>{row.name}</Button>):<Text style={{color:t.muted}}>No results on this page.</Text>}
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{offset>0?<Button secondary onPress={()=>void load(label,Math.max(0,offset-TEAM_PAGE_SIZE))}>Previous</Button>:null}{more?<Button secondary onPress={()=>void load(label,offset+TEAM_PAGE_SIZE)}>Next</Button>:null}</View>
  </>:null}
 </GlassCard>;
}
