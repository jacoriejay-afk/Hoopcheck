import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { DirectoryContextLink } from "./DirectoryContextLink";
import { AppText as Text } from "./AppText";
import { DirectoryListSeparator } from "./DirectoryListSeparator";
import { FlashList } from "@shopify/flash-list";
import {directoryCountryLabel,directoryDiscoveryText,type directoryDiscoveryKeys} from "../../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag} from "../src/countryFlag";
import {formatNativeNumber} from "../src/native/languageFormat";
import { BrandHeading } from "./BrandHeading";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { publicDirectoryShare } from "../src/native/directoryQuickActions";
import { EntityArtwork } from "./EntityArtwork";
import { CountryChip } from "../components/DirectoryIdentity";
import { Input, Button } from "../src/primitives";
import { Sheet } from "../components/Sheet";
import { useNetwork } from "../src/native/network";
import { OfflineBanner } from "../components/OfflineBanner";
import { ContentLoadingPlaceholder } from "./ContentLoadingPlaceholder";
import { RecentSearches, useRecentSearches } from "../components/RecentSearches";
import { motion } from "../src/motion/config";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ActivityIndicator, Alert, Pressable, RefreshControl, Share, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { nativeDirection } from "../src/native/languageCopy";
import { cleanTeamSearch, TEAM_PAGE_SIZE, mergeTeamDirectoryRows, teamDirectoryScope, EMPTY_TEAM_FACET, type TeamFacet } from "../src/native/teamDirectory";
import { TeamDirectoryFilters } from "./TeamDirectoryFilters";
import {directoryTeamPage,prefetchTeamDetail,readViewedDirectory} from "../src/native/directoryPerformance";
import {DIRECTORY_PUBLIC_MAX_AGE,oldestDirectoryPage} from "../src/native/directoryPerfStore";
import {DirectoryLastUpdated,DirectoryOfflineState} from "./DirectoryOfflineState";
import {useActiveScreen} from "../src/native/useActiveScreen";

type Team = { logo_url?: string | null; logo_bg?: string | null; id: string; name: string; country: string | null; city: string | null; league_name: string | null; website?: string | null };
const PAGE_SIZE = TEAM_PAGE_SIZE;

export function TeamDirectoryScreen({ women = false }: { women?: boolean }) {
 const {directoryRevision}=useNetwork();
 return <TeamDirectoryContent key={String(directoryRevision)+":"+women} women={women}/>;
}
function TeamDirectoryContent({women}:{women:boolean}) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const direction=nativeDirection(language);
  const copy=(key:typeof directoryDiscoveryKeys[number],value?:string)=>directoryDiscoveryText(language,key,value);
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));
  const reviewMode = view === "reviews";
  const profileRoute = (id: string) => ({ pathname: women ? "/womens/[id]" as const : "/teams/[id]" as const, params: reviewMode ? { id, tab: "reviews" } : { id } });
  const { revision,offline } = useNetwork();
  const focused=useActiveScreen();
  const [savedAt,setSavedAt]=useState<number|null>(null);
  const { recents, remember, remove, clear, error: historyError } = useRecentSearches();
  const requestId = useRef(0);
  const loadingRequest = useRef<number | null>(null);
  const appliedScope = useRef<string | null>(null);
  const [preview, setPreview] = useState<Team | null>(null);
  const [items, setItems] = useState<Team[]>([]);
  const [term, setTerm] = useState("");
  const [facet,setFacet] = useState<TeamFacet>(EMPTY_TEAM_FACET);
  const [filterOpen,setFilterOpen] = useState(false);
  const [appliedTerm, setAppliedTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async (search: string, start = 0, append = false) => {
    const currentRequest = ++requestId.current;
    loadingRequest.current = currentRequest;
    setLoading(true);
    setError("");
    const clean = cleanTeamSearch(search);
    const scope = teamDirectoryScope(women,clean,facet);
    const show=(rows:Team[],stamp:number|null)=>{
      if(currentRequest!==requestId.current)return;
      setSavedAt(previous=>append?oldestDirectoryPage(previous,stamp):stamp);
      setHasMore(rows.length>PAGE_SIZE);
      const page=rows.slice(0,PAGE_SIZE);
      setItems(current=>mergeTeamDirectoryRows(append?current:[],page));
      appliedScope.current=scope;
      setOffset(start);
      setLoading(false);
    };
    const result=await readViewedDirectory(directoryTeamPage(women,clean,start,facet),offline,
      append?undefined:entry=>show(entry.data,entry.fetchedAt));
    if(currentRequest!==requestId.current)return;
    loadingRequest.current=null;
    if(result.error){
      setError("unavailable");
      if(!append){setItems([]);setHasMore(false);setOffset(0);setSavedAt(null);appliedScope.current=null;}
    }else show(result.data??[],result.savedAt);
    setLoading(false); setRefreshing(false);
  }, [women, facet,offline]);



  useEffect(() => {
    if(!focused)return;
    const timer = setTimeout(() => {
      setAppliedTerm(term.trim());
      void load(term, 0, false);
    }, term.trim() ? motion.searchDelay : 0);
    return () => { clearTimeout(timer); requestId.current += 1; loadingRequest.current = null; appliedScope.current = null; };
  }, [term, revision, load,focused]);

  useEffect(()=>{
    if(savedAt===null)return;
    const timer=setTimeout(()=>{
      setItems([]);
      setSavedAt(null);
      setOffset(0);
      setHasMore(false);
      setPreview(null);
      appliedScope.current=null;
    },Math.max(0,savedAt+DIRECTORY_PUBLIC_MAX_AGE-Date.now()));
    return ()=>clearTimeout(timer);
  },[savedAt]);

  async function nextPage() {
    if (loadingRequest.current !== null || loading || refreshing || !hasMore || cleanTeamSearch(term) !== cleanTeamSearch(appliedTerm) || appliedScope.current !== teamDirectoryScope(women,appliedTerm,facet)) return;
    await load(appliedTerm, offset + PAGE_SIZE, true);
  }

  const shareTeam = (team:Team) => {
    const payload=publicDirectoryShare(women?"womens":"teams",team.id,team.name);
    if(!payload){Alert.alert(copy("shareFailed"));return;}
    void guardNativeExternalAction(()=>Share.share(payload)).catch(()=>Alert.alert(copy("shareFailed"),copy("retry")));
  };
  const refresh = () => {
    if (loadingRequest.current !== null || cleanTeamSearch(term) !== cleanTeamSearch(appliedTerm)) return;
    setRefreshing(true); void load(appliedTerm, 0, false);
  };
  const updateTerm = (value: string) => {
    if (value === term) return;
    requestId.current++; loadingRequest.current = null; appliedScope.current = null;
    setTerm(value); setLoading(true); setRefreshing(false); setItems([]); setHasMore(false); setOffset(0); setSavedAt(null); setPreview(null);
  };

  const updateFacet = (value: TeamFacet) => {
    if (value.country===facet.country && value.league===facet.league) {setFilterOpen(false);return;}
    requestId.current++;loadingRequest.current=null;appliedScope.current=null;
    setFacet(value);setFilterOpen(false);setItems([]);setHasMore(false);setOffset(0);setSavedAt(null);setLoading(true);setRefreshing(false);setPreview(null);
  };

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
        <FlashList
          style={{flex:1, width:"100%", maxWidth:700, alignSelf:"center"}}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={<>
<OfflineBanner savedAt={null} /><DirectoryLastUpdated savedAt={savedAt}/>
      <View style={styles.header}>
        {reviewMode?<BrandHeading accessibilityRole="header" size="page">{ft("Find team reviews")}</BrandHeading>:null}
        <Text style={styles.subtitle}>{copy("browse")}</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginTop:8}}>
          {([false,true] as const).map(side=><Pressable key={String(side)} accessibilityRole="link" accessibilityState={{selected:side===women}} onPress={()=>{if(side!==women)router.replace({pathname:side?"/womens":"/teams",params:reviewMode?{view:"reviews"}:{}});}} style={[styles.sideSwitch,side===women&&{borderColor:theme.accent}]}>
            <Text style={{color:side===women?theme.accentText:theme.foreground,fontWeight:"700"}}>{ft(side?"Women’s teams":"Men’s teams")}</Text>
          </Pressable>)}
          {women?<Pressable accessibilityRole="link" style={styles.sideSwitch} onPress={()=>router.push("/womens/leagues")}><Text style={{color:theme.foreground,fontWeight:"700"}}>{ft("Women’s leagues")}</Text></Pressable>:null}
        </View>
        <View style={styles.searchRow}>
          <Input accessibilityLabel={copy("search")} onSubmitEditing={() => remember(term)} value={term} onChangeText={updateTerm} returnKeyType="search" placeholder={copy("search")} placeholderTextColor={theme.muted} style={[styles.input,{textAlign:direction==="rtl"?"right":"left"}]} />
        </View>
        <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
          <Pressable accessibilityRole="button" accessibilityLabel={copy("filters")+": "+copy("country")+" · "+copy("league")} onPress={()=>setFilterOpen(true)} style={{flex:1,minWidth:0,minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{facet.country ? `${countryLabel(facet.country)} · ${facet.league||copy("allLeagues")}` : copy("country")+" ▾  ·  "+copy("league")+" ▾"}</Text></Pressable>
          {facet.country ? <Button secondary onPress={()=>updateFacet(EMPTY_TEAM_FACET)}>{ft("Clear")}</Button> : null}
        </View>
        {!term && !facet.country ? <RecentSearches items={recents} onSelect={updateTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
        <Text style={styles.count}>{loading?copy("loading"):copy("count",formatNativeNumber(language,items.length)+(hasMore?"+":""))}</Text>
      </View>
      {error&&!offline ? <View style={styles.errorBox}><Text style={styles.error}>{copy("error")}</Text><Pressable onPress={refresh}><Text style={styles.retry}>{ft("Try again")}</Text></Pressable></View> : null}
          </>}
          data={items}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.list,Platform.OS==="ios"?{paddingBottom:100}:null]}
          ItemSeparatorComponent={DirectoryListSeparator}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.surface} />}
          renderItem={({ item, target }) => (
            <DirectoryContextLink href={profileRoute(item.id)}
              label={[item.name,item.country?countryLabel(item.country):null,item.league_name,item.city].filter(Boolean).join(", ")}
              hint={copy("teamHint")} detailsLabel={copy("teamActions")} openLabel={copy("open")}
              canUseNativeMenu={target==="Cell"&&!offline} onAccessibleDetails={()=>setPreview(item)}
              onPressIn={()=>prefetchTeamDetail(women,item.id,offline)}
              onOpen={()=>router.push(profileRoute(item.id))} share={{label:copy("share"),run:()=>shareTeam(item)}}
              publicPreview={{title:item.name,detail:[item.city,item.country?countryLabel(item.country):null,item.league_name].filter(Boolean).join(" · ")||copy("missingDetails")}} style={styles.card}>
              <EntityArtwork name={item.name} kind={women ? "women" : "teams"} size={46} logoUrl={target==="Cell" ? item.logo_url : null} logoBg={item.logo_bg} publicDirectoryLogo />
              <View style={styles.cardBody}>
                <Text style={styles.teamName}>{item.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  {item.country ? <CountryChip country={item.country} label={countryLabel(item.country)} /> : null}
                  {item.league_name || item.city ? <Text style={styles.meta}>{[item.league_name, item.city].filter(Boolean).join(" · ")}</Text> : null}
                </View>
              </View>
              <Ionicons accessible={false} name={direction === "rtl" ? "chevron-back" : "chevron-forward"} size={17} color={theme.muted} />
            </DirectoryContextLink>
          )}
          ListEmptyComponent={loading ? <ContentLoadingPlaceholder variant="teams" label={copy("loading")} /> : offline&&error ? <DirectoryOfflineState retry={refresh}/> : (<View style={styles.empty}><Text style={styles.emptyTitle}>{ft("No teams found")}</Text><Text style={styles.emptyText}>{copy("noResults")}</Text></View>)}
          ListFooterComponent={(loading && items.length === 0) ? null : hasMore ? <Button onPress={() => void nextPage()} style={styles.more}>{loading ? <ActivityIndicator color={theme.onButton} /> : <Text style={styles.moreText}>{ft("Load more")}</Text>}</Button> : <Text style={styles.footer}>{ft("Team data can change. Confirm contract details directly before signing.")}</Text>}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if (hasMore && !loading && !refreshing) void nextPage(); }}
        />
      {filterOpen ? <TeamDirectoryFilters key={String(women)} women={women} value={facet} onClose={()=>setFilterOpen(false)} onApply={updateFacet} /> : null}
      <Sheet open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.name ?? copy("teamPreview")}>
        <Text style={{ color: theme.muted }}>{[preview?.city,preview?.country?countryLabel(preview.country):null,preview?.league_name].filter(Boolean).join(" · ") || copy("missingDetails")}</Text>
        {preview ? <Pressable accessibilityRole="button" onPress={() => shareTeam(preview)} style={{minHeight:48,justifyContent:"center"}}><Text style={{color:theme.accent}}>{copy("share")}</Text></Pressable> : null}
        {preview ? <Pressable accessibilityRole="button" onPress={() => { const id = preview.id; setPreview(null); router.push(profileRoute(id)); }} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: theme.accent }}>{copy("open")}</Text></Pressable> : null}
      </Sheet>
    </SafeAreaView>
  );
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  header: { paddingHorizontal: 2, paddingTop: 5, paddingBottom: 10, backgroundColor: theme.background },
  kicker: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 1.5 },
  title: { color: theme.foreground, fontSize: 24, lineHeight: 29, fontFamily: "HoopCheckDisplay", textTransform: "uppercase", marginTop: 5 },
  subtitle: { color: theme.muted, fontSize: 14, lineHeight: 18, marginTop: 4 },
  sideSwitch: { minHeight:44, borderBottomWidth:2, borderColor:theme.border, paddingHorizontal:12, justifyContent:"center" },
  womensLinkText: { color: theme.accent, fontWeight: "700", textDecorationLine: "underline" },
  searchRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  input: { flex: 1, minWidth: 0, height: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingHorizontal: 12, color: theme.foreground, fontSize: 14 },
  searchButton: { backgroundColor: theme.button, alignItems: "center", justifyContent: "center", paddingHorizontal: 15 },
  searchButtonText: { color: theme.onButton, fontWeight: "900" },
  count: { color: theme.muted, fontSize: 12, marginTop: 6 },
  list: { padding: 14, paddingBottom: 12 },
  card: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingVertical: theme.spacing.xs, paddingHorizontal: theme.spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, gap: 10 },
  logo: { width: 44, height: 44, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" },
  logoText: { color: theme.foreground, fontSize: 19, fontWeight: "900" },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  teamName: { color: theme.foreground, fontSize: 17, lineHeight: 22, fontWeight: "800", flexShrink: 1 },
  meta: { color: theme.muted, fontSize: 12, lineHeight: 16, flexShrink: 1 },
  league: { color: theme.muted, fontSize: 12, fontWeight: "700", marginTop: 5 },
  openProfile: { color: theme.accent, fontSize: 12, fontWeight: "900", marginTop: 8 },
  loader: { marginTop: 45 },
  errorBox: { margin: 16, padding: 14, backgroundColor: theme.errorSurface, borderRadius: 10 },
  error: { color: theme.error }, retry: { color: theme.accent, fontWeight: "800", marginTop: 8 },
  empty: { padding: 30, alignItems: "center" }, emptyTitle: { color: theme.foreground, fontWeight: "900", fontSize: 17 }, emptyText: { color: theme.muted, textAlign: "center", marginTop: 7 },
  more: { minHeight: 46, alignItems: "center", justifyContent: "center", backgroundColor: theme.button, borderRadius: theme.radius.control, marginTop: 4 },
  moreText: { color: theme.onButton, fontWeight: "800" },
  footer: { color: theme.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 8, paddingTop: 14, textAlign: "center" },
});

