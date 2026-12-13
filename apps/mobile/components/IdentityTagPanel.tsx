import {useEffect,useRef,useState} from "react";
import {AppState,ScrollView,Text,TextInput,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {identityTagRequest,readPostCollaborators,type IdentityTag,type TagCommand} from "../src/native/identityTags";
import {MentionSuggestions} from "./MentionSuggestions";
import {insertMention} from "../src/native/mentionSuggestions";
import type {DraftPlayerTag} from "./FeedDraftTagPicker";
type Attachment={kind:TagCommand["kind"];media_index:number;label:string};
type Props={owner:string;origin:string;postId?:string;initialTab?:"requests"|"tagged";initialTargets?:DraftPlayerTag[];attachments:Attachment[];canCreate:boolean;blockedIds:readonly string[];active:()=>boolean;onClose:()=>void;onPost:(id:string)=>void;onProfile:(id:string)=>void};
export function IdentityTagPanel({owner,origin,postId,initialTab="requests",initialTargets,attachments,canCreate,blockedIds,active,onClose,onPost,onProfile}:Props){
 const theme=useEntryTheme();
 const [tab,setTab]=useState<"requests"|"tagged">(initialTab);
 const [credits,setCredits]=useState<string[]>([]);
 const [tags,setTags]=useState<IdentityTag[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[query,setQuery]=useState("@");
 const [attachment,setAttachment]=useState<Attachment>(attachments[0]??{kind:"post",media_index:0,label:"Post"});
 const [target,setTarget]=useState<{id:string;username:string}|null>(null);
 const [queued,setQueued]=useState<DraftPlayerTag[]>(()=>initialTargets??[]);
 const alive=useRef(false),lock=useRef(false),controller=useRef<AbortController|null>(null),access=useRef(active);
 useEffect(()=>{access.current=active;},[active]);
 async function execute(command?:TagCommand){
  if(!alive.current||lock.current||!access.current())return;
  lock.current=true;setBusy(true);setMessage("");setTags([]);setCredits([]);
  const abort=new AbortController();controller.current=abort;
  const timer=setTimeout(()=>abort.abort(),12000);
  try{
   if(command){const result=await identityTagRequest(supabase,origin,owner,abort.signal,undefined,command,firstPartyJsonFetch);if(!alive.current||!access.current()||abort.signal.aborted)return;setMessage(result.status==="duplicate"?"Already recorded.":result.status==="pending"?"Tag request sent.":result.status==="accepted"?"Tag accepted.":"Tag removed.");setTarget(null);setQuery("@");}
   const result=await identityTagRequest(supabase,origin,owner,abort.signal,postId,undefined,firstPartyJsonFetch);
   if(alive.current&&access.current()&&!abort.signal.aborted)setTags(result.tags);
   if (postId && process.env.EXPO_PUBLIC_HOOPCHECK_COLLABORATIVE_POSTS_ENABLED === "true") {
    const authors=await readPostCollaborators(supabase,origin,owner,abort.signal,[postId],firstPartyJsonFetch);
    if(alive.current&&access.current()&&!abort.signal.aborted)setCredits(authors.map(author=>author.username));
   }
  }catch{if(alive.current&&access.current())setMessage("Tag status could not be confirmed. Refresh before retrying.");}
  finally{clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 }
 useEffect(()=>{
  alive.current=true;void execute();
  const sub=AppState.addEventListener("change",state=>{if(state!=="active"){alive.current=false;controller.current?.abort();onClose();}});
  return()=>{alive.current=false;controller.current?.abort();sub.remove();};
 // The parent remounts this panel for every owner and scope.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner,postId,origin]);
 const visible=tags.filter(row=>!blockedIds.includes(row.author_id)&&!blockedIds.includes(row.tagged_id)&&(Boolean(postId)||(tab==="requests"?row.state==="pending":row.state==="accepted"&&row.tagged_id===owner)));
 const action=(row:IdentityTag,kind:"accept"|"remove")=>void execute({action:kind,post_id:row.post_id,tagged_id:row.tagged_id,kind:row.kind,media_index:row.media_index});
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
  <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:23,fontWeight:"800"}}>{postId?"Post tags and co-authors":"Tag and collaboration requests"}</Text>
  <Text style={{color:theme.muted}}>Requests and accepted tags in this panel are private to participants. Post access never changes.</Text>
  {credits.length>0&&<Text style={{color:theme.foreground}}>Co-authored with {credits.map(name=>"@"+name).join(", ")}</Text>}
  <Button secondary onPress={onClose}>Close</Button>
  {!postId?<View accessibilityRole="tablist" style={{flexDirection:"row",gap:8}}>{(["requests","tagged"] as const).map(item=><Button key={item} secondary={tab!==item} onPress={()=>setTab(item)}>{item==="requests"?"Requests":"Tagged"}</Button>)}</View>:null}
  {canCreate&&postId?<View style={{gap:8}}>
   {queued.length?<View style={{gap:8,borderWidth:1,borderColor:theme.border,borderRadius:12,padding:12}}><Text style={{color:theme.foreground,fontWeight:"800"}}>Players selected before posting</Text><Text style={{color:theme.muted}}>Review each request. Tags remain pending until accepted.</Text>{queued.filter(item=>!blockedIds.includes(item.id)&&item.id!==owner).map(item=><View key={item.id} style={{gap:4}}><Text style={{color:theme.foreground}}>@{item.username}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}><Button disabled={busy} secondary onPress={()=>{setTarget({id:item.id,username:item.username});setQuery("@"+item.username);setAttachment(attachments[0]??{kind:"post",media_index:0,label:"Post"});setQueued(old=>old.filter(v=>v.id!==item.id));}}>Review tag</Button><Button disabled={busy} secondary onPress={()=>setQueued(old=>old.filter(v=>v.id!==item.id))}>Remove</Button></View></View>)}</View>:null}
   <Text style={{color:theme.foreground,fontWeight:"700"}}>{attachment.kind==="collaboration"?"Invite a co-author":"Tag a player"}</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{attachments.map(item=><Button key={item.kind+item.media_index} secondary={attachment.kind!==item.kind||attachment.media_index!==item.media_index} disabled={busy} onPress={()=>setAttachment(item)}>{item.label}</Button>)}</View>
   <TextInput accessibilityLabel="Find account to tag" value={query} onChangeText={text=>{setQuery(text);setTarget(null);}} editable={!busy} maxLength={21} autoCapitalize="none" autoCorrect={false} style={{borderWidth:1,borderColor:theme.border,color:theme.foreground,minHeight:44,padding:10,borderRadius:10}}/>
   {!target&&!busy?<MentionSuggestions owner={owner} origin={origin} draft={query} blockedIds={[...blockedIds]} onSelect={(prefix,username,id)=>{if(!access.current()||!id)return;const next=insertMention(query,prefix,username,22);if(next===query)return;setQuery(next.trim());setTarget({id,username});}}/>:null}
   {target?<Text style={{color:theme.foreground}}>Selected: @{target.username}</Text>:null}
   <Button disabled={busy||!target||Boolean(target&&blockedIds.includes(target.id))} onPress={()=>{if(target)void execute({action:"create",post_id:postId,tagged_id:target.id,kind:attachment.kind,media_index:attachment.media_index});}}>{attachment.kind==="collaboration"?"Send collaboration invitation":"Send tag request"}</Button>
  </View>:null}
  <Button secondary disabled={busy} onPress={()=>void execute()}>{busy?"Checking tags…":"Refresh tags"}</Button>
  {message?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text>:null}
  {!busy&&!visible.length?<Text style={{color:theme.muted}}>{!postId&&tab==="tagged"?"No accessible accepted tags yet.":"No accessible tags in this list."}</Text>:null}
  {visible.map(row=><View key={row.post_id+row.tagged_id+row.kind+row.media_index} style={{borderWidth:1,borderColor:theme.border,borderRadius:12,padding:12,gap:8}}>
   <Text style={{color:theme.foreground,fontWeight:"700"}}>{row.state==="pending"?"Pending request":row.kind==="collaboration"?"Accepted co-author":"Accepted tag"} · {row.kind==="collaboration"?"Collaboration":row.kind==="photo"?"Photo "+row.media_index:row.kind==="video"?"Video":"Post"}</Text>
   <Text style={{color:theme.muted}}>{row.tagged_id===owner?"Tagged you":"Your tag request"} · {new Date(row.created_at).toLocaleDateString()}</Text>
   <Button secondary disabled={busy} onPress={()=>{if(access.current())onPost(row.post_id);}}>View post</Button>
   <Button secondary disabled={busy} onPress={()=>{if(access.current())onProfile(row.tagged_id===owner?row.author_id:row.tagged_id);}}>View {row.tagged_id===owner?"author":"tagged player"}</Button>
   {row.state==="pending"&&row.tagged_id===owner?<Button disabled={busy} onPress={()=>action(row,"accept")}>{row.kind==="collaboration"?"Accept invitation":"Accept tag"}</Button>:null}
   <Button secondary disabled={busy} onPress={()=>action(row,"remove")}>{row.kind==="collaboration"?"Remove collaboration":"Remove tag"}</Button>
  </View>)}
 </ScrollView>;
}
