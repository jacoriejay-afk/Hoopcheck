import { AsphaltBackdrop } from "../../components/AsphaltBackdrop";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { ClubBrandStudio } from "../../components/ClubBrandStudio";
import { NativeClubClaim } from "../../components/NativeClubClaim";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { DetailFacts } from "../../components/DetailFacts";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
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
import { visibleDirectoryDetail } from "../../src/native/directoryDetailTransition";
import { GlassCard } from "../../src/primitives";
import { supabase } from "../../src/lib/supabase";
import { useCachedRead, useNetwork } from "../../src/native/network";
import { readReviewAccess, sameReviewSession, type ReviewAccess } from "../../src/native/reviewAccess";
import {nativeExactSeasonReviewsEnabled} from "../../src/native/verifiedReviewSeasons";
import { useEntryTheme } from "../../src/theme";

type Team = { logo_url?: string | null; logo_bg?: string | null; id: string; name: string; country: string | null; city: string | null; league_id: string | null; league_name: string | null };
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
export default function WomensTeamScreen() {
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
  const { read, savedAt } = useCachedRead();
  const { revision, offline } = useNetwork();
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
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
    setLoading(true);
    const load = async () => {
      try {
        if (!id) { if (active) setTeam(null); return; }
        const result = await read(`womens-teams:profile:${id}`, () => supabase.from("womens_teams").select("id,name,country,city,league_id,league_name,logo_url,logo_bg").eq("id", id).eq("active", true).maybeSingle());
        if (active) setTeam(result.error ? null : result.data as Team | null);
      } catch { if (active) setTeam(null); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [id, revision, refresh, read]);
  useEffect(() => {
    let active = true;
    const generation = authGeneration.current;
    const controller = new AbortController();
    setAccess(null); setAccessError(false); setAccessLoading(true);
    const load = async () => {
      try {
        if (!id || offline) return;
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw new Error("Sign in required");
        const value = await readReviewAccess(origin, data.session.access_token, id, controller.signal, firstPartyJsonFetch);
        const after = await supabase.auth.getSession();
        if (after.error || !sameReviewSession(data.session, after.data.session) || controller.signal.aborted) throw new Error("Session changed");
        if (active && generation === authGeneration.current) setAccess({ id, value });
      } catch { if (active && generation === authGeneration.current) setAccessError(true); }
      finally { if (active) setAccessLoading(false); }
    };
    void load();
    return () => { active = false; controller.abort(); };
  }, [id, revision, refresh, offline, authRevision]);
  const current = visibleDirectoryDetail(id, team);
  const permissions = access && access.id === id && !offline ? access.value : null;
  const text = { color: theme.foreground };
  const link = { color: theme.accent };
  const touch = { minHeight: 48, justifyContent: "center" as const };
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, direction, backgroundColor: theme.background }}>
    <AsphaltBackdrop />
    <ScrollView contentContainerStyle={{ width: "100%", alignSelf: "center", maxWidth: 680, paddingBottom: 100 }} refreshControl={<RefreshControl refreshing={loading && refresh > 0} onRefresh={() => setRefresh(value => value + 1)} />}>
      <OfflineBanner savedAt={savedAt} />
      {current ? <Reveal key={current.id}><TeamReferenceHero team={current} women /></Reveal> : null}
      {loading ? <Skeleton profile={!current} compact={Boolean(current)} /> : !current ? <GlassCard style={{margin:13,gap:10}}><Text accessibilityRole="alert" style={text}>Team unavailable.</Text><Pressable accessibilityRole="button" onPress={()=>setRefresh(value=>value+1)} style={touch}><Text style={link}>Try again</Text></Pressable></GlassCard> : <>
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
          <DetailFacts label="Club details" facts={[{label:"League",value:current.league_name},
            {label:"Location",value:[current.city,current.country].filter(Boolean).join(", ")}]}/>
          {current.league_id ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/womens/leagues/[id]", params: { id: current.league_id! } })} style={touch}><Text style={link}>Open league profile</Text></Pressable> : null}
        </> : null}
        {tab === "Stats" ? <>
          <EntitySchedule scope={{ kind: "team", id: current.id }} side="womens" refresh={refresh} />
          <TeamTrustIndex key={current.id} id={current.id} entity="womens-team" refresh={refresh} />
        </> : null}
        {tab === "Reviews" ? <ClubPlayerReviews onWrite={permissions?.canWrite && nativeExactSeasonReviewsEnabled ? () => router.push({pathname:"/teams/[id]/review",params:{id:current.id,teamName:current.name,directory:"womens-team"}}) : undefined}>
          {offline ? <Text style={text}>Reconnect to revalidate review access. Reviews are not saved offline.</Text> : accessLoading ? <Skeleton review /> :
           accessError ? <Text accessibilityRole="alert" style={text}>Review access could not be verified. Pull to retry.</Text> :
           permissions?.canReadFull ? permissions.reviews.length ? permissions.reviews.map(review => <ClubPlayerReviewCard key={review.id} review={review}>
             <OfficialReply clubId={current.id} directory="women" reviewId={review.id} />
           </ClubPlayerReviewCard>) : <Text style={text}>No approved reviews are available.</Text> : <Text style={text}>Review access follows your HoopCheck membership and account permissions.</Text>}
        </ClubPlayerReviews> : null}
        </SwipePanel>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
