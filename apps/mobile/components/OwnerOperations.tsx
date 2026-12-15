import {useEffect,useRef,useState} from "react";
import {Alert,Switch,Text,View} from "react-native";
import {Button,Input,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {ownerSettings} from "../../../lib/admin-ops/owner-settings";
import {validateAnnouncement} from "../../../lib/admin-ops/announcement";
type Settings=Awaited<ReturnType<typeof ownerSettings>>;
type Op=Parameters<typeof ownerSettings>[2];
export function OwnerOperations({uid}:{uid:string}){
 const t=useEntryTheme(),[settings,setSettings]=useState<Settings|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const live=useRef(false),pending=useRef<AbortController|null>(null);
 async function run(op:Op){
  if(!live.current||pending.current)return;
  const c=new AbortController();pending.current=c;const timer=setTimeout(()=>c.abort(),30000);
  setBusy(true);setStatus("");
  try{const result=await ownerSettings(supabase,uid,op,c.signal);if(live.current&&pending.current===c&&!c.signal.aborted){setSettings(result);setStatus(op.kind==="load"?"Settings loaded.":"Saved and verified.");}}
  catch{if(live.current&&pending.current===c){setSettings(null);setStatus("Settings unavailable or change not confirmed. Verify owner MFA and reload.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(live.current)setBusy(false);}}
 }
 useEffect(()=>{live.current=true;void run({kind:"load"});
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||event==="USER_UPDATED"||!session||session.user.id!==uid){live.current=false;pending.current?.abort();pending.current=null;setSettings(null);setBusy(false);setStatus("Verify account again.");}});
 return()=>{live.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 // Parent keys by account and unmounts off-screen.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[uid]);
 const a=settings?.announcement,r=settings?.runtime,heading={color:t.foreground,fontWeight:"700" as const,fontSize:18},body={color:t.foreground},muted={color:t.muted};
 const toggle=(label:string,value:boolean,set:(value:boolean)=>void)=><View style={{flexDirection:"row",alignItems:"center",gap:12}}><Text style={{...body,flex:1}}>{label}</Text><Switch accessibilityLabel={label} disabled={busy} value={value} onValueChange={set}/></View>;
 return <GlassCard style={{gap:12}}><Text accessibilityRole="header" style={heading}>Owner operations</Text><Text style={muted}>Verified owner MFA is required for changes.</Text>
 {settings&&a&&r&&<>
 <Text accessibilityRole="header" style={heading}>Home announcement</Text>
 {toggle("Show announcement",a.enabled,enabled=>setSettings({...settings,announcement:{...a,enabled}}))}
 <Input accessibilityLabel="Announcement title" placeholder="Title" value={a.title} maxLength={100} editable={!busy} onChangeText={title=>setSettings({...settings,announcement:{...a,title}})}/>
 <Input accessibilityLabel="Announcement message" placeholder="Message" value={a.body} maxLength={500} multiline editable={!busy} onChangeText={body=>setSettings({...settings,announcement:{...a,body}})}/>
 <Button disabled={busy||!!validateAnnouncement(a)} onPress={()=>Alert.alert("Confirm announcement",a.enabled?"Publish announcement?":"Hide announcement?",[{text:"Cancel",style:"cancel"},{text:"Save",onPress:()=>void run({kind:"announcement",value:a})}])}>Save announcement</Button>
 <Text accessibilityRole="header" style={heading}>Feature maintenance</Text><Text style={muted}>Pause creation of new posts. Existing posts, account access and billing remain available.</Text>
 {toggle("Pause new HoopFeed posts",r.feed_publication_paused,feed_publication_paused=>setSettings({...settings,runtime:{...r,feed_publication_paused}}))}
 {toggle("Pause new FanFeed posts",r.fan_feed_publication_paused,fan_feed_publication_paused=>setSettings({...settings,runtime:{...r,fan_feed_publication_paused}}))}
 <Button disabled={busy} onPress={()=>Alert.alert("Confirm maintenance","Apply post availability changes?",[{text:"Cancel",style:"cancel"},{text:"Save",onPress:()=>void run({kind:"runtime",value:r})}])}>Save maintenance settings</Button></>}
 <Button secondary disabled={busy} onPress={()=>void run({kind:"load"})}>{busy?"Checking…":"Reload settings"}</Button><Text accessibilityLiveRegion="polite" style={muted}>{status}</Text></GlassCard>;
}
