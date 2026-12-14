import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { composerText, type FeedComposerKey } from "../../../lib/mobile-copy/feed-composer-copy";
import { useRef } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {hoopChatDiscussionHint} from "../src/native/hoopChatGroupLinks";
import {groupAlertId} from "../src/native/groupAlertLinks";
import { parseGroupInvite } from "../src/native/deepLinks";
import { SafeAreaView } from "react-native-safe-area-context";
import { GroupMasthead, GroupSwitchLink } from "../components/GroupCourtside";
import HoopGroupsChannels from "../components/HoopGroupsChannels";
import { useMotionSetting } from "../src/motion/Provider";
import { useEntryTheme } from "../src/theme";

export default function HoopGroups() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const ct=(key:FeedComposerKey)=>composerText(language,key);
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
  const params=useLocalSearchParams<{slug?:string;group?:string;invitation?:string;channel?:string;discussion?:string}>();
  const {slug,group,invitation,channel}=params;
  const chatDiscussionHint=hoopChatDiscussionHint(params);
  const inviteSlug = parseGroupInvite(slug===undefined?group:slug);
  const invalidDetail=slug!==undefined&&!inviteSlug;
  const enabled = process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true";
  if(invalidDetail)return <SafeAreaView style={{flex:1,backgroundColor:theme.background,padding:16,gap:12}}><Text accessibilityRole="header" style={{color:theme.foreground,fontSize:26,fontFamily:"HoopCheckDisplay",fontWeight:"400"}}>{ft("Group unavailable")}</Text><Text style={{color:theme.muted}}>{ct("groupInvalid")}</Text><Text accessibilityRole="button" onPress={()=>router.replace("/hoopgroups")} style={{color:theme.accentText,minHeight:44,textDecorationLine:"underline"}}>{ft("Browse HoopGroups")}</Text></SafeAreaView>;
  return <SafeAreaView edges={["bottom","left","right"]} style={{flex:1,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={{
      paddingHorizontal:theme.spacing.md,paddingTop:theme.spacing.sm,gap:theme.spacing.sm,paddingBottom:theme.spacing.xl,maxWidth:700,width:"100%",alignSelf:"center"}}>
      <View ref={content} collapsable={false} style={{gap:14}}>
      {(!inviteSlug && !chatDiscussionHint) || !enabled ? <>
        <GroupMasthead eyebrow="HOOPGROUPS" title="Find your basketball community" description={enabled ? "Discover independent groups, join discussions, or start a group of your own." : "Independent groups are not available yet. Team Fan Groups are listed separately."} />
        <GroupSwitchLink label="Team Fan Groups" detail="Find the fan group for a club." onPress={() => router.push("/team-hub/groups")} />
      </> : null}
      {enabled ? <HoopGroupsChannels inviteSlug={inviteSlug} invitationHint={groupAlertId(invitation)} discussionHint={chatDiscussionHint ?? groupAlertId(channel)} fromChat={Boolean(chatDiscussionHint)} jumpToPost={jumpToPost} /> : <>
        <View style={{padding:14,gap:7,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.card,backgroundColor:theme.surface}}>
          <Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:18}}>
            Community spaces are preparing for launch
          </Text>
          <Text style={{color:theme.muted,fontSize:12,lineHeight:19}}>
            Group creation, member channels and moderated posting are not enabled in this release yet.
            These are upcoming independent communities, not club fan groups.
          </Text>
        </View>
      </>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
