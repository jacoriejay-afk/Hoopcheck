import { CourtCardPress } from "../components/CourtCardPress";
import { DirectoryListSeparator } from "../components/DirectoryListSeparator";
import { FlashList } from "@shopify/flash-list";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { Input, GlassCard, Button } from "../src/primitives";
import { useCachedRead, useNetwork } from "../src/native/network";
import { OfflineBanner } from "../components/OfflineBanner";
import { Skeleton } from "../components/Motion";
import { RecentSearches, useRecentSearches } from "../components/RecentSearches";
import { motion } from "../src/motion/config";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { directoryBrowseDelay, visibleScopedDirectoryRows } from "../src/native/directoryRouteLoading";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";

type Coach = { id: string; name: string; country: string | null; city: string | null; website: string | null };
const PAGE_SIZE = 30;
const cleanCoachSearch=(search:string)=>search.trim().replace(/[^\p{L}\p{N} '\-]/gu," ").replace(/\s+/g," ").trim();

export default function CoachesScreen() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { read, savedAt } = useCachedRead();
  const { revision, directoryRevision } = useNetwork();
  const focused=useActiveScreen();
  const { recents, remember, remove, clear, error: historyError } = useRecentSearches();
  const requestId = useRef(0);
  const loadingRequest=useRef<number|null>(null);
  const [loadedScope,setLoadedScope]=useState<string|null>(null);
  const [items, setItems] = useState<Coach[]>([]);
  const [term, setTerm] = useState("");
  const [appliedTerm, setAppliedTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const currentScope=JSON.stringify([directoryRevision,cleanCoachSearch(term)]);
  const visibleItems=visibleScopedDirectoryRows(currentScope,loadedScope,items);

  const load = useCallback(async (search: string, start = 0, append = false) => {
    if(!focused||loadingRequest.current!==null)return;
    const currentRequest = ++requestId.current;
    loadingRequest.current=currentRequest;
    setLoading(true);
    setError("");
    const clean=cleanCoachSearch(search);
    const scope=JSON.stringify([directoryRevision,clean]);
    let query = supabase.from("coaches")
      .select("id,name,country,city,website")
      .eq("active", true)
      .order("name", { ascending: true }).order("id", { ascending: true })
      .range(start, start + PAGE_SIZE);
    if (clean) query = query.or(`name.ilike.%${clean}%,country.ilike.%${clean}%,city.ilike.%${clean}%`);
    const { data, error: queryError } = await read(`coaches:${clean}:${start}`, () => query).catch(()=>({data:null,error:true}));
    if (currentRequest !== requestId.current) return;
    loadingRequest.current=null;
    if (queryError) {
      setError("We couldn’t load coach records. Check your connection and try again.");
      if (!append){setItems([]);setLoadedScope(null);setHasMore(false);setOffset(0);}
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const rows = (data ?? []) as Coach[];
    setHasMore(rows.length > PAGE_SIZE);
    const page = rows.slice(0, PAGE_SIZE);
    setItems(current => [...new Map([...(append ? current : []), ...page].map(row => [row.id, row])).values()]);
    setOffset(start);setLoadedScope(scope);
    setLoading(false);
    setRefreshing(false);
  }, [read,focused,directoryRevision]);


  useEffect(() => {
    if(!focused)return;
    const first=()=>{setAppliedTerm(term.trim());void load(term,0,false);};
    const delay=directoryBrowseDelay(cleanCoachSearch(term),motion.searchDelay);
    const timer=delay?setTimeout(first,delay):undefined;
    if(!delay)first();
    return () => { clearTimeout(timer);requestId.current++;loadingRequest.current=null; };
  }, [term, revision,directoryRevision, load,focused]);

  async function nextPage() {
    if(!focused||loadingRequest.current!==null||loading||refreshing||!hasMore||cleanCoachSearch(term)!==cleanCoachSearch(appliedTerm)||loadedScope!==currentScope)return;
    await load(appliedTerm,offset+PAGE_SIZE,true);
  }
  const refresh=()=>{if(!focused||loadingRequest.current!==null||cleanCoachSearch(term)!==cleanCoachSearch(appliedTerm))return;setRefreshing(true);void load(appliedTerm,0,false);};
  const updateTerm=(value:string)=>{if(value===term)return;requestId.current++;loadingRequest.current=null;setTerm(value);setLoading(true);setRefreshing(false);setItems([]);setLoadedScope(null);setHasMore(false);setOffset(0);setError("");};

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.safe}>
        <FlashList
          style={{flex:1, width:"100%", maxWidth:700, alignSelf:"center"}}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={<>
<OfflineBanner savedAt={savedAt} />
      <View style={styles.header}>
        <Text style={styles.kicker}>COACH DIRECTORY</Text>
        <Text style={styles.title}>Find a coach</Text>
        <Text style={styles.subtitle}>Search available coach records by name or location. Verify a coach’s current role and contract details independently.</Text>
        <View style={styles.searchRow}>
          <Input onSubmitEditing={() => remember(term)} value={term} onChangeText={updateTerm} returnKeyType="search" placeholder="Coach name, country or city" placeholderTextColor={theme.muted} style={styles.input} />
        </View>
        {!term ? <RecentSearches items={recents} onSelect={updateTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
        <Text style={styles.count}>{(loading||loadedScope!==currentScope&&!error)&&!visibleItems.length ? "Loading coaches…" : error&&!visibleItems.length ? "Coach directory unavailable" : `${visibleItems.length}${hasMore ? "+" : ""} ${visibleItems.length === 1 && !hasMore ? "result" : "results"} shown`}</Text>
      </View>
      {error ? <View style={styles.errorBox}><Text style={styles.error}>{error}</Text><Pressable onPress={refresh}><Text style={styles.retry}>{ft("Try again")}</Text></Pressable></View> : null}
          </>}
          data={visibleItems}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.list,Platform.OS==="ios"?{paddingBottom:100}:null]}
          ItemSeparatorComponent={DirectoryListSeparator}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.surface} />}
          renderItem={({ item }) => (
            <CourtCardPress feedbackRadius={12} accessibilityRole="link" accessibilityLabel={`View ${item.name}`} onPress={()=>router.push({pathname:"/coaches/[id]",params:{id:item.id}})}><GlassCard style={styles.card}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{item.name.slice(0, 1).toUpperCase()}</Text></View>
              <View style={styles.cardBody}>
                <Text style={styles.coachName}>{item.name}</Text>
                <Text style={styles.meta}>{[item.city, item.country].filter(Boolean).join(", ") || "Location not listed"}</Text>
                {item.website && /^https?:\/\//i.test(item.website) ? <Text style={styles.website}>{item.website}</Text> : null}
              </View>
            </GlassCard></CourtCardPress>
          )}
          ListEmptyComponent={(loading||loadedScope!==currentScope&&!error) ? <Skeleton /> : (<View style={styles.empty}><Text style={styles.emptyTitle}>{error?"Coach directory unavailable":appliedTerm?"No matching coaches":"No coach records available yet"}</Text><Text style={styles.emptyText}>{error?"Retry when you are connected.":appliedTerm?"Try another name or location.":"No sample or invented coaches are shown."}</Text></View>)}
          ListFooterComponent={(loadedScope!==currentScope||loading&&!visibleItems.length) ? null : hasMore ? <Button onPress={() => void nextPage()} style={styles.more}>{loading ? <ActivityIndicator color={theme.onButton} /> : <Text style={styles.moreText}>{ft("Load more")}</Text>}</Button> : <Text style={styles.footer}>Directory listings are not endorsements. Confirm current employment, references, and contract terms before making a decision.</Text>}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if (hasMore && !loading && !refreshing) void nextPage(); }}
        />
    </SafeAreaView>
  );
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  header: { paddingHorizontal: 4, paddingTop: 6, paddingBottom: 8, backgroundColor: theme.background },
  back: { color: theme.accent, fontSize: 15, fontWeight: "700", marginBottom: 18 },
  kicker: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 1.5 },
  title: { color: theme.foreground, fontSize: 24, fontWeight: "400", fontFamily: "HoopCheckDisplay", marginTop: 5 },
  subtitle: { color: theme.muted, fontSize: 14, lineHeight: 18, marginTop: 4 },
  searchRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  input: { flex: 1, minWidth: 0, height: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingHorizontal: 12, color: theme.foreground, fontSize: 14 },
  searchButton: { backgroundColor: theme.button, alignItems: "center", justifyContent: "center", paddingHorizontal: 15 },
  searchButtonText: { color: theme.onButton, fontWeight: "900" },
  count: { color: theme.muted, fontSize: 12, marginTop: 6 },
  list: { padding: 10, paddingBottom: 12 },
  card: { flexDirection: "row", alignItems: "center", paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, gap: 10 },
  avatar: { width: 44, height: 44,  alignItems: "center", justifyContent: "center" },
  avatarText: { color: theme.accentText, fontSize: 31, fontFamily: "HCBarlowCondensed", fontWeight: "900" },
  cardBody: { flex: 1, minWidth: 0 },
  coachName: { color: theme.foreground, fontSize: 16, fontWeight: "900" },
  meta: { color: theme.muted, fontSize: 13, marginTop: 4 },
  website: { color: theme.accent, fontSize: 12, marginTop: 5 },
  empty: { alignItems: "center", padding: 26, backgroundColor: "transparent", borderRadius: 0, borderBottomWidth: 1, borderColor: theme.border },
  emptyTitle: { color: theme.foreground, fontSize: 17, fontWeight: "900", textAlign: "center" },
  emptyText: { color: theme.muted, fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 8 },
  loader: { marginTop: 36 },
  errorBox: { margin: 16, padding: 14, borderRadius: 10, backgroundColor: theme.errorSurface },
  error: { color: theme.error },
  retry: { color: theme.accent, fontWeight: "800", marginTop: 8 },
  more: { padding: 15, borderRadius: theme.radius.control, backgroundColor: theme.button, alignItems: "center" },
  moreText: { color: theme.onButton, fontWeight: "900" },
  footer: { color: theme.muted, fontSize: 12, lineHeight: 18, textAlign: "center", paddingHorizontal: 10, paddingTop: 10 },
});

