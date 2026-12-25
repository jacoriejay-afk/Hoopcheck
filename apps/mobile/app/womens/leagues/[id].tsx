import { directoryLeagueFacts, directoryWebsite } from "../../../../../lib/directory/profile-facts";
import { openDirectoryWebsite } from "../../../src/native/openDirectoryWebsite";
import { useDetailHeaderInset } from "../../../src/native/use-detail-header-inset";
import { useNativeLanguage } from "../../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../../src/native/languageCopy";
import { BrandHeading } from "../../../components/BrandHeading";
import { DetailFacts } from "../../../components/DetailFacts";
import { EntityArtwork } from "../../../components/EntityArtwork";
import { womensLeagueClubPage, womensLeagueClubPageKey, type WomensLeagueClub } from "../../../src/native/womensLeagueClubs";
import { LeagueStandings } from "../../../components/LeagueStandings";
import { EntitySchedule } from "../../../components/EntitySchedule";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { EntityHero } from "../../../components/EntityHero";
import { Reveal, Skeleton } from "../../../components/Motion";
import { visibleDirectoryDetail } from "../../../src/native/directoryDetailTransition";
import { OfflineBanner } from "../../../components/OfflineBanner";
import { Button } from "../../../src/primitives";
import { supabase } from "../../../src/lib/supabase";
import { useCachedRead, useNetwork } from "../../../src/native/network";
import { useEntryTheme } from "../../../src/theme";

type League = { id: string; name: string; country: string | null; level: string | null; logo_url?: string | null; season?: string | null; website?: string | null };
export default function WomensLeagueScreen() {
  const headerInset = useDetailHeaderInset();
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { read, savedAt } = useCachedRead();
  const { revision } = useNetwork();
  const [refresh, setRefresh] = useState(0);
  const [league, setLeague] = useState<League | null>(null);
  const [teams, setTeams] = useState<WomensLeagueClub[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const pageRequest = useRef<number | null>(null);
  const resultsId = useRef<string | undefined>(undefined);
  const [resolvedId,setResolvedId]=useState<string|undefined>(undefined);
  useEffect(() => {
    const current = ++generation.current;
    pageRequest.current = null;
    // Exact same public league keeps its mounted list while the new first
    // page is being checked. Route changes still invalidate everything.
    if (resultsId.current!==id) {
      resultsId.current=undefined;setResolvedId(undefined);setMore(false);setTeams([]);setLeague(null);
    }
    setLoading(true); setFailed(false);
    const load = async () => {
      try {
        if (!id) throw new Error("Missing league");
        const columns=process.env.EXPO_PUBLIC_HOOPCHECK_DIRECTORY_PARITY_COLUMNS_ENABLED==="true"?"id,name,country,level,logo_url,season,website":"id,name,country,level,logo_url";
        const [details, rows] = await Promise.all([
          read(`womens-leagues:profile:${id}`, () => supabase.from("womens_leagues").select(columns).eq("id", id).eq("active", true).maybeSingle()),
          read(womensLeagueClubPageKey(id, 0), () => womensLeagueClubPage(supabase, id, 0)),
        ]);
        if (current !== generation.current) return;
        if (details.error || rows.error || !details.data || (details.data as unknown as League).id!==id) throw new Error("Unavailable");
        setLeague(details.data as League); resultsId.current = id;setResolvedId(id);
        const data = (rows.data ?? []) as WomensLeagueClub[];
        setTeams(data.slice(0, 40)); setMore(data.length > 40); setPage(0);
      } catch { if (current === generation.current) { resultsId.current=undefined;setResolvedId(undefined);setFailed(true);setLeague(null);setTeams([]);setMore(false); } }
      finally { if (current === generation.current) setLoading(false); }
    };
    void load();
    return () => { generation.current = current + 1; };
  }, [id, revision, refresh, read]);
  async function nextPage() {
    if (loading || pageRequest.current !== null || !more || !id || resultsId.current !== id) return;
    const current = generation.current;
    pageRequest.current = current;
    setLoading(true); setFailed(false);
    try {
      const offset = page + 40;
      const result = await read(womensLeagueClubPageKey(id, offset), () => womensLeagueClubPage(supabase, id, offset));
      if (current !== generation.current) return;
      if (result.error) throw result.error;
      const data = (result.data ?? []) as WomensLeagueClub[];
      setTeams(previous => [...new Map([...previous, ...data.slice(0, 40)].map(team => [team.id, team])).values()]); setMore(data.length > 40); setPage(offset);
    } catch { if (current === generation.current) setFailed(true); }
    finally {
      if (pageRequest.current === current) pageRequest.current = null;
      if (current === generation.current) setLoading(false);
    }
  }
  const visible = visibleDirectoryDetail(id, league);
  const website=directoryWebsite(visible?.website);
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, direction, backgroundColor: theme.background }}>
    <FlatList contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} data={visible && resolvedId===id ? teams : []} keyExtractor={item => item.id} contentContainerStyle={{ width:"100%",maxWidth:680,alignSelf:"center",padding: 12, paddingTop: 12 + headerInset, paddingBottom: 24, gap: 8 }}
      refreshControl={<RefreshControl refreshing={loading && refresh > 0} onRefresh={() => setRefresh(value => value + 1)} />}
      ListHeaderComponent={<View style={{ gap: 8, marginBottom: 8 }}>
        <OfflineBanner savedAt={savedAt} />
        {visible ? <>
          <Reveal key={visible.id}><EntityHero name={visible.name} country={visible.country} logoUrl={visible.logo_url} kind="leagues" label="WOMEN’S LEAGUE PROFILE" path={`/womens/leagues/${visible.id}`} women /></Reveal>
          <DetailFacts label="League details" facts={directoryLeagueFacts(visible)} />
          {website ? <Button secondary onPress={()=>void openDirectoryWebsite(website)}>Open website</Button> : null}
          <EntitySchedule scope={{ kind: "league", name: visible.name, country: visible.country }} side="womens" refresh={refresh} />
          <LeagueStandings key={visible.id} id={visible.id} season={visible.season} side="womens" />
          <View style={{gap:6}}><BrandHeading accessibilityRole="header">Before you sign</BrandHeading><Text style={{color:theme.muted}}>Competition details and seasons can change. Confirm league registration, team participation and contract terms through independently verified contacts.</Text></View>
          <BrandHeading accessibilityRole="header">Teams</BrandHeading>
        </> : loading ? <Skeleton profile /> : <Text style={{ color: theme.foreground }}>League unavailable.</Text>}
      </View>}
      renderItem={({ item }) => <Pressable accessibilityRole="link" accessibilityLabel={item.name} onPress={() => router.push({ pathname: "/womens/[id]", params: { id: item.id } })} style={({pressed})=>({minHeight:62,paddingVertical:7,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
        <EntityArtwork name={item.name} logoUrl={item.logo_url} logoBg={item.logo_bg} kind="women" size={30} publicDirectoryLogo />
        <View style={{flex:1,minWidth:0,gap:2}}><Text style={{color:theme.foreground,...theme.type.section}}>{item.name}</Text><Text style={{color:theme.muted,...theme.type.caption}}>{[item.city,item.country].filter(Boolean).join(", ")}</Text></View>
      </Pressable>}
      ListEmptyComponent={!loading && visible ? <Text style={{ color: theme.muted }}>No teams are currently listed.</Text> : null}
      ListFooterComponent={<View style={{ gap: 12 }}>{failed ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>Could not load all results. Pull to retry.</Text> : null}{more ? <Button disabled={loading} onPress={() => void nextPage()}>{loading ? "Loading…" : "Load more teams"}</Button> : null}</View>}
    />
  </SafeAreaView>;
}
