import {useEffect,useState} from "react";
import {View} from "react-native";
import {useRouter} from "expo-router";
import {AppText as Text} from "./AppText";
import {BrandHeading} from "./BrandHeading";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {creatorMixedText} from "../src/native/creatorMixedCopy";
import {readCreatorStudio,type CreatorStudioState} from "../src/native/creatorStudio";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {readWithDeadline} from "../src/native/readDeadline";
import {supabase} from "../src/lib/supabase";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Preview={scope:string;state:CreatorStudioState|null;failed:boolean};
export function CreatorShowcasePreview({owner,active,offline,showcase,checkingOwner}:{owner:string|null;active:boolean;offline:boolean;showcase:boolean;checkingOwner:boolean}){
 const router=useRouter(),t=useEntryTheme(),{language}=useNativeLanguage();
 const copy=(key:Parameters<typeof creatorMixedText>[1])=>creatorMixedText(language,key);
 const [preview,setPreview]=useState<Preview|null>(null),[revision,setRevision]=useState(0);
 const scope=JSON.stringify([owner,active,offline,revision]);
 useEffect(()=>{
  setPreview(null);
  if(!owner||!active||offline)return;
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),15000);
  let live=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||session?.user.id!==owner){
    live=false;controller.abort();setPreview(null);
    if(session?.user.id===owner)setRevision(v=>v+1);
   }
  });
  void(async()=>{
   try{
    const before=await readWithDeadline(()=>supabase.auth.getSession()),session=before.data.session;
    if(!live||controller.signal.aborted||before.error||session?.user.id!==owner||!session.access_token)throw Error("Not verified");
    const token=session.access_token;
    const verified=await readWithDeadline(()=>supabase.auth.getUser(token));
    if(!live||controller.signal.aborted||verified.error||verified.data.user?.id!==owner)throw Error("Not verified");
    const state=await readCreatorStudio(origin,token,owner,controller.signal,firstPartyJsonFetch);
    const after=await readWithDeadline(()=>supabase.auth.getSession());
    if(!live||controller.signal.aborted||after.error||after.data.session?.user.id!==owner||!sameAuthSessionToken(token,after.data.session.access_token))throw Error("Not verified");
    setPreview({scope,state,failed:false});
   }catch{if(live)setPreview({scope,state:null,failed:true});}
   finally{clearTimeout(deadline);}
  })();
  return()=>{live=false;clearTimeout(deadline);controller.abort();subscription.unsubscribe();};
 },[owner,active,offline,scope]);
 const visible=active&&preview?.scope===scope?preview:null;
 const pending=checkingOwner||Boolean(owner&&active&&!offline&&!visible);
 const creator=visible?.state?.creator;
 const name=creator?.publicName.trim();
 const open=()=>router.push("/account/creator-showcase");
 const ink=t.dark?"#FFFFFF":"#111111",background=t.dark?"#111111":"#FFFFFF";
 const chip=(value:string)=><View key={value} style={{borderRadius:16,borderWidth:1,borderColor:t.border,paddingHorizontal:9,paddingVertical:4}}><Text style={{color:ink,...t.type.caption,fontWeight:"700"}}>{value}</Text></View>;
 return <View style={{backgroundColor:background,borderRadius:16,borderColor:t.border,borderWidth:1,padding:16,gap:12}}>
  <BrandHeading size="section" tone={ink} accessibilityRole="header">{copy("yourCard")}</BrandHeading>
  {pending?<View accessibilityState={{busy:true}} style={{minHeight:84,justifyContent:"center"}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{copy("identityPending")}</Text></View>
  :!owner||offline||visible?.failed?<View style={{gap:8}}><Text style={{color:t.muted}} accessibilityLiveRegion="polite">{copy("identityUnavailable")}</Text>{owner&&!offline?<Button secondary onPress={()=>setRevision(v=>v+1)}>{nativeFeatureText(language,"Try again")}</Button>:null}</View>
  :!visible?null
  :creator&&name?<><View style={{flexDirection:"row",alignItems:"center",gap:12}}>
    {/* Public directory projection intentionally returns avatar_url:null. Never copy a private account picture or name. */}
    <View accessible={false} style={{width:58,height:58,borderRadius:29,backgroundColor:t.chip,alignItems:"center",justifyContent:"center"}}><Text style={{color:t.onChip,fontWeight:"800",fontSize:22}}>{Array.from(name).slice(0,2).join("").toLocaleUpperCase()}</Text></View>
    <View style={{flex:1,minWidth:0,gap:5}}><Text style={{...t.type.section,fontWeight:"800",color:ink}}>{name}</Text>{creator.headline?<Text style={{color:ink,...t.type.body}}>{creator.headline}</Text>:null}</View>
   </View>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{chip(copy(creator.category==="media"?"media":creator.category))}{chip(copy("network"))}{chip(copy(!creator.isPublished?"private":visible.state?.moderationStatus==="normal"?"published":"held"))}</View>
   {showcase&&creator.description?<Text style={{...t.type.body,color:ink}}>{creator.description}</Text>:null}
   {showcase&&creator.country?<Text style={{...t.type.caption,color:t.muted}}>{creator.country}</Text>:null}
   <Button secondary onPress={open}>{copy("edit")}</Button></>
  :<View style={{gap:10}}><BrandHeading size="page" tone={ink}>{copy("mark")}</BrandHeading><Text style={{...t.type.body,color:t.muted}}>{copy("private")}</Text><Button onPress={open}>{copy("setup")}</Button></View>}
 </View>;
}
