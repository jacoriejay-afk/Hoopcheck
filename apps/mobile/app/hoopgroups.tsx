import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { composerText, type FeedComposerKey } from "../../../lib/mobile-copy/feed-composer-copy";
import { Platform, ScrollView, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { useLocalSearchParams, useRouter } from "expo-router";
import {hoopChatDiscussionHint} from "../src/native/hoopChatGroupLinks";
import {groupAlertId} from "../src/native/groupAlertLinks";
import { parseGroupInvite } from "../src/native/deepLinks";
import { SafeAreaView } from "react-native-safe-area-context";
import { GroupMasthead, GroupSwitchLink } from "../components/GroupCourtside";
import HoopGroupsChannels from "../components/HoopGroupsChannels";
import { BrandHeading } from "../components/BrandHeading";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function HoopGroups() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const ct=(key:FeedComposerKey)=>composerText(language,key);
  const theme = useEntryTheme();
  const router=useRouter();
  const params=useLocalSearchParams<{slug?:string;group?:string;invitation?:string;channel?:string;discussion?:string;parent?:string;comment?:string}>();
  const {slug,group,invitation,channel}=params;
  const chatDiscussionHint=hoopChatDiscussionHint(params);
  const inviteSlug = parseGroupInvite(slug===undefined?group:slug);
  const invalidDetail=slug!==undefined&&!inviteSlug;
  const enabled = process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true";
  if(invalidDetail)return <SafeAreaView style={{flex:1,backgroundColor:theme.background}}>
    <ScrollView contentContainerStyle={{padding:16,gap:12}}>
      <BrandHeading accessibilityRole="header" size="page">{ft("Group unavailable")}</BrandHeading>
      <Text style={{color:theme.muted}}>{ct("groupInvalid")}</Text>
      <Button secondary onPress={()=>router.replace("/hoopgroups")}>{ft("Browse HoopGroups")}</Button>
    </ScrollView>
  </SafeAreaView>;
  return <SafeAreaView edges={["bottom","left","right"]} style={{flex:1,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}}>
    {enabled ? <HoopGroupsChannels inviteSlug={inviteSlug} invitationHint={groupAlertId(invitation)} discussionHint={chatDiscussionHint ?? groupAlertId(channel)} commentParent={groupAlertId(params.parent)} commentHint={groupAlertId(params.comment)} fromChat={Boolean(chatDiscussionHint)}
      header={!inviteSlug&&!chatDiscussionHint?<View style={{gap:14}}><GroupMasthead eyebrow="HOOPGROUPS" title={ct("groupFind")} description={ct("groupTagline")}/>
        <GroupSwitchLink label="Team Fan Groups" detail="Find the fan group for a club." onPress={()=>router.push("/team-hub/groups")}/></View>:null}/>:
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={{
      paddingHorizontal:theme.spacing.md,paddingTop:theme.spacing.sm,gap:14,paddingBottom:theme.spacing.xl,maxWidth:700,width:"100%",alignSelf:"center"}}>
        <GroupMasthead eyebrow="HOOPGROUPS" title={ct("groupFind")} description="Independent groups are not available yet. Team Fan Groups are listed separately."/>
        <GroupSwitchLink label="Team Fan Groups" detail="Find the fan group for a club." onPress={()=>router.push("/team-hub/groups")}/>
        <View style={{padding:14,gap:7,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.card,backgroundColor:theme.surface}}>
          <Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:18}}>
            Community spaces are preparing for launch
          </Text>
          <Text style={{color:theme.muted,fontSize:12,lineHeight:19}}>
            Group creation, member channels and moderated posting are not enabled in this release yet.
            These are upcoming independent communities, not club fan groups.
          </Text>
        </View>
    </ScrollView>}
  </SafeAreaView>;
}
