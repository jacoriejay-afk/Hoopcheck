import { guardNativeExternalAction, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import {useEffect,useRef,useState} from "react";
import {Platform,Text,TextInput,View} from "react-native";
import {randomUUID} from "expo-crypto";
import {File,Paths} from "expo-file-system";
import * as Sharing from "expo-sharing";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeDirection} from "../src/native/languageCopy";
import {talentDraftText,talentHandle,talentText,type TalentCopyKey,type PublicProspect,type TalentRole} from "../../../lib/mobile-copy/premium-talent";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {readWithDeadline} from "../src/native/readDeadline";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";

export function PremiumTalentWorkbench({owner,role}:{owner:string;role:TalentRole}){
 const t=useEntryTheme(),{language}=useNativeLanguage();
 const copy=(key:TalentCopyKey)=>talentText(language,key);
 const [rows,setRows]=useState<PublicProspect[]>([]),[notes,setNotes]=useState<Record<string,string>>({});
 const [handle,setHandle]=useState(""),[notice,setNotice]=useState<TalentCopyKey|"">(""),[busy,setBusy]=useState(false),[invalid,setInvalid]=useState(false);
 const work=useRef<AbortController|null>(null);
 const alive=useRef(false);
 useEffect(()=>{
  alive.current=true;
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||(event==="SIGNED_IN"&&session?.user.id!==owner)){
    work.current?.abort();work.current=null;setInvalid(true);setRows([]);setNotes({});setHandle("");setNotice("");
   }
  });
  return ()=>{alive.current=false;work.current?.abort();work.current=null;data.subscription.unsubscribe();};
 },[owner]);
 async function read(username:string,signal:AbortSignal){
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("Unavailable");
  url.pathname="/api/network/premium-talent";
  if(username)url.searchParams.set("username",username);
  const before=await readWithDeadline(()=>supabase.auth.getSession()),session=before.data.session;
  if(before.error||session?.user.id!==owner||signal.aborted)throw Error("Unavailable");
  const r=await firstPartyJsonFetch(url.href,{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store",redirect:"error",signal});
  if(!r.ok||r.redirected||r.url!==url.href)throw Error("Unavailable");
  const p=await r.json();
  const after=await readWithDeadline(()=>supabase.auth.getSession());
  if(p?.ownerId!==owner||p?.role!==role||after.error||after.data.session?.access_token!==session.access_token||signal.aborted)throw Error("Unavailable");
  return p.prospect as PublicProspect|null;
 }
 function doWork(fn:(signal:AbortSignal)=>Promise<void>){
  if(invalid||work.current)return;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),25000);
  work.current=controller;setBusy(true);setNotice("");
  void fn(controller.signal).catch(()=>{if(!controller.signal.aborted)setNotice("accessError");}).finally(()=>{
   clearTimeout(timeout);
   if(work.current===controller){work.current=null;if(alive.current)setBusy(false);}
  });
 }
 function add(){
  const username=handle.trim().replace(/^@/,"");
  if(rows.length>=4||!talentHandle.test(username))return;
  doWork(async signal=>{
   const p=await read(username,signal);
   if(signal.aborted)return;
   if(!p){setNotice("missing");return;}
   setRows(old=>old.some(r=>r.id===p.id)?old:[...old,p].slice(0,4));setHandle("");
  });
 }
 function download(){
  doWork(async signal=>{
   if(Platform.OS==="web"||!await Sharing.isAvailableAsync())throw Error("Unavailable");
   const current=await Promise.all(rows.map(p=>read(p.username,signal)));
   if(signal.aborted||current.some((p,i)=>!p||p.id!==rows[i].id))throw Error("Unavailable");
   const file=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-talent-draft-"+randomUUID()+".txt"));
   try{
    file.create({overwrite:false});
    file.write(talentDraftText(role,current as PublicProspect[],notes,language));
    await read("",signal);
    if(signal.aborted)return;
    await guardNativeExternalAction(()=>Sharing.shareAsync(file.uri,{mimeType:"text/plain",UTI:"public.plain-text",dialogTitle:copy(role==="agent"?"exportDraft":"exportComparison")}));
   }finally{if(file.exists)file.delete();}
  });
 }
 if(invalid||Platform.OS==="web")return null;
 return <GlassCard style={{gap:10,direction:nativeDirection(language)}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{copy(role==="agent"?"agent":"scout")}</Text>
  <Text style={{color:t.muted}}>{copy("intro")} {copy(role==="agent"?"agentNote":"scoutNote")}</Text>
  <TextInput accessibilityLabel={copy("username")} placeholder="@username" placeholderTextColor={t.muted} autoCapitalize="none" autoCorrect={false} maxLength={21} editable={!busy&&rows.length<4} value={handle} onChangeText={setHandle} style={{color:t.foreground,borderColor:t.border,borderWidth:1,borderRadius:12,padding:10,minHeight:44}}/>
  <Button disabled={busy||rows.length>=4||!talentHandle.test(handle.trim().replace(/^@/,""))} onPress={add}>{copy("add")}</Button>
  {rows.map(p=><View key={p.id} style={{gap:6,padding:8}}>
   <Text style={{color:t.foreground,fontWeight:"700"}}>{p.displayName} · @{p.username}</Text>
   <Text style={{color:t.muted}}>{[p.position,p.team].filter(Boolean).join(" · ")}</Text>
   {role==="scout"?<TextInput accessibilityLabel={copy("note")} placeholder={copy("note")} placeholderTextColor={t.muted} editable={!busy} multiline maxLength={400} value={notes[p.id]??""} onChangeText={value=>setNotes(old=>({...old,[p.id]:value}))} style={{color:t.foreground,borderColor:t.border,borderWidth:1,borderRadius:12,padding:10,minHeight:60}}/>:null}
   <Button secondary disabled={busy} onPress={()=>{setRows(old=>old.filter(r=>r.id!==p.id));setNotes(old=>{const next={...old};delete next[p.id];return next;});}}>{copy("remove")+" "+p.displayName}</Button>
  </View>)}
  {rows.length?<Button secondary disabled={busy} onPress={download}>{copy(role==="agent"?"exportDraft":"exportComparison")}</Button>:null}
  {notice?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{copy(notice)}</Text>:null}
 </GlassCard>;
}
