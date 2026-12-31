import { useDockScroll } from "../src/native/dockScroll";
import { PlayerMarketShortcut } from "../components/PlayerMarketShortcut";
import { searchLoadingPresentation } from "../src/native/directoryRouteLoading";
import {mergeCachedSearchGroups,publicCachedSearchGroups} from "../src/native/searchPartialResults";
import {DIRECTORY_PUBLIC_MAX_AGE} from "../src/native/directoryPerfStore";
import {DirectoryLastUpdated,DirectoryOfflineState} from "../components/DirectoryOfflineState";
import {openDirectorySearchCache,prefetchTeamDetail} from "../src/native/directoryPerformance";
import {prefetchPlayerProfile} from "../src/native/playerProfilePrefetch";
import { mainDockScrollClearance, usesFloatingMainDock } from "../src/native/mainDock";
import { DirectoryCrest } from "../components/DirectoryIdentity";
import { BrandMoment } from "../components/BrandMoment";
import { CourtCardPress } from "../components/CourtCardPress";
import { FlashList, type ListRenderItemInfo } from "@shopify/flash-list";
import {directoryCountryLabel,directoryDiscoveryText,directoryLabelMatches} from "../../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag} from "../src/countryFlag";
import {searchSurfaceText,type SearchSurfaceKey} from "../../../lib/mobile-copy/search-surface-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import { useEditorialType } from "../src/editorialType";
import { Ionicons } from "@expo/vector-icons";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { IntelligenceGuide } from "../components/IntelligenceGuide";
import { BrandHeading } from "../components/BrandHeading";
import { ReferenceCategories, ReferenceSearchField } from "../components/ReferenceCourt";
import { ExploreLinks } from "../components/ExploreLinks";
import { FeatureDiscovery } from "../components/FeatureDiscovery";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Input, Button } from "../src/primitives";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { motion } from "../src/motion/config";
import { cleanDirectorySearch, readSearchCountries, searchDirectory, searchResultPath, type SearchGroup, type SearchKind } from "../src/native/directorySearch";
import { worldRouteCountry } from "../src/native/hoopWorld";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useNetwork } from "../src/native/network";
import { RecentSearches, useRecentSearches } from "../components/RecentSearches";
import { Skeleton } from "../components/Motion";
import {Image} from "expo-image";
import {nativeEnvironment} from "../src/lib/runtimeEnvironment";
import {usePeopleSearch} from "../../../lib/social/use-people";
import {personLabel,peopleOwnsUnifiedResults} from "../../../lib/social/people-contract";
import {peopleText} from "../../../lib/mobile-copy/people-copy";
const publicSearchMaxAge = 30_000;
const EMPTY_OFFSETS: Partial<Record<SearchKind,number>> = {};
const labels: Record<SearchKind, string> = { teams: "Men’s teams", women: "Women’s teams", leagues: "Men’s leagues", "womens-leagues": "Women’s leagues", players: "Players", coaches: "Coaches" };
const marks: Record<SearchKind, keyof typeof Ionicons.glyphMap> = {
  teams:"shield-outline",women:"basketball-outline",leagues:"trophy-outline","womens-leagues":"trophy-outline",
  players:"person-outline",coaches:"school-outline",
};
type SearchListRow =
  | { type: "heading" | "failure" | "empty" | "pagination"; group: SearchGroup }
  | { type: "result"; group: SearchGroup; row: SearchGroup["rows"][number] };

const directoryRowKey = (item: SearchListRow) => item.type === "result"
  ? `${item.group.kind}:result:${item.row.id}`
  : `${item.group.kind}:${item.type}`;
const directoryRowType = (item: SearchListRow) => item.type;
const EMPTY_SEARCH_GROUPS: SearchGroup[] = [];
export default function SearchScreen() {
  const dockScroll=useDockScroll();
  const theme = useEntryTheme();
  const type=useEditorialType();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const copy=(value:string)=>nativeFeatureText(language,value);
  const state=(key:SearchSurfaceKey,argument?:string)=>searchSurfaceText(language,key,argument);
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [countryTerm,setCountryTerm]=useState("");
  const [countryLimit,setCountryLimit]=useState(8);
  const router = useRouter();
  const focused = useActiveScreen();
  const { account } = useNativeAccount();
  const includePlayers = canBrowsePlayers(account?.user.accountType);
  const scope = `${account?.user.id ?? ""}:${account?.user.accountType ?? ""}`;
  const { q, worldCountry } = useLocalSearchParams<{ q?: string; worldCountry?: string }>();
  const routeCountry = worldRouteCountry(q, worldCountry);
  const [term, setTerm] = useState(typeof q === "string" ? q : "");
  const [result, setResult] = useState<{ term: string; scope: string; filtersKey: string; offsets: Partial<Record<SearchKind,number>>; groups: SearchGroup[]; savedAt?:number; liveGroups?:SearchGroup[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState<SearchKind | "all">("all");
  const [country, setCountry] = useState(routeCountry);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [countries, setCountries] = useState<string[]>([]);
  const filtersKey = JSON.stringify([country, verifiedOnly, kind]);
  const [pageState, setPageState] = useState<{key:string; offsets:Partial<Record<SearchKind,number>>}>({key:"",offsets:{}});
  const [retryId,setRetryId] = useState(0);
  const [failureKey,setFailureKey] = useState<string|null>(null);
  const [settledKey,setSettledKey] = useState<string|null>(null);
  const publicResults = useRef(new Map<string, { groups: SearchGroup[]; checkedAt: number }>());
  const query = cleanDirectorySearch(term);
  const showMarketShortcut = !term.trim() || /^(?:(?:player|hoop)[ -]?)?market$/i.test(term.trim());
  const searchKey = JSON.stringify([scope,term,country,verifiedOnly,kind]);
  const offsets = pageState.key === searchKey ? pageState.offsets : EMPTY_OFFSETS;
  const resultKey = JSON.stringify([term, offsets, country, verifiedOnly,kind]);
  const retrySearch = () => { publicResults.current.delete(resultKey); setRetryId(value => value + 1); };
  const selectedKind = kind === "players" && !includePlayers ? "all" : kind;
  useEffect(()=>{if (!includePlayers && kind === "players") setKind("all");},[includePlayers,kind]);
  const { offline, revision, directoryRevision } = useNetwork();
  const requestKey=JSON.stringify([scope,resultKey,revision,directoryRevision,retryId,selectedKind]);
  const peopleEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true"&&focused&&!offline&&selectedKind==="all"&&!country&&!verifiedOnly;
  const people=usePeopleSearch(supabase,account?.user.id,term,peopleEnabled,nativeEnvironment().supabaseUrl);
  const peopleRows=people.result?.status==="ok"?people.result.rows:[];
  const { recents, remember, remove, clear, error: historyError } = useRecentSearches();
  useEffect(() => { if (typeof q === "string") { setTerm(q); setCountry(routeCountry); setVerifiedOnly(false); setKind("all"); setFiltersOpen(false); setCountryTerm(""); } }, [q, routeCountry]);
  useEffect(() => { publicResults.current.clear(); setCountries([]);setResult(null); }, [directoryRevision]);
  useEffect(() => { publicResults.current.clear(); setCountries([]); }, [scope, revision, offline]);
  useEffect(() => { setCountry(routeCountry); setVerifiedOnly(false); }, [scope, routeCountry]);
  useEffect(() => {
    // Country options are secondary: fetch only when their filter is opened.
    if (!focused || !filtersOpen || offline) return;
    const controller = new AbortController();
    void readSearchCountries(supabase,controller.signal).then(list => { if (!controller.signal.aborted) setCountries(list); });
    return () => controller.abort();
  }, [focused, filtersOpen, offline, revision, scope]);
  useEffect(() => {
    if (!focused) return;
    if (query.length < 2) { setLoading(false);setSettledKey(requestKey);return; }
    if(offline&&term.trim().startsWith("@")){setLoading(false);setResult(null);setSettledKey(requestKey);return;}
    const cached = !offline&&!includePlayers ? publicResults.current.get(resultKey) : undefined;
    if (cached && Date.now() - cached.checkedAt < publicSearchMaxAge) {
      setResult({ term, scope, filtersKey, offsets, groups: cached.groups });
      setLoading(false);
      setFailureKey(null);setSettledKey(requestKey);
      return;
    }
    const controller = new AbortController();
    let live:SearchGroup[]|undefined;
    let saved:{data:SearchGroup[];fetchedAt:number}|null=null;
    const show = () => {
      const cached=saved&&saved.fetchedAt<=Date.now()&&Date.now()-saved.fetchedAt<DIRECTORY_PUBLIC_MAX_AGE
        ? publicCachedSearchGroups(saved.data) : [];
      if(live!==undefined){
        const groups=mergeCachedSearchGroups(live,cached);
        setResult({term,scope,filtersKey,offsets,groups,
          ...(groups!==live&&saved?{savedAt:saved.fetchedAt,liveGroups:live}:{})});
      }else if(saved&&cached.length){
        setResult({term,scope,filtersKey,offsets,groups:cached,savedAt:saved.fetchedAt});
        setLoading(false);
        setFailureKey(null);
      }
    };
    setLoading(!offline);setFailureKey(null);
    const disk=peopleEnabled||term.trim().startsWith("@")||selectedKind==="players"?Promise.resolve(null):openDirectorySearchCache().catch(()=>null);
    void disk.then(async store=>{
      const row=await store?.read<SearchGroup[]>(resultKey);
      if(controller.signal.aborted||!row||live&&!live.some(group=>group.failed&&(group.kind==="teams"||group.kind==="women")))return;
      saved=row;
      show();
    }).catch(()=>{});
    if(offline){setSettledKey(requestKey);return()=>controller.abort();}
    const timer = setTimeout(() => {
      void searchDirectory(supabase, term, includePlayers, offsets, controller.signal, { country, verifiedOnly }, selectedKind).then(groups => {
        if (controller.signal.aborted) return;
        live=groups;
        if (!includePlayers && groups.every(group => !group.failed)) {
          const cache = publicResults.current;
          if (cache.size >= 12) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
          }
          cache.set(resultKey, { groups, checkedAt: Date.now() });
        }
        // Persist only the public team results. Player rows are role- and
        // privacy-filtered by a live RPC and never cross the disk boundary.
        const publicTeams=groups.filter(group=>group.kind==="teams"||group.kind==="women");
        if((selectedKind==="all"||selectedKind==="teams"||selectedKind==="women")&&publicTeams.length&&publicTeams.every(group=>!group.failed))void disk.then(store=>{if(!controller.signal.aborted)store?.save(resultKey,publicTeams);});
        show();
      }).catch(() => {
        if (!controller.signal.aborted && !saved) { setResult(null);setFailureKey(requestKey); }
      }).finally(() => { if (!controller.signal.aborted) {setLoading(false);setSettledKey(requestKey);} });
    }, motion.searchDelay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [focused, query, resultKey, term, offline, revision, directoryRevision, includePlayers, scope, offsets, retryId, country, verifiedOnly, filtersKey, selectedKind,requestKey,peopleEnabled]);
  const currentResult=result?.term === term && result.scope === scope && result.filtersKey === filtersKey && result.offsets === offsets ? result : null;
  const presentation=searchLoadingPresentation({requestKey,settledKey,failureKey,loading,hasMatchingResult:currentResult!==null});
  const savedAt=currentResult?.savedAt;
  useEffect(()=>{
    if(savedAt===undefined)return;
    const timer=setTimeout(()=>setResult(previous=>previous&&previous===currentResult
      ? (previous.liveGroups ? {...previous,groups:previous.liveGroups,savedAt:undefined,liveGroups:undefined} : null)
      : previous),
      Math.max(0,savedAt+DIRECTORY_PUBLIC_MAX_AGE-Date.now()));
    return ()=>clearTimeout(timer);
  },[currentResult,savedAt]);
  const groups = offline?(currentResult?.savedAt&&!currentResult.liveGroups?currentResult.groups:EMPTY_SEARCH_GROUPS):currentResult?.groups??EMPTY_SEARCH_GROUPS;
  const countryOptions = [...new Set([...countries, ...groups.flatMap(group => group.rows.map(row => row.country).filter((value): value is string => typeof value === "string" && value.length > 0)), ...(country ? [country] : [])])].sort((a,b)=>countryLabel(a).localeCompare(countryLabel(b),language));
  const visibleCountries = countryOptions.filter(value=>directoryLabelMatches(language,countryLabel(value),value,countryTerm));
  // People owns social identity in All. Keep the explicit role-gated Players
  // directory and the legacy result fallback if the People gate is held.
  const peopleOwnsAll=peopleOwnsUnifiedResults(people.active,people.loading,people.result?.status);
  const visibleGroups = useMemo(() => groups.filter(group =>
    (group.kind!=="players"||includePlayers&&!peopleOwnsAll) && (selectedKind==="all"||selectedKind===group.kind)
  ),[groups,includePlayers,selectedKind,peopleOwnsAll]);
  const listRows = useMemo(() => {
    const rows: SearchListRow[] = [];
    for (const group of visibleGroups) {
      rows.push({ type: "heading", group });
      if (group.failed) rows.push({ type: "failure", group });
      else {
        if (!group.rows.length) rows.push({ type: "empty", group });
        for (const row of group.rows) rows.push({ type: "result", group, row });
        if ((offsets[group.kind] ?? 0)>0 || group.hasMore) rows.push({ type: "pagination", group });
      }
    }
    return rows;
  }, [offsets, visibleGroups]);
  const changePage = (directory:SearchKind,offset:number) => setPageState({key:searchKey,offsets:{...offsets,[directory]:Math.max(0,offset)}});
  function renderSearchRow({ item }: ListRenderItemInfo<SearchListRow>) {
    const { group } = item;
    if (item.type === "heading") return <View style={{flexDirection:"row",alignItems:"center",gap:8,borderBottomWidth:2,borderBottomColor:theme.accent,paddingTop:12,paddingBottom:6}}><BrandHeading accessibilityRole="header">{copy(labels[group.kind])}</BrandHeading></View>;
    if (item.type === "failure") return <View><Text accessibilityRole="alert" style={{ color: theme.muted }}>{state("partial")}</Text><Button secondary onPress={retrySearch}>{state("retry")}</Button></View>;
    if (item.type === "empty") return <Text style={{ color: theme.muted }}>{state("emptyDirectory")}</Text>;
    if (item.type === "pagination") return <View style={{flexDirection:"row",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          {(offsets[group.kind] ?? 0)>0 ? <Button secondary disabled={loading} onPress={()=>changePage(group.kind,(offsets[group.kind]??0)-6)}>{copy("Previous")}</Button> : null}
          <Text style={{color:theme.muted}}>{state("page",formatNativeNumber(language,Math.floor((offsets[group.kind]??0)/6)+1))}</Text>
          {group.hasMore ? <Button secondary disabled={loading} onPress={()=>changePage(group.kind,(offsets[group.kind]??0)+6)}>{copy("Next results")}</Button> : null}
        </View>;
    if (item.type !== "result") return null;
    const { row } = item;
    const path = searchResultPath(group.kind, row.id);
    return <CourtCardPress testID="directory-search-result" style={({ pressed }) => ({
      minHeight:52,opacity:!path ? .6 : 1,paddingVertical:theme.spacing.xs,paddingHorizontal:theme.spacing.sm,flexDirection:"row",alignItems:"center",gap:theme.spacing.sm,minWidth:0,
      borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,backgroundColor:pressed?theme.accentSurface:theme.background,
    })} accessibilityRole="link" accessibilityState={{disabled:!path}} disabled={!path} onPressIn={()=>{if(group.kind==="teams"||group.kind==="women")prefetchTeamDetail(group.kind==="women",row.id,offline);else if(group.kind==="players"&&account)prefetchPlayerProfile({id:account.user.id,accountType:account.user.accountType},row.id,offline);}} onPress={() => { if(!people.active)remember(term); if (path) router.push(path as "/teams"); }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{width:33,height:33,alignItems:"center",justifyContent:"center",}}>
        {group.kind === "players" || group.kind === "coaches" ? <Ionicons accessible={false} name={marks[group.kind]} size={19} color={theme.accentText}/> : <DirectoryCrest name={row.name || ""} kind={group.kind === "women" ? "women" : group.kind === "teams" ? "teams" : "leagues"} logoUrl={row.logo_url} size={33} publicDirectoryLogo/>}
      </View>
      <View style={{flex:1,minWidth:0,gap:4}}>
        <Text style={{ color:theme.foreground,...type("name",row.name||row.display_name||row.username||state("player")) }}>{row.name || row.display_name || (row.username ? `@${row.username}` : state("player"))}</Text>
        {row.current_country || row.country ? <Text style={{ color:theme.muted,...type("label",row.current_country||row.country||"") }}>{countryLabel(row.current_country??row.country??"")}</Text> : null}
        {group.kind === "players" && row.player_verified === true ? <Text style={{color:theme.accentText,...theme.type.metadata}}>{copy("Verified player")}</Text> : null}
      </View>
      {path ? <Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={16} color={theme.accentText}/> : null}
    </CourtCardPress>;
  }
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background, direction }}>
    <View style={{width:"100%",maxWidth:700,alignSelf:"center",paddingHorizontal:theme.spacing.lg,paddingTop:theme.spacing.sm,paddingBottom:theme.spacing.xs,backgroundColor:theme.background}}>
      <ReferenceSearchField value={term} onChange={setTerm} onSubmit={()=>{if(!people.active)remember(term);}}
        inputLabel={peopleEnabled?peopleText(language,"placeholder"):copy("Search basketball directory")} placeholder={peopleEnabled?peopleText(language,"placeholder"):copy("Team, country, league, coach or @username")}
        clearLabel={copy("Clear search")} onClear={()=>{setTerm("");setKind("all");setCountry("");setVerifiedOnly(false);setFiltersOpen(false);setCountryTerm("");}}/>
    </View>
    <FlashList
      onScroll={dockScroll} scrollEventThrottle={32}
      style={{flex:1, maxWidth:700, width:"100%", alignSelf:"center"}}
      data={listRows}
      keyExtractor={directoryRowKey}
      getItemType={directoryRowType}
      renderItem={renderSearchRow}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: usesFloatingMainDock("/search",Platform.OS)?mainDockScrollClearance+16:theme.spacing.lg }}
      ListHeaderComponent={<View style={{gap:12}}>
      {!term.trim() ? <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,paddingTop:8,paddingBottom:6}}>
        <View style={{flex:1,minWidth:0,gap:6}}>
          <View style={{height:3,width:32,backgroundColor:theme.accent,transform:[{skewX:direction==="rtl"?"18deg":"-18deg"}]}}/>
          <BrandHeading accessibilityRole="header" size="page">{copy("Browse categories")}</BrandHeading>
          <Text style={{ color:theme.muted,...theme.type.metadata }}>{copy("Explore teams, coaches, leagues and more.")}</Text>
        </View>
        <Ionicons accessible={false} name="basketball-outline" size={33} color={theme.accentText}/>
      </View> : null}

      {query.length >= 2 ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {(["all", ...Object.keys(labels).filter(value => value !== "players" || includePlayers)] as (SearchKind | "all")[]).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: selectedKind === value }} aria-pressed={selectedKind===value} onPress={() => setKind(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderBottomWidth:2,borderColor:selectedKind===value?theme.accent:theme.border, backgroundColor: selectedKind === value ? theme.accentSurface : "transparent", opacity: pressed ? .7 : 1 })}><Text style={{ color: selectedKind === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{value === "all" ? state("all") : copy(labels[value])}</Text></Pressable>)}
      </View> : null}
      {query.length >= 2 ? <Pressable accessibilityRole="button" accessibilityState={{expanded:filtersOpen}} aria-expanded={filtersOpen} onPress={()=>setFiltersOpen(value=>!value)} style={{minHeight:44,maxWidth:"100%",alignSelf:"flex-start",flexDirection:"row",gap:8,alignItems:"center",paddingHorizontal:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons accessible={false} name="options-outline" size={18} color={theme.accentText}/><Text style={{color:theme.foreground,...theme.type.caption,flexShrink:1,minWidth:0}}>{directoryDiscoveryText(language,"filters")}{country ? " · "+countryLabel(country) : ""}{verifiedOnly ? " · "+directoryDiscoveryText(language,"verified") : ""}</Text></Pressable> : null}
      {filtersOpen && query.length >= 2 && includePlayers && (selectedKind==="all" || selectedKind==="players") ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: verifiedOnly }} aria-pressed={verifiedOnly} onPress={() => setVerifiedOnly(value => !value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderBottomWidth:2,borderColor:verifiedOnly?theme.accent:theme.border, backgroundColor: verifiedOnly ? theme.accentSurface : "transparent", opacity: pressed ? .7 : 1 })}><Text style={{ color: verifiedOnly ? theme.accentText : theme.onChip, ...theme.type.caption }}>{directoryDiscoveryText(language,"verified")}</Text></Pressable>
      </View> : null}
      {filtersOpen && query.length >= 2 && countryOptions.length > 0 ? <View style={{gap:7}}>
        <Input accessibilityLabel={directoryDiscoveryText(language,"findCountries")} placeholder={directoryDiscoveryText(language,"findCountries")} value={countryTerm} onChangeText={value=>{setCountryTerm(value);setCountryLimit(8);}} maxLength={100}/>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {["", ...visibleCountries.slice(0,countryLimit)].map(value => <Pressable key={value || "all-countries"} accessibilityRole="button" accessibilityState={{ selected: country === value }} aria-pressed={country===value} onPress={() => setCountry(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderBottomWidth:2,borderColor:country===value?theme.accent:theme.border, backgroundColor: country === value ? theme.accentSurface : "transparent", opacity: pressed ? .7 : 1 })}><Text style={{ color: country === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{value === "" ? directoryDiscoveryText(language,"allCountries") : countryLabel(value)}</Text></Pressable>)}
        </View>
        {visibleCountries.length > countryLimit ? <Button secondary onPress={()=>setCountryLimit(value=>value+8)}>{directoryDiscoveryText(language,"moreCountries")}</Button> : null}
      </View> : null}
      {!term.trim() ? <ReferenceCategories directory /> : null}
      {process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED === "true" && !term.trim() ? <IntelligenceGuide /> : null}
      {showMarketShortcut ? <PlayerMarketShortcut accountType={account?.user.accountType} surface="explore" /> : null}
      <FeatureDiscovery query={term} hidePlayerMarket={showMarketShortcut} />
      {!term.trim() ? <RecentSearches items={recents} onSelect={setTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
      {!term.trim() ? <View style={{ gap: 7 }}><BrandHeading accessibilityRole="header">{state("explore")}</BrandHeading><ExploreLinks compact hideCoreDirectories /></View> : null}
      {people.active&&people.result?.status!=="held"?<View style={{gap:8}}>
       <BrandHeading accessibilityRole="header">{peopleText(language,"people")}</BrandHeading>
       {people.loading?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{state("loading")}</Text>:people.result?.status==="unavailable"?<View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{state("partial")}</Text><Button secondary onPress={people.refresh}>{state("retry")}</Button></View>:<>
        {peopleRows.length?peopleRows.map(person=><CourtCardPress key={person.id} testID="social-people-result" accessibilityRole="link" onPress={()=>router.push({pathname:"/people/[id]",params:{id:person.id}})}
         style={({pressed})=>({minHeight:60,padding:10,gap:10,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border,borderRadius:12,flexDirection:"row",alignItems:"center",backgroundColor:pressed?theme.accentSurface:theme.surface})}>
         {person.avatar?<Image source={{uri:person.avatar}} cachePolicy="none" contentFit="cover" transition={0} style={{width:38,height:38,borderRadius:19}} accessible={false}/>:<Ionicons accessible={false} name="person-outline" size={23} color={theme.accentText}/>}
         <View style={{flex:1,minWidth:0,gap:3}}><Text style={{color:theme.foreground,...type("name",personLabel(person))}}>{personLabel(person)}</Text>
          {person.username&&person.name?<Text style={{color:theme.muted}}>@{person.username}</Text>:null}
          <Text style={{color:theme.muted,...theme.type.caption}}>{peopleText(language,person.role)}</Text>
         </View><Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={16} color={theme.accentText}/>
        </CourtCardPress>):<Text style={{color:theme.muted}}>{state("emptyDirectory")}</Text>}
        {(people.offset>0||people.result?.status==="ok"&&people.result.has_more)?<View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>
         <Button secondary disabled={!people.offset} onPress={people.previous}>{copy("Previous")}</Button>
         <Button secondary disabled={people.result?.status!=="ok"||!people.result.has_more} onPress={people.next}>{copy("Next results")}</Button>
        </View>:null}
       </>}
      </View>:null}
      <DirectoryLastUpdated savedAt={currentResult?.savedAt??null}/>
      {/* Keep a compact, stable status line for exact current rows instead of
          inserting a full skeleton above already usable results. */}
      {!offline&&query.length>=2&&currentResult?<Text accessibilityLiveRegion="polite" style={{color:theme.muted,...theme.type.caption,minHeight:20}}>{presentation==="refresh"?state("loading"):""}</Text>:null}
      {offline ? (groups.length?null:<DirectoryOfflineState retry={retrySearch}/>) : query.length < 2 ? (term.trim().length > 0 ? <Text style={{ color: theme.muted }}>{state("short")}</Text> : null) : presentation==="initial" ? <Skeleton compact rows={3} label={state("loading")} /> : presentation==="error" ? <View><Text accessibilityRole="alert" style={{color:theme.muted}}>{state("error")}</Text><Button secondary onPress={retrySearch}>{state("retry")}</Button></View> : presentation==="settled" && !people.loading && (!people.active||people.result?.status!=="unavailable") && peopleRows.length===0 && result?.offsets === offsets && result.term === term && result.scope === scope && result.filtersKey === filtersKey && visibleGroups.every(group => !group.rows.length && !group.failed) ? <View style={{gap:6}}>{visibleGroups.length>0 && visibleGroups.every(group=>!group.hasMore && (offsets[group.kind]??0)===0) ? <BrandMoment kind="empty" size={40} /> : null}<Text style={{ color: theme.muted }}>{state("empty")}</Text></View> : null}
      </View>}
    />
  </SafeAreaView>;
}



export { RouteErrorBoundary as ErrorBoundary } from "../components/RouteErrorBoundary";
