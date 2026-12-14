import { NativeClubClaim } from "../../components/NativeClubClaim";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { DetailFacts } from "../../components/DetailFacts";
import { orangeIdentity } from "../../components/OrangeIdentityHeader";
import {ScopedFanGroupMembership,scopedFanMembershipEnabled} from "../../components/ScopedFanGroupMembership";
import { OfficialReply } from "../../components/OfficialReply";
import { TeamTrustIndex } from "../../components/TeamTrustIndex";
import { EntitySchedule } from "../../components/EntitySchedule";
import { nativeVerifiedRosterEnabled } from "../../src/native/verifiedClubRoster";
import { VerifiedClubRoster } from "../../components/VerifiedClubRoster";
import { TeamReferenceActions, TeamReferenceHero, TeamReferenceTabs, TeamReviewStars, type TeamReferenceTab } from "../../components/team-reference";
import { referenceHeading } from "../../components/ReferenceCourt";
import { GlassCard, Button } from "../../src/primitives";
import { useCachedRead, useNetwork } from "../../src/native/network";
import { OfflineBanner } from "../../components/OfflineBanner";
import { Skeleton } from "../../components/Motion";
import { useEntryTheme, type EntryTheme } from "../../src/theme";
import { useEffect, useRef, useState } from "react";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { readWithDeadline } from "../../src/native/readDeadline";
import { ScrollView, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type ReviewSummary = { id: string; overall_rating: number | null; title: string | null; body: string | null; created_at: string; player_season: string | null; is_anonymous: boolean };
type Team = { logo_url?: string | null; logo_bg?: string | null; id: string; name: string; country: string | null; city: string | null; league_name: string | null; website: string | null };

export default function TeamDetailScreen() {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const styles = createStyles(theme);
  const router = useRouter();
  const { read, savedAt } = useCachedRead();
  const { revision, offline } = useNetwork();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshId, setRefreshId] = useState(0);
  const params = useLocalSearchParams<{ id?: string | string[]; tab?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const [panel, setPanel] = useState<{ id: string | undefined; value: TeamReferenceTab }>();
  const tab = panel && panel.id === id && (panel.value !== "Roster" || nativeVerifiedRosterEnabled) ? panel.value : params.tab === "reviews" ? "Reviews" : "Overview";
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const { account } = useNativeAccount();
  const focused = useActiveScreen();
  const owner = account?.user.id;
  const [authRevision, setAuthRevision] = useState(0);
  const authGeneration = useRef(0);
  const reviewScope = JSON.stringify([owner, account?.tier, account?.user.accountType, id, revision, refreshId, authRevision]);
  const [receipt, setReceipt] = useState<{scope:string;rows:ReviewSummary[];failed:boolean}|null>(null);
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
    if (!id || !owner || offline || !focused) return;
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
        // RLS remains the source of truth; never cache protected review text.
        const {data,error:queryError}=await supabase.from("reviews")
          .select("id,overall_rating,title,body,created_at,player_season,is_anonymous")
          .eq("team_id",id).eq("status","approved")
          .order("created_at",{ascending:false}).limit(3)
          .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(queryError||after.error||!after.data.session||after.data.session.user.id!==owner||after.data.session.access_token!==token||!current())throw Error("Review access unavailable");
        setReceipt({scope:reviewScope,rows:(data??[]) as ReviewSummary[],failed:false});
      }catch{
        if(current())setReceipt({scope:reviewScope,rows:[],failed:true});
      }finally{clearTimeout(deadline);}
    }
    void loadReviews();
    return () => { alive=false;controller.abort();clearTimeout(deadline); };
  },[id,owner,offline,focused,reviewScope]);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      if (!id) { setError(true); setLoading(false); return; }
      const { data, error: queryError } = await read(`teams:profile:${id}`, () => supabase.from("teams").select("id,name,country,city,league_name,logo_url,logo_bg").eq("id", id).eq("active", true).eq("basketball_type", "mens").maybeSingle());
      if (!alive) return;
      if (queryError || !data) { setError(true); setTeam(null); } else { setError(false); setTeam(data as Team); }
      setLoading(false);
      setRefreshing(false);
    }
    void load();
    return () => { alive = false; };
  }, [id, revision, refreshId, offline, read]);


  const currentTeam = team?.id === id ? team : null;
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefreshId(value => value + 1); }} />} contentContainerStyle={[styles.content, { paddingBottom: 100 }]}>
        <OfflineBanner savedAt={savedAt} />
        {loading ? <Skeleton profile /> : error || !currentTeam ? (
          <View style={styles.empty}><Text accessibilityRole="header" style={styles.title}>Team unavailable</Text><Text style={styles.body}>This team may have been removed or is not currently listed.</Text><Button secondary onPress={()=>setRefreshId(value=>value+1)}>Try again</Button></View>
        ) : (
          <>
            <TeamReferenceHero team={currentTeam} />
            <TeamReferenceTabs showRoster={nativeVerifiedRosterEnabled} value={tab} onChange={value => setPanel({ id, value })} />
            <View style={{ paddingHorizontal: 13, paddingTop: 10, gap: 10 }}>
            {tab === "Overview" ? <>
              <TeamReferenceActions id={currentTeam.id} name={currentTeam.name} />
              <Button secondary onPress={()=>router.push({pathname:"/pre-sign",params:{directory:"men",teamId:currentTeam.id}})}>Pre-Sign Check for this club</Button>
              <NativeClubClaim key={"claim:men:"+currentTeam.id} teamId={currentTeam.id} directory="men"/>
            <DetailFacts label="Club details" facts={[{label:"League",value:currentTeam.league_name},
              {label:"Location",value:[currentTeam.city,currentTeam.country].filter(Boolean).join(", ")}]}/>
            {scopedFanMembershipEnabled ? <ScopedFanGroupMembership directory="men" clubId={currentTeam.id} /> : <Button secondary onPress={() => router.push({ pathname: "/team-hub/groups/[teamId]", params: { teamId: currentTeam.id } })}>Club fan group</Button>}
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
            <View style={styles.reviewsSection}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <Text accessibilityRole="header" style={referenceHeading(theme.foreground, 23)}>Team reviews</Text>
                <Button onPress={() => router.push({ pathname: "/teams/[id]/review", params: { id: currentTeam.id, teamName: currentTeam.name } })} style={{ minHeight: 44, paddingVertical: 6 }}>Write a review</Button>
              </View>
              <Text style={styles.reviewsSubtitle}>{offline ? "Reconnect to revalidate review access. Reviews are not saved offline." : "Approved reviews only · access follows your HoopCheck account permissions"}</Text>
              {reviewsLoading ? <Skeleton review /> : reviewsError ? <Text accessibilityRole="alert" style={styles.reviewsEmpty}>Review access could not be confirmed. Pull to refresh.</Text> : reviews.length ? reviews.map(review => (
                <GlassCard key={review.id} style={styles.reviewCard}>
                  <View style={styles.reviewTopRow}>
                    <TeamReviewStars rating={review.overall_rating} />
                    {review.player_season ? <Text style={styles.reviewSeason}>{review.player_season}</Text> : null}
                  </View>
                  {review.title ? <Text style={styles.reviewHeading}>{review.title}</Text> : null}
                  {review.body ? <Text style={styles.reviewBody}>{review.body}</Text> : null}
                  <Text style={styles.reviewDate}>{new Date(review.created_at).toLocaleDateString()}</Text>
                <OfficialReply clubId={currentTeam.id} directory="men" reviewId={review.id} />
                </GlassCard>
              )) : <Text style={styles.reviewsEmpty}>No reviews are available to display for this account. Reviews are filtered by HoopCheck’s existing subscription and moderation permissions.</Text>}
            </View> : null}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: {flex:1,backgroundColor: theme.dark?theme.background:orangeIdentity.lightBackground},content: {width:"100%",maxWidth:680,alignSelf:"center",paddingBottom:theme.spacing.xl},back: {color: theme.accent,fontSize:15,fontWeight:"800",marginBottom:12},loader: {marginTop:70},heroIcon: {width:66,height:66,borderRadius:18,backgroundColor: theme.surface,alignItems:"center",justifyContent:"center",marginBottom:20},heroLetter: {fontSize:29,fontWeight:"900",color: theme.foreground},kicker: {color: theme.accent,fontSize:11,fontWeight:"900",letterSpacing:1.4},title: {color: theme.foreground,fontSize:29,fontWeight: "400", fontFamily: "HoopCheckDisplay",marginTop:8},location: {color: theme.muted,fontSize:15,marginTop:8},card: {backgroundColor: "transparent",borderRadius:0,borderWidth:0,borderBottomWidth:1,borderColor: theme.border,padding:8,marginTop:8},label: {color: theme.muted,fontSize:11,fontWeight:"900",letterSpacing:1},value: {color: theme.foreground,fontSize:16,fontWeight:"700",marginTop:7},divider: {height:1,backgroundColor: theme.border,marginVertical:8},button: {minHeight:50,backgroundColor: theme.button,borderRadius: theme.radius.control,alignItems:"center",justifyContent:"center",marginTop:16},buttonText: {color: theme.onButton,fontWeight:"900",fontSize:15},reviewButton: {backgroundColor: theme.button,marginTop:10},notice: {backgroundColor: theme.surface,borderRadius:12,padding:16,marginTop:22},noticeTitle: {color: theme.foreground,fontWeight:"900",fontSize:15,marginBottom:7},body: {color: theme.muted,fontSize:14,lineHeight:21},reviewsSection: {marginTop:14},reviewsTitle: {color: theme.foreground,fontSize:20,fontWeight:"900"},reviewsSubtitle: {color: theme.muted,fontSize:12,lineHeight:18,marginTop:5,marginBottom:12},reviewsLoader: {marginVertical:16},reviewCard: {backgroundColor: theme.surface,borderRadius: theme.radius.card,borderWidth:1,borderColor: theme.border,padding:14,marginBottom:10},reviewTopRow: {flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:8},reviewRating: {color: theme.accent,fontSize:13,fontWeight:"900"},reviewSeason: {flexShrink:1,minWidth:0,color: theme.muted,fontSize:11},reviewHeading: {color: theme.foreground,fontSize:15,fontWeight:"800",marginTop:8},reviewBody: {color: theme.muted,fontSize:14,lineHeight:21,marginTop:6},reviewDate: {color: theme.muted,fontSize:11,marginTop:9},reviewsEmpty: {color: theme.muted,fontSize:13,lineHeight:19,backgroundColor: theme.surface,borderWidth:1,borderColor: theme.border,borderRadius:12,padding:14},empty: {paddingVertical:48}
});
