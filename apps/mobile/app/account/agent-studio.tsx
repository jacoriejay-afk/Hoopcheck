import {useEffect,useRef,useState} from "react";
import { ScrollView, Switch, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Button,GlassCard,Input} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {readWithDeadline} from "../../src/native/readDeadline";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {readAgentStudio,saveAgentStudio,validAgentWebsite,validateAgentDraft,type AgentDraft} from "../../src/native/agentStudio";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"";

/**
 * BD-6 / BA-4 — native Agent Studio: the agent/scout counterpart of
 * Creator Studio, backed by the same owner-scoped API as web
 * /agent-studio. Only agent and scout accounts can use it; the server
 * enforces that gate and this screen surfaces its refusal plainly.
 */
export default function AgentStudioScreen(){
  const t=useEntryTheme(),{account,loading,retry}=useNativeAccount();
  if(!account)return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
  if(!["agent","scout"].includes(account.user.accountType))return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text accessibilityRole="header" style={{...t.type.ui,...t.type.title,color:t.foreground}}>Agent Studio</Text><Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Professional showcases are available to agent and scout accounts. Your account type is {account.user.accountType}.</Text></View>;
  return <AgentStudioContent key={account.user.id} owner={account.user.id}/>;
}

function AgentStudioContent({owner}:{owner:string}){
  const t=useEntryTheme(),active=useActiveScreen();
  const [ready,setReady]=useState(false),[accountNormal,setAccountNormal]=useState(true);
  const [accountType,setAccountType]=useState<"agent"|"scout">("agent"),[identityChecked,setIdentityChecked]=useState(false),[reviewStatus,setReviewStatus]=useState<string|null>(null);
  const [publicName,setPublicName]=useState(""),[agencyName,setAgencyName]=useState(""),[headline,setHeadline]=useState(""),[description,setDescription]=useState(""),[country,setCountry]=useState(""),[website,setWebsite]=useState(""),[published,setPublished]=useState(false);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[revision,setRevision]=useState(0);
  const epoch=useRef(0),pending=useRef<AbortController|null>(null),saveLock=useRef<number|null>(null),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||(event==="SIGNED_IN"&&session?.user.id!==owner)){
        epoch.current++;pending.current?.abort();pending.current=null;saveLock.current=null;
        setReady(false);setLoading(true);setSaving(false);setNotice("");setError("");
        setPublicName("");setAgencyName("");setHeadline("");setDescription("");setCountry("");setWebsite("");setPublished(false);setReviewStatus(null);
        if(session?.user.id===owner)setRevision(v=>v+1);
      }
    });
    return()=>data.subscription.unsubscribe();
  },[owner]);

  async function verifiedToken(signal:AbortSignal):Promise<string>{
    const before=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),signal,"Studio session unavailable");
    const session=before.data.session;
    if(before.error||!session?.access_token||session.user.id!==owner)throw Error("Session changed");
    const verified=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getUser(session.access_token)),signal,"Studio session unavailable");
    if(verified.error||verified.data.user?.id!==owner)throw Error("Account changed");
    return session.access_token;
  }
  async function confirmToken(signal:AbortSignal,token:string){
    const after=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),signal,"Studio session unavailable");
    if(after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==token)throw Error("Session changed");
  }

  async function load(){
    if(!active||pending.current)return;
    const generation=epoch.current,controller=new AbortController();pending.current=controller;
    const deadline=setTimeout(()=>controller.abort(),15000);
    setLoading(true);setError("");
    const current=()=>mounted.current&&epoch.current===generation&&!controller.signal.aborted;
    try{
      const token=await verifiedToken(controller.signal);
      if(!current())return;
      const state=await readAgentStudio(origin,token,owner,controller.signal,firstPartyJsonFetch);
      await confirmToken(controller.signal,token);
      if(!current())return;
      setAccountType(state.accountType);setIdentityChecked(state.identityChecked);setReviewStatus(state.reviewStatus);
      setAccountNormal(state.moderationStatus==="normal");setReady(true);
      if(state.showcase){
        setPublicName(state.showcase.publicName);setAgencyName(state.showcase.agencyName);
        setHeadline(state.showcase.headline);setDescription(state.showcase.description);
        setCountry(state.showcase.country);setWebsite(state.showcase.websiteUrl||"");setPublished(state.showcase.isPublished);
      }else{
        setPublicName("");setAgencyName("");setHeadline("");setDescription("");
        setCountry("");setWebsite("");setPublished(false);
      }
    }catch{
      if(mounted.current&&epoch.current===generation)setError("Could not open Agent Studio. Only agent and scout accounts can publish professional showcases; retry to reload.");
    }finally{
      clearTimeout(deadline);
      if(pending.current===controller){pending.current=null;if(mounted.current)setLoading(false);}
    }
  }
  useEffect(()=>{
    epoch.current++;setReady(false);setSaving(false);
    if(active&&!pending.current)void load();
    return()=>{epoch.current++;pending.current?.abort();pending.current=null;saveLock.current=null;};
  },[active,owner,revision]);

  async function save(){
    if(!active||!ready||saving||pending.current||saveLock.current!==null)return;
    const generation=epoch.current;
    const current=()=>mounted.current&&epoch.current===generation;
    setNotice("");setError("");
    const url=website.trim();
    if(url&&validAgentWebsite(url)===false){setError("Website must be a valid https:// address without embedded login details.");return;}
    const draft:AgentDraft={publicName,agencyName,headline,description,country,websiteUrl:url||null,isPublished:published};
    try{validateAgentDraft(draft);}catch(e){setError(e instanceof Error?e.message:"Check your professional showcase fields.");return;}
    saveLock.current=generation;setSaving(true);
    const controller=new AbortController();pending.current=controller;
    const deadline=setTimeout(()=>controller.abort(),15000);
    try{
      const token=await verifiedToken(controller.signal);
      if(!current())return;
      const result=await saveAgentStudio(origin,token,owner,draft,controller.signal,firstPartyJsonFetch);
      await confirmToken(controller.signal,token);
      if(!current())return;
      setReviewStatus(result.reviewStatus);
      setNotice(published?(result.publiclyVisible?"Professional showcase published.":"Your showcase was saved, but it is not publicly visible right now."):"Showcase draft saved privately.");
    }catch{
      if(current()){setReady(false);setError("Could not confirm your showcase save. Reload before retrying.");}
    }finally{
      clearTimeout(deadline);
      if(saveLock.current===generation){saveLock.current=null;if(mounted.current)setSaving(false);}
      if(pending.current===controller)pending.current=null;
    }
  }

  if(loading)return <View style={{flex:1,padding:t.spacing.lg,backgroundColor:t.background}}><Text accessibilityRole="header" style={{...t.type.ui,...t.type.body,color:t.foreground}}>Loading studio…</Text></View>;
  if(error&&!ready)return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{error}</Text><Button secondary onPress={()=>setRevision(v=>v+1)}>Retry</Button></View>;
  return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,gap:t.spacing.lg}}>
    <View style={{gap:t.spacing.sm}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.title,color:t.foreground}}>Agent Studio</Text>
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Publish an opt-in professional showcase for the agents &amp; scouts directory. Your underlying account profile stays private; only what you enter here can become public.</Text>
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Role: {accountType==="agent"?"Agent":"Scout"} · Identity check: {identityChecked?"checked":"not checked"} · Professional review: {reviewStatus??"unreviewed"}. An identity check is distinct from professional licensing.</Text>
    </View>
    <GlassCard style={{gap:t.spacing.md}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Professional identity</Text>
      <Text style={{...t.type.ui,color:t.muted}}>Public name · {publicName.length}/80</Text>
      <Input accessibilityLabel="Public name" maxLength={80} value={publicName} onChangeText={setPublicName} placeholder="Name shown in the directory"/>
      <Text style={{...t.type.ui,color:t.muted}}>Agency · {agencyName.length}/120</Text>
      <Input accessibilityLabel="Agency" maxLength={120} value={agencyName} onChangeText={setAgencyName} placeholder="Agency or representation group"/>
      <Text style={{...t.type.ui,color:t.muted}}>Headline · {headline.length}/140</Text>
      <Input accessibilityLabel="Headline" maxLength={140} value={headline} onChangeText={setHeadline} placeholder="Experience summary shown in the directory"/>
      <Text style={{...t.type.ui,color:t.muted}}>About · {description.length}/600</Text>
      <Input accessibilityLabel="About" maxLength={600} value={description} onChangeText={setDescription} placeholder="Describe your work, regions and the players you represent." multiline numberOfLines={5} style={{minHeight:110,textAlignVertical:"top"}}/>
      <Text style={{...t.type.ui,color:t.muted}}>Country · {country.length}/80</Text>
      <Input accessibilityLabel="Country" maxLength={80} value={country} onChangeText={setCountry} placeholder="Country you choose to share"/>
      <Text style={{...t.type.ui,color:t.muted}}>Website (optional, HTTPS only)</Text>
      <Input accessibilityLabel="Website" maxLength={250} value={website} onChangeText={setWebsite} placeholder="https://example.com" autoCapitalize="none" keyboardType="url"/>
    </GlassCard>
    <GlassCard style={{gap:t.spacing.md}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Publication</Text>
      <View style={{flexDirection:"row",alignItems:"center",gap:t.spacing.md}}>
        <Switch accessibilityLabel="Publish my professional showcase" value={published} onValueChange={setPublished}/>
        <Text style={{...t.type.ui,...t.type.body,color:t.foreground,flex:1}}>Publish the public name, agency, headline, about text, country and website I entered here.</Text>
      </View>
      {!accountNormal&&<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Publishing is unavailable while your account has a moderation restriction. You can keep this as a draft.</Text>}
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Changing your public name, agency or website returns the showcase to unreviewed until HoopCheck reviews it again. Publishing does not grant verified status or access to paid content.</Text>
      <Button disabled={saving||!ready||!active} onPress={()=>void save()}>{saving?"Saving…":"Save professional showcase"}</Button>
      {error?<Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{error}</Text>:null}
      {notice?<Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{notice}</Text>:null}
    </GlassCard>
  </ScrollView>;
}
