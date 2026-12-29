import { directoryClubFacts, directoryLeagueId, directoryWebsite } from "../../../../lib/directory/profile-facts";
import { openDirectoryWebsite } from "../../src/native/openDirectoryWebsite";
import { useDetailHeaderInset } from "../../src/native/use-detail-header-inset";
import { nativeCareerClaimsEnabled } from "../../src/native/careerClaims";
import { teamReviewEligibilityMessage, teamReviewEligibilityStep, type TeamReviewEligibility } from "../../../../lib/career/team-review-eligibility";
import { ClubBrandStudio } from "../../components/ClubBrandStudio";
import { NativeClubClaim } from "../../components/NativeClubClaim";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { DetailFacts } from "../../components/DetailFacts";
import {ScopedFanGroupMembership,scopedFanMembershipEnabled} from "../../components/ScopedFanGroupMembership";
import { OfficialReply } from "../../components/OfficialReply";
import { TeamTrustIndex } from "../../components/TeamTrustIndex";
import { EntitySchedule } from "../../components/EntitySchedule";
import { nativeVerifiedRosterEnabled } from "../../src/native/verifiedClubRoster";
import { VerifiedClubRoster } from "../../components/VerifiedClubRoster";
import { SwipePanel } from "../../components/SwipePanel";
import { TeamReferenceActions, TeamReferenceHero, TeamReferenceTabs, teamTabs, type TeamReferenceTab } from "../../components/team-reference";
import { ClubPlayerReviews, ClubPlayerReviewCard } from "../../components/ClubPlayerReviews";
import { readReviewAccess } from "../../src/native/reviewAccess";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import { Button } from "../../src/primitives";
import { useNetwork } from "../../src/native/network";
import { OfflineBanner } from "../../components/OfflineBanner";
import { Reveal, Skeleton } from "../../components/Motion";
import { useDirectoryTeamDetail } from "../../src/native/useDirectoryTeamDetail";
import {DirectoryOfflineState,DirectoryLastUpdated} from "../../components/DirectoryOfflineState";
import { useEntryTheme, type EntryTheme } from "../../src/theme";
import { useEffect, useRef, useState } from "react";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { readWithDeadline } from "../../src/native/readDeadline";
import { ScrollView, RefreshControl, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";
import { nativeEnvironment } from "../../src/lib/runtimeEnvironment";

const reviewOrigin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type ReviewSummary = { id: string; overall_rating: number | null; title: string | null; body: string | null; created_at: string; player_season: string | null; is_anonymous: boolean };

export default function TeamDetailScreen() {
  const reviewMode=Boolean(nativeEnvironment().review);
  const headerInset = useDetailHeaderInset();
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const styles = createStyles(theme);
  const router = useRouter();
  const { revision, offline } = useNetwork();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshId, setRefreshId] = useState(0);
  const params = useLocalSearchParams<{ id?: string | string[]; tab?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const [panel, setPanel] = useState<{ id: string | undefined; value: TeamReferenceTab }>();
  const activeTab = panel && panel.id === id && (panel.value !== "Roster" || nativeVerifiedRosterEnabled) ? panel.value : params.tab === "reviews" ? "Reviews" : "Overview";
  const tab=reviewMode&&activeTab!=="Overview"&&activeTab!=="Reviews"?"Overview":activeTab;


  const { account } = useNativeAccount();
  const focused = useActiveScreen();
  const {data:currentTeam,loading,savedAt}=useDirectoryTeamDetail(false,id,refreshId,focused);
  useEffect(()=>{if(!loading)setRefreshing(false);},[loading]);
  const owner = account?.user.id;
  const [authRevision, setAuthRevision] = useState(0);
  const authGeneration = useRef(0);
  const reviewScope = JSON.stringify([owner, account?.tier, account?.user.accountType, id, revision, refreshId, authRevision, tab]);
  const [receipt, setReceipt] = useState<{scope:string;rows:ReviewSummary[];failed:boolean;canWrite?:boolean;eligibility?:TeamReviewEligibility}|null>(null);
  const currentReceipt = !offline && focused && owner && receipt?.scope === reviewScope ? receipt : null;
  const reviews = currentReceipt?.rows ?? [];
  const reviewsLoading = Boolean(owner && focused && !offline && !currentReceipt);
  const reviewsError = currentReceipt?.failed === true;

  useEffect(() => {
    const {data} = supabase.auth.onAuthStateChange(() => {
      authGeneration.current++;
      setReceipt(null);
      setAuthRevision(value => value + 1);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let alive = true;
    const generation = authGeneration.current;
    const controller = new AbortController();
    setReceipt(null);
    if (!id || !owner || offline || !focused || tab !== "Reviews") return;
    const current = () => alive && generation === authGeneration.current && !controller.signal.aborted;
    const deadline = setTimeout(() => {
      if(current())setReceipt({scope:reviewScope,rows:[],failed:true});
      controller.abort();
    },15000);
    async function loadReviews() {
      try {
        const {data:session,error:sessionError}=await readWithDeadline(()=>supabase.auth.getSession());
        if(sessionError||!session.session||session.session.user.id!==owner||!current())throw Error("Account changed");
        const token=session.session.access_token;
        if(reviewMode){
          const {readReviewDirectory}=await import("../../src/native/reviewDirectory");
          const {club,review}=await readReviewDirectory(supabase,controller.signal,owner,true);
          const after=await readWithDeadline(()=>supabase.auth.getSession());
          if(club.id!==id||after.error||!after.data.session||after.data.session.user.id!==owner||after.data.session.access_token!==token||!current())throw Error("Review access unavailable");
          setReceipt({scope:reviewScope,rows:review?[review]:[],failed:false,canWrite:false});
          return;
        }
        // RLS remains the source of truth; never cache protected review text.
        const [{data,error:queryError}, writer] = await Promise.all([
          supabase.from("reviews")
          .select("id,overall_rating,title,body,created_at,player_season,is_anonymous")
          .eq("team_id",id).eq("status","approved")
          .order("created_at",{ascending:false}).limit(3)
          .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal),
          tab === "Reviews" && account?.user.accountType === "player" && id
          ? readReviewAccess(reviewOrigin,token,id,controller.signal,firstPartyJsonFetch,"team").catch(()=>null) : null,
        ]);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(queryError||after.error||!after.data.session||after.data.session.user.id!==owner||after.data.session.access_token!==token||!current())throw Error("Review access unavailable");
        setReceipt({scope:reviewScope,rows:(data??[]) as ReviewSummary[],failed:false,canWrite:writer?.canWrite,eligibility:writer?.teamReviewEligibility});
      }catch{
        if(current())setReceipt({scope:reviewScope,rows:[],failed:true});
      }finally{clearTimeout(deadline);}
    }
    void loadReviews();
    return () => { alive=false;controller.abort();clearTimeout(deadline); };
  },[id,owner,offline,focused,reviewScope,account?.user.accountType,account?.tier,tab,reviewMode]);

  const leagueId=directoryLeagueId(currentTeam?.league_id), website=directoryWebsite(currentTeam?.website);
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
      <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefreshId(value => value + 1); }} />} contentContainerStyle={[styles.content, { paddingTop: headerInset, paddingBottom: 24 }]}>
        <OfflineBanner savedAt={null} /><DirectoryLastUpdated savedAt={savedAt}/>
        {currentTeam ? <Reveal key={currentTeam.id}><TeamReferenceHero team={currentTeam} /></Reveal> : null}
        {loading&&!currentTeam ? <Skeleton profile /> : !currentTeam&&offline ? <DirectoryOfflineState retry={()=>setRefreshId(value=>value+1)}/> : !currentTeam ? (
          <View style={styles.empty}><Text accessibilityRole="header" style={styles.title}>Team unavailable</Text><Text style={styles.body}>This team may have been removed or is not currently listed.</Text><Button secondary onPress={()=>setRefreshId(value=>value+1)}>Try again</Button></View>
        ) : (
          <>
        {!reviewMode?<ClubBrandStudio directory="men" clubId={currentTeam.id} owner={owner} />:null}
            <TeamReferenceTabs showStats={!reviewMode} showRoster={!reviewMode&&nativeVerifiedRosterEnabled} value={tab} onChange={value => setPanel({ id, value })} />
            <SwipePanel tabs={teamTabs.filter(value=>reviewMode?(value==="Overview"||value==="Reviews"):(nativeVerifiedRosterEnabled||value!=="Roster"))} value={tab} onChange={value=>setPanel({id,value})} style={{ paddingHorizontal: 13, paddingTop: 10, gap: 10 }}>
            {tab === "Overview" ? <>
              {!reviewMode?<TeamReferenceActions id={currentTeam.id} name={currentTeam.name} />:null}
              <ClubPlayerReviews onOpen={()=>setPanel({id,value:"Reviews"})}/>
              {!reviewMode?<><Button secondary onPress={()=>router.push({pathname:"/pre-sign",params:{directory:"men",teamId:currentTeam.id}})}>Pre-Sign Check for this club</Button>
              <NativeClubClaim key={"claim:men:"+currentTeam.id} teamId={currentTeam.id} directory="men"/></>:null}
            <DetailFacts label="Club details" facts={directoryClubFacts(currentTeam)}/>
            {leagueId ? <Button secondary onPress={()=>router.push({pathname:"/leagues/[id]",params:{id:leagueId}})}>Open league profile</Button> : null}
            {website ? <Button secondary onPress={()=>void openDirectoryWebsite(website)}>Open website</Button> : null}
            {!reviewMode?(scopedFanMembershipEnabled ? <ScopedFanGroupMembership directory="men" clubId={currentTeam.id} /> : <Button secondary onPress={() => router.push({ pathname: "/team-hub/groups/[teamId]", params: { teamId: currentTeam.id } })}>Club fan group</Button>):null}
            <View style={styles.notice}><Text style={styles.noticeTitle}>Before you sign</Text><Text style={styles.body}>Directory details are informational and may change. Confirm the team's identity, contract terms, salary, housing, insurance and payment schedule directly using independently verified contacts.</Text></View>
            </> : null}
            {tab === "Stats" ? <>
              <EntitySchedule scope={{ kind: "team", id: currentTeam.id }} side="mens" refresh={refreshId} />
              <TeamTrustIndex key={currentTeam.id} id={currentTeam.id} entity="team" refresh={refreshId} />
            </> : null}
            {tab === "Roster" ? <>
              <VerifiedClubRoster key={"verified:"+currentTeam.id} teamId={currentTeam.id} />
            </> : null}
            {tab === "Reviews" ?
              <ClubPlayerReviews onWrite={currentReceipt && currentReceipt.canWrite ? () => router.push({pathname:"/teams/[id]/review",params:{id:currentTeam.id,teamName:currentTeam.name}}) : undefined}>
                {offline ? <Text style={styles.reviewsEmpty}>Reconnect to revalidate review access. Reviews are not saved offline.</Text> :
                 reviewsLoading ? <Skeleton review /> : reviewsError ? <Text accessibilityRole="alert" style={styles.reviewsEmpty}>Review access could not be confirmed. Pull to refresh.</Text> :
                 reviews.length ? reviews.map(review => <ClubPlayerReviewCard key={review.id} review={review} season={review.player_season}>
                   {!reviewMode?<OfficialReply clubId={currentTeam.id} directory="men" reviewId={review.id} />:null}
                 </ClubPlayerReviewCard>) : <Text style={styles.reviewsEmpty}>No approved reviews are available to this account.</Text>}
                {!reviewMode&&account?.user.accountType === "player" && !offline && currentReceipt && !reviewsError ?
                  <><Text style={styles.body}>{currentReceipt.canWrite ? teamReviewEligibilityMessage("eligible") : teamReviewEligibilityMessage(currentReceipt.eligibility)}</Text>
                  {nativeCareerClaimsEnabled ? <Button secondary onPress={() => router.push("/account/career-history")}>Browse my verified clubs</Button> : null}
                  {teamReviewEligibilityStep(currentReceipt.eligibility) ? <Button secondary onPress={() => router.push(teamReviewEligibilityStep(currentReceipt.eligibility) === "membership" ? "/membership" : "/account/verification")}>{currentReceipt.eligibility === "membership" ? "View membership" : "Open Verification Center"}</Button> : null}</> : null}
              </ClubPlayerReviews> : null}
            </SwipePanel>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: {flex:1,backgroundColor: theme.background},content: {width:"100%",maxWidth:680,alignSelf:"center",paddingBottom:theme.spacing.xl},back: {color: theme.accent,fontSize:15,fontWeight:"800",marginBottom:12},loader: {marginTop:70},heroIcon: {width:66,height:66,borderRadius:18,backgroundColor: theme.surface,alignItems:"center",justifyContent:"center",marginBottom:20},heroLetter: {fontSize:29,fontWeight:"900",color: theme.foreground},kicker: {color: theme.accent,fontSize:11,fontWeight:"900",letterSpacing:1.4},title: {color: theme.foreground,fontSize:29,fontWeight: "400", fontFamily: "HoopCheckDisplay",marginTop:8},location: {color: theme.muted,fontSize:15,marginTop:8},card: {backgroundColor: "transparent",borderRadius:0,borderWidth:0,borderBottomWidth:1,borderColor: theme.border,padding:8,marginTop:8},label: {color: theme.muted,fontSize:11,fontWeight:"900",letterSpacing:1},value: {color: theme.foreground,fontSize:16,fontWeight:"700",marginTop:7},divider: {height:1,backgroundColor: theme.border,marginVertical:8},button: {minHeight:50,backgroundColor: theme.button,borderRadius: theme.radius.control,alignItems:"center",justifyContent:"center",marginTop:16},buttonText: {color: theme.onButton,fontWeight:"900",fontSize:15},reviewButton: {backgroundColor: theme.button,marginTop:10},notice: {backgroundColor: "transparent",borderRadius: 0,padding:16,marginTop:22},noticeTitle: {color: theme.foreground,fontWeight:"900",fontSize:15,marginBottom:7},body: {color: theme.muted,fontSize:14,lineHeight:21},reviewsEmpty: {color: theme.muted,fontSize:13,lineHeight:19,backgroundColor: "transparent",borderBottomWidth: 1,borderColor: theme.border,borderRadius: 0,padding:14},empty: {paddingVertical:48}
});
