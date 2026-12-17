import { useNativeLanguage } from "../../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../../src/native/languageCopy";
import { BrandHeading } from "../../../components/BrandHeading";
import { DetailFacts } from "../../../components/DetailFacts";
import { DirectoryCrest } from "../../../components/DirectoryIdentity";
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

type League = { id: string; name: string; country: string | null; level: string | null; logo_url?: string | null };
type Team = { id: string; name: string; city: string | null; country: string | null; logo_url?: string | null };
export default function WomensLeagueScreen() {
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
  const [teams, setTeams] = useState<Team[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const pageRequest = useRef<number | null>(null);
  const resultsId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const current = ++generation.current;
    pageRequest.current = null;
    resultsId.current = undefined;
    setLoading(true); setFailed(false); setMore(false); setTeams([]);
    const load = async () => {
      try {
        if (!id) throw new Error("Missing league");
        const [details, rows] = await Promise.all([
          read(`womens-leagues:profile:${id}`, () => supabase.from("womens_leagues").select("id,name,country,level,logo_url").eq("id", id).eq("active", true).maybeSingle()),
          read(`womens-leagues:teams:${id}:0`, () => supabase.from("womens_teams").select("id,name,city,country,logo_url").eq("league_id", id).eq("active", true).order("name").order("id").range(0, 40)),
        ]);
        if (current !== generation.current) return;
        if (details.error || rows.error || !details.data) throw new Error("Unavailable");
        setLeague(details.data as League); resultsId.current = id;
        const data = (rows.data ?? []) as Team[];
        setTeams(data.slice(0, 40)); setMore(data.length > 40); setPage(0);
      } catch { if (current === generation.current) { setFailed(true); setLeague(null); } }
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
      const result = await read(`womens-leagues:teams:${id}:${offset}`, () => supabase.from("womens_teams").select("id,name,city,country").eq("league_id", id).eq("active", true).order("name").order("id").range(offset, offset + 40));
      if (current !== generation.current) return;
      if (result.error) throw result.error;
      const data = (result.data ?? []) as Team[];
      setTeams(previous => [...new Map([...previous, ...data.slice(0, 40)].map(team => [team.id, team])).values()]); setMore(data.length > 40); setPage(offset);
    } catch { if (current === generation.current) setFailed(true); }
    finally {
      if (pageRequest.current === current) pageRequest.current = null;
      if (current === generation.current) setLoading(false);
    }
  }
  const visible = visibleDirectoryDetail(id, league);
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, direction, backgroundColor: theme.background }}>
    <FlatList data={visible ? teams : []} keyExtractor={item => item.id} contentContainerStyle={{ width:"100%",maxWidth:680,alignSelf:"center",padding: 12, paddingTop: 12, paddingBottom: 100, gap: 8 }}
      refreshControl={<RefreshControl refreshing={loading && refresh > 0} onRefresh={() => setRefresh(value => value + 1)} />}
      ListHeaderComponent={<View style={{ gap: 8, marginBottom: 8 }}>
        <OfflineBanner savedAt={savedAt} />
        {visible ? <>
          <Reveal key={visible.id}><EntityHero name={visible.name} country={visible.country} logoUrl={visible.logo_url} kind="leagues" label="WOMEN’S LEAGUE PROFILE" path={`/womens/leagues/${visible.id}`} women /></Reveal>
          <DetailFacts label="League details" facts={[{label:"Competition level",value:visible.level},{label:"Country",value:visible.country}]} />
          <EntitySchedule scope={{ kind: "league", name: visible.name, country: visible.country }} side="womens" refresh={refresh} />
          <LeagueStandings key={visible.id} id={visible.id} side="womens" />
          <BrandHeading accessibilityRole="header">Teams</BrandHeading>
        </> : loading ? <Skeleton profile /> : <Text style={{ color: theme.foreground }}>League unavailable.</Text>}
      </View>}
      renderItem={({ item }) => <Pressable accessibilityRole="link" accessibilityLabel={item.name} onPress={() => router.push({ pathname: "/womens/[id]", params: { id: item.id } })} style={({pressed})=>({minHeight:62,paddingVertical:7,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
        <DirectoryCrest name={item.name} logoUrl={item.logo_url} kind="women" size={30}/>
        <View style={{flex:1,minWidth:0,gap:2}}><Text style={{color:theme.foreground,...theme.type.section}}>{item.name}</Text><Text style={{color:theme.muted,...theme.type.caption}}>{[item.city,item.country].filter(Boolean).join(", ")}</Text></View>
      </Pressable>}
      ListEmptyComponent={!loading && visible ? <Text style={{ color: theme.muted }}>No teams are currently listed.</Text> : null}
      ListFooterComponent={<View style={{ gap: 12 }}>{failed ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>Could not load all results. Pull to retry.</Text> : null}{more ? <Button disabled={loading} onPress={() => void nextPage()}>{loading ? "Loading…" : "Load more teams"}</Button> : null}</View>}
    />
  </SafeAreaView>;
}
