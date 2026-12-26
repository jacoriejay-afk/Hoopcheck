import { directoryClubFacts, directoryLeagueId, directoryWebsite } from "../../../../lib/directory/profile-facts";
import { openDirectoryWebsite } from "../../src/native/openDirectoryWebsite";
import { useDetailHeaderInset } from "../../src/native/use-detail-header-inset";
import { nativeCareerClaimsEnabled } from "../../src/native/careerClaims";
import { teamReviewEligibilityMessage, teamReviewEligibilityStep } from "../../../../lib/career/team-review-eligibility";
import { Button } from "../../src/primitives";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { ClubBrandStudio } from "../../components/ClubBrandStudio";
import { NativeClubClaim } from "../../components/NativeClubClaim";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { DetailFacts } from "../../components/DetailFacts";
import { firstPartyJsonFetch, reviewClubJsonFetch } from "../../src/native/firstPartyJsonFetch";
import {ScopedFanGroupMembership} from "../../components/ScopedFanGroupMembership";
import { OfficialReply } from "../../components/OfficialReply";
import { WomensClaimHandoff } from "../../components/WomensClaimHandoff";
import { TeamTrustIndex } from "../../components/TeamTrustIndex";
import { EntitySchedule } from "../../components/EntitySchedule";
import { useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SwipePanel } from "../../components/SwipePanel";
import { TeamReferenceActions, TeamReferenceHero, TeamReferenceTabs, teamTabs, type TeamReferenceTab } from "../../components/team-reference";
import { ClubPlayerReviews, ClubPlayerReviewCard } from "../../components/ClubPlayerReviews";
import { OfflineBanner } from "../../components/OfflineBanner";
import { Reveal, Skeleton } from "../../components/Motion";
import { useDirectoryTeamDetail } from "../../src/native/useDirectoryTeamDetail";
import {DirectoryOfflineState,DirectoryLastUpdated} from "../../components/DirectoryOfflineState";
import { GlassCard } from "../../src/primitives";
import { nativeEnvironment } from "../../src/lib/runtimeEnvironment.ts";
import { supabase } from "../../src/lib/supabase";
import { useNetwork } from "../../src/native/network";
import { readReviewAccess, sameReviewSession, type ReviewAccess } from "../../src/native/reviewAccess";
import {nativeExactSeasonReviewsEnabled} from "../../src/native/verifiedReviewSeasons";
import { useEntryTheme } from "../../src/theme";

const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
export default function WomensTeamScreen() {
  const headerInset = useDetailHeaderInset();
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const router = useRouter();
  const {account}=useNativeAccount();
  const owner=account?.user.id;
  const params = useLocalSearchParams<{ id?: string | string[]; tab?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const [panel, setPanel] = useState<{ id: string | undefined; value: TeamReferenceTab }>();
  const tab = panel && panel.id === id && panel.value !== "Roster" ? panel.value : params.tab === "reviews" ? "Reviews" : "Overview";
  const { revision, offline } = useNetwork();
  const [refresh, setRefresh] = useState(0);
  const focused=useActiveScreen();
  const reviewContext=nativeEnvironment().review;
  const reviewScope=reviewContext?account?.reviewClub:undefined;
  const scopedRoute=Boolean(reviewContext&&reviewScope&&reviewScope.entityId===id&&reviewScope.owner===owner&&reviewScope.expiresAt>Date.now()&&params.tab==="reviews");
  const {data:current,loading,savedAt}=useDirectoryTeamDetail(true,reviewContext?undefined:id,refresh,focused);
  const [access, setAccess] = useState<{ id: string; value: ReviewAccess } | null>(null);
  const [accessError, setAccessError] = useState(false);
  const [accessLoading, setAccessLoading] = useState(false);
  const authGeneration = useRef(0);
  const [authRevision, setAuthRevision] = useState(0);
  useEffect(() => {
    // Avoid async auth methods inside the callback: they can deadlock auth.
    const { data } = supabase.auth.onAuthStateChange(() => { authGeneration.current++; setAccess(null); setAuthRevision(value => value + 1); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let active = true;
    const generation = authGeneration.current;
    const controller = new AbortController();
    const reviewScope=nativeEnvironment().review ? account?.reviewClub : undefined;
    const expiryTimer=reviewScope?setTimeout(()=>{controller.abort();if(active){setAccess(null);setAccessError(true);setAccessLoading(false);}},Math.max(0,reviewScope.expiresAt-Date.now())):undefined;
    setAccess(null); setAccessError(false); setAccessLoading(true);
    const load = async () => {
      try {
        if (!id || offline || (reviewContext&&!scopedRoute)) return;
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw new Error("Sign in required");
        const review=nativeEnvironment().review;
        const scope=account?.reviewClub;
        if(review && !scope)throw Error("Review access unavailable");
        const token=data.session.access_token;
        const value = review && scope ? await readReviewAccess(review.api,token,id,controller.signal,reviewClubJsonFetch(review,scope,token,id))
          : await readReviewAccess(origin,token,id,controller.signal,firstPartyJsonFetch);
        const after = await supabase.auth.getSession();
        if (after.error || !sameReviewSession(data.session, after.data.session) || controller.signal.aborted) throw new Error("Session changed");
        if (active && !controller.signal.aborted && generation === authGeneration.current) setAccess({ id, value });
      } catch { if (active && generation === authGeneration.current) setAccessError(true); }
      finally { if (active) setAccessLoading(false); }
    };
    void load();
    return () => { active = false; clearTimeout(expiryTimer); controller.abort(); };
  }, [id, revision, refresh, offline, authRevision, account?.reviewClub, scopedRoute]);
  const permissions = access && access.id === id && !offline ? access.value : null;
  const leagueId=directoryLeagueId(current?.league_id), website=directoryWebsite(current?.website);
  const text = { color: theme.foreground };
  const link = { color: theme.accent };
  const touch = { minHeight: 48, justifyContent: "center" as const };
  const reviewsPanel = <ClubPlayerReviews onWrite={!reviewContext && current && account?.user.accountType === "player" && permissions?.canWrite && nativeExactSeasonReviewsEnabled ? () => router.push({pathname:"/teams/[id]/review",params:{id:current.id,teamName:current.name,directory:"womens-team"}}) : undefined}>
          {!reviewContext && account?.user.accountType === "player" && permissions ? <>
            <Text style={text}>{permissions.canWrite && !nativeExactSeasonReviewsEnabled ? "You’re eligible to review this team on the HoopCheck website." : teamReviewEligibilityMessage(permissions.canWrite ? "eligible" : permissions.teamReviewEligibility)}</Text>
            {nativeCareerClaimsEnabled ? <Button secondary onPress={() => router.push("/account/career-history")}>Browse my verified clubs</Button> : null}
            {!permissions.canWrite && teamReviewEligibilityStep(permissions.teamReviewEligibility) ? <Button secondary onPress={() => router.push(teamReviewEligibilityStep(permissions.teamReviewEligibility) === "membership" ? "/membership" : "/account/verification")}>{permissions.teamReviewEligibility === "membership" ? "View membership" : "Open Verification Center"}</Button> : null}
          </> : null}
          {offline ? <Text style={text}>Reconnect to revalidate review access. Reviews are not saved offline.</Text> : accessLoading ? <Skeleton review /> :
           accessError ? <Text accessibilityRole="alert" style={text}>Review access could not be verified. Pull to retry.</Text> :
           permissions?.canReadFull ? permissions.reviews.length ? permissions.reviews.map(review => <ClubPlayerReviewCard key={review.id} review={review}>
             {!reviewContext && current ? <OfficialReply clubId={current.id} directory="women" reviewId={review.id} />:null}
           </ClubPlayerReviewCard>) : <Text style={text}>No approved reviews are available.</Text> : <Text style={text}>Review access follows your HoopCheck membership and account permissions.</Text>}
        </ClubPlayerReviews>;
  if(reviewContext)return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,direction,backgroundColor:theme.background}}>
    <ScrollView contentContainerStyle={{padding:13,paddingTop:headerInset,gap:12}} refreshControl={<RefreshControl refreshing={accessLoading} onRefresh={()=>setRefresh(value=>value+1)}/>}>
      {scopedRoute&&reviewScope ? <><Text accessibilityRole="header" style={{...theme.type.section,...text}}>{reviewScope.entityName}</Text>{reviewsPanel}</>:<Text accessibilityRole="alert" style={text}>Review access could not be verified.</Text>}
    </ScrollView></SafeAreaView>;
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, direction, backgroundColor: theme.background }}>
    <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} contentContainerStyle={{ width: "100%", alignSelf: "center", maxWidth: 680, paddingTop: headerInset, paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={loading && refresh > 0} onRefresh={() => setRefresh(value => value + 1)} />}>
      <OfflineBanner savedAt={null} /><DirectoryLastUpdated savedAt={savedAt}/>
      {current ? <Reveal key={current.id}><TeamReferenceHero team={current} women /></Reveal> : null}
      {loading&&!current ? <Skeleton profile /> : !current&&offline ? <DirectoryOfflineState retry={()=>setRefresh(value=>value+1)}/> : !current ? <GlassCard style={{margin:13,gap:10}}><Text accessibilityRole="alert" style={text}>Team unavailable.</Text><Pressable accessibilityRole="button" onPress={()=>setRefresh(value=>value+1)} style={touch}><Text style={link}>Try again</Text></Pressable></GlassCard> : <>
        <ClubBrandStudio directory="women" clubId={current.id} owner={owner} />
        <TeamReferenceTabs showRoster={false} value={tab} onChange={value => setPanel({ id, value })} />
        <SwipePanel tabs={teamTabs.filter(value=>value!=="Roster")} value={tab} onChange={value=>setPanel({id,value})} style={{ paddingHorizontal: 13, paddingTop: 10, gap: 10 }}>
        {tab === "Overview" ? <>
          <TeamReferenceActions id={current.id} name={current.name} women />
          <ClubPlayerReviews onOpen={()=>setPanel({id,value:"Reviews"})}/>
          <Pressable accessibilityRole="link" onPress={()=>router.push({pathname:"/pre-sign",params:{directory:"women",teamId:current.id}})} style={touch}><Text style={link}>Pre-Sign Check for this club</Text></Pressable>
          <NativeClubClaim key={"claim:women:"+current.id} teamId={current.id} directory="women"/>
          <WomensClaimHandoff key={current.id} teamId={current.id} />
          <ScopedFanGroupMembership directory="women" clubId={current.id}/>
          <DetailFacts label="Club details" facts={directoryClubFacts(current)}/>
          {leagueId ? <Button secondary onPress={()=>router.push({pathname:"/womens/leagues/[id]",params:{id:leagueId}})}>Open league profile</Button> : null}
          {website ? <Button secondary onPress={()=>void openDirectoryWebsite(website)}>Open website</Button> : null}
          <GlassCard style={{gap:6}}><Text accessibilityRole="header" style={{...theme.type.section,...text}}>Before you sign</Text><Text style={text}>Directory details can change. Confirm the team’s identity, contract terms and payment schedule through independently verified contacts.</Text></GlassCard>
        </> : null}
        {tab === "Stats" ? <>
          <EntitySchedule scope={{ kind: "team", id: current.id }} side="womens" refresh={refresh} />
          <TeamTrustIndex key={current.id} id={current.id} entity="womens-team" refresh={refresh} />
        </> : null}
        {tab === "Reviews" ? reviewsPanel : null}
        </SwipePanel>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
