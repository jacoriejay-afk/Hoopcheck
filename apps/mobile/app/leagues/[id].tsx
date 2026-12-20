import { directoryLeagueFacts, directoryWebsite } from "../../../../lib/directory/profile-facts";
import { openDirectoryWebsite } from "../../src/native/openDirectoryWebsite";
import { useDetailHeaderInset } from "../../src/native/use-detail-header-inset";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { NativeWatchButton } from "../../components/NativeWatchButton";
import { LeagueStandings } from "../../components/LeagueStandings";
import { EntitySchedule } from "../../components/EntitySchedule";
import { LeagueClubs } from "../../components/EntityCompetition";
import { EntityHero } from "../../components/EntityHero";
import { DetailFacts } from "../../components/DetailFacts";
import { Button, GlassCard } from "../../src/primitives";
import { useCachedRead, useNetwork } from "../../src/native/network";
import { OfflineBanner } from "../../components/OfflineBanner";
import { Reveal, Skeleton } from "../../components/Motion";
import { visibleDirectoryDetail } from "../../src/native/directoryDetailTransition";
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

type ReviewSummary = { id: string; overall_rating: number | null; title: string | null; body: string | null; created_at: string; player_season: string | null; is_anonymous: boolean };
type League = { id: string; name: string; country: string | null; level: string | null; season: string | null; logo_url: string | null; website?: string | null };

export default function LeagueDetailScreen() {
  const headerInset = useDetailHeaderInset();
  const theme = useEntryTheme();
  const router=useRouter();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const styles = createStyles(theme);
  const { read, savedAt } = useCachedRead();
  const { revision, offline } = useNetwork();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshId, setRefreshId] = useState(0);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const [league, setLeague] = useState<League | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const {account}=useNativeAccount();
  const focused=useActiveScreen(),owner=account?.user.id;
  const generation=useRef(0);
  const [authRevision,setAuthRevision]=useState(0);
  const scope=JSON.stringify([owner,account?.tier,account?.user.accountType,id,revision,refreshId,authRevision]);
  const [receipt,setReceipt]=useState<{scope:string;rows:ReviewSummary[];failed:boolean}|null>(null);
  const currentReceipt=!offline&&focused&&owner&&receipt?.scope===scope?receipt:null;
  const reviews=currentReceipt?.rows??[];
  const reviewsLoading=Boolean(owner&&focused&&!offline&&!currentReceipt);
  const reviewsError=currentReceipt?.failed===true;

  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange(()=>{generation.current++;setReceipt(null);setAuthRevision(v=>v+1);});
    return()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    let alive=true;
    const epoch=generation.current,controller=new AbortController();
    setReceipt(null);
    if(!id||!owner||offline||!focused)return;
    const current=()=>alive&&generation.current===epoch&&!controller.signal.aborted;
    const deadline=setTimeout(()=>{if(current())setReceipt({scope,rows:[],failed:true});controller.abort();},15000);
    async function loadReviews(){
      try{
        const before=await readWithDeadline(()=>supabase.auth.getSession());
        const token=before.data.session?.access_token;
        if(before.error||before.data.session?.user.id!==owner||!token||!current())throw Error("Session changed");
        const result=await supabase.from("reviews").select("id,overall_rating,title,body,created_at,player_season,is_anonymous")
          .eq("league_id",id).eq("status","approved").order("created_at",{ascending:false}).limit(3)
          .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(result.error||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==token||!current())throw Error("Review access unavailable");
        setReceipt({scope,rows:(result.data??[]) as ReviewSummary[],failed:false});
      }catch{if(current())setReceipt({scope,rows:[],failed:true});}
      finally{clearTimeout(deadline);}
    }
    void loadReviews();
    return()=>{alive=false;controller.abort();clearTimeout(deadline);};
  },[id,owner,offline,focused,scope]);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      if (!id) { setError(true); setLoading(false); return; }
      const { data, error: queryError } = await read(`leagues:profile:${id}`, () => supabase.from("leagues").select("id,name,country,level,season,logo_url,website").eq("id", id).eq("active", true).eq("basketball_type", "mens").maybeSingle());
      if (!alive) return;
      if (queryError || !data) { setError(true); setLeague(null); } else { setError(false); setLeague(data as League); }
      setLoading(false);
      setRefreshing(false);
    }
    void load();
    return () => { alive = false; };
  }, [id, revision, refreshId, offline, read]);


  const currentLeague = visibleDirectoryDetail(id, league, error);
  const website=directoryWebsite(currentLeague?.website);
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
      <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefreshId(value => value + 1); }} />} contentContainerStyle={[styles.content, { paddingTop: 12 + headerInset, paddingBottom: 100 }]}>
        <OfflineBanner savedAt={savedAt} />
        {currentLeague ? <Reveal key={currentLeague.id}><EntityHero name={currentLeague.name} country={currentLeague.country} kind="leagues" label="LEAGUE PROFILE" path={`/leagues/${currentLeague.id}`} logoUrl={currentLeague.logo_url}
              logoHint={currentLeague.logo_url?"League logo URL on record":"League badge placeholder"} /></Reveal> : null}
        {loading ? <Skeleton profile={!currentLeague} compact={Boolean(currentLeague)} /> : !currentLeague ? (
          <View style={styles.empty}><Text style={styles.title}>League unavailable</Text><Text style={styles.body}>This league may have been removed or is not currently listed.</Text></View>
        ) : (
          <>
            <DetailFacts label="League details" facts={directoryLeagueFacts(currentLeague)} />
            {website ? <Button secondary onPress={()=>void openDirectoryWebsite(website)}>Open website</Button> : null}
            <NativeWatchButton targetType="league" targetId={currentLeague.id} />
            <EntitySchedule scope={{ kind: "league", name: currentLeague.name, country: currentLeague.country }} side="mens" refresh={refreshId} />
            <LeagueStandings key={currentLeague.id} id={currentLeague.id} season={currentLeague.season} side="mens" />
            <LeagueClubs key={currentLeague.id} id={currentLeague.id} />
            <View style={styles.reviewsSection}>
              <Text style={styles.reviewsTitle}>Latest reviews</Text>
              {account?.features.canWriteReviews===true && !offline ? <Button secondary onPress={()=>router.push({pathname:"/leagues/[id]/review",params:{id:currentLeague.id,leagueName:currentLeague.name}})}>Write a league review</Button>:null}
              <Text style={styles.reviewsSubtitle}>{offline ? "Reconnect to revalidate review access. Reviews are not saved offline." : "Approved reviews only · access follows your HoopCheck account permissions"}</Text>
              {reviewsLoading ? <Skeleton review /> : reviewsError ? <Text accessibilityRole="alert" style={styles.reviewsEmpty}>Review access could not be confirmed. Pull to refresh.</Text> : reviews.length ? reviews.map(review => (
                <GlassCard key={review.id} style={styles.reviewCard}>
                  <View style={styles.reviewTopRow}>
                    <Text style={styles.reviewRating}>{review.overall_rating == null ? "Rating not listed" : `${review.overall_rating}/5 overall`}</Text>
                    {review.player_season ? <Text style={styles.reviewSeason}>{review.player_season}</Text> : null}
                  </View>
                  {review.title ? <Text style={styles.reviewHeading}>{review.title}</Text> : null}
                  {review.body ? <Text style={styles.reviewBody}>{review.body}</Text> : null}
                  <Text style={styles.reviewDate}>{new Date(review.created_at).toLocaleDateString()}</Text>
                </GlassCard>
              )) : <Text style={styles.reviewsEmpty}>No reviews are available to display for this account. Reviews are filtered by HoopCheck’s existing subscription and moderation permissions.</Text>}
            </View>
            <View style={styles.notice}><Text style={styles.noticeTitle}>Before you sign</Text><Text style={styles.body}>Competition details and seasons can change. Confirm league registration, team participation, contract terms and payment obligations through independently verified contacts.</Text></View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: {flex:1,backgroundColor: theme.background},content: {width:"100%",maxWidth:680,alignSelf:"center",padding:theme.spacing.lg,paddingBottom:theme.spacing.xl},back: {color: theme.accent,fontSize:15,fontWeight:"800",marginBottom:12},loader: {marginTop:70},heroIcon: {width:66,height:66,borderRadius:18,backgroundColor: theme.surface,alignItems:"center",justifyContent:"center",marginBottom:20},heroLetter: {fontSize:29,fontWeight:"900",color: theme.foreground},kicker: {color: theme.accent,fontSize:11,fontWeight:"900",letterSpacing:1.4},title: {color: theme.foreground,fontSize:29,fontWeight: "400", fontFamily: "HoopCheckDisplay",marginTop:8},location: {color: theme.muted,fontSize:15,marginTop:8},card: {backgroundColor: "transparent",borderRadius:0,borderWidth:0,borderBottomWidth:1,borderColor: theme.border,padding:8,marginTop:8},label: {color: theme.muted,fontSize:11,fontWeight:"900",letterSpacing:1},value: {color: theme.foreground,fontSize:16,fontWeight:"700",marginTop:7},divider: {height:1,backgroundColor: theme.border,marginVertical:8},button: {minHeight:50,backgroundColor: theme.button,borderRadius: theme.radius.control,alignItems:"center",justifyContent:"center",marginTop:16},buttonText: {color: theme.onButton,fontWeight:"900",fontSize:15},notice: {backgroundColor: "transparent",borderRadius: 0,padding:16,marginTop:22},noticeTitle: {color: theme.foreground,fontWeight:"900",fontSize:15,marginBottom:7},body: {color: theme.muted,fontSize:14,lineHeight:21},reviewsSection: {marginTop:14},reviewsTitle: {color: theme.foreground,fontSize:20,fontWeight:"900"},reviewsSubtitle: {color: theme.muted,fontSize:12,lineHeight:18,marginTop:5,marginBottom:12},reviewsLoader: {marginVertical:16},reviewCard: {backgroundColor: "transparent",borderRadius: 0,borderBottomWidth: 1,borderColor: theme.border,padding:14,marginBottom:10},reviewTopRow: {flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8},reviewRating: {color: theme.accent,fontSize:13,fontWeight:"900"},reviewSeason: {color: theme.muted,fontSize:11},reviewHeading: {color: theme.foreground,fontSize:15,fontWeight:"800",marginTop:8},reviewBody: {color: theme.muted,fontSize:14,lineHeight:21,marginTop:6},reviewDate: {color: theme.muted,fontSize:11,marginTop:9},reviewsEmpty: {color: theme.muted,fontSize:13,lineHeight:19,backgroundColor: "transparent",borderBottomWidth: 1,borderColor: theme.border,borderRadius: 0,padding:14},empty: {paddingVertical:48}
});
