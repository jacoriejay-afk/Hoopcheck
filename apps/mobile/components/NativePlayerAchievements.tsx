import {useCallback,useEffect,useRef,useState} from "react";
import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button,GlassCard,Input} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {readStableMfaSession,sameVerifiedSession} from "../../../lib/auth/mfa-core";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {achievementKinds,achievementLabels,achievementRpc,achievementStatusLabels,achievementSubmission,emptyAchievement,type Achievement,type AchievementDraft,type AchievementOperation,type OwnAchievement} from "../../../lib/achievements/player";

export function NativePlayerAchievements({viewer,player}:{viewer:string;player:string}){
 const [generation,setGeneration]=useState(0);
 useEffect(()=>{
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")setGeneration(value=>value+1);});
  return()=>subscription.unsubscribe();
 },[]);
 return <Panel key={JSON.stringify([viewer,player,generation])} viewer={viewer} player={player}/>;
}
function Panel({viewer,player}:{viewer:string;player:string}){
 const theme=useEntryTheme(),owner=viewer===player;
 const [rows,setRows]=useState<Achievement[]>([]),[own,setOwn]=useState<OwnAchievement[]>([]);
 const [draft,setDraft]=useState<AchievementDraft>(emptyAchievement),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [next,setNext]=useState<string|null>(null),[confirm,setConfirm]=useState<string|null>(null),[loaded,setLoaded]=useState(false);
 const job=useRef<AbortController|null>(null),alive=useRef(false);
 const run=useCallback(async(op:AchievementOperation)=>{
  if(job.current)return;
  const c=new AbortController();job.current=c;const timer=setTimeout(()=>c.abort(),15000);
  const current=()=>alive.current&&job.current===c;
  const request=async (operation:AchievementOperation)=>{
   const bound=<T,>(work:()=>PromiseLike<T>)=>awaitAbortable(work,c.signal,"Achievement request interrupted.");
   const before=await bound(()=>readStableMfaSession(supabase,viewer));
   if(before.assurance.required||!current())throw Error("Verify your account before continuing.");
   const result=await bound(()=>achievementRpc(operation,c.signal,(name,args,signal)=>
     supabase.rpc(name,args).setHeader("Authorization","Bearer "+before.token).abortSignal(signal)));
   const after=await bound(()=>readStableMfaSession(supabase,viewer));
   if(after.assurance.required||!sameVerifiedSession(before,after))throw Error("Account session changed.");
   return result;
  };
  setBusy(true);setMessage("");setConfirm(null);
  if(op.kind==="list"){setLoaded(false);setOwn([]);setNext(null);}
  try{
   if(!owner&&op.kind!=="public")throw Error("Player access required.");
   const result=await request(op);
   if(!current()||c.signal.aborted)return;
   if(result.kind==="public")setRows(result.rows);
   else if(result.kind==="list"){
    setOwn(result.rows);setNext(result.rows.length===50?result.rows.at(-1)!.id:null);setLoaded(true);
   }else{
    if(result.kind==="submit")setDraft(emptyAchievement);
    else setOwn(list=>list.map(row=>row.id===result.id?{...row,status:"withdrawn"}:row));
    setMessage(result.kind==="submit"?"Achievement submitted for review.":"Achievement withdrawn.");
    if(!current()||c.signal.aborted)return;
    const saved=await request({kind:"list"});
    if(current()&&!c.signal.aborted&&saved.kind==="list"){setOwn(saved.rows);setNext(saved.rows.length===50?saved.rows.at(-1)!.id:null);}
   }
  }catch(error){if(current()&&owner)setMessage(error instanceof Error?error.message:"Unable to verify achievements.");}
  finally{clearTimeout(timer);if(current()){job.current=null;setBusy(false);}}
 },[owner,viewer]);
 useEffect(()=>{alive.current=true;void run(owner?{kind:"list"}:{kind:"public",player});return()=>{alive.current=false;job.current?.abort();job.current=null;};},[owner,player,run]);
 function submit(){
  if(!loaded||busy)return;
  try{void run({kind:"submit",input:achievementSubmission(draft)});}
  catch(error){setMessage(error instanceof Error?error.message:"Check the achievement details.");}
 }
 if(!owner&&!rows.length)return null;
 const ink={color:theme.foreground};
 return <GlassCard style={{gap:theme.spacing.sm}}>
  <Text accessibilityRole="header" style={{...theme.type.section,...ink}}>{owner?"My achievements":"Verified achievements"}</Text>
  {owner?<><Text style={{color:theme.muted}}>Player claims stay private until staff verify an official result.</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:theme.spacing.sm}}>
    {achievementKinds.map(kind=><Button key={kind} secondary={draft.kind!==kind} disabled={busy} onPress={()=>setDraft({...draft,kind})}>{achievementLabels[kind]}</Button>)}
   </View>
   <Input accessibilityLabel="Achievement" placeholder="Achievement" maxLength={100} editable={!busy} value={draft.title} onChangeText={title=>setDraft({...draft,title})}/>
   <Input accessibilityLabel="Awarding organization" placeholder="Awarding organization" maxLength={100} editable={!busy} value={draft.awardingBody} onChangeText={awardingBody=>setDraft({...draft,awardingBody})}/>
   <Input accessibilityLabel="Award date, year month day" placeholder="Award date (YYYY-MM-DD)" maxLength={10} editable={!busy} value={draft.date} onChangeText={date=>setDraft({...draft,date})}/>
   <Input accessibilityLabel="Public official evidence link" placeholder="https://official-evidence" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={500} editable={!busy} value={draft.evidence} onChangeText={evidence=>setDraft({...draft,evidence})}/>
   <Button disabled={!loaded||busy} onPress={submit}>Submit for review</Button>
   <Button secondary disabled={busy} onPress={()=>void run({kind:"list"})}>Refresh status</Button>
   {message?<Text accessibilityLiveRegion="polite" style={ink}>{message}</Text>:null}
   {own.map(row=><View key={row.id} style={{gap:theme.spacing.sm}}>
    <Text style={{...theme.type.section,...ink}}>{row.title}</Text>
    <Text style={{color:theme.muted}}>{row.body} · {row.date} · {achievementStatusLabels[row.status]}</Text>
    {row.reviewNote?<Text style={ink}>{row.reviewNote}</Text>:null}
    {row.status==="pending"||row.status==="approved"?confirm===row.id?
     <><Text style={ink}>Withdraw this claim? Approved achievements will be removed from public view.</Text><Button secondary disabled={busy} onPress={()=>void run({kind:"withdraw",id:row.id})}>Confirm withdrawal</Button><Button secondary onPress={()=>setConfirm(null)}>Cancel</Button></>:
      <Button secondary disabled={busy} onPress={()=>setConfirm(row.id)}>Withdraw achievement</Button>:null}
   </View>)}
   {next?<Button secondary disabled={busy} onPress={()=>void run({kind:"list",after:next})}>Next page</Button>:null}
  </>:rows.map(row=><View key={row.id}>
   <Text style={{...theme.type.section,...ink}}>{row.title}</Text><Text style={{color:theme.muted}}>{row.body} · {row.date}</Text>
  </View>)}
 </GlassCard>;
}
