import { OrangeIdentityHeader, orangeIdentity } from "../components/OrangeIdentityHeader";
import { BrandHeading } from "../components/BrandHeading";
import { courtChrome } from "../src/native/courtChrome";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { revokeNativeChatPushBeforeSignOut } from "../src/native/nativeChatPush";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { FoundingMemberBadge } from "../components/FoundingMemberBadge";
import { BrandMark } from "../components/BrandLockup";
import { GlassSurface } from "../components/GlassSurface";
import { MembershipPreview } from "../components/MembershipPreview";
import { PrivateCoverPhoto } from "../components/PrivateCoverPhoto";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { verifiedSocialCount } from "../src/native/socialProfileStats";
import { Skeleton } from "../components/Motion";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { nativeCareerClaimsEnabled } from "../src/native/careerClaims";
import { nativeVerifiedRosterEnabled } from "../src/native/verifiedClubRoster";
import { nativeReelSubmissionsEnabled } from "../src/native/reelSubmissions";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";
import { supabase } from "../src/lib/supabase";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { readWithDeadline } from "../src/native/readDeadline";
import { visibleConnections } from "../src/native/connectionPresentation";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { profileCovers, profileSocialFields, readOwnAppearance, validProfileSocialUrl, type ProfileAppearance } from "../src/native/profileEditor";

type AccountGlyph = keyof typeof Ionicons.glyphMap;
function AccountRow({ icon, title, detail, onPress, last = false }: {
  icon: AccountGlyph; title: string; detail?: string; onPress: () => void; last?: boolean;
}) {
  const t = useEntryTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({pressed})=>({
      flexDirection:"row",alignItems:"center",gap:9,minHeight:48,paddingHorizontal:10,
      paddingVertical:6,backgroundColor:pressed?t.accentSurface:"transparent",
      borderBottomWidth:last?0:StyleSheet.hairlineWidth,borderBottomColor:t.border,
    })}>
    <Ionicons name={icon} size={20} color={t.accent} />
    <View style={{flex:1,minWidth:0,gap:2}}>
      <Text style={{color:t.foreground,fontSize:14,fontWeight:"700"}}>{title}</Text>
      {detail?<Text style={{color:t.muted,fontSize:12,lineHeight:16,flexShrink:1}}>{detail}</Text>:null}
    </View>
    <Ionicons name="chevron-forward" size={17} color={t.muted} />
  </Pressable>;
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
  const expanded = sections.expanded(title);
  return <View style={{borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded}} onPress={()=>sections.toggle(title)} style={{minHeight:48,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={{flex:1,color:theme.foreground,fontSize:15,fontWeight:"700"}}>{title}</Text><Ionicons name={expanded?"chevron-up":"chevron-down"} size={18} color={theme.muted}/></Pressable>{expanded?<AccountGroup>{children}</AccountGroup>:null}</View>;
}
function GroupLabel({ children }: { children: string }) {
  const t=useEntryTheme();
  return <Text accessibilityRole="header" style={{
    color:t.muted,fontSize:13,lineHeight:18,fontWeight:"700",letterSpacing:.3,
    textTransform:"uppercase",marginTop:4,marginBottom:-1,marginHorizontal:3,
  }}>{children}</Text>;
}

export default function AccountScreen() {
  const {fontScale}=useWindowDimensions();
  const statBasis=fontScale >= 1.5 ? "50%" : fontScale > 1.2 ? "33.333%" : "20%";
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const router = useRouter();
  const { account, loading, error, retry } = useNativeAccount();
  const [showBenefits, setShowBenefits] = useState(false);
  // An account refresh can replace the rows with a loader. Keep only the
  // UI preference above that conditional, scoped to the verified owner.
  const [openSections, setOpenSections] = useState<{owner:string;titles:string[]}|null>(null);
  const owner = account?.user.id;
  const sectionState = {
    expanded: (title:string) => Boolean(owner && openSections?.owner === owner && openSections.titles.includes(title)),
    toggle: (title:string) => {
      if (!owner) return;
      setOpenSections(previous=>{
        const titles = previous?.owner === owner ? previous.titles : [];
        return {owner,titles:titles.includes(title)?titles.filter(value=>value!==title):[...titles,title]};
      });
    },
  };
  const [signingOut, setSigningOut] = useState(false);
  const activeScreen=useActiveScreen();
  const [appearanceRevision,setAppearanceRevision]=useState(0);
  const [appearance,setAppearance]=useState<{owner:string;value:ProfileAppearance}|null>(null);
  const [stats,setStats]=useState<{owner:string;people:number|null;teams:number|null;posts:number|null;reviews:number|null;followers:number|null}|null>(null);
  const [identity, setIdentity] = useState<{ owner: string; avatarUrl: string | null; username: string | null } | null>(null);
  useEffect(() => {
    const uid = account?.user.id;
    if (!uid) { setIdentity(null); setAppearance(null); return; }
    if (!activeScreen) return;
    let active = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    async function loadIdentity() {
      try {
        const { data, error } = await readWithDeadline(() => supabase.auth.getSession());
        if (error || !data.session || data.session.user.id !== uid || !active) return;
        const profile = await supabase.from("profiles").select("username,avatar_url,avatar_moderation_status")
          .eq("id", uid).setHeader("Authorization", `Bearer ${data.session.access_token}`)
          .abortSignal(controller.signal).maybeSingle();
        if (!active || controller.signal.aborted || profile.error || !profile.data || !uid) return;
        setIdentity({
          owner: uid,
          username: typeof profile.data.username === "string" && /^[a-z0-9_]{3,20}$/i.test(profile.data.username) ? profile.data.username : null,
          avatarUrl: profile.data.avatar_moderation_status === "approved" && typeof profile.data.avatar_url === "string" ? profile.data.avatar_url : null,
        });
      } catch { /* A failed appearance read does not block access to account tools. */ }
      finally { clearTimeout(deadline); }
    }
    void loadIdentity();
    void readOwnAppearance(supabase, uid)
      .then(value => { if (active) setAppearance({ owner: uid, value }); })
      .catch(() => { if (active) setAppearance(null); });
    return () => { active = false; clearTimeout(deadline); controller.abort(); };
  }, [account?.user.id, activeScreen, appearanceRevision]);
  useEffect(()=>{
    const uid=account?.user.id,role=account?.user.accountType,canRead=account?.features.canReadHoopFeed;
    if(!uid||!role||!activeScreen){setStats(null);return;}
    setStats(null);
    let live=true;
    const controller = new AbortController();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    async function load(){
      deadline = setTimeout(() => controller.abort(), 12000);
      try{
        const session=await readWithDeadline(()=>supabase.auth.getSession());
        if(session.error||!session.data.session||session.data.session.user.id!==uid) return;
        const [connections,posts,reviews,followers]=await Promise.allSettled([
          supabase.rpc("get_public_follow_list",{p_mode:"following",p_target_type:null,p_target_id:null,p_user_id:uid}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal),
          canRead?supabase.from("feed_posts").select("id",{count:"exact",head:true}).eq("author_id",uid!).eq("status","approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
          role==="player"?supabase.rpc("get_own_review_count",{p_expected_owner:uid!}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
          role==="player"?supabase.rpc("get_follow_count",{p_target_type:"player",p_target_id:uid!}).setHeader("Authorization",`Bearer ${session.data.session.access_token}`).abortSignal(controller.signal):Promise.resolve(null),
        ]);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(!live||controller.signal.aborted||after.error||!after.data.session||after.data.session.user.id!==uid||after.data.session.access_token!==session.data.session.access_token)return;
        let people:number|null=null,teams:number|null=null;
        if(connections.status==="fulfilled"&&!connections.value.error){try{const rows=visibleConnections(connections.value.data,role!);people=new Set(rows.filter(row=>row.target_type!=="team").map(row=>row.target_id)).size;teams=new Set(rows.filter(row=>row.target_type==="team").map(row=>row.target_id)).size;}catch{/* Unavailable is not zero. */}}
        const count=(result:typeof posts)=>result.status==="fulfilled"&&result.value&&!result.value.error&&typeof result.value.count==="number"&&Number.isSafeInteger(result.value.count)&&result.value.count>=0?result.value.count:null;
        const reviewData=reviews.status==="fulfilled"&&!reviews.value?.error?reviews.value?.data:null;
        const reviewCount=reviewData&&reviewData.owner_id===uid&&typeof reviewData.count==="number"&&Number.isSafeInteger(reviewData.count)&&reviewData.count>=0?reviewData.count:null;
        const followerCount=followers.status==="fulfilled"&&followers.value&&!followers.value.error?verifiedSocialCount(followers.value.data):null;
        setStats({owner:uid!,people,teams,posts:count(posts),reviews:reviewCount,followers:followerCount});
      }catch{/* Hide unverified counts. */}finally{clearTimeout(deadline);}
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
  },[account?.user.id,account?.user.accountType,account?.features.canReadHoopFeed,activeScreen,appearanceRevision]);
  const [signOutError, setSignOutError] = useState("");
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true); setSignOutError("");
    let resumePush: (() => void) | undefined;
    try {
      resumePush = await revokeNativeChatPushBeforeSignOut();
      const result = await supabase.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      router.replace("/sign-in");
    } catch {
      resumePush?.();
      setSignOutError("Couldn’t sign out. Please try again.");
    }
    finally { setSigningOut(false); }
  }
  const tier=account?.tier==="premium"?"Premium":account?.tier==="pro"?"Pro":"Free";
  const role=account?.user.accountType.replaceAll("_"," ")||"Member";
  const ownIdentity = identity?.owner === account?.user.id ? identity : null;
  const ownAppearance=appearance?.owner===account?.user.id?appearance?.value:undefined;
  const ownCover=profileCovers.find(item=>item.id===ownAppearance?.cover);
  return <AccountSections.Provider value={sectionState}><SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}}>
    <OrangeIdentityHeader includeTopInset />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:theme.spacing.lg,paddingTop:theme.spacing.sm,paddingBottom:theme.spacing.xl,gap:theme.spacing.sm,maxWidth:680,width:"100%",alignSelf:"center"}}>
      <GlassSurface navigation branded court style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:1,paddingHorizontal:10,minHeight:52}}>
        <Text accessibilityRole="header" style={{...theme.type.title,color:courtChrome.ink,flex:1,minWidth:0,flexShrink:1}}>{ownIdentity?.username ? `@${ownIdentity.username}` : nativeNavigationText(language,"Account")}</Text>
        <View style={{flexDirection:"row",alignItems:"center",gap:4,flexShrink:0}}>
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh account" onPress={()=>{retry();setAppearanceRevision(value=>value+1);}}
            style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
            <Ionicons name="refresh-outline" size={22} color={courtChrome.quiet}/>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Settings")} testID="account-open-settings" onPress={()=>router.push("/settings")}
            style={{minHeight:44,paddingHorizontal:9,flexDirection:"row",gap:5,alignItems:"center",justifyContent:"center"}}>
            <Ionicons name="settings-outline" size={20} color={courtChrome.ink}/>
            <Text style={{color:courtChrome.ink,fontSize:13,fontWeight:"700"}}>{nativeNavigationText(language,"Settings")}</Text>
          </Pressable>
        </View>
      </GlassSurface>
      {loading&&!account?<Skeleton profile compact rows={1} label="Checking your HoopCheck account" />:account?<>
        <View style={{gap:theme.spacing.md,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}}>
          <View style={{gap:8}}>
            <View testID="account-member-card" style={{backgroundColor:"#171310",overflow:"hidden",borderStartWidth:4,borderStartColor:theme.accent,padding:ownAppearance?.layout==="compact"?9:ownAppearance?.layout==="showcase"?16:12,gap:10}}>
              {ownCover?<View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:ownCover.color,opacity:.17}]}>
                <PrivateCoverPhoto key={account.user.id} owner={account.user.id} />
              </View>:null}
              <View pointerEvents="none" accessible={false} style={{position:"absolute",end:-28,bottom:-46,width:132,height:132,borderWidth:1,borderColor:"#5A3928",borderRadius:70}}/>
              <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
                <View style={{padding:2,borderWidth:1,borderColor:"#FFAA76",borderRadius:58}}>
                  <ProfileAvatar size={ownAppearance?.layout==="compact"?48:ownAppearance?.layout==="showcase"?68:58} name={account.user.displayName || "HoopCheck member"} url={ownIdentity?.avatarUrl ?? null}/>
                </View>
                <View style={{flex:1,minWidth:0,gap:3}}>
                  <Text style={{...theme.type.caption,color:"#FFB487",fontWeight:"800",letterSpacing:.65,textTransform:"uppercase"}}>{role} account</Text>
                  <BrandHeading accessibilityRole="header" tone="#FFF7F0" size="page">{account.user.displayName || "HoopCheck member"}</BrandHeading>
                  {ownIdentity?.username ? <Text style={{...theme.type.metadata,color:"#EBD6CB"}}>@{ownIdentity.username}</Text> : null}
                </View>
              </View>
              <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:theme.spacing.sm,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:"#6A4938",paddingTop:7}}>
                <Ionicons name={account.hasPaidMembership?"diamond-outline":"person-outline"} size={15} color="#FFAA76"/>
                <Text style={{...theme.type.caption,color:"#FFF1E7",fontWeight:"800"}}>{tier.toUpperCase()} MEMBER</Text>
                <FoundingMemberBadge key={account.user.id} userId={account.user.id} activeScreen={activeScreen} revision={appearanceRevision}/>
                {ownCover?<Pressable accessibilityRole="button" accessibilityLabel={`Edit ${ownCover.label} profile appearance`} onPress={()=>router.push("/account/edit")} style={({pressed})=>({minHeight:44,justifyContent:"center",marginStart:"auto",opacity:pressed?.7:1})}>
                  <Text style={{color:"#FFDBBE",fontSize:12,fontWeight:"700"}}>Profile appearance</Text>
                </Pressable>:null}
              </View>
            </View>
            <View style={{gap:theme.spacing.sm,paddingHorizontal:theme.spacing.xs}}>
              {ownAppearance ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{profileSocialFields.filter(field=>Boolean(ownAppearance.links[field.key])&&validProfileSocialUrl(ownAppearance.links[field.key],field.key)).map(field=><Pressable key={field.key} accessibilityRole="link" accessibilityLabel={"Open "+field.label} onPress={()=>{void Linking.openURL(ownAppearance.links[field.key]).catch(()=>Alert.alert("Link unavailable","Could not open this link."));}} style={{minHeight:44,paddingHorizontal:12,justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{field.label} ↗</Text></Pressable>)}</View>:null}
            </View>
            <View style={{flexDirection:"row",gap:9}}>
              <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Edit profile")} onPress={()=>router.push("/account/edit")}
                style={({pressed})=>({flex:1,minHeight:44,borderRadius:5,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7,
                  backgroundColor:theme.button,opacity:pressed?.76:1})}>
                <Ionicons name="create-outline" size={17} color={theme.onButton}/>
                <Text style={{color:theme.onButton,fontSize:13,fontWeight:"800",flexShrink:1,textAlign:"center"}}>{nativeNavigationText(language,"Edit profile")}</Text>
              </Pressable>
              {account.user.accountType === "player" ? <Pressable accessibilityRole="button" accessibilityLabel="View my profile" onPress={()=>router.push({pathname:"/players/[id]",params:{id:account.user.id}})}
                style={({pressed})=>({flex:1,minHeight:44,borderRadius:5,alignItems:"center",justifyContent:"center",
                  flexDirection:"row",gap:7,borderWidth:1,borderColor:theme.glassBorder,
                  opacity:pressed ? .76 : 1})}>
                <Ionicons name="person-outline" size={17} color={theme.foreground}/>
                <Text style={{color:theme.foreground,fontSize:13,fontWeight:"800",flexShrink:1,textAlign:"center"}}>{ft("Public profile")}</Text>
              </Pressable> : null}
            </View>
            {stats?.owner===account.user.id?activeScreen?<View accessibilityLabel="Account activity" style={{flexDirection:"row",flexWrap:"wrap",paddingVertical:6,borderTopWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>{([{label:"Posts",value:stats.posts},{label:"Followers",value:stats.followers},{label:"Following",value:stats.people},{label:"Teams followed",value:stats.teams},{label:"Reviews",value:stats.reviews}]).filter(item=>item.value!==null).map(item=><View key={item.label} style={{flexGrow:1,flexBasis:statBasis,minWidth:0,alignItems:"center",gap:theme.spacing.xs,paddingVertical:theme.spacing.sm,paddingHorizontal:2,borderEndWidth:StyleSheet.hairlineWidth,borderEndColor:theme.border}}><Text style={{...theme.type.section,...theme.type.numbers,color:theme.foreground}}>{item.value}</Text><Text style={{...theme.type.caption,color:theme.muted,textAlign:"center"}}>{item.label}</Text></View>)}</View>:null:null}
            {ownIdentity && !ownIdentity.username ? <AccountRow icon="at-outline" title="Choose a unique username" onPress={() => router.push("/choose-username")} /> : null}
          </View>
        </View>
        <View style={{flexDirection:"row",flexWrap:"wrap",borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
          {account.features.canReadHoopFeed?<Pressable accessibilityRole="link" accessibilityLabel="My posts" onPress={()=>router.push({pathname:"/feed",params:{collection:"mine"}})} style={{flex:1,minHeight:52,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="grid-outline" size={22} color={theme.foreground}/><Text style={{color:theme.muted,fontSize:12}}>Posts</Text></Pressable>:null}
          <Pressable accessibilityRole="link" accessibilityLabel="Followers and following" onPress={()=>router.push("/connections")} style={{flex:1,minHeight:52,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="people-outline" size={22} color={theme.foreground}/><Text style={{color:theme.muted,fontSize:12}}>Connections</Text></Pressable>
          {account.user.accountType==="player"?<Pressable accessibilityRole="link" accessibilityLabel="Career Passport" onPress={()=>router.push({pathname:"/players/[id]",params:{id:account.user.id}})} style={{flex:1,minHeight:52,alignItems:"center",justifyContent:"center",gap:3}}><Ionicons name="document-text-outline" size={22} color={theme.foreground}/><Text style={{color:theme.muted,fontSize:12}}>Career</Text></Pressable>:null}
        </View>
        {account.user.accountType === "player" && NATIVE2_ENABLED.highlightCamera ? <GlassSurface navigation branded style={{borderRadius:20,paddingHorizontal:8}}><AccountRow icon="videocam-outline" title="HoopCam" onPress={()=>router.push("/account/highlight-camera")} last/></GlassSurface> : null}
        {account.user.accountType === "player" || account.user.accountType === "coach" ? <AccountSection title="Career">
          {account.user.accountType === "player" ? <><AccountRow icon="document-text-outline" title="HoopJourney · Career Passport" detail="Open your player profile and career tools" onPress={()=>router.push({ pathname: "/players/[id]", params: { id: account.user.id } })}/></> : null}
          {(account.user.accountType === "player" || account.user.accountType === "coach") ? <AccountRow icon="id-card-outline" title="Verification Center" detail="Passport, ID and professional verification" onPress={()=>router.push("/account/verification")}/> : null}
          {account.user.accountType === "player" ? <>{nativeCareerClaimsEnabled ? <AccountRow icon="document-text-outline" title="Private career history" detail="Verified affiliations and career records" onPress={()=>router.push("/account/career-history")}/> : nativeVerifiedRosterEnabled ? <AccountRow icon="document-text-outline" title="My verified affiliations" detail="Roster sharing and private disputes" onPress={()=>router.push("/account/career-history")}/> : null}</> : null}
          {account.user.accountType === "player" ? <><AccountRow icon="shield-checkmark-outline" title="Pre-Sign Check" detail="Research clubs before signing" onPress={()=>router.push("/pre-sign")}/></> : null}
          {account.user.accountType === "player" ? <><AccountRow icon="star-outline" title="Find a team to review" onPress={()=>router.push("/teams")} last/></> : null}
        </AccountSection> : null}
        <AccountSection title="Community">
          <AccountRow icon="people-circle-outline" title="HoopGroups" detail={process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true" ? "Independent basketball communities" : "Community availability and status"} onPress={()=>router.push("/hoopgroups")}/>
          <AccountRow icon="chatbubble-ellipses-outline" title="HoopChat" detail="Messages and requests" onPress={()=>router.push({pathname:"/notifications",params:{tab:"chat"}})}/>
          <AccountRow icon="people-outline" title="HoopConnections" detail="Followers and following" onPress={()=>router.push("/connections")} last={account.user.accountType !== "player" || !nativeReelSubmissionsEnabled}/>
          {account.user.accountType === "player" && nativeReelSubmissionsEnabled ? <AccountRow icon="videocam-outline" title="My Reel submissions" detail="Submit or withdraw videos for review" onPress={()=>router.push("/account/reel-submissions")}/> : null}
        </AccountSection>
        {NATIVE2_ENABLED.travelMode ? <AccountSection title="Directory preferences">
          <AccountRow icon="globe-outline" title="Travel Mode" detail="Choose your basketball country manually" onPress={()=>router.push("/account/travel-mode")} last/>
        </AccountSection> : null}
        <AccountSection title="Saved & following">
          <AccountRow icon="bookmark-outline" title="Watchlist" detail="Saved teams, coaches and leagues with alert settings" onPress={()=>router.push("/account/watchlist" as "/account/travel-mode")}/>
          <AccountRow icon="basketball-outline" title="Followed teams" detail="Browse the clubs you follow" onPress={()=>router.push({pathname:"/connections",params:{collection:"teams"}})}/>
          {canBrowsePlayers(account.user.accountType) ? <AccountRow icon="person-outline" title="Followed players" detail="Visible player profiles you follow" onPress={()=>router.push({pathname:"/connections",params:{collection:"players"}})}/> : null}
          {account.features.canReadHoopFeed ? <AccountRow icon="bookmark-outline" title="Saved posts" detail="Your accessible HoopFeed bookmarks" onPress={()=>router.push({pathname:"/feed",params:{collection:"saved"}})} last/> : null}
        </AccountSection>
        <AccountSection title="Membership &amp; billing">
          <View style={{padding:13,flexDirection:"row",alignItems:"center",gap:12,
            borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}>
            {account.hasPaidMembership ? <View accessible={false} importantForAccessibility="no-hide-descendants"><BrandMark size={30} animated /></View> : <Ionicons name="diamond-outline" size={22} color={theme.accent}/>}
            <View style={{flex:1,gap:3}}>
              <Text style={{color:theme.foreground,fontWeight:"800"}}>{tier} membership</Text>
              <Text style={{color:theme.muted,fontSize:11}}>{account.hasPaidMembership?"Active access verified by HoopCheck":"Free access"}</Text>
            </View>
          </View>
          <AccountRow icon="card-outline" title="Manage membership" onPress={()=>router.push("/membership")}/>
          <AccountRow icon="list-outline" title={showBenefits?"Hide membership benefits":"See membership benefits"}
            onPress={()=>setShowBenefits(value=>!value)} last={!showBenefits}/>
          {showBenefits?<View style={{padding:10}}><MembershipPreview /></View>:null}
        </AccountSection>
      {account?.workspaces?.owner || account?.workspaces?.ambassador ? <>
        <AccountSection title="Workspaces">
          {account.workspaces.owner ? <AccountRow icon="briefcase-outline" title="Owner HQ" onPress={()=>router.push("/account/owner-hq")} last={!account.workspaces.ambassador}/> : null}
          {account.workspaces.ambassador ? <AccountRow icon="megaphone-outline" title="Ambassador HQ" onPress={()=>router.push("/account/ambassador-hq")} last/> : null}
        </AccountSection>
      </> : null}
      </>:error?<View style={{gap:10,marginVertical:10}}>
        <Text accessibilityRole="alert" style={{color:theme.foreground}}>{error}</Text>
        <AccountGroup><AccountRow icon="refresh-outline" title="Try again" onPress={retry} last/></AccountGroup>
      </View>:null}
      <GroupLabel>Security & settings</GroupLabel>
      <AccountGroup>
        <AccountRow icon="lock-closed-outline" title="Two-factor authentication" onPress={()=>router.push("/account/security")}/>
        <AccountRow icon="help-circle-outline" title="Help & Support" onPress={()=>router.push("/account/support")}/>
        <AccountRow icon="shield-outline" title="Privacy Request Center" onPress={()=>router.push("/account/privacy-center")}/>
        <AccountRow icon="information-circle-outline" title="About HoopCheck" onPress={()=>router.push("/about")} last/>
      </AccountGroup>
      <Pressable accessibilityRole="button" accessibilityLabel="Sign out of this device" disabled={signingOut}
        onPress={()=>void signOut()} style={{minHeight:48,alignItems:"center",justifyContent:"center",marginTop:4}}>
        <Text style={{color:theme.accent,fontWeight:"800"}}>{signingOut?"Signing out…":"Sign out of this device"}</Text>
      </Pressable>
      {signOutError?<Text accessibilityRole="alert" style={{color:theme.accent}}>{signOutError}</Text>:null}
    </ScrollView>
  </SafeAreaView></AccountSections.Provider>;
}
