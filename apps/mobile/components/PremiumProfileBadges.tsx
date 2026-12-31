import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";
import { BrandHeading } from "./BrandHeading";
import { Button } from "../src/primitives";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import {
  nativePremiumBadgesEnabled, parseBadgeCollection, parsePublicBadge, readProfileBadgePayload,
  type BadgeAction, type BadgeCollection, type ProfileBadge,
} from "../src/native/profile-badge-client";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
const getSession=()=>supabase.auth.getSession();
const artwork:Record<string,ComponentProps<typeof Ionicons>["name"]>={
  "player-paint-artist":"color-palette-outline","player-road-runner":"flash-outline","player-film-student":"film-outline",
  "fan-courtside-regular":"ticket-outline","fan-away-day":"airplane-outline","fan-full-court-fan":"basketball-outline",
  "coach-chalkboard":"clipboard-outline","coach-film-room":"videocam-outline","coach-bench-brain":"bulb-outline",
  "scout-floor-reader":"eye-outline","scout-film-notes":"document-text-outline","scout-hidden-gem":"diamond-outline",
  "agent-next-move":"compass-outline","agent-global-game":"globe-outline","agent-roster-connector":"git-network-outline",
  "manager-roster-canvas":"grid-outline","manager-game-day-desk":"calendar-outline","manager-travel-board":"map-outline",
  "club_admin-club-builder":"construct-outline","club_admin-home-court":"home-outline","club_admin-club-playbook":"book-outline",
  "admin-courtside-notebook":"journal-outline","admin-tipoff-clock":"time-outline","admin-whiteboard":"easel-outline",
};

function BadgeMark({item}: {item:ProfileBadge}){
  const theme=useEntryTheme();
  return <View accessible accessibilityLabel={`Premium collectible: ${item.label}`}
    style={{flexDirection:"row",alignItems:"center",gap:5,flexShrink:1,minWidth:0,alignSelf:"flex-start",backgroundColor:theme.accentSurface,borderColor:theme.accent,borderWidth:StyleSheet.hairlineWidth,borderRadius:20,paddingHorizontal:8,paddingVertical:3}}>
    <Ionicons accessible={false} name={artwork[item.id]??"diamond-outline"} size={16} color={theme.accentText}/>
    <Text style={{color:theme.accentText,fontWeight:"800",flexShrink:1,minWidth:0}}>{item.label}</Text>
  </View>;
}

export function PremiumBadgeCase({owner,role,active}: {owner:string;role:string;active:boolean}){
  const theme=useEntryTheme();
  const scope=owner+":"+role;
  const [expanded,setExpanded]=useState(false);
  const [state,setState]=useState<{scope:string;value:BadgeCollection}|null>(null);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const slot=useRef<AbortController|null>(null);
  const request=useCallback(async (action?:BadgeAction)=>{
    if(!nativePremiumBadgesEnabled||!active||slot.current)return;
    const ctl=new AbortController();
    slot.current=ctl;
    const timer=setTimeout(()=>ctl.abort(),10000);
    setBusy(true);setNotice("");
    try{
      const payload=await readProfileBadgePayload({origin,viewer:owner,getSession,request:{scope:"owner",action},signal:ctl.signal});
      if(slot.current===ctl&&!ctl.signal.aborted)setState({scope,value:parseBadgeCollection(payload)});
    }catch{
      if(slot.current===ctl){
        setState(null);
        setNotice(action?"Badge change wasn’t confirmed. Refresh your collection before trying again.":"Could not verify your badge collection.");
      }
    }finally{
      clearTimeout(timer);
      if(slot.current===ctl){slot.current=null;setBusy(false);}
    }
  },[active,owner,scope]);
  useEffect(()=>{
    if(!nativePremiumBadgesEnabled||!active)return;
    const stop=()=>{slot.current?.abort();slot.current=null;};
    void request();
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION")return;
      if(session?.user.id!==owner||event==="TOKEN_REFRESHED"||event==="USER_UPDATED"){
        stop();setState(null);setBusy(false);setExpanded(false);
        if(session?.user.id===owner)setNotice("Refresh your collection to confirm your badges.");
      }
    });
    return()=>{stop();data.subscription.unsubscribe();};
  },[active,owner,request]);
  if(!nativePremiumBadgesEnabled||!active)return null;
  const collection=state?.scope===scope?state.value:null;
  if(collection&&!collection.eligible)return null;
  const selected=collection?.catalog.find(item=>item.id===collection.selected);
  const showCollection=expanded&&collection?.eligible;
  return <View testID="premium-badge-case" style={{gap:8,borderTopColor:theme.border,borderTopWidth:StyleSheet.hairlineWidth}}>
    {selected?<BadgeMark item={selected}/>:null}
    <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(value=>!value)}
      style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.foreground,fontWeight:"800"}}>Premium badge collection</Text></Pressable>
    {expanded&&busy?<Text accessibilityRole="progressbar" style={{color:theme.muted}}>Checking your badges…</Text>:null}
    {expanded&&notice?<><Text accessibilityRole="alert" style={{color:theme.muted}}>{notice}</Text>
      <Button secondary disabled={busy} onPress={()=>void request()}>Refresh badges</Button></>:null}
    {showCollection?<View style={{gap:9}}>
      <BrandHeading accessibilityRole="header">Collect and display</BrandHeading>
      <Text style={{color:theme.muted}}>Collect badges for your account type. Pick one to display, or keep them all in your collection.</Text>
      {collection.catalog.map(item=>{
        const collected=collection.collected.includes(item.id);
        const showing=collection.selected===item.id;
        return <View key={item.id} style={{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border,paddingTop:8,gap:4}}>
          <BadgeMark item={item}/>
          <Text style={{color:theme.muted}}>{item.description}</Text>
          {showing?<Text accessibilityLiveRegion="polite" style={{color:theme.accentText}}>Showing on profile</Text>:
            <Button secondary disabled={busy} onPress={()=>void request(collected?{action:"select",badgeId:item.id}:{action:"collect",badgeId:item.id})}>
              {collected?`Show ${item.label}`:`Collect ${item.label}`}
            </Button>}
        </View>;
      })}
      {selected?<Button secondary disabled={busy} onPress={()=>void request({action:"select",badgeId:null})}>Hide Premium badge</Button>:null}
    </View>:null}
  </View>;
}

export function PublicPremiumProfileBadge({viewer,profileId,active}: {viewer:string;profileId:string;active:boolean}){
  const key=viewer+":"+profileId;
  const [state,setState]=useState<{key:string;item:ProfileBadge}|null>(null);
  useEffect(()=>{
    if(!nativePremiumBadgesEnabled||!active||!viewer||!profileId)return;
    const ctl=new AbortController();
    const timer=setTimeout(()=>ctl.abort(),8000);
    setState(null);
    void readProfileBadgePayload({origin,viewer,getSession,request:{scope:"public",profileId},signal:ctl.signal})
      .then(parsePublicBadge).then(item=>{if(item&&!ctl.signal.aborted)setState({key,item});})
      .catch(()=>{}).finally(()=>clearTimeout(timer));
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event!=="INITIAL_SESSION"&&(event==="TOKEN_REFRESHED"||event==="USER_UPDATED"||session?.user.id!==viewer)){
        ctl.abort();setState(null);
      }
    });
    return()=>{ctl.abort();clearTimeout(timer);data.subscription.unsubscribe();};
  },[active,key,profileId,viewer]);
  return nativePremiumBadgesEnabled&&active&&state?.key===key?<BadgeMark item={state.item}/>:null;
}
