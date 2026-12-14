import { BrandMoment } from "../components/BrandMoment";
import { CourtCardPress } from "../components/CourtCardPress";
import { FlashList, type ListRenderItemInfo } from "@shopify/flash-list";
import {directoryCountryLabel,directoryDiscoveryText,directoryLabelMatches} from "../../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag} from "../src/countryFlag";
import {searchSurfaceText,type SearchSurfaceKey} from "../../../lib/mobile-copy/search-surface-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import { useEditorialType } from "../src/editorialType";
import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { Ionicons } from "@expo/vector-icons";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { IntelligenceGuide } from "../components/IntelligenceGuide";
import { BrandHeading } from "../components/BrandHeading";
import { ReferenceCategories } from "../components/ReferenceCourt";
import { ExploreLinks } from "../components/ExploreLinks";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Input, Button } from "../src/primitives";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { motion } from "../src/motion/config";
import { cleanDirectorySearch, readSearchCountries, searchDirectory, searchResultPath, type SearchGroup, type SearchKind } from "../src/native/directorySearch";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useNetwork } from "../src/native/network";
import { RecentSearches, useRecentSearches } from "../components/RecentSearches";
import { Skeleton } from "../components/Motion";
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
  const theme = useEntryTheme();
  const type=useEditorialType();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const copy=(value:string)=>nativeFeatureText(language,value);
  const state=(key:SearchSurfaceKey,argument?:string)=>searchSurfaceText(language,key,argument);
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));
  const [inputFocused,setInputFocused]=useState(false);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [countryTerm,setCountryTerm]=useState("");
  const [countryLimit,setCountryLimit]=useState(8);
  const router = useRouter();
  const focused = useActiveScreen();
  const { account } = useNativeAccount();
  const includePlayers = canBrowsePlayers(account?.user.accountType);
  const scope = `${account?.user.id ?? ""}:${account?.user.accountType ?? ""}`;
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [term, setTerm] = useState(typeof q === "string" ? q : "");
  const [result, setResult] = useState<{ term: string; scope: string; filtersKey: string; offsets: Partial<Record<SearchKind,number>>; groups: SearchGroup[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState<SearchKind | "all">("all");
  const [country, setCountry] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [countries, setCountries] = useState<string[]>([]);
  const filtersKey = JSON.stringify([country, verifiedOnly, kind]);
  const [pageState, setPageState] = useState<{key:string; offsets:Partial<Record<SearchKind,number>>}>({key:"",offsets:{}});
  const [retryId,setRetryId] = useState(0);
  const [failed,setFailed] = useState(false);
  const publicResults = useRef(new Map<string, { groups: SearchGroup[]; checkedAt: number }>());
  const query = cleanDirectorySearch(term);
  const searchKey = JSON.stringify([scope,term,country,verifiedOnly,kind]);
  const offsets = pageState.key === searchKey ? pageState.offsets : EMPTY_OFFSETS;
  const resultKey = JSON.stringify([term, offsets, country, verifiedOnly,kind]);
  const retrySearch = () => { publicResults.current.delete(resultKey); setRetryId(value => value + 1); };
  const selectedKind = kind === "players" && !includePlayers ? "all" : kind;
  useEffect(()=>{if (!includePlayers && kind === "players") setKind("all");},[includePlayers,kind]);
  const { offline, revision } = useNetwork();
  const { recents, remember, remove, clear, error: historyError } = useRecentSearches();
  useEffect(() => { if (typeof q === "string") { setTerm(q); setCountry(""); setVerifiedOnly(false); setKind("all"); setFiltersOpen(false); setCountryTerm(""); } }, [q]);
  useEffect(() => { publicResults.current.clear(); }, [scope, revision, offline]);
  useEffect(() => { setCountry(""); setVerifiedOnly(false); }, [scope]);
  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    void readSearchCountries(supabase,controller.signal).then(list => { if (!controller.signal.aborted) setCountries(list); });
    return () => controller.abort();
  }, [focused, scope]);
  useEffect(() => {
    if (!focused) return;
    if (query.length < 2 || offline) { setLoading(false); return; }
    const cached = includePlayers ? undefined : publicResults.current.get(resultKey);
    if (cached && Date.now() - cached.checkedAt < publicSearchMaxAge) {
      setResult({ term, scope, filtersKey, offsets, groups: cached.groups });
      setLoading(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true); setFailed(false);
    const timer = setTimeout(() => {
      void searchDirectory(supabase, term, includePlayers, offsets, controller.signal, { country, verifiedOnly }, selectedKind).then(groups => {
        if (controller.signal.aborted) return;
        // Player visibility stays server-verified. Only public directory results are reusable.
        if (!includePlayers && groups.every(group => !group.failed)) {
          const cache = publicResults.current;
          if (cache.size >= 12) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
          }
          cache.set(resultKey, { groups, checkedAt: Date.now() });
        }
        setResult({ term, scope, filtersKey, offsets, groups });
      }).catch(() => {
        if (!controller.signal.aborted) { setResult(null); setFailed(true); }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, motion.searchDelay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [focused, query, resultKey, term, offline, revision, includePlayers, scope, offsets, retryId, country, verifiedOnly, filtersKey, selectedKind]);
  const groups = result?.term === term && result.scope === scope && result.filtersKey === filtersKey && result.offsets === offsets && !offline ? result.groups : EMPTY_SEARCH_GROUPS;
  const countryOptions = [...new Set([...countries, ...groups.flatMap(group => group.rows.map(row => row.country).filter((value): value is string => typeof value === "string" && value.length > 0)), ...(country ? [country] : [])])].sort((a,b)=>countryLabel(a).localeCompare(countryLabel(b),language));
  const visibleCountries = countryOptions.filter(value=>directoryLabelMatches(language,countryLabel(value),value,countryTerm));
  const visibleGroups = useMemo(() => groups.filter(group => (group.kind !== "players" || includePlayers) && (selectedKind === "all" || selectedKind === group.kind)), [groups, includePlayers, selectedKind]);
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
      minHeight:54,opacity:!path ? .6 : 1,paddingVertical:8,paddingHorizontal:3,flexDirection:"row",alignItems:"center",gap:10,
      borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,backgroundColor:pressed?theme.accentSurface:"transparent",
    })} accessibilityRole="link" accessibilityState={{disabled:!path}} disabled={!path} onPress={() => { remember(term); if (path) router.push(path as "/teams"); }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{width:33,height:33,alignItems:"center",justifyContent:"center",borderStartWidth:2,borderStartColor:theme.accent,backgroundColor:theme.accentSurface}}>
        <Ionicons accessible={false} name={marks[group.kind]} size={19} color={theme.accentText}/>
      </View>
      <View style={{flex:1,minWidth:0,gap:4}}>
        <Text style={{ color:theme.foreground,...type("name",row.name||row.display_name||row.username||state("player")) }}>{row.name || row.display_name || (row.username ? `@${row.username}` : state("player"))}</Text>
        {row.current_country || row.country ? <Text style={{ color:theme.muted,...type("label",row.current_country||row.country||"") }}>{countryLabel(row.current_country??row.country??"")}</Text> : null}
        {group.kind === "players" && row.player_verified === true ? <Text style={{color:theme.accent,...theme.type.metadata}}>{copy("Verified player")}</Text> : null}
      </View>
      {path ? <Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={16} color={theme.accentText}/> : null}
    </CourtCardPress>;
  }
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.dark || !account ? theme.background : orangeIdentity.lightBackground, direction }}>
    <FlashList
      style={{flex:1, maxWidth:700, width:"100%", alignSelf:"center"}}
      data={listRows}
      keyExtractor={directoryRowKey}
      getItemType={directoryRowType}
      renderItem={renderSearchRow}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: 100 }}
      ListHeaderComponent={<View style={{gap:12}}>
      {!term.trim() ? <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,paddingTop:8,paddingBottom:6}}>
        <View style={{flex:1,minWidth:0,gap:6}}>
          <View style={{height:3,width:32,backgroundColor:theme.accent,transform:[{skewX:direction==="rtl"?"18deg":"-18deg"}]}}/>
          <BrandHeading accessibilityRole="header" size="page">{copy("Browse categories")}</BrandHeading>
          <Text style={{ color:theme.muted,...theme.type.metadata }}>{copy("Explore teams, coaches, leagues and more.")}</Text>
        </View>
        <Ionicons accessible={false} name="basketball-outline" size={33} color={theme.accentText}/>
      </View> : null}
      <View style={{flexDirection:"row",alignItems:"center",gap:4,borderRadius:10,paddingStart:12,
        borderWidth:1,borderColor:inputFocused ? theme.accentText : theme.border,backgroundColor:theme.input}}>
        <Ionicons accessible={false} name="search-outline" size={20} color={theme.accentText} />
        <Input accessibilityLabel={language==="en" ? "Search basketball directory" : copy("Search basketball directory")} placeholder={copy("Team, country, league, coach or @username")} value={term} maxLength={100} onChangeText={setTerm} returnKeyType="search" onSubmitEditing={() => remember(term)}
          onFocus={()=>setInputFocused(true)} onBlur={()=>setInputFocused(false)}
          style={{flex:1,minWidth:0,textAlign:direction==="rtl"?"right":"left",paddingHorizontal:6,backgroundColor:"transparent",borderWidth:0}} />
        {term.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={copy("Clear search")} onPress={()=>{setTerm("");setKind("all");setCountry("");setVerifiedOnly(false);setFiltersOpen(false);setCountryTerm("");}}
          style={({pressed})=>({minWidth:44,minHeight:44,backgroundColor:pressed?theme.accentSurface:"transparent",alignItems:"center",justifyContent:"center"})}><Ionicons accessible={false} name="close-outline" size={22} color={theme.foreground}/></Pressable>:null}
      </View>
      {query.length >= 2 ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {(["all", ...Object.keys(labels).filter(value => value !== "players" || includePlayers)] as (SearchKind | "all")[]).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: selectedKind === value }} onPress={() => setKind(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: 8, borderWidth:1,borderColor:selectedKind===value?theme.accent:theme.border, backgroundColor: selectedKind === value ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: selectedKind === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{value === "all" ? state("all") : copy(labels[value])}</Text></Pressable>)}
      </View> : null}
      {query.length >= 2 ? <Pressable accessibilityRole="button" accessibilityState={{expanded:filtersOpen}} aria-expanded={filtersOpen} onPress={()=>setFiltersOpen(value=>!value)} style={{minHeight:44,maxWidth:"100%",alignSelf:"flex-start",flexDirection:"row",gap:8,alignItems:"center",paddingHorizontal:12,borderWidth:1,borderColor:theme.border,borderRadius:10}}><Ionicons accessible={false} name="options-outline" size={18} color={theme.accentText}/><Text style={{color:theme.foreground,...theme.type.caption,flexShrink:1,minWidth:0}}>{directoryDiscoveryText(language,"filters")}{country ? " · "+countryLabel(country) : ""}{verifiedOnly ? " · "+directoryDiscoveryText(language,"verified") : ""}</Text></Pressable> : null}
      {filtersOpen && query.length >= 2 && includePlayers && (selectedKind==="all" || selectedKind==="players") ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: verifiedOnly }} onPress={() => setVerifiedOnly(value => !value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: 8, borderWidth:1,borderColor:verifiedOnly?theme.accent:theme.border, backgroundColor: verifiedOnly ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: verifiedOnly ? theme.accentText : theme.onChip, ...theme.type.caption }}>{directoryDiscoveryText(language,"verified")}</Text></Pressable>
      </View> : null}
      {filtersOpen && query.length >= 2 && countryOptions.length > 0 ? <View style={{gap:7}}>
        <Input accessibilityLabel={directoryDiscoveryText(language,"findCountries")} placeholder={directoryDiscoveryText(language,"findCountries")} value={countryTerm} onChangeText={value=>{setCountryTerm(value);setCountryLimit(8);}} maxLength={100}/>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {["", ...visibleCountries.slice(0,countryLimit)].map(value => <Pressable key={value || "all-countries"} accessibilityRole="button" accessibilityState={{ selected: country === value }} onPress={() => setCountry(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: 8, borderWidth:1,borderColor:country===value?theme.accent:theme.border, backgroundColor: country === value ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: country === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{value === "" ? directoryDiscoveryText(language,"allCountries") : countryLabel(value)}</Text></Pressable>)}
        </View>
        {visibleCountries.length > countryLimit ? <Button secondary onPress={()=>setCountryLimit(value=>value+8)}>{directoryDiscoveryText(language,"moreCountries")}</Button> : null}
      </View> : null}
      {!term.trim() ? <ReferenceCategories directory /> : null}
      {process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED === "true" && !term.trim() ? <IntelligenceGuide /> : null}
      {!term.trim() ? <RecentSearches items={recents} onSelect={setTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
      {!term.trim() ? <View style={{ gap: 7 }}><BrandHeading accessibilityRole="header">{state("explore")}</BrandHeading><ExploreLinks compact hideCoreDirectories /></View> : null}
      {offline ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{state("offline")}</Text> : query.length < 2 ? (term.trim().length > 0 ? <Text style={{ color: theme.muted }}>{state("short")}</Text> : null) : loading ? <Skeleton compact rows={3} label={state("loading")} /> : failed ? <View><Text accessibilityRole="alert" style={{color:theme.muted}}>{state("error")}</Text><Button secondary onPress={retrySearch}>{state("retry")}</Button></View> : result?.offsets === offsets && result.term === term && result.scope === scope && result.filtersKey === filtersKey && visibleGroups.every(group => !group.rows.length && !group.failed) ? <View style={{gap:6}}>{visibleGroups.length>0 && visibleGroups.every(group=>!group.hasMore && (offsets[group.kind]??0)===0) ? <BrandMoment kind="empty" size={40} /> : null}<Text style={{ color: theme.muted }}>{state("empty")}</Text></View> : null}
      </View>}
    />
  </SafeAreaView>;
}

