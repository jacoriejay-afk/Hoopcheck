import {recruitingBoard,recruitingBoardCopy,formatBoardCounts} from "../../../lib/player-market/recruiting-board";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {useEffect,useRef,useState} from "react";
import {ScrollView,Text,View} from "react-native";
import {Button,GlassCard,Input} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {type MarketTransport,type MarketRecruiterTeam,type MarketRecruiterJob,type MarketRecruiterApplicant,marketStatusLabel,marketPageSize,validRecruiterPage,marketNextPageAllowed,confirmRecruiterMutation} from "../../../lib/player-market/player-market-client";
export function RecruiterMarketPanel({transport,direction="ltr",showPremiumBoard=false}:{transport:MarketTransport;direction?:"ltr"|"rtl";showPremiumBoard?:boolean}){
 const t=useEntryTheme(),label={color:t.foreground,fontSize:16},muted={color:t.muted,fontSize:14};
 const {language}=useNativeLanguage();
 const boardText=recruitingBoardCopy(language);
 const [teams,setTeams]=useState<MarketRecruiterTeam[]>([]),[jobs,setJobs]=useState<MarketRecruiterJob[]>([]),[applicants,setApplicants]=useState<MarketRecruiterApplicant[]>([]);
 const [team,setTeam]=useState(""),[title,setTitle]=useState(""),[position,setPosition]=useState(""),[description,setDescription]=useState(""),[deadline,setDeadline]=useState(""),[selected,setSelected]=useState("");
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const [boardClock,setBoardClock]=useState(0);
 const locked=useRef(false),mutationRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{mutationRequest.current?.abort();mutationRequest.current=null;locked.current=false;},[transport]);
 const [jobOffset,setJobOffset]=useState(0),[applicantOffset,setApplicantOffset]=useState(0);
 useEffect(()=>{let live=true;const controller=new AbortController();setLoading(true);setTeams([]);setJobs([]);setApplicants([]);setError("");
 async function load(){try{
  const [a,b]=await Promise.all([transport<MarketRecruiterTeam[]>({action:"recruiter_teams"},controller.signal),transport<MarketRecruiterJob[]>({action:"recruiter_jobs",offset:jobOffset},controller.signal)]);
  if(!live)return;
  if(!a.ok||!b.ok){setError(!a.ok?a.error:!b.ok?b.error:"Unavailable");return;}
  if(!validRecruiterPage(b.data))throw Error("Invalid opportunity page");
  let rows:MarketRecruiterApplicant[]=[];
  if(selected&&b.data.some(job=>job.id.toLowerCase()===selected.toLowerCase())){
   const c=await transport<MarketRecruiterApplicant[]>({action:"recruiter_applicants",jobId:selected,offset:applicantOffset},controller.signal);
   if(!live)return;if(!c.ok){setError(c.error);return;}
   if(!validRecruiterPage(c.data,selected))throw Error("Invalid applicant scope");
   rows=c.data;
  }else if(selected){setSelected("");setApplicantOffset(0);}
  if(live){setTeams(a.data);setJobs(b.data);setApplicants(rows);setBoardClock(Date.now());}
 }catch{if(live)setError("Recruiter HQ unavailable. Refresh and check status.");}finally{if(live)setLoading(false);}}void load();return()=>{live=false;controller.abort();};},[transport,selected,revision,jobOffset,applicantOffset]);
 function selectJob(id:string){if(busy||!jobs.some(j=>j.id===id))return;setApplicantOffset(0);setSelected(id);}
 function changeJobPage(step:-1|1){if(busy)return;setSelected("");setApplicantOffset(0);setJobOffset(n=>Math.max(0,n+step*marketPageSize));}
 function changeApplicantPage(step:-1|1){if(busy||!selected)return;setApplicantOffset(n=>Math.max(0,n+step*marketPageSize));}
 async function mutate(op:Parameters<MarketTransport>[0],message:string){
  if(locked.current||loading||error)return;locked.current=true;const c=new AbortController();mutationRequest.current=c;setBusy(true);setError("");setNotice("");
  try{
   const result=await confirmRecruiterMutation(transport,op,{jobOffset,applicantOffset,selected,jobs,applicants},c.signal);
   if(mutationRequest.current!==c||c.signal.aborted)return;
   if(result.ok){
    setNotice(result.data==="acknowledged"?"Closure acknowledged. Closed applicants are not returned by the private list; persisted closure cannot be verified here.":message);
    if(op.action==="draft_job"){setSelected("");setApplicantOffset(0);setJobOffset(0);setTitle("");setPosition("");setDescription("");setDeadline("");}
    setRevision(v=>v+1);
   }else setError(result.error);
  }finally{if(mutationRequest.current===c){mutationRequest.current=null;locked.current=false;setBusy(false);}}
 }
 function saveDraft(){const stamp=Date.parse(deadline+"T23:59:59Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==deadline||stamp<=Date.now()||!teams.some(x=>x.team_id===team)||title.trim().length<3||!position.trim()||!description.trim()){setError("Complete the required fields and choose a future UTC deadline.");return;}void mutate({action:"draft_job",teamId:team,title,position,description,deadline:new Date(stamp).toISOString()},"Draft saved for review.");}
 const board=showPremiumBoard&&!loading&&!error?recruitingBoard(teams,jobs,selected,applicants,boardClock):null;
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{direction,padding:16,paddingBottom:32,gap:12,width:"100%",maxWidth:760,alignSelf:"center",backgroundColor:t.background}}>
 <View style={{backgroundColor:t.entityHero.background,borderRadius:16,padding:18,gap:8,borderBottomWidth:3,borderBottomColor:t.button,overflow:"hidden"}}><View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:"absolute",end:-38,top:-52,width:162,height:162,borderRadius:81,borderWidth:1,borderColor:t.accentSoft,opacity:.25}}/><Text style={{color:t.accentSoft,fontWeight:"800",fontSize:11,letterSpacing:2}}>CLUB RECRUITMENT</Text><Text accessibilityRole="header" style={{...t.type.display,color:t.entityHero.ink}}>Recruiter HQ</Text><Text style={{...muted,color:t.entityHero.muted}}>Authorized teams only. New vacancies remain drafts until verification and moderation.</Text></View>
 {error?<><Text accessibilityRole="alert" style={label}>{error}</Text><Button secondary disabled={busy} onPress={()=>setRevision(v=>v+1)}>Refresh and check status</Button></>:null}{notice?<Text accessibilityLiveRegion="polite" style={label}>{notice}</Text>:null}{loading?<Text style={muted}>Loading…</Text>:null}
 {board?<GlassCard style={{gap:8}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{boardText.title}</Text>
  <Text style={muted}>{formatBoardCounts(boardText.opportunities,{active:board.active,drafts:board.drafts},language)}</Text>
  {board.dueSoon.length?<><Text style={label}>{boardText.deadlines}</Text>{board.dueSoon.map(job=><Button secondary key={job.id} disabled={busy} onPress={()=>selectJob(job.id)}>{`${job.position} · ${job.title} · ${new Date(job.deadline).toLocaleDateString(language)}`}</Button>)}</>:<Text style={muted}>{boardText.empty}</Text>}
  {board.selectedTitle?<Text style={muted}>{board.selectedTitle}: {formatBoardCounts(boardText.applicants,board.stages,language)}</Text>:null}
 </GlassCard>:null}
 {!loading&&!error&&<><GlassCard style={{gap:12}}><Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Draft an opportunity</Text><View style={{gap:8}}>{teams.map(x=><Button key={x.team_id} secondary={team!==x.team_id} onPress={()=>setTeam(x.team_id)}>{x.team_name}</Button>)}</View><Input value={title} maxLength={120} accessibilityLabel="Job title" placeholder="Job title" onChangeText={setTitle}/><Input value={position} maxLength={40} accessibilityLabel="Position" placeholder="Position" onChangeText={setPosition}/><Input value={description} maxLength={4000} multiline accessibilityLabel="Job description" placeholder="Description" onChangeText={setDescription}/><Input value={deadline} maxLength={10} accessibilityLabel="Deadline UTC YYYY-MM-DD" placeholder="YYYY-MM-DD" onChangeText={setDeadline}/><Button disabled={busy||!teams.length} onPress={saveDraft}>Save draft</Button></GlassCard>
 <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>My opportunities</Text>{!jobs.length?<Text style={muted}>No opportunities on this page.</Text>:null}{jobs.map(j=><GlassCard key={j.id} style={{gap:10}}><Text style={{...label,fontSize:20,fontWeight:"700"}}>{j.title}</Text><Text style={muted}>{j.team_name} · {j.status}</Text><Button secondary disabled={busy} onPress={()=>selectJob(j.id)}>View applicants</Button>{(j.status==="draft"||j.status==="active")&&<Button secondary disabled={busy} onPress={()=>void mutate({action:"close_job",jobId:j.id,filled:false},"Opportunity closed.")}>Close opportunity</Button>}{j.status==="active"&&<Button disabled={busy} onPress={()=>void mutate({action:"close_job",jobId:j.id,filled:true},"Opportunity marked filled.")}>Mark filled</Button>}</GlassCard>)}
 <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||jobOffset===0} onPress={()=>changeJobPage(-1)}>Previous opportunities</Button><Button secondary disabled={busy||!marketNextPageAllowed(jobOffset,jobs.length)} onPress={()=>changeJobPage(1)}>Next opportunities</Button></View>
 {selected?<><Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Applicants</Text>{!applicants.length?<Text style={muted}>No eligible applicants.</Text>:null}{applicants.map(a=><GlassCard key={a.id} style={{gap:10}}><Text style={{...label,fontSize:20,fontWeight:"700"}}>{a.display_name||"Player"}</Text><Text style={muted}>{a.position||"Position not listed"} · {marketStatusLabel(a.status)}</Text>{a.status==="submitted"&&<Button secondary disabled={busy} onPress={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"viewed"},"Application viewed.")}>Mark viewed</Button>}{(a.status==="submitted"||a.status==="viewed")&&<Button disabled={busy} onPress={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"shortlisted"},"Player shortlisted.")}>Shortlist</Button>}{["submitted","viewed","shortlisted"].includes(a.status)&&<Button secondary disabled={busy} onPress={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"closed"},"Application closed.")}>Close application</Button>}</GlassCard>)}<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||applicantOffset===0} onPress={()=>changeApplicantPage(-1)}>Previous applicants</Button><Button secondary disabled={busy||!marketNextPageAllowed(applicantOffset,applicants.length)} onPress={()=>changeApplicantPage(1)}>Next applicants</Button></View></>:null}</>}
 </ScrollView>;
}
