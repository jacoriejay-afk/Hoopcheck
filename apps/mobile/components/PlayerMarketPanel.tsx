import {useEffect,useRef,useState} from "react";
import {ScrollView,Text,View,Switch} from "react-native";
import {useEntryTheme} from "../src/theme";
import {Button,GlassCard,Input} from "../src/primitives";
import {type MarketTransport,type MarketJob,type MarketPlayer,type MarketApplication,marketStatusLabel,canWithdraw,validMarketId,normalizeRegions,validAvailability,marketPageSize} from "../../../lib/player-market/player-market-client";
type Tab="jobs"|"players"|"applications"|"availability";
export function PlayerMarketPanel({transport,canPlay,canRecruit}:{transport:MarketTransport;canPlay:boolean;canRecruit:boolean}){
 const t=useEntryTheme();
 const [tab,setTab]=useState<Tab>("jobs"),[position,setPosition]=useState(""),[region,setRegion]=useState(""),[offset,setOffset]=useState(0);
 const [jobs,setJobs]=useState<MarketJob[]>([]),[players,setPlayers]=useState<MarketPlayer[]>([]),[applications,setApplications]=useState<MarketApplication[]>([]);
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[more,setMore]=useState(false);
 const [consent,setConsent]=useState<string[]>([]),[from,setFrom]=useState(""),[days,setDays]=useState("30"),[regions,setRegions]=useState("");
 const [revision,setRevision]=useState(0),lock=useRef(false);
 useEffect(()=>{let active=true;const abort=new AbortController();
  setLoading(tab!=="availability");setError("");setJobs([]);setPlayers([]);setApplications([]);setConsent([]);setMore(false);
  async function load(){try{
   if(tab==="jobs"){const r=await transport<MarketJob[]>({action:"jobs",position,offset},abort.signal);if(!active)return;if(r.ok){setJobs(r.data);setMore(r.data.length===marketPageSize);}else setError(r.error);}
   else if(tab==="players"){const r=await transport<MarketPlayer[]>({action:"discover",position,region,offset},abort.signal);if(!active)return;if(r.ok){setPlayers(r.data);setMore(r.data.length===marketPageSize);}else setError(r.error);}
   else if(tab==="applications"&&canPlay){const r=await transport<MarketApplication[]>({action:"my_applications"},abort.signal);if(!active)return;if(r.ok)setApplications(r.data);else setError(r.error);}
  }catch{if(active)setError("Player Market could not be loaded. Try again.");}finally{if(active)setLoading(false);}}
  const timer=setTimeout(()=>void load(),200);
  return()=>{active=false;clearTimeout(timer);abort.abort();};
 },[transport,tab,position,region,offset,revision,canPlay]);
 async function mutate(op:Parameters<MarketTransport>[0],message:string){if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");
  try{const r=await transport(op);if(r.ok){setNotice(message);setRevision(v=>v+1);}else setError(r.error);}catch{setError("Request failed. Refresh before retrying.");}finally{lock.current=false;setBusy(false);}}
 const label={color:t.foreground,fontSize:16};const muted={color:t.muted,fontSize:14};
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12,backgroundColor:t.background}}>
 <Text accessibilityRole="header" style={{...label,fontSize:28,fontWeight:"700"}}>Player Market</Text>
 <Text style={muted}>Discover available players and verified basketball opportunities.</Text>
 <View style={{gap:8}}>{([["jobs","Job board"],["players","Free agents"],...(canPlay?[["applications","Applications"],["availability","Open to offers"]]:[])] as [Tab,string][]).map(([key,title])=><Button key={key} secondary={tab!==key} onPress={()=>{setTab(key);setOffset(0);setNotice("");}}>{title}</Button>)}</View>
 {(tab==="jobs"||tab==="players")&&<Input value={position} maxLength={40} placeholder="Position (e.g. PG)" accessibilityLabel="Filter by position" onChangeText={v=>{setPosition(v);setOffset(0);}}/>}
 {tab==="players"&&<Input value={region} maxLength={80} placeholder="Preferred region" accessibilityLabel="Filter by region" onChangeText={v=>{setRegion(v);setOffset(0);}}/>}
 {error?<Text accessibilityRole="alert" style={label}>{error}</Text>:null}{notice?<Text accessibilityLiveRegion="polite" style={label}>{notice}</Text>:null}{loading?<Text style={muted}>Loading market…</Text>:null}
 {!loading&&!error&&tab==="jobs"&&<>{!jobs.length?<Text style={muted}>No verified opportunities found.</Text>:null}{jobs.map(j=><GlassCard key={j.id}><Text accessibilityRole="header" style={label}>{j.title}</Text><Text style={muted}>{j.team_name} · {j.country||"Country not listed"} · {j.position}</Text><Text style={label}>{j.description}</Text><Text style={muted}>Deadline: {j.deadline}</Text><Button secondary disabled={busy||!validMarketId(j.id)} onPress={()=>void mutate({action:"save_job",jobId:j.id,save:true},"Opportunity saved.")}>Save opportunity</Button>{canPlay&&<><Text style={muted}>I consent to sharing my recruiting profile with this recruiter.</Text><Switch accessibilityLabel="Consent to share recruiting profile" value={consent.includes(j.id)} onValueChange={v=>setConsent(prev=>v?[...prev,j.id]:prev.filter(id=>id!==j.id))}/><Button disabled={busy||!consent.includes(j.id)||!validMarketId(j.id)} onPress={()=>void mutate({action:"apply",jobId:j.id,shareConsent:true},"Application submitted.")}>Apply</Button></>}</GlassCard>)}</>}
 {!loading&&!error&&tab==="players"&&<>{!players.length?<Text style={muted}>No eligible available players found.</Text>:null}{players.map(p=><GlassCard key={p.player_id}><Text style={label}>{p.display_name||p.username||"Player"}</Text><Text style={muted}>{p.position||"Position not listed"} · {p.years_pro??"—"} years pro</Text><Text style={muted}>Available from {p.available_from} · Self-reported</Text>{canRecruit&&<Button secondary disabled={busy||!validMarketId(p.player_id)} onPress={()=>void mutate({action:"save_player",playerId:p.player_id,save:true},"Player saved.")}>Save player</Button>}</GlassCard>)}</>}
 {!loading&&!error&&tab==="applications"&&canPlay&&<>{!applications.length?<Text style={muted}>No applications yet.</Text>:null}{applications.map(a=><GlassCard key={a.id}><Text style={label}>{marketStatusLabel(a.status)}</Text><Text style={muted}>{a.submitted_at}</Text>{canWithdraw(a.status)&&<Button secondary disabled={busy||!validMarketId(a.id)} onPress={()=>void mutate({action:"withdraw",applicationId:a.id},"Application withdrawn.")}>Withdraw</Button>}</GlassCard>)}</>}
 {tab==="availability"&&canPlay&&<GlassCard><Text style={label}>Open to offers</Text><Text style={muted}>Opt in for up to 90 days. Public profile visibility still applies.</Text><Input accessibilityLabel="Available from YYYY-MM-DD" placeholder="YYYY-MM-DD" value={from} maxLength={10} onChangeText={setFrom}/><Input accessibilityLabel="Consent duration in days" keyboardType="number-pad" maxLength={2} value={days} onChangeText={setDays}/><Input accessibilityLabel="Preferred regions comma separated" placeholder="Preferred regions" maxLength={960} value={regions} onChangeText={setRegions}/><Button disabled={busy} onPress={()=>{const list=normalizeRegions(regions);if(!validAvailability(Number(days),list,from)){setError("Enter a valid date and duration.");return;}void mutate({action:"set_availability",days:Number(days),regions:list,from},"Availability updated.");}}>Opt in</Button><Button secondary disabled={busy} onPress={()=>void mutate({action:"set_availability",days:0,regions:[],from:null},"Availability removed.")}>Opt out</Button></GlassCard>}
 {(tab==="jobs"||tab==="players")&&!loading&&!error&&<><Button secondary disabled={offset===0} onPress={()=>setOffset(v=>Math.max(0,v-marketPageSize))}>Previous</Button><Button secondary disabled={!more} onPress={()=>setOffset(v=>v+marketPageSize)}>Next</Button></>}
 </ScrollView>;
}
