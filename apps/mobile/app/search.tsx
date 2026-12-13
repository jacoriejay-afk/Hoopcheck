import { formatNativeNumber } from "../src/native/languageFormat";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { IntelligenceGuide } from "../components/IntelligenceGuide";
import { ExploreLinks } from "../components/ExploreLinks";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Input, GlassCard, Button } from "../src/primitives";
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
export default function SearchScreen() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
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
  useEffect(() => { if (typeof q === "string") setTerm(q); }, [q]);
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
  const groups = result?.term === term && result.scope === scope && result.filtersKey === filtersKey && result.offsets === offsets && !offline ? result.groups : [];
  const countryOptions = [...new Set([...countries, ...groups.flatMap(group => group.rows.map(row => row.country).filter((value): value is string => typeof value === "string" && value.length > 0)), ...(country ? [country] : [])])].sort((a, b) => a.localeCompare(b));
  const visibleGroups = groups.filter(group => (group.kind !== "players" || includePlayers) && (selectedKind === "all" || selectedKind === group.kind));
  const changePage = (directory:SearchKind,offset:number) => setPageState({key:searchKey,offsets:{...offsets,[directory]:Math.max(0,offset)}});
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <ScrollView keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: 100, gap: 16, maxWidth: 700, width: "100%", alignSelf: "center" }}>
      {!term.trim()?<View style={{padding:18,borderRadius:theme.radius.hero,borderWidth:1,borderColor:theme.border,borderLeftWidth:3,borderLeftColor:theme.accent,backgroundColor:theme.surface,gap:8}}><Text style={{color:theme.accent,fontSize:10,fontWeight:"800",letterSpacing:1.8}}>THE WORLD OF BASKETBALL</Text><Text style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:28,lineHeight:34,fontWeight:"400"}}>Find your next connection.</Text><Text style={{color:theme.muted,fontSize:13,lineHeight:18}}>Discover clubs, talent and competitions.</Text></View>:null}
      <View style={{flexDirection:"row",alignItems:"center",gap:8,minHeight:52,paddingHorizontal:10,borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:theme.input}}>
        <Ionicons name="search-outline" size={21} color={theme.accentText} />
        <Input accessibilityLabel="Search basketball directory" placeholder="Team, country, league, coach or @username" value={term} maxLength={100} onChangeText={setTerm} returnKeyType="search" onSubmitEditing={() => remember(term)} style={{flex:1,minWidth:0,backgroundColor:"transparent",borderWidth:0,paddingHorizontal:0,fontSize:16}} />
        {term.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={()=>{setTerm("");setKind("all");}} style={({pressed})=>({minWidth:44,minHeight:44,borderRadius:theme.radius.control,backgroundColor:pressed?theme.accentSurface:"transparent",alignItems:"center",justifyContent:"center"})}><Text accessible={false} style={{color:theme.foreground,fontSize:23}}>×</Text></Pressable>:null}
      </View>
      {query.length >= 2 ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(["all", ...Object.keys(labels).filter(value => value !== "players" || includePlayers)] as (SearchKind | "all")[]).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: selectedKind === value }} onPress={() => setKind(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: theme.radius.pill, borderWidth:1,borderColor:selectedKind===value?theme.accent:theme.border, backgroundColor: selectedKind === value ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: selectedKind === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{ft(value === "all" ? "All" : labels[value])}</Text></Pressable>)}
      </View> : null}
      {query.length >= 2 && includePlayers ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: verifiedOnly }} onPress={() => setVerifiedOnly(value => !value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: theme.radius.pill, borderWidth:1,borderColor:verifiedOnly?theme.accent:theme.border, backgroundColor: verifiedOnly ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: verifiedOnly ? theme.accentText : theme.onChip, ...theme.type.caption }}>Verified players only</Text></Pressable>
      </View> : null}
      {query.length >= 2 && countryOptions.length > 0 ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {["", ...countryOptions].map(value => <Pressable key={value || "all-countries"} accessibilityRole="button" accessibilityState={{ selected: country === value }} onPress={() => setCountry(value)} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, paddingHorizontal: 12, maxWidth: "100%", justifyContent: "center", borderRadius: theme.radius.pill, borderWidth:1,borderColor:country===value?theme.accent:theme.border, backgroundColor: country === value ? theme.accentSurface : theme.surface, opacity: pressed ? .7 : 1 })}><Text style={{ color: country === value ? theme.accentText : theme.onChip, ...theme.type.caption }}>{value === "" ? ft("All countries") : value}</Text></Pressable>)}
      </View> : null}
      {process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED === "true" && !term.trim() ? <IntelligenceGuide /> : null}
      {!term.trim() ? <RecentSearches items={recents} onSelect={setTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
      {!term.trim() ? <View style={{ gap: 7 }}><Text accessibilityRole="header" style={{ fontFamily: theme.type.ui.fontFamily, color: theme.foreground, fontSize: 21, fontWeight:"700",letterSpacing:-.5 }}>{ft("Explore").toLocaleUpperCase(language)}</Text><ExploreLinks compact /></View> : null}
      {offline ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>Reconnect to search the directories.</Text> : query.length < 2 ? (term.trim().length > 0 ? <Text style={{ color: theme.muted }}>Enter at least two characters.</Text> : null) : loading ? <Skeleton compact rows={3} label="Searching the basketball directory" /> : failed ? <View><Text accessibilityRole="alert" style={{color:theme.muted}}>Search could not load.</Text><Button secondary onPress={retrySearch}>{ft("Try again")}</Button></View> : result?.offsets === offsets && result.term === term && result.scope === scope && result.filtersKey === filtersKey && visibleGroups.every(group => !group.rows.length && !group.failed) ? <Text style={{ color: theme.muted }}>{ft("No matching results.")}</Text> : null}
      {visibleGroups.map(group => <View key={group.kind} style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 19, fontFamily: theme.type.ui.fontFamily,fontWeight:"700" }}>{ft(labels[group.kind])}</Text>
        {group.failed ? <View><Text accessibilityRole="alert" style={{ color: theme.muted }}>These results could not be loaded.</Text><Button secondary onPress={retrySearch}>{ft("Try again")}</Button></View> : !group.rows.length ? <Text style={{ color: theme.muted }}>{ft("No matching results.")}</Text> : group.rows.map(row => {
          const path = searchResultPath(group.kind, row.id);
          return <Pressable key={row.id} style={({ pressed }) => ({ minHeight: theme.courtside.navigation.touchTarget, opacity: !path ? .6 : pressed ? .8 : 1 })} accessibilityRole="link" accessibilityState={{disabled:!path}} disabled={!path} onPress={() => { remember(term); if (path) router.push(path as "/teams"); }}><GlassCard style={{ padding: 12, flexDirection:"row",alignItems:"center",gap:12,borderWidth:1,borderRadius:theme.radius.card }}>
            <View style={{flex:1,minWidth:0,gap:4}}>
              <Text style={{ color: theme.foreground, fontSize: 16, fontWeight: "700" }}>{row.name || row.display_name || (row.username ? `@${row.username}` : "Player")}</Text>
              {row.current_country || row.country ? <Text style={{ color: theme.muted,...theme.type.metadata }}>{row.current_country || row.country}</Text> : null}
              {group.kind === "players" && row.player_verified === true ? <Text style={{color:theme.accent,...theme.type.metadata}}>{ft("Verified player")}</Text> : null}
            </View>
            {path ? <Text accessible={false} style={{color:theme.accent,fontSize:20}}>›</Text> : null}
          </GlassCard></Pressable>;
        })}
        {!group.failed && ((offsets[group.kind] ?? 0)>0 || group.hasMore) ? <View style={{flexDirection:"row",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          {(offsets[group.kind] ?? 0)>0 ? <Button secondary disabled={loading} onPress={()=>changePage(group.kind,(offsets[group.kind]??0)-6)}>{ft("Previous")}</Button> : null}
          <Text style={{color:theme.muted}}>Page {formatNativeNumber(language,Math.floor((offsets[group.kind]??0)/6)+1)}</Text>
          {group.hasMore ? <Button secondary disabled={loading} onPress={()=>changePage(group.kind,(offsets[group.kind]??0)+6)}>{ft("Next results")}</Button> : null}
        </View> : null}
      </View>)}
    </ScrollView>
  </SafeAreaView>;
}

