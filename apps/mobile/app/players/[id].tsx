import {nativeFollowPrivacyEnabled,readProfileFollowView,readProfileCardSelection,type FollowProfileView} from "../../src/native/followPrivacyClient";
import {NativeFollowRequestAction} from "../../components/NativeFollowRequestAction";
import {followPrivacyText} from "../../../../lib/mobile-copy/follow-privacy-copy";
import { guardNativeExternalAction, guardNativeRawHttp } from "../../src/native/reviewRawEffects";
import { useDetailHeaderInset } from "../../src/native/use-detail-header-inset";
import { useNativeVolume01Display } from "../../components/Volume01Rewards";
import { displayLabel,styleColor } from "../../../../lib/rewards/volume01";
import { canEnterNativeReels } from "../../src/native/nativeReelCatalog";
import {readAuthorizedPlayer,BlockedPlayerProfile} from "../../src/native/playerProfilePrefetch";
import {nativeBasicDmEnabled} from "../../components/NativeDirectMessages";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { SwipePanel } from "../../components/SwipePanel";
import {feedInteractionText} from "../../../../lib/mobile-copy/feed-interaction-copy";
import { nativeFeatureText } from "../../src/native/featureCopy";
import { countryFlag } from "../../src/countryFlag";
import { TipOffPanel } from "../../components/TipOffPanel";
import { BrandHeading } from "../../components/BrandHeading";
import { OwnAffiliations } from "../../components/OwnAffiliations";
import { PlayerCareer } from "../../components/PlayerCareer";
import { PrivateContractCountdown } from "../../components/PrivateContractCountdown";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { PlayerPassport } from "../../components/PlayerPassport";
import { PlayerProfileReadiness } from "../../components/PlayerProfileReadiness";
import { nativeCareerClaimsEnabled } from "../../src/native/careerClaims";
import { PlayerAccess } from "../../components/PlayerAccess";
import { PublicPremiumProfileBadge } from "../../components/PremiumProfileBadges";
import { FoundingMemberBadge } from "../../components/FoundingMemberBadge";
import { ProfileAvatar } from "../../components/ProfileAvatar";
import { NativePlayerAchievements } from "../../components/NativePlayerAchievements";
import { NativePlayerPublishedHighlights } from "../../components/NativePlayerPublishedHighlights";
import { NativePlayerFollow } from "../../components/NativePlayerFollow";
import { NativeProfilePosts } from "../../components/NativeProfilePosts";
import { NativePlayerSocialStats } from "../../components/NativePlayerSocialStats";
import { NativePlayerInfoStrip } from "../../components/NativePlayerInfoStrip";
import { NativePlayerOwnReviews } from "../../components/NativePlayerOwnReviews";
import { type PlayerProfile, type PlayerViewer } from "../../src/native/playerProfiles";
import { GlassCard, Button } from "../../src/primitives";
import { Ionicons } from "@expo/vector-icons";
import { Sheet } from "../../components/Sheet";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useHaptics } from "../../src/native/haptics";
import { useNetwork, requireOnline } from "../../src/native/network";
import { ContentLoadingPlaceholder } from "../../components/ContentLoadingPlaceholder";
import { useEntryTheme, type EntryTheme } from "../../src/theme";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, RefreshControl, Share, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../../src/lib/supabase";
import { readWithDeadline } from "../../src/native/readDeadline";
import { isFeedId } from "../../src/native/feedClient";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { identityTagsEnabled } from "../../src/native/identityTags";
import { mentionLookupEnabled } from "../../src/native/mentionSuggestions";

// The native bottom-sheet input integrates with mobile keyboards; RN Web does not expose its focus API.
const profileTabs=["Career","Posts","Reels","Reviews"] as const;
const ProfileReportInput=Platform.OS==="web"?TextInput:BottomSheetTextInput;

export default function PlayerDetailScreen() {
  const headerInset = useDetailHeaderInset();
  const { id: rawId, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const id = typeof rawId === "string" ? rawId : "";
  return <PlayerAccess headerInset={headerInset}>{viewer => <PlayerProfileDetails headerInset={headerInset} key={JSON.stringify([viewer.id, viewer.accountType, id, section])} viewer={viewer} id={id} passportPreview={section==="passport"&&id===viewer.id} initialMediaTab={section==="posts"?"Posts":section==="reels"?"Reels":null} />}</PlayerAccess>;
}

function PlayerProfileDetails({ viewer, id, initialMediaTab, passportPreview, headerInset = 0 }: { viewer: PlayerViewer; id: string; headerInset?: number; passportPreview: boolean; initialMediaTab: "Posts"|"Reels"|null }) {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const styles = createStyles(theme);
  const {width,fontScale}=useWindowDimensions();
  const compactHero=width<370||fontScale>1.27;
  const stackedReportActions=width<375||fontScale>1.2;
  const { id: viewerId, accountType } = viewer;
  const { account } = useNativeAccount();
  const router = useRouter();
  const haptic = useHaptics();
  const [selectedTab,setProfileTab]=useState<(typeof profileTabs)[number]>(initialMediaTab??"Career");
  const canReadPosts=account?.user.id===viewerId&&account.features.canReadHoopFeed;
  const canWatchReels=canEnterNativeReels(canReadPosts);
  const ownPlayerProfile=id===viewerId&&accountType==="player";
  const visibleProfileTabs=profileTabs.filter(tab=>tab==="Posts"?canReadPosts:tab==="Reels"?canWatchReels:tab==="Reviews"?ownPlayerProfile:true);
  const profileTab=visibleProfileTabs.includes(selectedTab)?selectedTab:"Career";
  const { revision, offline } = useNetwork();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshId, setRefreshId] = useState(0);
  const [followRevision,setFollowRevision]=useState(0);
  const [followView,setFollowView]=useState<FollowProfileView|null>(null);
  const [followBusy,setFollowBusy]=useState(false);
  const followGateRevision=nativeFollowPrivacyEnabled?followRevision:0;
  const followAllowed=!nativeFollowPrivacyEnabled||id===viewerId||(!followBusy&&followView?.status==="ok"&&followView.content_allowed);
  const profileContentAllowed=!nativeFollowPrivacyEnabled||Boolean(followAllowed&&!offline);
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const reportInFlight = useRef(false);
  const activeScreen=useActiveScreen();
  useLayoutEffect(()=>{if(nativeFollowPrivacyEnabled&&id!==viewerId){setFollowView(null);setLoading(true);}},[activeScreen,id,viewerId,refreshId,revision,offline,followGateRevision]);
  const seasonalDisplay=useNativeVolume01Display(viewerId,id,activeScreen&&!offline&&player?.id===id&&profileContentAllowed);
  const seasonalColor=styleColor(seasonalDisplay),seasonalLabel=displayLabel(seasonalDisplay);
  const [confirmBlock,setConfirmBlock]=useState(false),[blockBusy,setBlockBusy]=useState(false),[blockError,setBlockError]=useState("");
  const blockLock=useRef(false),live=useRef(false);
  useEffect(()=>{live.current=activeScreen;return()=>{live.current=false;};},[activeScreen]);
  const [reportMessage, setReportMessage] = useState("");

  useEffect(() => {
    let active = true;
    const controller=new AbortController();
    async function load() {
      setError("");
      try {
        if(offline)throw Error("Profile unavailable.");
        if(!active)return;
        let view:FollowProfileView|null=null;
        if(nativeFollowPrivacyEnabled){setFollowView(null);setLoading(true);view=await readProfileFollowView(viewerId,id,controller.signal);if(!active)return;if(view.status!=="ok"&&id!==viewerId)throw Error("Profile unavailable.");}
        let result = await readAuthorizedPlayer({ id: viewerId, accountType }, id);
        if (!active) return;
        if(nativeFollowPrivacyEnabled&&id!==viewerId&&result&&view?.status==="ok"){
          const card=await readProfileCardSelection(viewerId,id,controller.signal);
          const latest=await readProfileFollowView(viewerId,id,controller.signal);
          if(!active)return;if(latest.status!=="ok"||latest.content_allowed!==view.content_allowed||latest.relationship!==view.relationship||latest.target_mode!==view.target_mode)throw Error("Profile unavailable.");
          view=latest;
          if(card)result={...result,current_team_id:card.teamId,current_team_womens:card.womens,current_team:card.freeAgent?null:card.teamName??result.current_team,free_agent:card.freeAgent};
        }
        if (!active) return;
        setPlayer(result);
        if(nativeFollowPrivacyEnabled)setFollowView(view);
        if (!result) setError("This profile is unavailable for your account.");
      } catch (failure) {
        if (active) { setPlayer(null); setFollowView(null); setError(failure instanceof BlockedPlayerProfile?"This account is blocked. Manage blocked accounts in Settings.":"This profile could not be verified. Reconnect and try again."); }
      }
      if (!active) return;
      setLoading(false);
      setRefreshing(false);
    }
    if (!id) { setError("This profile link is invalid."); setLoading(false); }
    else if (activeScreen) void load();
    return () => { active = false; controller.abort(); };
  }, [id, revision, refreshId, offline, viewerId, accountType, activeScreen, followGateRevision]);

  async function blockProfile(){
    if(blockLock.current||!live.current||!player||player.id!==id||id===viewerId||!isFeedId(id)||offline)return;
    blockLock.current=true;setBlockBusy(true);setBlockError("");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const session=await readWithDeadline(()=>supabase.auth.getSession());
      if(session.error||!session.data.session||session.data.session.user.id!==viewerId||!live.current||controller.signal.aborted)throw Error("Verify access.");
      const header="Bearer "+session.data.session.access_token;
      const result=await supabase.from("user_blocks").insert({blocker_id:viewerId,blocked_id:id}).setHeader("Authorization",header).abortSignal(controller.signal);
      if(result.error&&result.error.code!=="23505")throw Error("Block unavailable.");
      const row=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",viewerId).eq("blocked_id",id).setHeader("Authorization",header).abortSignal(controller.signal).maybeSingle();
      if(row.error||row.data?.blocked_id!==id||controller.signal.aborted)throw Error("Block not confirmed.");
      const after=await readWithDeadline(()=>supabase.auth.getSession());
      if(live.current&&!after.error&&after.data.session?.user.id===viewerId){setPlayer(null);setConfirmBlock(false);setReporting(false);setError("This account is blocked. Manage blocked accounts in Settings.");}
    }catch{if(live.current)setBlockError("Block could not be confirmed. Refresh before retrying.");}
    finally{clearTimeout(timer);blockLock.current=false;if(live.current)setBlockBusy(false);}
  }
  async function submitReport() {
    const reason = reportReason.trim();
    if (reportInFlight.current || reportSubmitting || !player || player.id !== id || player.id === viewerId) return;
    if (Array.from(reason).length < 3 || Array.from(reason).length > 500) {
      setReportMessage("Please enter a reason of 3–500 characters.");
      return;
    }
    const apiOrigin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim().replace(/\/$/, "");
    if (!apiOrigin) {
      setReportMessage("Reporting is temporarily unavailable because the app API is not configured.");
      return;
    }
    reportInFlight.current = true;
    setReportSubmitting(true);
    setReportMessage("");
    try {
      await requireOnline();
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token || session.user.id !== viewerId) {
        setReportMessage("Please sign in again before reporting this profile.");
        return;
      }
      const verified = await supabase.auth.getUser(session.access_token);
      if (verified.error || verified.data.user?.id !== viewerId) throw new Error("Session changed");
      const response = await guardNativeRawHttp(()=>fetch(`${apiOrigin}/api/profile-reports`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ profileId: player.id, reason }),
      }));
      const result = await response.json().catch(() => ({})) as { error?: string; ok?: boolean };
      if (!response.ok || result.ok !== true) {
        haptic("error");
        setReportMessage(result.error || "We couldn't submit your report. Please try again.");
        return;
      }
      haptic("posted");
      setReportReason("");
      setReporting(false);
      setReportMessage("Report submitted. Thank you for helping keep HoopCheck safe.");
    } catch {
      haptic("error");
      setReportMessage("Couldn't connect to HoopCheck. Check your connection and try again.");
    } finally {
      reportInFlight.current = false;
      setReportSubmitting(false);
    }
  }

  const name = player?.display_name || ("Player profile");
  // The screen's one share action lives in the header. It replaces the
  // stacked "Share profile" link and "Share card" button that used to sit
  // in the hero.
  const shareProfile = () => {
    if (!player || (nativeFollowPrivacyEnabled&&id!==viewerId&&followView?.status!=="ok")) return;
    void guardNativeExternalAction(()=>Share.share({ title: name, message: `${name}\nShared via HoopCheck™\nhttps://hoopcheck.online/players/${player.id}` })).catch(() => {});
  };
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
      {passportPreview?<Stack.Screen options={{title:"Player Passport"}}/>:player?<Stack.Screen options={{title:"PLAYER PROFILE",headerRight:()=>(<Pressable accessibilityRole="button" accessibilityLabel="Share profile" onPress={shareProfile} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons accessible={false} name="share-outline" size={21} color={theme.accent}/></Pressable>)}}/>:null}
      <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} keyboardDismissMode="on-drag" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefreshId(value => value + 1); }} />} contentContainerStyle={[styles.content, { paddingTop: 12 + headerInset, paddingBottom: 24 }]} keyboardShouldPersistTaps="handled">
        {loading ? <ContentLoadingPlaceholder variant="profile" label="Loading player profile" /> : error ? (
          <View style={styles.empty}><Text style={styles.emptyTitle}>Profile unavailable</Text><Text style={styles.body}>{error}</Text><Button secondary onPress={() => setRefreshId(v => v + 1)}>Retry profile</Button>{id === viewerId ? <Button onPress={() => router.push("/account/career-history")}>Manage Career Passport</Button> : <Button style={styles.button} onPress={() => router.replace("/players")}><Text style={styles.buttonText}>Return to player search</Text></Button>}</View>
        ) : player && passportPreview ? <><PlayerPassport player={player} inline />{activeScreen && !offline ? <PlayerCareer key={`${viewerId}:${player.id}:passport-preview`} playerId={player.id} viewer={viewer} passportOnly /> : null}</> : player ? (
          <>
            <View style={styles.hero}>
              <View style={{width:"100%",gap:theme.spacing.sm}}>
                <TipOffPanel testID="player-registry-hero" style={{minHeight:108,paddingVertical:14,gap:10}}>
                  <View style={{flexDirection:compactHero?"column":"row",alignItems:compactHero?"flex-start":"center",gap:11}}>
                    <View style={{padding:2,borderRadius:60,borderWidth:seasonalColor?3:2,borderColor:seasonalColor||theme.accent,backgroundColor:theme.surface}}><ProfileAvatar url={player.avatar_url} name={name} size={compactHero?56:72}/></View>
                    <View style={{flex:compactHero?undefined:1,minWidth:0,alignSelf:compactHero?"stretch":"auto",gap:4}}>
                      <View style={{flexDirection:"row",alignItems:"center",gap:6}}>
                        <BrandHeading accessibilityRole="header" size="hero" accessibilityLabel={name} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.65} style={{flexShrink:1,minWidth:0}}>{name}</BrandHeading>
                        {player.player_verified ? <Ionicons accessible={false} accessibilityLabel="Verified player" name="checkmark-circle" size={19} color={theme.accentText}/> : null}
                      </View>
                      <Text style={{...theme.type.metadata,color:theme.muted}}>{player.position ? `Professional player · ${player.position}` : "Professional player"}</Text>
                      {player.free_agent===true&&nativeFollowPrivacyEnabled&&!profileContentAllowed?<Text style={{...theme.type.metadata,color:theme.foreground}}>{followPrivacyText(language,"freeAgent")}</Text>:null}
                      {player.current_team?.trim() ? (player.current_team_id ? <Pressable accessibilityRole="link" accessibilityLabel={`Current team: ${player.current_team.trim()}`} onPress={() => router.push(player.current_team_womens ? {pathname:"/womens/[id]",params:{id:player.current_team_id as string}} : {pathname:"/teams/[id]",params:{id:player.current_team_id as string}})} style={{minHeight:32,justifyContent:"center"}}><Text style={{...theme.type.metadata,color:theme.accentText,fontWeight:"700"}}>{player.current_team.trim()} →</Text></Pressable> : <Text style={{...theme.type.metadata,color:theme.foreground}}>{player.current_team.trim()}</Text>) : null}
                      {profileContentAllowed&&player.country?<Text accessibilityLabel={`Nationality: ${player.country}`} style={{...theme.type.metadata,color:theme.foreground}}>{[countryFlag(player.country),player.country].filter(Boolean).join(" ")}</Text>:null}
                    </View>
                  </View>
                  {profileContentAllowed&&seasonalLabel&&<Text style={{color:theme.accentText,fontWeight:"800",fontSize:12}}>VOL. 01 · {seasonalLabel}</Text>}
              {profileContentAllowed&&player.id===id&&viewerId?<PublicPremiumProfileBadge viewer={viewerId} profileId={player.id} active={activeScreen&&!offline}/>:null}
                  {profileContentAllowed?<FoundingMemberBadge key={viewerId+":"+player.id} userId={player.id} activeScreen={activeScreen&&!offline&&account?.user.id===viewerId} revision={refreshId+revision} publicProfile={player.id!==viewerId} />:null}
                </TipOffPanel>
                {player.bio?.trim()?<View style={{gap:4,paddingTop:7}}>
                  <Text style={{...theme.type.caption,color:theme.muted,fontWeight:"700"}}>{nativeFeatureText(language,"Bio")}</Text>
                  <Text selectable style={{...theme.type.body,color:theme.foreground}}>{player.bio.trim()}</Text>
                </View>:null}
              </View>
              {activeScreen&&!offline&&account?.user.id===viewerId?<NativePlayerSocialStats key={JSON.stringify([viewerId,accountType,id,refreshId,revision,followRevision,account.features.canReadHoopFeed])} viewerId={viewerId} profileId={id} canReadPosts={account.features.canReadHoopFeed&&profileContentAllowed} followView={nativeFollowPrivacyEnabled?followView:undefined} allowHighlights={profileContentAllowed} revealInitial={refreshId===0&&revision===0} onPostsPress={canReadPosts&&profileContentAllowed?()=>setProfileTab("Posts"):undefined} onFollowersPress={ownPlayerProfile?()=>router.push({pathname:"/connections",params:{view:"followers"}}):undefined} onFollowingPress={ownPlayerProfile?()=>router.push("/connections"):undefined}/>:null}
              {profileContentAllowed?<NativePlayerInfoStrip player={player} own={ownPlayerProfile} onAddYours={() => router.push("/account/edit")} />:null}
              <View style={{flexDirection:"row",gap:theme.spacing.sm,alignItems:"flex-start"}}>
                {player.id === viewerId && accountType === "player" ? <View style={{flex:1}}><Button onPress={() => router.push("/account/edit")}>Edit Profile</Button></View> : null}
                {identityTagsEnabled && mentionLookupEnabled && activeScreen && !offline && player.id===viewerId && accountType==="player" && account?.user.id===viewerId && account.user.accountType==="player" && account.features.canReadHoopFeed ? <View style={{flex:1}}><Button secondary onPress={()=>{if(live.current)router.push({pathname:"/feed",params:{tags:"accepted"}});}}>Tagged</Button></View> : null}
                {activeScreen&&!offline&&account?.user.id===viewerId&&player.id!==viewerId?<View testID="player-profile-follow-action" style={{flex:1}}>{nativeFollowPrivacyEnabled?followView?.status==="ok"?<NativeFollowRequestAction owner={viewerId} target={player.id} receipt={followView} onInvalidate={()=>setFollowBusy(true)} onRefresh={()=>{setFollowView(null);setFollowBusy(false);setFollowRevision(n=>n+1);}}/>:null:<NativePlayerFollow key={viewerId+":"+player.id} viewer={viewer} profileId={player.id} onChange={()=>setFollowRevision(n=>n+1)}/>}</View>:null}
                {nativeBasicDmEnabled&&activeScreen&&!offline&&player.id!==viewerId?<View style={{flex:1}}><Button secondary onPress={()=>router.push({pathname:"/messages",params:{dm:"1",peer:player.id}})}>Message</Button></View>:null}
              </View>
            </View>
            {!profileContentAllowed&&nativeFollowPrivacyEnabled?<View style={{gap:8,paddingVertical:20}}><Ionicons name="lock-closed-outline" size={24} color={theme.accentText}/><Text style={styles.body}>{followView?.status==="ok"&&followView.target_mode==="private"?followPrivacyText(language,"lockNote"):followPrivacyText(language,"unavailable")}</Text></View>:<>
            <View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:fontScale>1.15||width<370?"wrap":"nowrap",borderBottomWidth:1,borderColor:theme.border}}>{visibleProfileTabs.map(item=><Pressable key={item} accessibilityRole="tab" accessibilityState={{selected:profileTab===item}} onPress={()=>{if(item!==profileTab){haptic("tab");setProfileTab(item);}}} style={{minHeight:48,flex:1,minWidth:fontScale>1.15||width<370?110:0,justifyContent:"center",alignItems:"center",paddingHorizontal:6,paddingVertical:6,borderRadius:10,backgroundColor:profileTab===item?theme.accentSurface:"transparent",borderBottomWidth:2,borderBottomColor:profileTab===item?theme.accent:"transparent"}}><Text style={{color:profileTab===item?theme.accentText:theme.muted,fontWeight:"700",textAlign:"center",fontSize:13}}>{item==="Posts"?feedInteractionText(language,"posts"):nativeFeatureText(language,item)}</Text></Pressable>)}</View>
            <SwipePanel tabs={visibleProfileTabs} value={profileTab} onChange={setProfileTab} style={{minHeight:180}}>
            {profileTab==="Posts"&&(activeScreen||viewerId===id)&&!offline&&canReadPosts?<NativeProfilePosts key={JSON.stringify([viewerId,id,refreshId,revision])} viewerId={viewerId} profileId={id} active={activeScreen}/>:null}
            {profileTab==="Reels"&&activeScreen&&canWatchReels?(offline?<Text style={styles.body}>Reconnect to check published Reels.</Text>:<NativePlayerPublishedHighlights key={JSON.stringify([viewerId,player.id,refreshId,revision])} owner={viewerId} playerId={player.id}/>):null}
            {profileTab==="Reviews"&&ownPlayerProfile&&activeScreen&&!offline?<NativePlayerOwnReviews key={JSON.stringify([viewerId,id,refreshId,revision])} owner={id}/>:null}
            <View style={{display:profileTab==="Career"?"flex":"none"}}>
            {activeScreen && player.id === viewerId && accountType === "player" && account?.user.id === viewerId && account.user.accountType === "player" ? <PlayerProfileReadiness player={player} onEdit={() => router.push("/account/edit")} onVerify={() => router.push("/account/verification")} /> : null}
            {player.current_team?.trim() ? <View style={{flexDirection:"row",gap:theme.spacing.md,alignItems:"center",paddingVertical:8}}>
              <View style={{width:44,height:44,borderRadius:22,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"800"}}>{player.current_team.trim().split(/\s+/).slice(0,2).map(word=>word.charAt(0).toUpperCase()).join("")}</Text></View>
              <View style={{flex:1,minWidth:0}}>
                <Text style={{color:theme.accent,...theme.type.caption}}>{nativeFeatureText(language,"Current team")}</Text>
                <Text style={{color:theme.foreground,...theme.type.section}}>{player.current_team.trim()}</Text>
                <Text style={{color:theme.muted}}>{[player.current_country, nativeFeatureText(language,"Now")].filter(Boolean).join(" · ")}</Text>
              </View>
              {player.current_team_id ? <Pressable accessibilityRole="link" accessibilityLabel={`Open team page: ${player.current_team.trim()}`} onPress={() => router.push(player.current_team_womens ? {pathname:"/womens/[id]",params:{id:player.current_team_id as string}} : {pathname:"/teams/[id]",params:{id:player.current_team_id as string}})} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons accessible={false} name="chevron-forward" size={18} color={theme.accentText}/></Pressable> : null}
            </View> : null}
            {profileTab==="Career" && player.id===viewerId && accountType==="player" && account?.user.id===viewerId && account.user.accountType==="player"?<GlassCard style={styles.card}>
              <BrandHeading accessibilityRole="header">Career Passport</BrandHeading>
              <PlayerPassport player={player} />
              <Info label="Current team · Self-reported" value={player.current_team}/>
              <Button secondary onPress={() => router.push({pathname:"/account/edit",params:{section:"career"}})}>Choose or edit current team</Button>
              <Button secondary onPress={() => router.push("/account/career-history")}>{nativeCareerClaimsEnabled?"Add or verify past teams":"Manage Career Passport"}</Button>
              {player.player_verified ? <Text style={{ color: theme.success, marginTop: 8 }}>Verified professional player</Text> : null}
            </GlassCard>:null}
            <OwnAffiliations key={`${viewerId}:${player.id}`} profileId={player.id} />
            {profileTab==="Career" && activeScreen && !offline ? <PlayerCareer key={`${viewerId}:${player.id}:career`} playerId={player.id} viewer={viewer} /> : null}
            {profileTab==="Career" && player.id===viewerId && accountType==="player" && account?.user.id===viewerId && account.user.accountType==="player" ? <Pressable accessibilityRole="link" accessibilityLabel={nativeFeatureText(language,"Add a season")} onPress={() => router.push("/account/career-history")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:8}}><Ionicons accessible={false} name="add-circle-outline" size={20} color={theme.accentText}/><Text style={{color:theme.accentText,fontWeight:"700"}}>{nativeFeatureText(language,"Add a season")}</Text></Pressable> : null}
            {process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_ACHIEVEMENTS_ENABLED==="true"&&profileTab==="Career"&&activeScreen&&!offline&&account?.user.id===viewerId?<NativePlayerAchievements viewer={viewerId} player={player.id}/>:null}
            {activeScreen && player.id === viewerId && account?.user.id === viewerId && account.user.accountType === "player" && account.tier === "premium" ? <PrivateContractCountdown key={viewerId} /> : null}
            </View></SwipePanel></>}
            {player.id !== viewerId ? <GlassCard style={styles.reportCard}>
              <Text style={styles.sectionTitle}>Safety and reporting</Text>
              <Button secondary disabled={blockBusy} onPress={()=>setConfirmBlock(v=>!v)}>Block account</Button>
              {confirmBlock?<><Text style={styles.body}>Block this account? You can unblock it from Settings.</Text><Button disabled={blockBusy} onPress={()=>void blockProfile()}>Confirm block</Button><Button secondary disabled={blockBusy} onPress={()=>setConfirmBlock(false)}>Cancel</Button></>:null}
              {blockError?<Text accessibilityRole="alert" style={styles.body}>{blockError}</Text>:null}
              <Text style={styles.body}>If this profile contains impersonation, harassment, or inappropriate personal information, report it to the HoopCheck team.</Text>
              {(
                <Button accessibilityRole="button" style={styles.reportButton} onPress={() => { setReporting(true); setReportMessage(""); }}>
                  <Text style={styles.reportButtonText}>Report this profile</Text>
                </Button>
              )}
              <Sheet open={reporting} dismissible={!reportSubmitting} onClose={() => { if(!reportInFlight.current)setReporting(false); }} title="Report profile">
                <View style={[styles.reportForm,{direction}]}>
                  <Text style={styles.label}>Why are you reporting this profile?</Text>
                  <ProfileReportInput
                    accessibilityLabel="Reason for reporting profile"
                    value={reportReason}
                    onChangeText={setReportReason}
                    placeholder="Describe the impersonation, harassment or other concern"
                    placeholderTextColor={theme.muted}
                    editable={!reportSubmitting}
                    multiline
                    maxLength={500}
                    textAlignVertical="top"
                    style={[styles.reportInput,{textAlign:direction==="rtl"?"right":"left"}]}
                  />
                  {reporting&&reportMessage ? <Text accessibilityRole="alert" style={styles.reportMessage}>{reportMessage}</Text> : null}
                  <Text style={[styles.characterCount,{textAlign:direction==="rtl"?"left":"right"}]}>{Array.from(reportReason.trim()).length}/500</Text>
                  <View style={[styles.reportActions,{flexDirection:stackedReportActions?"column":"row"}]}>
                    <Button secondary disabled={reportSubmitting} style={[styles.cancelButton,{flex:stackedReportActions?undefined:1}]} onPress={() => { if(reportInFlight.current)return; setReporting(false); setReportReason(""); setReportMessage(""); }}>
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </Button>
                    <Pressable accessibilityRole="button" accessibilityState={{busy:reportSubmitting,disabled:reportSubmitting||Array.from(reportReason.trim()).length<3}} disabled={reportSubmitting || Array.from(reportReason.trim()).length < 3} style={[styles.reportButton,{marginTop:0,flex:stackedReportActions?undefined:1,minHeight:48}, (reportSubmitting || Array.from(reportReason.trim()).length < 3) && styles.disabledButton]} onPress={() => void submitReport()}>
                      <Text style={styles.reportButtonText}>{reportSubmitting ? "Submitting…" : "Submit report"}</Text>
                    </Pressable>
                  </View>
                </View>
              </Sheet>
              {!reporting&&reportMessage ? <Text accessibilityRole="alert" style={styles.reportMessage}>{reportMessage}</Text> : null}
            </GlassCard> : null}
            <Text style={styles.footer}>{nativeFollowPrivacyEnabled?followPrivacyText(language,"teamSelfReported"):"Public profile fields follow the player’s privacy and moderation settings. Verified team links are visible only to their owner here. Verify roster and free-agent status independently."}</Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Info({ label, value }: { label: string; value: string | number | null | undefined }) {
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  if (value === null || value === undefined || value === "") return null;
  return <View style={styles.infoRow}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: {flex:1,backgroundColor: theme.background},content: {padding:theme.spacing.lg,paddingBottom:theme.spacing.xl,width:"100%",maxWidth:720,alignSelf:"center"},back: {color: theme.accent,fontSize:14,fontWeight:"700",marginBottom:8},hero: {backgroundColor: theme.background,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,paddingBottom:theme.spacing.md,alignItems:"stretch",marginBottom:theme.spacing.md,gap:theme.spacing.md},avatar: {width:60,height:60,borderRadius:18,backgroundColor: theme.chip,alignItems:"center",justifyContent:"center",marginBottom:15},avatarText: {fontSize:26,fontWeight:"900",color: theme.onChip},kicker: {fontSize:10,fontWeight:"900",letterSpacing:1.4,color: theme.accent},heroTitle: {fontSize:36,lineHeight:40,fontWeight: "400", fontFamily: "HoopCheckDisplay",color: theme.foreground,marginTop:5},emptyTitle: {fontSize:22,fontWeight:"900",color: theme.foreground,textAlign:"center"},handle: {color: theme.muted,fontSize:14,marginTop:4},pill: {backgroundColor: theme.chip,borderRadius:20,paddingHorizontal:10,paddingVertical:5,marginTop:12},pillText: {color: theme.onChip,fontSize:10,fontWeight:"900",letterSpacing:0.7},card: {backgroundColor: "transparent",borderRadius:0,padding:8,marginBottom:6,borderWidth:0,borderBottomWidth:1,borderColor: theme.border},sectionTitle: {...theme.type.ui,...theme.type.section,color: theme.foreground,marginBottom:theme.spacing.sm},infoRow: {paddingVertical:9,borderBottomWidth:1,borderBottomColor: theme.border,gap:4},label: {fontSize:11,fontWeight:"800",color: theme.muted,textTransform:"uppercase",letterSpacing:0.5},value: {fontSize:15,color: theme.foreground,fontWeight:"600"},body: {...theme.type.body,color: theme.muted},footer: {...theme.type.caption,color: theme.muted,textAlign:"center",paddingHorizontal:4,marginTop:4},loader: {marginTop:60},empty: {backgroundColor: "transparent",padding:22,borderRadius: 0,alignItems:"center"},button: {backgroundColor: theme.button,padding:13,borderRadius: theme.radius.control,marginTop:16},buttonText: {color: theme.onButton,fontWeight:"900"},reportCard: {paddingVertical:12,marginBottom:8,borderTopWidth:StyleSheet.hairlineWidth,borderColor: theme.border},reportButton: {backgroundColor: theme.button,paddingHorizontal:14,paddingVertical:12,borderRadius: theme.radius.control,alignItems:"center",justifyContent:"center",marginTop:14},reportButtonText: {color: theme.onButton,fontWeight:"800",fontSize:14},reportForm: {marginTop:12},reportInput: {minHeight:100,borderWidth:1,borderColor: theme.border,borderRadius: theme.radius.control,padding:12,color: theme.foreground,fontSize:14,marginTop:8},characterCount: {fontSize:11,color: theme.muted,textAlign:"right",marginTop:5},reportActions: {flexDirection:"row",gap:10,marginTop:12},cancelButton: {flex:1,borderWidth:1,borderColor: theme.border,padding:12,borderRadius: theme.radius.control,alignItems:"center",justifyContent:"center"},cancelButtonText: {color: theme.foreground,fontWeight:"800"},disabledButton: {opacity:0.5},reportMessage: {marginTop:10,color: theme.error,fontSize:13,lineHeight:19}
});
