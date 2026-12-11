import { useRef } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {groupAlertId} from "../src/native/groupAlertLinks";
import { parseGroupInvite } from "../src/native/deepLinks";
import { SafeAreaView } from "react-native-safe-area-context";
import HoopGroupsChannels from "../components/HoopGroupsChannels";
import { useMotionSetting } from "../src/motion/Provider";
import { useEntryTheme } from "../src/theme";

const planned = [
  { name: "World Basketball", category: "Global community", detail: "Hoopers everywhere, every level." },
  { name: "Players Network", category: "Players", detail: "Career journeys and overseas experiences." },
  { name: "Coaches Corner", category: "Coaches", detail: "Development, tactics and training." },
  { name: "Scouting Room", category: "Agents & Scouts", detail: "Professional networking." },
  { name: "Women’s Hoops", category: "Women’s basketball", detail: "Independent women's basketball conversations." },
];

export default function HoopGroups() {
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const scroll = useRef<ScrollView>(null);
  const content = useRef<View>(null);
  function jumpToPost(post: View) {
    if (!content.current) return;
    post.measureLayout(content.current, (_x, y) => {
      scroll.current?.scrollTo({ y: Math.max(0,y), animated: !reduced });
    });
  }
  const router=useRouter();
  const {slug,group,invitation,channel}=useLocalSearchParams<{slug?:string;group?:string;invitation?:string;channel?:string}>();
  const inviteSlug = parseGroupInvite(slug===undefined?group:slug);
  const invalidDetail=slug!==undefined&&!inviteSlug;
  const enabled = process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true";
  if(invalidDetail)return <SafeAreaView style={{flex:1,backgroundColor:theme.background,padding:16,gap:12}}><Text accessibilityRole="header" style={{color:theme.foreground,fontSize:22,fontWeight:"800"}}>Group unavailable</Text><Text style={{color:theme.muted}}>This group address is not valid.</Text><Text accessibilityRole="button" onPress={()=>router.replace("/hoopgroups")} style={{color:theme.accent,minHeight:44}}>Browse HoopGroups</Text></SafeAreaView>;
  return <SafeAreaView edges={["bottom","left","right"]} style={{flex:1,backgroundColor:theme.background}}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={{
      paddingHorizontal:theme.spacing.md,paddingTop:theme.spacing.sm,gap:theme.spacing.sm,paddingBottom:theme.spacing.xl,maxWidth:700,width:"100%",alignSelf:"center"}}>
      <View ref={content} collapsable={false} style={{gap:9}}>
      {!inviteSlug&&!groupAlertId(channel)?<View style={{backgroundColor:theme.surface,padding:18,borderRadius:theme.radius.hero,borderWidth:1,borderColor:theme.border,borderBottomWidth:3,borderBottomColor:theme.accent,gap:8}}><Text style={{color:theme.accent,fontSize:11,fontWeight:"800",letterSpacing:2}}>HOOPGROUPS / THE COMMUNITY</Text><Text accessibilityRole="header" style={{...theme.type.display,color:theme.foreground}}>FIND YOUR PEOPLE.</Text><Text style={{color:theme.muted,fontSize:14,lineHeight:21}}>Your game. Your people. Your community.</Text></View>:null}
      {enabled ? <HoopGroupsChannels inviteSlug={inviteSlug} invitationHint={groupAlertId(invitation)} discussionHint={groupAlertId(channel)} jumpToPost={jumpToPost} /> : <>
        <View style={{paddingVertical:9,gap:7,borderTopWidth:1,borderColor:theme.border}}>
          <Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:18}}>
            Community spaces are preparing for launch
          </Text>
          <Text style={{color:theme.muted,fontSize:12,lineHeight:19}}>
            Group creation, member channels and moderated posting are not enabled in this release yet.
            These are upcoming independent communities, not club fan groups.
          </Text>
        </View>
        {planned.map(space=><View key={space.name}
          style={{borderBottomWidth:1,borderColor:theme.border,paddingVertical:10,gap:4}}>
          <Text style={{color:theme.accent,fontSize:10,fontWeight:"800",letterSpacing:.8}}>
            {space.category.toUpperCase()}
          </Text>
          <Text style={{color:theme.foreground,fontSize:16,fontWeight:"800"}}>{space.name}</Text>
          <Text style={{color:theme.muted,fontSize:12}}>{space.detail}</Text>
        </View>)}
      </>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
