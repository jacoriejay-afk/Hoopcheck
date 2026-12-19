import { Volume01Shortcut } from "../components/Volume01Rewards";
import { Volume01HomePreview } from "../components/Volume01HomePreview";
import { PlayerMarketShortcut } from "../components/PlayerMarketShortcut";
import { mainDockScrollClearance, usesFloatingMainDock } from "../src/native/mainDock";
import { BrandedRefreshFeedback, refreshMarkTint } from "../components/BrandedRefreshFeedback";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { CourtPress } from "../components/CourtPress";
import { nativeDirection } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { revokeNativeChatPushBeforeSignOut } from "../src/native/nativeChatPush";
import { BrandHeading } from "../components/BrandHeading";
import { HoopStoriesRail } from "../components/HoopStoriesRail";
import { HoopStoriesHeld } from "../components/HoopStoriesHeld";
import { photoStoriesEnabled } from "../src/native/photoStories";
import { HomeBrandLockup, HomeWelcomeBanner } from "../components/HomeWelcomeBanner";
import {PublicAnnouncement} from "../components/PublicAnnouncement";
import { ExploreDirectoryLink, ReferenceCategories } from "../components/ReferenceCourt";
import { HomeCourtside, HomeSocialShortcuts } from "../components/HomeCourtside";
import { RoleHub } from "../components/RoleHub";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { AlertBell } from "../components/AlertBell";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { GlassSurface } from "../components/GlassSurface";
import { Input, Chip } from "../src/primitives";
import { useCallback, useState } from "react";
import { Platform, Alert, BackHandler, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import Animated, { FadeIn, FadeInUp, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { motion } from "../src/motion/config";
import { IOS_HEADER_COLLAPSED_MARK_SCALE, iosScrollEdgeProgress } from "../src/motion/iosScrollEdge";
import { useMotionSetting } from "../src/motion/Provider";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";

const homeChromeHeight = 56;
const DashboardScroll = Platform.OS === "ios" ? Animated.ScrollView : ScrollView;

const menuEntering = FadeInUp.duration(motion.menuReveal).easing(motion.easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: -6 }] });

const accountLinks = [
  { path: "/about", label: "About HoopCheck" },
  { path: "/account", label: "Account settings" },
  { path: "/support", label: "Support" },
  { path: "/terms", label: "Terms of Service" },
  { path: "/privacy", label: "Privacy Policy" },
  { path: "/community-guidelines", label: "Community Guidelines" },
  { path: "/privacy-center", label: "Privacy Request Center" },
];

export default function DashboardScreen() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const router = useRouter();
  const { workspace } = useLocalSearchParams<{workspace?:string}>();
  const theme = useEntryTheme();
  const {height,width}=useWindowDimensions(),insets=useSafeAreaInsets();
  const direction=nativeDirection(language);
  const [headerHeight,setHeaderHeight]=useState<number>();
  const scrollTop=headerHeight??(insets.top+homeChromeHeight);
  const [search, setSearch] = useState("");
  const activeChrome=useActiveScreen();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [supportExpanded, setSupportExpanded] = useState(false);
  const [refreshVersion,setRefreshVersion]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const finishRefresh=useCallback(()=>setRefreshing(false),[]);
  // Web can unmount this layout before a Reanimated entry cleanup completes.
  // Keep iPhone/Android entry and touch feedback; the web route swaps immediately.
  const reduced = useMotionSetting() || Platform.OS === "web";
  const useScrollChrome=Platform.OS==="ios"&&!reduced;
  const scrollProgress=useSharedValue(0);
  const handleHomeScroll=useAnimatedScrollHandler({
    onScroll:event=>{ scrollProgress.set(iosScrollEdgeProgress(event.contentOffset.y)); },
  });
  const brandScrollStyle=useAnimatedStyle(()=>({
    transform:[{scale:useScrollChrome?1-(1-IOS_HEADER_COLLAPSED_MARK_SCALE)*scrollProgress.get():1}],
  }));
  const edgeScrollStyle=useAnimatedStyle(()=>({opacity:useScrollChrome?scrollProgress.get():0}));

  const closeSearch = useCallback(() => { setSearchOpen(false); Keyboard.dismiss(); }, []);
  useFocusEffect(useCallback(() => () => { closeSearch(); setMenuOpen(false); }, [closeSearch]));
  useFocusEffect(useCallback(()=>{
    if(!menuOpen&&!searchOpen)return;
    const back=BackHandler.addEventListener("hardwareBackPress",()=>{
      if(searchOpen)closeSearch();else setMenuOpen(false);
      return true;
    });
    return ()=>back.remove();
  },[closeSearch,menuOpen,searchOpen]));
  const submitSearch = () => { closeSearch(); router.push({ pathname: "/search", params: { q: search } }); };
  const [busy, setBusy] = useState(false);
  const { account: currentAccount, loading: accountLoading, retry: retryAccount } = useNativeAccount();
  // Display the verified profile role, not editable auth metadata.
  const accountType = currentAccount?.user.accountType.replaceAll("_", " ") || "";
  const showFanWorkspace = workspace === "fan" && currentAccount?.user.accountType === "fan";

  // Avoid an unscoped, mount-only identity request. The account provider
  // already validates the current session and clears old account data.
  const identityLabel = currentAccount?.user.displayName || "";
  const groupsEnabled = process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true";

  function openAccountLink(path: string) {
    if (path === "/account" || path === "/about") { router.push(path); return; }
    if (path === "/support") { router.push("/account/support"); return; }
    if (path === "/privacy" || path === "/terms") {
      router.push({ pathname: "/account/policies", params: { kind: path === "/terms" ? "terms" : "privacy" } });
      return;
    }
    if (path === "/community-guidelines") { router.push({ pathname: "/legal", params: { document: "community-guidelines" } }); return; }
    if (path === "/privacy-center") router.push("/account/privacy-center");
  }

  async function signOut() {
    if (busy) return;
    setBusy(true);
    let resumePush: (() => void) | undefined;
    try {
      resumePush = await revokeNativeChatPushBeforeSignOut();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace("/");
    } catch (error) {
      resumePush?.();
      Alert.alert("Could not sign out", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const panel = { backgroundColor: "transparent", borderColor: theme.border };

  return (
    <SafeAreaView edges={["left", "right"]} style={[styles.safe, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={["top"]} pointerEvents="box-none" style={[styles.pinnedHeader,{backgroundColor:theme.background}]}
        onLayout={({nativeEvent:{layout}})=>setHeaderHeight(previous=>previous===layout.height?previous:layout.height)}>
          <GlassSurface navigation branded fixedBackdrop clearChrome court={false} edgeTracer={activeChrome?"header":false} testID="tip-off-clear-header" solid={Platform.OS==="android"} motionKey={searchOpen ? "search" : "home"} style={{borderRadius:Platform.OS==="android"?0:searchOpen?18:24,borderWidth:Platform.OS==="android"?0:StyleSheet.hairlineWidth,borderColor:theme.glassBorder}}>
            {searchOpen ? <Animated.View entering={reduced ? undefined : FadeIn.duration(150)} style={{ minHeight:52, paddingHorizontal:10, flexDirection:"row", direction, alignItems:"center", gap:4 }}>
              <Ionicons name="search-outline" size={21} color={theme.accent} />
              <Input autoFocus accessibilityLabel="Search basketball directory" placeholder="Search basketball…" value={search} maxLength={100} autoCapitalize="none" autoCorrect={false} returnKeyType="search" onChangeText={setSearch} onSubmitEditing={submitSearch}
                style={{ flex:1, minWidth:0, paddingHorizontal:4, backgroundColor:"transparent", borderWidth:0, fontSize:16 }} />
              <Pressable accessibilityRole="button" accessibilityLabel="Show search results" onPress={submitSearch} style={{ width:44, height:44, justifyContent:"center", alignItems:"center" }}><Ionicons name="arrow-forward" size={20} color={theme.accent}/></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel search" onPress={closeSearch} style={{ minHeight:44, minWidth:44, justifyContent:"center", alignItems:"center" }}><Ionicons name="close" size={23} color={theme.foreground}/></Pressable>
            </Animated.View> : <View style={{minHeight:52,paddingHorizontal:8,paddingVertical:3,
              flexDirection:"row",direction,alignItems:"center",justifyContent:"space-between",gap:3}}>
              <Animated.View style={[{flex:1,minWidth:0,transformOrigin:direction==="rtl"?"right center":"left center"},brandScrollStyle]}><HomeBrandLockup size={width<360?28:width<400?34:37} /></Animated.View>
              <CourtPress accessibilityRole="button" accessibilityLabel={ft("Search")} onPress={()=>{setMenuOpen(false);setSearchOpen(true);}}
                style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}>
                <Ionicons name="search-outline" size={22} color={theme.foreground}/>
              </CourtPress>
              {currentAccount&&width>=400&&<Volume01Shortcut owner={currentAccount.user.id} active={activeChrome} iconOnly/>}
              <AlertBell ink={theme.foreground} onOpen={()=>setMenuOpen(false)} />
              <CourtPress accessibilityRole="button" accessibilityLabel="Open account menu"
                accessibilityState={{expanded:menuOpen}} onPress={()=>setMenuOpen(open=>!open)}
                style={({pressed})=>({width:44,height:44,borderRadius:theme.radius.control,
                  borderWidth:menuOpen?1:0,borderColor:theme.accentText,
                  backgroundColor:menuOpen?theme.chrome.selected:"transparent",
                  alignItems:"center",justifyContent:"center",opacity:pressed?.72:1})}>
                <Ionicons name={menuOpen?"close":"menu"} size={25} color={menuOpen?theme.accentText:theme.foreground} />
              </CourtPress>
            </View>}
            {useScrollChrome&&!searchOpen?<Animated.View pointerEvents="none" accessible={false}
              style={[styles.scrollEdge,{backgroundColor:theme.glassBorder},edgeScrollStyle]}/>:null}
          </GlassSurface>
      </SafeAreaView>
      <DashboardScroll contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} onScroll={useScrollChrome?handleHomeScroll:undefined} scrollEventThrottle={useScrollChrome?16:undefined} keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} keyboardShouldPersistTaps="handled" onScrollBeginDrag={()=>setMenuOpen(false)} scrollEnabled={!searchOpen} testID="dashboard-scroll" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{if(!currentAccount){retryAccount();return;}setRefreshing(true);setRefreshVersion(v=>v+1);}} tintColor={refreshMarkTint} colors={[refreshMarkTint??theme.accent]} progressBackgroundColor={refreshMarkTint??theme.surface}/>} style={styles.scrollViewport} contentContainerStyle={[styles.scroll,{paddingTop:8,paddingBottom:24+(usesFloatingMainDock("/dashboard",Platform.OS)?mainDockScrollClearance+insets.bottom:0)}]}>
        <View style={styles.content}><BrandedRefreshFeedback refreshing={refreshing} label={ft("Loading…")}/>
          <View style={{ paddingHorizontal: 18, gap: 10 }}>
            {process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_CONTROLS_ACCEPTED==="true"&&currentAccount&&<PublicAnnouncement/>}
            {currentAccount&&width<400&&<Volume01Shortcut owner={currentAccount.user.id} active={activeChrome}/>}
            <HomeWelcomeBanner member={currentAccount ? {name:identityLabel,tier:currentAccount.hasPaidMembership?currentAccount.tier:"free",role:accountType} : undefined} pending={!currentAccount} />

          </View>
          <View style={styles.members}>
          {accountLoading&&!currentAccount ? <ContentLoadingPlaceholder variant="profile" label={ft("Loading…")}/> : <>
          <View style={{gap:8}}>
            <HomeSocialShortcuts />
            {photoStoriesEnabled&&currentAccount?.features.canReadHoopFeed&&!searchOpen?<HoopStoriesRail key={currentAccount.user.id} uid={currentAccount.user.id} ownerName={currentAccount.user.displayName} canWrite={currentAccount.features.canWriteHoopFeed===true} refreshVersion={refreshVersion} onCreate={()=>router.push({pathname:"/account/highlight-camera",params:{capture:"1",story:"1"}})} onOpen={id=>router.push({pathname:"/feed",params:{stories:id||"1"}})}/>:null}
            {!photoStoriesEnabled&&currentAccount?.features.canReadHoopFeed&&!searchOpen?<HoopStoriesHeld/>:null}
          </View>
          {currentAccount&&!searchOpen?<Volume01HomePreview/>:null}
          {showFanWorkspace ? <RoleHub /> : null}
          <HomeCourtside refreshVersion={refreshVersion} onRefreshFinished={finishRefresh}/>
          <View style={{gap:8}}>
            <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",columnGap:8}}><BrandHeading size="page" accessibilityRole="header">{ft("Quick access")}</BrandHeading><ExploreDirectoryLink /></View>
            <PlayerMarketShortcut accountType={currentAccount?.user.accountType} surface="home" />
            <ReferenceCategories grid />
          </View>
          {currentAccount ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Account tools & support" accessibilityState={{expanded:supportExpanded}} onPress={()=>setSupportExpanded(open=>!open)} style={{minHeight:48,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:theme.foreground,fontWeight:"700"}}>Account tools &amp; support</Text><Ionicons name={supportExpanded?"chevron-up":"chevron-down"} size={18} color={theme.muted}/></Pressable>
          {supportExpanded && !showFanWorkspace ? <RoleHub /> : null}
          </> : null}
          {currentAccount && groupsEnabled ? <View>
            <Pressable accessibilityRole="link" testID="home-hoopgroups" accessibilityLabel="Open HoopGroups communities" onPress={()=>router.push("/hoopgroups")} style={({pressed})=>({minHeight:52,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,opacity:pressed?.7:1})}>
              <Ionicons name="people-outline" size={theme.courtside.navigation.iconSize} color={theme.accent}/>
              <View style={{flex:1}}><Text style={{color:theme.foreground,fontWeight:"600",fontSize:14}}>HoopGroups</Text><Text style={{color:theme.muted,fontSize:12}}>{ft("Browse HoopGroups")}</Text></View>
              <Ionicons name="chevron-forward" size={17} color={theme.muted}/>
            </Pressable>
          </View>:null}
          {supportExpanded ? <Pressable accessibilityRole="link" accessibilityLabel="Explore basketball directories" onPress={()=>router.push("/search")} style={({pressed})=>({minHeight:52,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,opacity:pressed?.7:1})}>
            <Ionicons name="compass-outline" size={theme.courtside.navigation.iconSize} color={theme.accent}/><View style={{flex:1}}><Text style={{color:theme.foreground,fontWeight:"700"}}>Explore basketball</Text><Text style={{color:theme.muted,fontSize:12}}>Teams, players, leagues and more</Text></View><Ionicons name="chevron-forward" size={17} color={theme.muted}/>
          </Pressable> : null}

          {supportExpanded ? <><View style={[styles.account, panel]}>
            {identityLabel ? (
              <View style={styles.identity}>
                <Text style={[styles.rowLabel, { color: theme.foreground }]}>{identityLabel}</Text>
                {accountType ? <View style={{ alignSelf: "flex-start" }}><Chip>{accountType}</Chip></View> : null}
              </View>
            ) : null}
            {accountLinks.map(({ path, label }, index) => (
              <Pressable key={path} accessibilityRole="link" onPress={() => void openAccountLink(path)}
                style={({ pressed }) => [
                  styles.accountLink,
                  (index > 0 || Boolean(identityLabel)) && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                  pressed && { backgroundColor: theme.accentSurface },
                ]}>
                <Text style={[styles.linkLabel, { color: theme.foreground }]}>{label}</Text>
                <Ionicons name="chevron-forward" size={17} color={theme.accent} />
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} onPress={signOut} disabled={busy}
            style={({ pressed }) => [styles.signOut, (pressed || busy) && { opacity: 0.65 }]}>
            <Text style={[styles.rowLabel, { color: theme.accentText }]}>{busy ? "Signing out…" : ft("Sign out")}</Text>
          </Pressable></>:null}
          </>}
          </View>
        </View>
      </DashboardScroll>
          {menuOpen && !searchOpen ? <Animated.View entering={reduced ? undefined : menuEntering}
            style={[styles.accountMenu,{top:scrollTop+4,direction,...(direction==="rtl"?{left:12}:{right:12})}]}>
            <GlassSurface navigation branded style={{padding:6,borderRadius:theme.radius.card}}>
              <ScrollView testID="home-account-menu" style={{maxHeight:Math.max(96,height-insets.top-insets.bottom-132)}} keyboardShouldPersistTaps="handled">
              {([
                {label:"Appearance",path:"/appearance",icon:"contrast-outline"},
                {label:"Search",path:"/search",icon:"search-outline"},
                {label:"My account",path:"/account",icon:"person-circle-outline"},
                {label:"HoopChat",path:"/messages",icon:"chatbubbles-outline"},
                {label:"HoopGroups",path:"/hoopgroups",icon:"people-outline"},
                {label:"Settings",path:"/settings",icon:"settings-outline"},
                {label:"About HoopCheck",path:"/about",icon:"help-circle-outline"},
              ] as const).map(item=><Pressable key={item.path} accessibilityRole="menuitem"
                accessibilityLabel={ft(item.label)} onPress={()=>{setMenuOpen(false); if(item.label==="Search") { setSearchOpen(true); } else router.push(item.path);}}
                style={({pressed})=>({flexDirection:"row",alignItems:"center",gap:10,minHeight:48,
                  paddingHorizontal:12,borderRadius:theme.radius.control,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
                <Ionicons name={item.icon} size={19} color={theme.accent}/>
                <Text style={{flex:1,minWidth:0,color:theme.foreground,fontWeight:"700",fontSize:15}}>{ft(item.label)}</Text>
              </Pressable>)}
              </ScrollView>
            </GlassSurface>
          </Animated.View> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pinnedHeader: { zIndex:2,alignItems:"stretch",paddingHorizontal:12,paddingBottom:4 },
  accountMenu: {position:"absolute",zIndex:5,width:260,maxWidth:"92%"},
  scrollViewport: { flex: 1 },
  scrollEdge: { position:"absolute",bottom:0,left:20,right:20,height:StyleSheet.hairlineWidth },
  // The in-flow tab bar already owns the bottom safe area on Home.
  scroll: { flexGrow: 1, paddingBottom: 24 },
  members: { gap: 20, paddingHorizontal: 18, paddingTop: 6 },
  content: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 13 },
  title: { fontSize: 32, fontWeight: "900", letterSpacing: -0.7, marginBottom: 16 },
  directories: { gap: 8, marginTop: 6 },
  directory: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, padding: 12 },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  directoryCopy: { flex: 1 },
  rowLabel: { fontSize: 16, fontWeight: "800" },
  detail: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  account: { borderTopWidth: StyleSheet.hairlineWidth },
  identity: { padding: 14, gap: 4 },
  role: { fontSize: 14, textTransform: "capitalize" },
  accountLink: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  linkLabel: { flex: 1, fontSize: 15, fontWeight: "600" },
  signOut: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 12 },
});
