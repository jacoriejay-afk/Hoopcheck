import { useDockScroll } from "../src/native/dockScroll";
import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { Volume01Shortcut,useNativeVolume01Display } from "../components/Volume01Rewards";
import { displayLabel,styleColor } from "../../../lib/rewards/volume01";
import { NativeProfilePosts } from "../components/NativeProfilePosts";
import { frontPageBottomPadding } from "../src/native/mainDock";
import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import { CourtCardPress } from "../components/CourtCardPress";
import { useEditorialType } from "../src/editorialType";
import { OrangeIdentityHeader } from "../components/OrangeIdentityHeader";
import { BrandHeading } from "../components/BrandHeading";
import { nativeDirection } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import {clubOverviewText} from "../../../lib/team-hq/premium-club-overview";
import { LinearGradient } from "expo-linear-gradient";
import { nativeFeatureText } from "../src/native/featureCopy";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import { useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { PremiumBadgeCase } from "../components/PremiumProfileBadges";
import { TierLine } from "../components/TierLine";
import { countLabel } from "../src/native/countFormat";
import { formatNativeNumber } from "../src/native/languageFormat";
import { profileStatsLayout } from "../src/native/profileStatsLayout";
import { FoundingMemberBadge } from "../components/FoundingMemberBadge";
import { CreatorProfileTag } from "../components/CreatorProfileTag";
import { PrivateCoverPhoto } from "../components/PrivateCoverPhoto";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { verifiedSocialCount } from "../src/native/socialProfileStats";
import { Skeleton } from "../components/Motion";
import { countryFlag } from "../src/countryFlag";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { nativeVerifiedRosterEnabled } from "../src/native/verifiedClubRoster";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { nativeArenaSelfEnabled } from "../src/native/arenaSelfCheckIn";
import {nativeTeamFixtureIntakeEnabled,teamFixtureIntakeRole} from "../src/native/teamFixtureIntake";
import { nativeArenaClubEnabled } from "../src/native/arenaClubSetup";
import { nativeMarketAvailability } from "../src/native/playerMarketTransport";
import { marketRole, PLAYER_MARKET_NAVIGATION_ACCEPTED } from "../../../lib/player-market/player-market-release";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { photoStoriesEnabled } from "../src/native/photoStories";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";
import { supabase } from "../src/lib/supabase";
import { useNetwork } from "../src/native/network";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { readWithDeadline } from "../src/native/readDeadline";
import { connectionCounts } from "../src/native/connectionPresentation";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { profileCovers, profileSocialFields, readOwnAppearance, validProfileSocialUrl, readOwnProfile, type OwnProfile, type ProfileAppearance } from "../src/native/profileEditor";

type AccountGlyph = keyof typeof Ionicons.glyphMap;
function AccountRow({ icon, title, detail, onPress, last = false }: {
  icon: AccountGlyph; title: string; detail?: string; onPress: () => void; last?: boolean;
}) {
  const t = useEntryTheme();
  const { language } = useNativeLanguage();
  return <CourtCardPress accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({pressed})=>({
      flexDirection:"row",alignItems:"center",gap:t.spacing.sm,minHeight:t.touch.prominent,paddingHorizontal:t.spacing.md,
      paddingVertical:6,backgroundColor:pressed?t.accentSurface:"transparent",
      borderBottomWidth:last?0:StyleSheet.hairlineWidth,borderBottomColor:t.border,
    })}>
    <Ionicons name={icon} size={20} color={t.accent} />
    <View style={{flex:1,minWidth:0,gap:2}}>
      <Text style={{color:t.foreground,fontSize:14,fontWeight:"700"}}>{title}</Text>
      {detail?<Text style={{color:t.muted,fontSize:12,lineHeight:16,flexShrink:1}}>{detail}</Text>:null}
    </View>
    <Ionicons accessible={false} name={nativeDirection(language)==="rtl"?"arrow-back":"arrow-forward"} size={17} color={t.muted} />
  </CourtCardPress>;
}
function AccountGroup({ children }: { children: ReactNode }) {
  const t = useEntryTheme();
  return <View style={{borderBottomWidth:StyleSheet.hairlineWidth,
    borderColor:t.border,backgroundColor:"transparent",overflow:"hidden"}}>{children}</View>;
}
const AccountSections = createContext<{ expanded: (title:string)=>boolean; toggle: (title:string)=>void }>({ expanded: ()=>false, toggle: ()=>{} });
function AccountSection({title,children}: {title:string;children:ReactNode}) {
  const theme=useEntryTheme();
  const sections = useContext(AccountSections);
  const {language}=useNativeLanguage();
  const label=nativeFeatureText(language,title);
  const expanded = sections.expanded(title);
  return <View style={{borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{expanded}} aria-expanded={expanded} onPress={()=>sections.toggle(title)} style={{minHeight:48,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={{flex:1,color:theme.foreground,fontSize:15,fontWeight:"700"}}>{label}</Text><Ionicons name={expanded?"chevron-up":"chevron-down"} size={18} color={theme.muted}/></Pressable>{expanded?<AccountGroup>{children}</AccountGroup>:null}</View>;
}
export default function AccountScreen() {
  const type=useEditorialType();
  const insets=useSafeAreaInsets();
  const floatingHeader=Platform.OS==="ios";
  const [headerHeight,setHeaderHeight]=useState<number>();
  const headerInset=floatingHeader?(headerHeight??insets.top+54):0;
  const {width,fontScale}=useWindowDimensions();
  const stackProfileActions=width<340||fontScale>=1.45;
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const statLayout=profileStatsLayout(Math.min(width-insets.left-insets.right,680)-2*theme.spacing.lg,fontScale);
  const router = useRouter();
  const dockScroll=useDockScroll();
  const { account, loading, error, retry } = useNativeAccount();
  // An account refresh can replace the rows with a loader. Keep only the
  // UI preference above that conditional, scoped to the verified owner.
  const [openSections, setOpenSections] = useState<{owner:string;titles:string[]}|null>(null);
  const owner = account?.user.id;
  const defaultSections = ["Create", "Basketball tools", "Community", "Workspaces", "Staff tools"];
  const sectionState = {
    expanded: (title:string) => Boolean(owner && (openSections?.owner === owner ? openSections.titles : defaultSections).includes(title)),
    toggle: (title:string) => {
      if (!owner) return;
      setOpenSections(previous=>{
        const titles = previous?.owner === owner ? previous.titles : defaultSections;
        return {owner,titles:titles.includes(title)?titles.filter(value=>value!==title):[...titles,title]};
      });
    },
  };
  const accountType = account?.user.accountType;
  const canWatchReels = Boolean(account?.features.canReadHoopFeed);
  const canUseMarket = Boolean(PLAYER_MARKET_NAVIGATION_ACCEPTED && marketRole(accountType));
  const canSeeClubOverview = process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW === "true" && accountType === "club_admin" && account?.hasPaidMembership && account.tier === "premium";
  const canManageClub = (accountType === "coach" || accountType === "manager") && process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED === "true";
  const canSetUpArena = nativeArenaClubEnabled && (accountType === "coach" || accountType === "manager" || accountType === "club_admin" || accountType === "admin");
  const agentWorkspace = accountType === "agent" || accountType === "scout";
  const canUseAttendance = (accountType === "player" || accountType === "fan") && (
    (account?.features.canUseLiveGameHub && (nativeArenaSelfEnabled || process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED === "true")) ||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED === "true" ||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED === "true" ||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED === "true"
  );
  const {offline}=useNetwork();
  const activeScreen=useActiveScreen();
  const seasonalDisplay=useNativeVolume01Display(owner??null,owner??"",activeScreen&&!offline);
  const seasonalColor=styleColor(seasonalDisplay),seasonalLabel=displayLabel(seasonalDisplay);
  const [appearanceRevision,setAppearanceRevision]=useState(0);
  const [openPostsFor,setOpenPostsFor]=useState<string|null>(null);
  const [appearance,setAppearance]=useState<{owner:string;value:ProfileAppearance}|null>(null);
  const [statsSettled,setStatsSettled]=useState<string|null>(null);
  const statsScope=JSON.stringify([account?.user.id,account?.user.accountType,Boolean(account?.features.canReadHoopFeed),appearanceRevision]);
  const [stats,setStats]=useState<{owner:string;role:string;canRead:boolean;people:number|null;teams:number|null;posts:number|null;reviews:number|null;followers:number|null}|null>(null);
  const [identity, setIdentity] = useState<{ owner: string; avatarUrl: string | null; username: string | null; verified: boolean; available: boolean } | null>(null);
  const [privateBrief,setPrivateBrief]=useState<OwnProfile|null>(null);
  useEffect(() => {
    const uid = account?.user.id;
    if (!uid) { setIdentity(null); setAppearance(null); setPrivateBrief(null); return; }
    if (!activeScreen) return;
    let active = true;
    // A newly focused profile must not present an old verification badge as current.
    setIdentity(previous=>previous?.owner===uid?{...previous,verified:false,available:false}:null);
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    async function loadIdentity() {
      try {
        const { data, error } = await readWithDeadline(() => supabase.auth.getSession());
        if (error || !data.session || data.session.user.id !== uid || !active) return;
        const profile = await supabase.from("profiles").select("username,avatar_url,avatar_moderation_status,player_verified")
          .eq("id", uid).setHeader("Authorization", `Bearer ${data.session.access_token}`)
          .abortSignal(controller.signal).maybeSingle();
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if (!active || controller.signal.aborted || profile.error || !profile.data || !uid || after.error || after.data.session?.user.id!==uid || after.data.session.access_token!==data.session.access_token) return;
        setIdentity({
          owner: uid,
          verified: profile.data.player_verified === true,
          available: true,
          username: typeof profile.data.username === "string" && /^[a-z0-9_]{3,20}$/i.test(profile.data.username) ? profile.data.username : null,
          avatarUrl: profile.data.avatar_moderation_status === "approved" && typeof profile.data.avatar_url === "string" ? profile.data.avatar_url : null,
        });
      } catch { /* A failed appearance read does not block access to account tools. */ }
      finally {
        clearTimeout(deadline);
        if(active&&uid)setIdentity(previous=>previous?.owner===uid&&previous.available?previous:{owner:uid,avatarUrl:null,username:previous?.owner===uid?previous.username:null,verified:false,available:false});
      }
    }
    void loadIdentity();
    void readOwnProfile(supabase,uid).then(value=>{if(active)setPrivateBrief(value);}).catch(()=>{if(active)setPrivateBrief(previous=>previous?.id===uid?previous:null);});
    void readOwnAppearance(supabase, uid)
      .then(value => { if (active) setAppearance({ owner: uid, value }); })
      .catch(() => { if (active) setAppearance(previous=>previous?.owner===uid?previous:null); });
    return () => { active = false; clearTimeout(deadline); controller.abort(); };
  }, [account?.user.id, activeScreen, appearanceRevision]);
  useEffect(()=>{
    const uid=account?.user.id,role=account?.user.accountType,canRead=account?.features.canReadHoopFeed;
    if(!uid||!role){setStats(null);setStatsSettled(null);return;}
    if(!activeScreen)return;
    setStatsSettled(null);
    // Keep same-owner counts while the refresh is in flight; never retain them
    // when the refresh fails or the owner/role changes.
    setStats(previous=>previous?.owner===uid&&previous.role===role&&previous.canRead===Boolean(canRead)?previous:null);
    let live=true;
    const controller = new AbortController();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    async function load(){
      deadline = setTimeout(() => controller.abort(), 12000);
      try{
        const session=await readWithDeadline(()=>supabase.auth.getSession());
        if(session.error||!session.data.session||session.data.session.user.id!==uid) {if(live)setStats(null);return;}
        const [connections,posts,reviews,followers]=await Promise.allSettled([
          supabase.rpc("get_public_follow_list",{p_mode:"following",p_target_type:null,p_target_id:null,p_user_id:uid}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal),
          canRead?supabase.from("feed_posts").select("id",{count:"exact",head:true}).eq("author_id",uid!).eq("status","approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
          role==="player"?supabase.rpc("get_own_review_count",{p_expected_owner:uid!}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
          role==="player"?supabase.rpc("get_follow_count",{p_target_type:"player",p_target_id:uid!}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
        ]);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(!live)return;
        if(controller.signal.aborted||after.error||!after.data.session||after.data.session.user.id!==uid||after.data.session.access_token!==session.data.session.access_token){setStats(null);return;}
        let people:number|null=null,teams:number|null=null;
        if(connections.status==="fulfilled"&&!connections.value.error){try{({people,teams}=connectionCounts(connections.value.data,role!));}catch{/* Unavailable is not zero. */}}
        const count=(result:typeof posts)=>result.status==="fulfilled"&&result.value&&!result.value.error&&typeof result.value.count==="number"&&Number.isSafeInteger(result.value.count)&&result.value.count>=0?result.value.count:null;
        const reviewData=reviews.status==="fulfilled"&&!reviews.value?.error?reviews.value?.data:null;
        const reviewCount=reviewData&&reviewData.owner_id===uid&&typeof reviewData.count==="number"&&Number.isSafeInteger(reviewData.count)&&reviewData.count>=0?reviewData.count:null;
        const followerCount=followers.status==="fulfilled"&&followers.value&&!followers.value.error?verifiedSocialCount(followers.value.data):null;
        setStats({owner:uid!,role:role!,canRead:Boolean(canRead),people,teams,posts:count(posts),reviews:reviewCount,followers:followerCount});
      }catch{if(live)setStats(null);}finally{clearTimeout(deadline);if(live)setStatsSettled(statsScope);}
    }
    // Counts do not compete with the visible identity and account tools.
    const start = () => { void load(); };
    const idleSupported = typeof requestIdleCallback === "function";
    const handle = idleSupported ? requestIdleCallback(start, { timeout: 750 }) : requestAnimationFrame(start);
    return () => {
      live = false;
      if (idleSupported) cancelIdleCallback(handle); else cancelAnimationFrame(handle);
      controller.abort();
      clearTimeout(deadline);
    };
  },[account?.user.id,account?.user.accountType,account?.features.canReadHoopFeed,activeScreen,appearanceRevision,statsScope]);
  const role=account?.user.accountType.replaceAll("_"," ")||"Member";
  const ownIdentity = identity?.owner === account?.user.id ? identity : null;
  const ownAppearance=appearance?.owner===account?.user.id?appearance?.value:undefined;
  const ownCover=profileCovers.find(item=>item.id===ownAppearance?.cover);
  const brief=account && privateBrief?.id===account.user.id && privateBrief.account_type===account.user.accountType?privateBrief:null;
  const name=account?.user.displayName?.trim()||"HoopCheck member";
  const socialLinks=ownAppearance?profileSocialFields.filter(field=>Boolean(ownAppearance.links[field.key])&&validProfileSocialUrl(ownAppearance.links[field.key],field.key)):[];
  return <AccountSections.Provider value={sectionState}><SafeAreaView edges={["left","right"]} style={{flex:1,backgroundColor:theme.background}}>
    <OrangeIdentityHeader includeTopInset floating={floatingHeader} onHeight={height=>setHeaderHeight(previous=>previous===height?previous:height)}>
      <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Settings")} testID="account-open-settings" onPress={()=>router.push("/settings")} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
        <Ionicons name="settings-outline" size={21} color={theme.chrome.ink}/>
      </Pressable>
    </OrangeIdentityHeader>
    <ScrollView onScroll={dockScroll} scrollEventThrottle={32} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} refreshControl={<RefreshControl refreshing={loading&&appearanceRevision>0} onRefresh={()=>{retry();setAppearanceRevision(value=>value+1);}} tintColor={theme.foreground} colors={[theme.accent]}/>} contentContainerStyle={{direction:nativeDirection(language),paddingHorizontal:theme.spacing.lg,paddingTop:theme.spacing.sm+headerInset,paddingBottom:frontPageBottomPadding(Platform.OS,insets.bottom,"/account"),gap:theme.spacing.sm,maxWidth:680,width:"100%",alignSelf:"center"}}>
      {loading&&!account?<Skeleton profile compact rows={1} label="Checking your HoopCheck account" />:account?<>
        <View style={{gap:theme.spacing.md,backgroundColor:theme.background}}>
          <View style={{gap:8}}>
            <View testID="account-member-card" style={{backgroundColor:theme.background,gap:8}}>
              <View style={{height:ownAppearance?.layout==="compact"?82:ownAppearance?.layout==="showcase"?126:106,backgroundColor:theme.background,overflow:"hidden",borderRadius:theme.radius.hero,borderCurve:"continuous",borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}>
                <LinearGradient pointerEvents="none" accessible={false} colors={["#201611",ownCover?.color||"#A54B24","#2B1B13"]} start={{x:0,y:.7}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/>
                <PrivateCoverPhoto key={account.user.id} owner={account.user.id} />
                <View pointerEvents="none" accessible={false} style={{position:"absolute",end:-25,bottom:-40,width:160,height:160,borderWidth:1,borderColor:"#F4AC79",opacity:.4,borderRadius:80}}/>
                <Pressable accessibilityRole="button" accessibilityLabel="Edit cover photo and appearance" onPress={()=>router.push({pathname:"/account/edit",params:{section:"cover"}})} style={({pressed})=>({alignSelf:"flex-end",margin:7,minWidth:44,minHeight:44,justifyContent:"center",alignItems:"center",borderRadius:22,backgroundColor:"#191310",opacity:pressed?.7:1})}>
                  <Ionicons name="image-outline" size={18} color="#FFFFFF"/>
                </Pressable>
              </View>
              <View style={{marginTop:-34,paddingHorizontal:8,flexDirection:"row",alignItems:"flex-end",justifyContent:"space-between",gap:8}}>
                <View style={{padding:3,backgroundColor:theme.background,borderColor:seasonalColor||theme.accent,borderWidth:seasonalColor?3:2,borderRadius:55}}>
                  <ProfileAvatar deferFallback size={ownAppearance?.layout==="compact"?58:ownAppearance?.layout==="showcase"?87:76} name={name} url={ownIdentity?.avatarUrl ?? null} identityPending={!ownIdentity}/>
                  {photoStoriesEnabled&&activeScreen&&!offline&&account.features.canReadHoopFeed&&account.features.canWriteHoopFeed&&privateCaptureAllowed("highlight",accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable()?<Pressable testID="profile-create-story" accessibilityRole="button" accessibilityLabel="Create a Story" onPress={()=>router.push({pathname:"/account/highlight-camera",params:{capture:"1",story:"1"}})} style={{position:"absolute",end:-9,bottom:-9,width:44,height:44,alignItems:"center",justifyContent:"center"}}><View pointerEvents="none" style={{width:27,height:27,alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:theme.background,borderRadius:14,backgroundColor:theme.button}}><Ionicons name="add" size={17} color={theme.onButton}/></View></Pressable>:null}
                </View>
              </View>
              <View style={{paddingHorizontal:8,gap:3}}>
                <View style={{flexDirection:"row",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                  <BrandHeading size="hero" accessibilityRole="header">{name}</BrandHeading>
                  {brief?.nationality.trim()&&countryFlag(brief.nationality)?<Text accessibilityLabel={brief.nationality} style={{fontSize:19}}>{countryFlag(brief.nationality)}</Text>:null}
                  {ownIdentity?.verified && account.user.accountType==="player"?<Ionicons accessibilityLabel={ft("Verified player")} name="checkmark-circle" color={theme.accentText} size={18}/>:null}
                </View>
                {ownIdentity?.username ? <Text style={{...type("label",ownIdentity.username),color:theme.muted}}>@{ownIdentity.username}</Text> : null}
                <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:7}}>
                  <Text style={{...type("label",role),color:theme.muted,textTransform:"capitalize"}}>{role}</Text>
                  {brief?.nationality.trim()?<Text style={{...type("label",brief.nationality),color:theme.foreground}}>{brief.nationality}</Text>:null}
                  {brief?.account_type==="player"&&brief.position.trim()?<Text style={{...type("label",brief.position),color:theme.muted}}>· {brief.position}</Text>:null}
                  {brief?.account_type==="player"&&!brief.free_agent&&brief.current_team.trim()?<Text style={{...type("label",brief.current_team),color:theme.muted}}>· {brief.current_team}</Text>:null}
                  {activeScreen&&!offline?<CreatorProfileTag key={account.user.id} owner={account.user.id} label={ft("Creator")}/>:null}
                  <FoundingMemberBadge key={account.user.id} userId={account.user.id} activeScreen={activeScreen} revision={appearanceRevision}/>
                </View>
                {seasonalLabel&&<Text style={{color:theme.accentText,fontSize:12,fontWeight:"800"}}>VOL. 01 · {seasonalLabel}</Text>}
                <Volume01Shortcut owner={account.user.id} active={activeScreen&&!offline}/>
                <TierLine tier={account.tier} paid={account.hasPaidMembership===true}/>
                {account.tier==="premium"&&account.hasPaidMembership===true?<PremiumBadgeCase key={account.user.id+":"+account.user.accountType} owner={account.user.id} role={account.user.accountType} active={activeScreen&&!offline}/>:null}
                {brief?.bio.trim()?<View style={{gap:4,marginTop:6,paddingTop:8,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border}}>
                  <Text style={{...theme.type.caption,color:theme.muted,fontWeight:"700"}}>{ft("Bio")}</Text>
                  <Text selectable style={{...type("body",brief.bio),color:theme.foreground}}>{brief.bio}</Text>
                </View>:null}
              </View>
            </View>
            {ownAppearance&&socialLinks.length ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,paddingHorizontal:theme.spacing.xs}}>{socialLinks.map(field=><Pressable key={field.key} accessibilityRole="link" accessibilityLabel={"Open "+field.label} onPress={()=>{void guardNativeExternalAction(()=>Linking.openURL(ownAppearance.links[field.key])).catch(()=>Alert.alert("Link unavailable","Could not open this link."));}} style={{minHeight:44,paddingHorizontal:12,justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{field.label} ↗</Text></Pressable>)}</View>:null}
            <View style={{flexDirection:stackProfileActions?"column":"row",gap:9}}>
              <CourtCardPress feedbackRadius={23} accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Edit profile")} onPress={()=>router.push("/account/edit")}
                style={({pressed})=>({flex:stackProfileActions?undefined:1,minWidth:0,minHeight:44,paddingHorizontal:8,paddingVertical:4,borderRadius:23,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7,
                  backgroundColor:theme.button,opacity:pressed?.76:1})}>
                <Ionicons name="create-outline" size={17} color={theme.onButton}/>
                <Text style={{color:theme.onButton,fontSize:13,fontWeight:"800",flexShrink:1,textAlign:"center"}}>{nativeNavigationText(language,"Edit profile")}</Text>
              </CourtCardPress>
              {account.user.accountType === "player" ? <CourtCardPress feedbackRadius={23} accessibilityRole="button" accessibilityLabel="View my profile" onPress={()=>router.push({pathname:"/players/[id]",params:{id:account.user.id}})}
                style={({pressed})=>({flex:stackProfileActions?undefined:1,minWidth:0,minHeight:44,paddingHorizontal:8,paddingVertical:4,borderRadius:23,alignItems:"center",justifyContent:"center",
                  flexDirection:"row",gap:7,borderWidth:1,borderColor:theme.glassBorder,
                  opacity:pressed ? .76 : 1})}>
                <Ionicons name="person-outline" size={17} color={theme.foreground}/>
                <Text style={{color:theme.foreground,fontSize:13,fontWeight:"800",flexShrink:1,textAlign:"center"}}>{ft("Public profile")}</Text>
              </CourtCardPress> : null}
            </View>
            {stats?.owner===account.user.id&&activeScreen&&stats.role===account.user.accountType&&stats.canRead===Boolean(account.features.canReadHoopFeed)?
              <View accessibilityLabel="Account activity" style={{flexDirection:"row",flexWrap:"wrap",paddingVertical:6,borderRadius:theme.radius.card,borderCurve:"continuous",backgroundColor:theme.surface,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
                {([
                  {label:"Posts",singular:"Post",value:stats.posts,open:account.features.canReadHoopFeed?()=>setOpenPostsFor(account.user.id):undefined},
                  {label:"Followers",singular:"Follower",value:stats.followers,open:()=>router.push({pathname:"/connections",params:{view:"followers"}})},
                  {label:"Following",singular:"Following",value:stats.people,open:()=>router.push("/connections")},
                  {label:"Reviews",singular:"Review",value:stats.reviews},
                ]).map((item,index)=>{
                  const statLabel=ft(item.value===null?item.label:countLabel(item.value,item.singular,item.label));
                  const statValue=item.value===null?"—":formatNativeNumber(language,item.value);
                  const announced=item.value===null?statLabel:`${statValue} ${statLabel}`;
                  const content=<><Text style={{...type("numbers",statValue),color:theme.foreground,maxWidth:"100%",textAlign:"center"}}>{statValue}</Text><Text style={{...type("label",statLabel),color:theme.muted,maxWidth:"100%",textAlign:"center"}}>{statLabel}</Text></>;
                  const style={flexGrow:1,flexBasis:statLayout.basis as "100%"|"50%"|"25%",minWidth:0,minHeight:52,alignItems:"center" as const,justifyContent:"center" as const,gap:theme.spacing.xs,paddingVertical:theme.spacing.sm,paddingHorizontal:theme.spacing.xs,
                    borderEndWidth:(index+1)%statLayout.columns===0?0:StyleSheet.hairlineWidth,borderEndColor:theme.border,
                    borderTopWidth:index>=statLayout.columns?StyleSheet.hairlineWidth:0,borderTopColor:theme.border};
                  return item.open&&item.value!==null?<CourtCardPress key={item.label} accessibilityRole="link" accessibilityLabel={announced} onPress={item.open} style={style}>{content}</CourtCardPress>:<View key={item.label} accessible accessibilityLabel={announced} style={style}>{content}</View>;
                })}
              </View>:activeScreen?<View accessibilityLabel={statsSettled===statsScope?"Account activity unavailable":ft("Loading…")} accessibilityState={{busy:statsSettled!==statsScope}} style={{flexDirection:"row",flexWrap:"wrap",paddingVertical:6,borderRadius:theme.radius.card,borderCurve:"continuous",backgroundColor:theme.surface,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
                {[0,1,2,3].map(index=><View key={index} accessible={false} style={{flexGrow:1,flexBasis:statLayout.basis as "100%"|"50%"|"25%",minWidth:0,minHeight:52,alignItems:"center",justifyContent:"center",gap:theme.spacing.xs,paddingVertical:theme.spacing.sm,paddingHorizontal:theme.spacing.xs,borderEndWidth:(index+1)%statLayout.columns===0?0:StyleSheet.hairlineWidth,borderEndColor:theme.border,borderTopWidth:index>=statLayout.columns?StyleSheet.hairlineWidth:0,borderTopColor:theme.border}}>
                  {statsSettled===statsScope?<><Text style={{...type("numbers","—"),color:theme.muted}}>—</Text><Text style={{...type("label",ft(["Posts","Followers","Following","Reviews"][index])),color:theme.muted,textAlign:"center"}}>{ft(["Posts","Followers","Following","Reviews"][index])}</Text></>:<><View style={{height:28,width:32,borderRadius:6,backgroundColor:theme.elevatedSurface}}/><View style={{height:12,width:"64%",borderRadius:6,backgroundColor:theme.elevatedSurface}}/></>}
                </View>)}
              </View>:null}
            {stats?.owner===account.user.id&&activeScreen&&stats.role===account.user.accountType&&stats.teams!==null?<AccountRow icon="basketball-outline" title="Teams followed" onPress={()=>router.push({pathname:"/connections",params:{collection:"teams"}})}/>:null}
            {ownIdentity?.available && !ownIdentity.username ? <AccountRow icon="at-outline" title="Choose a unique username" onPress={() => router.push("/choose-username")} /> : null}
          </View>
        </View>
        <View style={{flexDirection:"row",flexWrap:"wrap",borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
          {account.features.canReadHoopFeed?<CourtCardPress accessibilityRole="button" testID="profile-posts-link" accessibilityLabel={ft("My posts")} accessibilityState={{expanded:openPostsFor===account.user.id}} onPress={()=>setOpenPostsFor(current=>current===account.user.id?null:account.user.id)} style={{flexGrow:1,flexBasis:stackProfileActions?"100%":"33.333%",minWidth:0,minHeight:52,paddingHorizontal:6,paddingVertical:4,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="grid-outline" size={21} color={theme.accentText}/><Text style={{color:theme.accentText,fontSize:12,fontWeight:"800"}}>Posts</Text></CourtCardPress>:null}
          <CourtCardPress accessibilityRole="link" accessibilityLabel="Followers and following" onPress={()=>router.push("/connections")} style={{flexGrow:1,flexBasis:stackProfileActions?"100%":"33.333%",minWidth:0,minHeight:52,paddingHorizontal:6,paddingVertical:4,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="people-outline" size={22} color={theme.foreground}/><Text style={{color:theme.muted,fontSize:12,textAlign:"center"}}>Connections</Text></CourtCardPress>
          {account.user.accountType==="player"?<CourtCardPress accessibilityRole="link" accessibilityLabel="HoopJourney · Career Passport" onPress={()=>router.push("/account/career-history")} style={{flexGrow:1,flexBasis:stackProfileActions?"100%":"33.333%",minWidth:0,minHeight:52,paddingHorizontal:6,paddingVertical:4,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="document-text-outline" size={22} color={theme.foreground}/><Text style={{color:theme.muted,fontSize:12}}>Career</Text></CourtCardPress>:null}
        </View>
        {!offline&&account.features.canReadHoopFeed&&openPostsFor===account.user.id?<View style={{gap:6}}><NativeProfilePosts key={JSON.stringify([account.user.id,appearanceRevision])} viewerId={account.user.id} profileId={account.user.id} active={activeScreen}/><AccountRow icon="basketball-outline" title="View my posts in HoopFeed" onPress={()=>router.push({pathname:"/feed",params:{collection:"mine"}})}/></View>:null}
        <Pressable testID="profile-creator-studio-entrance" accessibilityRole="link" accessibilityLabel="Open Creator Studio" onPress={()=>router.push("/account/creator-studio")} style={({pressed})=>({minHeight:76,borderRadius:theme.radius.card,borderWidth:1,borderColor:theme.border,borderStartWidth:3,borderStartColor:"#FF5A1F",backgroundColor:theme.surface,flexDirection:"row",alignItems:"center",gap:12,padding:14,opacity:pressed?.78:1})}>
          <Ionicons accessible={false} name="videocam-outline" size={25} color={theme.accentText}/>
          <View style={{flex:1,minWidth:0}}><BrandHeading size="section">Creator Studio</BrandHeading><Text style={{...theme.type.caption,color:theme.muted}}>Your HoopCam drafts, Reel status, and published work.</Text></View>
          <Ionicons accessible={false} name="chevron-forward" size={18} color={theme.foreground}/>
        </Pressable>
        <AccountSection title="Create">
          <AccountRow icon="briefcase-outline" title="Business Opportunities" onPress={()=>router.push("/account/business-opportunities")}/>
        </AccountSection>
        {<AccountSection title="Basketball tools">
          <AccountRow icon="globe-outline" title="HoopWorld" onPress={()=>router.push("/account/hoopworld")}/>
          {process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true" ? <AccountRow icon="bulb-outline" title="HoopCheck Intelligence" onPress={()=>router.push("/account/intelligence")}/> : null}
          {gameSchedulePublished && account.features.canUseLiveGameHub ? <AccountRow icon="calendar-outline" title="Game Schedule" onPress={()=>router.push("/fan-live")}/> : null}
          {canUseAttendance ? <AccountRow icon="location-outline" title="Arena Check-in" onPress={()=>router.push("/account/attendance")}/> : null}
          {canUseMarket ? <AccountRow icon="briefcase-outline" title="Player Market" detail={nativeMarketAvailability()==="ready"?"Premium":"Not available in this build"} onPress={()=>router.push("/player-market")}/> : null}
          {NATIVE2_ENABLED.travelMode ? <AccountRow icon="globe-outline" title="Travel Mode" onPress={()=>router.push("/account/travel-mode")}/> : null}
        </AccountSection>}
        {account.user.accountType === "player" || account.user.accountType === "coach" ? <AccountSection title="Career">
          {account.user.accountType === "coach" ? <AccountRow icon="briefcase-outline" title="Coach Placement" onPress={()=>router.push("/account/coach-placement")}/> : null}
          {(account.user.accountType === "player" || account.user.accountType === "coach") ? <AccountRow icon="id-card-outline" title="Verification Center" detail="Passport, ID and professional verification" onPress={()=>router.push("/account/verification")}/> : null}
          {account.user.accountType === "player" ? <><AccountRow icon="document-text-outline" title="Manage Career Passport" detail="Current team and career history" onPress={()=>router.push("/account/career-history")} /></> : null}
          {account.user.accountType === "player" ? <><AccountRow icon="shield-checkmark-outline" title="Pre-Sign Check" detail="Research clubs before signing" onPress={()=>router.push("/pre-sign")}/></> : null}
          {account.user.accountType === "player" ? <><AccountRow icon="star-outline" title="Find a team to review" onPress={()=>router.push("/teams")} last/></> : null}
        </AccountSection> : null}
        <AccountSection title="Community">
          <AccountRow icon="people-circle-outline" title="HoopGroups" detail={process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true" ? "Independent basketball communities" : "Community availability and status"} onPress={()=>router.push("/hoopgroups")}/>
          <AccountRow icon="chatbubble-ellipses-outline" title="HoopChat" detail="Messages and requests" onPress={()=>router.push("/messages")}/>
          {account.features.canReadHoopFeed ? <AccountRow icon="grid-outline" title="HoopFeed" onPress={()=>router.push("/feed")}/> : null}
          {canWatchReels ? <AccountRow icon="film-outline" title="HoopReels" detail={nativeCuratedReelsEnabled?undefined:"Not available in this build"} onPress={()=>router.push("/reels")}/> : null}
          {canWatchReels && nativeCuratedReelsEnabled && accountType==="player"? <AccountRow icon="play-circle-outline" title="My published Reels" onPress={()=>router.push({pathname:"/players/[id]",params:{id:account.user.id,section:"reels"}})}/> : null}
        </AccountSection>
        <AccountSection title="Staff tools">
          <AccountRow icon="shield-checkmark-outline" title="Staff access" detail="Admin Control Center · authenticator required" onPress={()=>router.push("/account/admin")} last/>
        </AccountSection>
        <AccountSection title="Saved & following">
          <AccountRow icon="bookmark-outline" title="Watchlist" detail="Saved teams, coaches and leagues with alert settings" onPress={()=>router.push("/account/watchlist")}/>
          {accountType==="fan"&&process.env.EXPO_PUBLIC_HOOPCHECK_FAN_CAREER_ACCEPTED==="true"&&<AccountRow icon="person-outline" title="Career following" detail="Public verified player career alerts" onPress={()=>router.push("/account/career-following")}/>}
          <AccountRow icon="basketball-outline" title="Followed teams" detail="Browse the clubs you follow" onPress={()=>router.push({pathname:"/connections",params:{collection:"teams"}})}/>
          {canBrowsePlayers(account.user.accountType) ? <AccountRow icon="person-outline" title="Followed players" detail="Visible player profiles you follow" onPress={()=>router.push({pathname:"/connections",params:{collection:"players"}})}/> : null}
          {account.features.canReadHoopFeed ? <AccountRow icon="bookmark-outline" title="Saved posts" detail="Your accessible HoopFeed bookmarks" onPress={()=>router.push({pathname:"/feed",params:{collection:"saved"}})} last/> : null}
        </AccountSection>
      {account.workspaces?.owner || account.workspaces?.ambassador || agentWorkspace || canManageClub || canSetUpArena || canSeeClubOverview ? <>
        <AccountSection title="Workspaces">
          {agentWorkspace ? <><AccountRow icon="briefcase-outline" title="Agents HQ" onPress={()=>router.push("/account/agents-hq")}/>
            <AccountRow icon="person-outline" title="Agent Studio" onPress={()=>router.push("/account/agent-studio")}/></> : null}
          {canSeeClubOverview ? <AccountRow icon="briefcase-outline" title={clubOverviewText(language,"title")} onPress={()=>router.push("/account/club-admin-overview")}/> : null}
          {canManageClub ? <AccountRow icon="shield-checkmark-outline" title="Club staff" onPress={()=>router.push("/account/team-hq-staff")}/> : null}
          {nativeTeamFixtureIntakeEnabled && teamFixtureIntakeRole(accountType) ? <AccountRow icon="calendar-outline" title="Team fixture proposals" onPress={()=>router.push("/account/team-fixtures")}/> : null}
          {canSetUpArena ? <AccountRow icon="location-outline" title="Arena club setup" onPress={()=>router.push("/account/arena-club-setup")}/> : null}
          {account.workspaces?.owner ? <AccountRow icon="briefcase-outline" title="Owner HQ" onPress={()=>router.push("/account/owner-hq")} last={!account.workspaces?.ambassador}/> : null}
          {account.workspaces?.ambassador ? <AccountRow icon="megaphone-outline" title="Ambassador HQ" onPress={()=>router.push("/account/ambassador-hq")} last/> : null}
        </AccountSection>
      </> : null}
      </>:error?<View style={{gap:10,marginVertical:10}}>
        <Text accessibilityRole="alert" style={{color:theme.foreground}}>{error}</Text>
        <AccountGroup><AccountRow icon="refresh-outline" title="Try again" onPress={retry} last/></AccountGroup>
      </View>:null}
    </ScrollView>
  </SafeAreaView></AccountSections.Provider>;
}

export { RouteErrorBoundary as ErrorBoundary } from "../components/RouteErrorBoundary";
