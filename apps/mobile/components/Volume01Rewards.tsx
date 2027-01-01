import { type ReactNode } from "react";
import { View, Pressable, StyleSheet, ScrollView, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppText as Text } from "./AppText";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import { useEntryTheme } from "../src/theme";
import { nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { VOLUME01_MEMBERSHIP_COPY } from "../../../lib/rewards/volume01-membership-copy";
import { useEditorialType } from "../src/editorialType";
import { useHaptics } from "../src/native/haptics";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { Volume01RewardsExport } from "./Volume01RewardsExport";
import { supabase } from "../src/lib/supabase";
import { useVolume01,useVolume01Display } from "../../../lib/rewards/use-volume01";
import { MILESTONES,STYLES,SHOP,EARNING,VOLUME01_PREVIEW,weekDays,displayLabel,styleColor,roleReward,type RewardAction,type Display } from "../../../lib/rewards/volume01";

export const volume01NativeEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VOLUME01_ENABLED==="true";
const endpoint=(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online").replace(/\/$/,"")+"/api/rewards";
const getSession=()=>supabase.auth.getSession();
function useOwner(owner:string|null,active:boolean){
 return useVolume01({enabled:volume01NativeEnabled,endpoint,owner,active,getSession});
}
export function Volume01Shortcut({owner,active,iconOnly=false}:{owner:string;active:boolean;iconOnly?:boolean}){
 const router=useRouter(),theme=useEntryTheme(),haptic=useHaptics();
 // Discovery is navigation only; isolated App Review and disabled reward reads remain fenced.
 const ordinary=nativeRawCapabilityAllowed("first-party-api");
 const {state}=useOwner(owner,active&&ordinary);
 if(!ordinary||!active)return null;
 return <Pressable accessibilityRole="link" testID="volume01-discovery" accessibilityLabel={state?`Volume 01 rewards, ${state.streak} day streak, ${state.points} points`:"Volume 01 Tip-Off, memberships and season details"} onPress={()=>{haptic("tab");router.push("/account/rewards");}} style={({pressed})=>({minHeight:44,minWidth:44,paddingHorizontal:iconOnly?3:12,paddingVertical:6,flexDirection:"row",alignItems:"center",justifyContent:iconOnly?"center":"space-between",gap:5,borderRadius:theme.radius.control,backgroundColor:iconOnly?"transparent":theme.surface,borderWidth:iconOnly?0:StyleSheet.hairlineWidth,borderColor:theme.border,opacity:pressed?.7:1})}>
  <Ionicons accessible={false} name="flame" color={theme.accentText} size={22}/>
  {iconOnly?<Text style={{color:theme.accentText,fontWeight:"700",fontSize:13}}>{state?.streak??"V1"}</Text>:<View style={{flex:1,minWidth:0,gap:2}}>
   <Text style={{color:theme.accentText,fontWeight:"700",fontSize:15}}>{state?`VOL. 01 · TIP-OFF · ${state.points} HP`:"VOL. 01 · TIP-OFF"}</Text>
   <Text style={{color:theme.muted,...theme.type.caption}}>Memberships &amp; season details</Text>
  </View>}
  {!iconOnly&&<Ionicons name="chevron-forward" color={theme.muted} size={18}/>}
 </Pressable>;
}
export function useNativeVolume01Display(viewer:string|null,profile:string,active:boolean){
 return useVolume01Display({enabled:volume01NativeEnabled,endpoint,owner:viewer,profile,active,getSession});
}
export function Volume01ProfileDisplay({viewer,profile,active,children}:{viewer:string;profile:string;active:boolean;children?:(display:Display|null)=>ReactNode}){
 const theme=useEntryTheme();
 const display=useVolume01Display({enabled:volume01NativeEnabled,endpoint,owner:viewer,profile,active,getSession});
 if(children)return <>{children(display)}</>;
 const label=displayLabel(display),color=styleColor(display);
 return label||color?<View style={{alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:6,borderWidth:1,borderRadius:18,borderColor:color||theme.accentText,paddingHorizontal:9,paddingVertical:4}}>
  <Ionicons name="ribbon-outline" size={16} color={color||theme.accentText}/><Text style={{color:theme.foreground,fontWeight:"700",fontSize:12}}>VOL. 01 · {label||STYLES.find(s=>s.id===display?.style)?.label}</Text>
 </View>:null;
}
function Volume01MembershipOptions(){
 const theme=useEntryTheme(),router=useRouter();
 // Navigation cannot grant a membership or prepare a purchase.
 if(!nativeRawCapabilityAllowed("first-party-api"))return null;
 return <View style={{gap:7,paddingTop:10,borderTopWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
  <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"700",fontSize:18}}>{VOLUME01_MEMBERSHIP_COPY.title}</Text>
  <Text style={{color:theme.muted,...theme.type.body}}>{VOLUME01_MEMBERSHIP_COPY.pro}</Text>
  <Text style={{color:theme.muted,...theme.type.body}}>{VOLUME01_MEMBERSHIP_COPY.premium}</Text>
  <Text style={{color:theme.muted,...theme.type.caption}}>{VOLUME01_MEMBERSHIP_COPY.terms}</Text>
  <Pressable testID="volume01-membership-options" accessibilityRole="link" onPress={()=>router.push("/membership")}
    style={({pressed})=>({minHeight:44,justifyContent:"center",alignItems:"center",padding:theme.spacing.sm,borderRadius:theme.radius.control,
      borderWidth:StyleSheet.hairlineWidth,borderColor:theme.accent,backgroundColor:theme.accentSurface,opacity:pressed?.7:1})}>
   <Text style={{color:theme.accentText,fontWeight:"700",textAlign:"center"}}>{VOLUME01_MEMBERSHIP_COPY.action}</Text>
  </Pressable>
 </View>;
}
export function Volume01RewardsScreen(){
 const theme=useEntryTheme(),insets=useSafeAreaInsets(),router=useRouter(),haptic=useHaptics();
 const editorial=useEditorialType();
 const {account,loading}=useNativeAccount(),active=useActiveScreen();
 const {state,busy,error,run}=useOwner(account?.user.id??null,active);
 const send=(a:RewardAction)=>{void run(a).then(ok=>haptic(ok?"publication":"error"));};
 const card={backgroundColor:theme.surface,borderColor:theme.border,borderWidth:StyleSheet.hairlineWidth,borderRadius:theme.radius.card,padding:14,gap:9};
 const heading={color:theme.foreground,fontSize:18,fontWeight:"700" as const};
 const body={color:theme.muted,fontSize:14};
 const action=(label:string,a?:RewardAction,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy}} disabled={disabled||busy} onPress={()=>a?send(a):void run()} style={({pressed})=>({minHeight:44,justifyContent:"center",alignItems:"center",paddingHorizontal:14,paddingVertical:8,borderRadius:theme.radius.control,backgroundColor:disabled||busy?theme.chip:theme.accentSurface,opacity:pressed?.7:1})}><Text style={{fontWeight:"700",color:disabled||busy?theme.muted:theme.accentText,textAlign:"center"}}>{label}</Text></Pressable>;
 return <ScrollView style={{flex:1,backgroundColor:theme.background}} contentContainerStyle={{padding:16,gap:14,paddingBottom:insets.bottom+(Platform.OS==="ios"?100:80),width:"100%",maxWidth:638,alignSelf:"center"}}>
  {!volume01NativeEnabled||!account||!state?<>
   <GlassSurface branded translucentContent style={{borderRadius:theme.radius.hero,padding:17,gap:12}}>
    <BrandHeading accessibilityRole="header" size="hero">VOL. 01 · TIP-OFF</BrandHeading>
    <Text style={body}>{VOLUME01_PREVIEW.description}</Text>
    {!volume01NativeEnabled?<Text style={body}>{VOLUME01_PREVIEW.status}</Text>:busy||loading?<Text style={body}>Checking your HoopPass…</Text>:!account?
     <Pressable accessibilityRole="link" onPress={()=>router.replace("/sign-in")} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>Sign in to open your HoopPass</Text></Pressable>:<>
      <Text style={body}>Rewards could not be verified yet.</Text>{action("Try again")}
     </>}
    <Volume01MembershipOptions/>
   </GlassSurface>
   <View style={card}>
    <Text accessibilityRole="header" style={heading}>How to earn HoopPoints</Text>
    {EARNING.map(e=><View key={e.id} style={{flexDirection:"row",alignItems:"center",gap:10}}><View style={{flex:1}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{e.label}</Text><Text style={body}>{e.detail}</Text></View><Text style={{color:theme.accentText,fontWeight:"700"}}>+{e.points} HP</Text></View>)}
    <Text style={body}>{VOLUME01_PREVIEW.activityNote}</Text>
   </View>
   <View style={card}>
    <Text accessibilityRole="header" style={heading}>HoopPass streak milestones</Text>
    {MILESTONES.map(m=><View key={m.id} style={{gap:2}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{m.days} days · {m.label}</Text><Text style={body}>{m.bonus}</Text></View>)}
    <Text style={body}>{VOLUME01_PREVIEW.collectionNote}</Text>
   </View>
   <View style={card}>
    <Text accessibilityRole="header" style={heading}>HoopPoints shop</Text>
    {SHOP.filter(r=>r.available).map(r=><View key={r.id} style={{gap:2}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{r.label} · {r.cost} HP</Text><Text style={body}>{r.detail}</Text></View>)}
    <Text style={body}>{VOLUME01_PREVIEW.shopNote}</Text>
    <Text style={body}>{VOLUME01_PREVIEW.pointsNote}</Text>
   </View>
  </>:<>
  <GlassSurface branded translucentContent style={{borderRadius:theme.radius.hero,padding:17,gap:12}}>
   <Text style={{color:theme.accentText,fontWeight:"700",letterSpacing:1}}>INAUGURAL SEASON</Text>
   <BrandHeading accessibilityRole="header" size="hero">VOL. 01 · TIP-OFF</BrandHeading>
   <Text style={body}>{state.status==="active"?"Every day counts. Build your legacy.":state.status==="upcoming"?"Season opens soon.":"Season archived. Keep your collection."}</Text>
   <Text style={body}>{state.startsOn} – {state.endsOn} · UTC</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",gap:12}}>
    <View><Text style={{...editorial("numbers",String(state.streak)),color:theme.accentText,fontSize:32,lineHeight:37}}>{state.streak}</Text><Text style={body}>Current streak</Text></View>
    <View><Text style={{...editorial("numbers",String(state.points)),color:theme.foreground,fontSize:32,lineHeight:37}}>{state.points}</Text><Text style={body}>HoopPoints</Text></View>
    <View><Text style={{...editorial("numbers",String(state.best)),color:theme.foreground,fontSize:32,lineHeight:37}}>{state.best}</Text><Text style={body}>Best streak</Text></View>
   </View>
   <View style={{flexDirection:"row",justifyContent:"space-between",gap:4}}>{weekDays(state).map(d=><View key={d.day} accessible accessibilityLabel={d.day+" "+d.status} style={{flex:1,alignItems:"center",gap:4}}><View style={{width:30,height:30,borderRadius:15,backgroundColor:d.status==="checked"?theme.accentSurface:theme.chip,alignItems:"center",justifyContent:"center"}}><Ionicons name={d.status==="checked"?"checkmark":d.status==="protected"?"shield-checkmark-outline":"ellipse-outline"} size={18} color={d.status==="empty"?theme.muted:theme.accentText}/></View><Text style={{color:theme.muted,fontSize:11}}>{d.day.slice(-2)}</Text></View>)}</View>
   {action(state.checkedIn?"Checked in today":"Daily check-in · +10 HP",{action:"checkin",value:null},state.checkedIn||state.status!=="active")}
   {action("Refresh earned activity",{action:"sync",value:null},state.status!=="active")}
   {error&&<Text accessibilityRole="alert" style={body}>Could not verify your change. Refresh and try again.</Text>}
   <Volume01MembershipOptions/>
  </GlassSurface>
  <View style={card}><Text accessibilityRole="header" style={heading}>Weekly challenge</Text><Text style={body}>Check in on 5 days this volume week · +100 HP</Text><View accessibilityRole="progressbar" accessibilityValue={{min:0,max:5,now:Math.min(5,state.weekly)}} style={{height:7,borderRadius:4,backgroundColor:theme.chip,overflow:"hidden"}}><View style={{height:7,width:`${Math.min(100,state.weekly*20)}%`,backgroundColor:theme.accent}}/></View><Text style={body}>{Math.min(state.weekly,5)} / 5 check-ins</Text></View>
  <View style={card}><Text accessibilityRole="header" style={heading}>HoopPass · seasonal collection</Text>{MILESTONES.map(m=><View key={m.id} style={{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:5}}><Ionicons name={state.unlocks.includes(m.id)?"ribbon":"lock-closed-outline"} size={24} color={state.unlocks.includes(m.id)?theme.accentText:theme.muted}/><View style={{flex:1}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{m.days} days · {m.label}</Text><Text style={body}>{m.bonus}</Text></View>{state.unlocks.includes(m.id)&&action(state.badge===m.id?"Remove":"Display",{action:"badge",value:state.badge===m.id?null:m.id})}</View>)}
  <Text style={body}>Season badges are separate from Founder and verified status.</Text></View>
  <View style={card}><Text accessibilityRole="header" style={heading}>Profile customization</Text>{STYLES.map(s=><View key={s.id} style={{flexDirection:"row",alignItems:"center",gap:8}}><View style={{width:30,height:30,borderRadius:15,borderWidth:3,borderColor:s.color}}/><Text style={{flex:1,color:theme.foreground}}>{s.label}</Text>{action(state.style===s.id?"Remove":state.unlocks.includes(s.id)?"Equip":"Locked",{action:"style",value:state.style===s.id?null:s.id},!state.unlocks.includes(s.id))}</View>)}</View>
  <View style={card}><Text accessibilityRole="header" style={heading}>HoopPoints shop</Text>{SHOP.map(r=><View key={r.id} style={{paddingVertical:6,gap:5}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{r.label}{r.cost!==null?` · ${r.cost} HP`:""}</Text><Text style={body}>{r.detail}</Text>{r.available?action(state.unlocks.includes(r.id)?"Owned":"Redeem",{action:"redeem",value:r.id},state.unlocks.includes(r.id)||state.points<r.cost||state.status!=="active"):<Text style={body}>Coming later · no points charged</Text>}</View>)}
   {state.protectionAvailable&&action("Restore yesterday",{action:"protect",value:null},!state.canProtect)}
  </View>
  <View style={card}><Text accessibilityRole="header" style={heading}>Earn points</Text>{EARNING.map(e=><View key={e.id} style={{flexDirection:"row",alignItems:"center",gap:10}}><View style={{flex:1}}><Text style={{color:theme.foreground}}>{e.label}</Text><Text style={body}>{e.detail}{e.id==="reel"&&!state.reelRewards||e.id==="arena"&&!state.arenaRewards?" · held":""}</Text></View><Text style={{color:theme.accentText,fontWeight:"700"}}>+{e.points}</Text></View>)}<Text style={body}>HP is non-transferable, has no cash value and does not change membership access.</Text></View>
  <View style={card}><Text accessibilityRole="header" style={heading}>HoopRank</Text><Text style={body}>{state.rankOptIn&&state.rank!==null?`Your rank among opted-in members: #${state.rank}`:"Opt in to see your private points rank. Your name and points are not published."}</Text>{action(state.rankOptIn?"Opt out":"Opt in",{action:"rank",value:state.rankOptIn?"off":"on"})}</View>
  <View style={card}><Text accessibilityRole="header" style={heading}>Rewards for your role</Text><Text style={body}>{roleReward(account?.user.accountType)} · future offers; no fulfillment promised yet.</Text></View>
  <View style={card}><Volume01RewardsExport key={account.user.id} owner={account.user.id}/></View>
  </>}
 </ScrollView>;
}
