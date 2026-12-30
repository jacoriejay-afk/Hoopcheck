import {prefetchPlayerProfile} from "../src/native/playerProfilePrefetch";
import type {PlayerViewer} from "../src/native/playerProfiles";
import { DirectoryContextLink } from "../components/DirectoryContextLink";
import { useHaptics } from "../src/native/haptics";
import { Sheet } from "../components/Sheet";
import { DirectoryListSeparator } from "../components/DirectoryListSeparator";
import { FlashList } from "@shopify/flash-list";
import { Ionicons } from "@expo/vector-icons";
import { nativeMarketAvailability } from "../src/native/playerMarketTransport";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED} from "../../../lib/player-market/player-market-release";
import { opportunityMatches, emptyOpportunityCriteria, matchExplanation } from "../src/native/opportunityMatches";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { readPlayerDirectory, type PlayerCard } from "../src/native/playerDirectory";
import { PlayerAccess } from "../components/PlayerAccess";
import { Input, Button } from "../src/primitives";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useNetwork } from "../src/native/network";
import { OfflineBanner } from "../components/OfflineBanner";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { RecentSearches, useRecentSearches } from "../components/RecentSearches";
import { motion } from "../src/motion/config";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";


const PAGE_SIZE = 30;

export default function PlayersScreen() { return <PlayerAccess>{viewer => <PlayerDirectory viewer={viewer}/>}</PlayerAccess>; }

function PlayerDirectory({viewer}:{viewer:PlayerViewer}) {
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { revision,offline } = useNetwork();
  const { recents, remember, remove, clear, error: historyError } = useRecentSearches();
  const [matching,setMatching]=useState(false),[criteria,setCriteria]=useState(emptyOpportunityCriteria);
  const [items, setItems] = useState<PlayerCard[]>([]);
  const [peekId,setPeekId]=useState<string|null>(null);
  const haptic=useHaptics();
  const [term, setTerm] = useState("");
  const [appliedTerm, setAppliedTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const active = useActiveScreen();
  const inFlight = useRef<{ key: string; controller: AbortController } | null>(null);
  const cancelRead = useCallback(() => {
    const previous = inFlight.current;
    inFlight.current = null;
    previous?.controller.abort();
  }, []);

  const load = useCallback(async (search: string, start = 0, append = false) => {
    if (!active) return;
    const key = JSON.stringify([search.trim(), start]);
    if (inFlight.current?.key === key) return;
    cancelRead();
    const controller = new AbortController();
    inFlight.current = { key, controller };
    if (start === 0) setLoading(true);
    setError("");
    const probe = search.trim().replace(/^@+/, "");
    if (probe.length < 2) {
      setItems([]);
      setHasMore(false);
      setOffset(0);
      setLoading(false);
      setRefreshing(false);
      inFlight.current = null;
      return;
    }
    const { data, error: queryError } = await Promise.resolve().then(() => {
      if(offline)throw Error("Player access requires a connection");
      return readPlayerDirectory(supabase,search,start,PAGE_SIZE,{},controller.signal);
    }).catch(() => ({ data: null, error: new Error("Player directory unavailable") }));
    if (controller.signal.aborted || inFlight.current?.controller !== controller) return;
    inFlight.current = null;
    if (queryError) {
      setError("We couldn’t load player profiles. Check your connection and try again.");
      if (!append) setItems([]);
      setLoading(false); setRefreshing(false); return;
    }
    const rows = (data ?? []) as PlayerCard[];
    setHasMore(rows.length > PAGE_SIZE);
    const page = rows.slice(0, PAGE_SIZE);
    setItems(append ? current => [...new Map([...current, ...page].map(row => [row.id, row])).values()] : page);
    setOffset(start);
    setLoading(false); setRefreshing(false);
  }, [active, offline, cancelRead]);

  function updateTerm(value: string) {
    if (value === term) return;
    if (value.trim() !== term.trim()) cancelRead();
    setTerm(value); setLoading(true);
    const normalized = value.trim().replace(/^@+/, "").toLowerCase();
    if (normalized !== appliedTerm.toLowerCase()) {
      setAppliedTerm("");
      setItems([]);
      setHasMore(false);
      setOffset(0);
      setLoading(false);
      setRefreshing(false);
      setError("");
    }
  }

  useEffect(() => cancelRead, [active, offline, cancelRead]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      const ready=term.trim().replace(/^@+/, "").length>=2;
      setAppliedTerm(ready?term.trim():"");
      void load(ready?term:"", 0, false);
    }, motion.searchDelay);
    return () => clearTimeout(timer);
  }, [active, term, revision, load]);

  async function nextPage() {
    if (!active || inFlight.current || loading || refreshing || !hasMore || !appliedTerm) return;
    setLoading(true);
    await load(appliedTerm, offset + PAGE_SIZE, true);
  }
  const refresh = () => { if (!active || inFlight.current || !appliedTerm) return; setRefreshing(true); void load(appliedTerm, 0, false); };

  const matchingEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED==="true"&&matching;
  const visibleItems=matchingEnabled?opportunityMatches(items,criteria):items;
  const peek=!loading&&!error?visibleItems.find(item=>item.id===peekId):undefined;
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.safe,{direction}]}>
        <FlashList
          style={{flex:1, width:"100%", maxWidth:700, alignSelf:"center"}}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={<>
<OfflineBanner savedAt={null} />
      <View style={styles.header}>
        {PLAYER_MARKET_NAVIGATION_ACCEPTED&&nativeMarketAvailability()==="ready"&&<Button secondary onPress={()=>router.push("/player-market" as "/players")}>Player Market</Button>}
        <View style={styles.searchRow}>
          <Input onSubmitEditing={() => remember(term)} value={term} onChangeText={updateTerm} returnKeyType="search" accessibilityLabel="Search public players by name or username" maxLength={100} placeholder="Enter a name or @username" placeholderTextColor={theme.muted} style={[styles.input,{textAlign:direction==="rtl"?"right":"left"}]} />
        </View>
        {!term ? <RecentSearches items={recents} onSelect={updateTerm} onRemove={remove} onClear={clear} error={historyError} /> : null}
        {process.env.EXPO_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED==="true"?<View style={{gap:4}}><Button secondary onPress={()=>setMatching(v=>!v)}>{matching?"Disable opportunity matching":"Match available players"}</Button>{matching?<><Input accessibilityLabel="Exact listed position" maxLength={30} value={criteria.position} onChangeText={position=>setCriteria(v=>({...v,position}))} placeholder="Exact listed position"/><Input accessibilityLabel="Minimum professional years" maxLength={2} keyboardType="number-pad" value={criteria.minimumYears} onChangeText={minimumYears=>setCriteria(v=>({...v,minimumYears}))} placeholder="Minimum pro years (0–50)"/><Button secondary onPress={()=>setCriteria(v=>({...v,verifiedOnly:!v.verifiedOnly}))}>{criteria.verifiedOnly?"Verified only: on":"Verified only: off"}</Button><Text style={styles.meta}>{matchExplanation(criteria)}. Self-reported, not a job offer. Filters apply to loaded records only.</Text></>:null}</View>:null}
        {appliedTerm?<Text accessibilityLiveRegion="polite" style={styles.count}>{loading ? ft("Loading…") : new Intl.NumberFormat(language).format(visibleItems.length)+(hasMore?"+":"")}</Text>:null}
      </View>
      {error ? <View style={styles.errorBox}><Text style={styles.error}>{error}</Text><Pressable onPress={() => void load(appliedTerm)}><Text style={styles.retry}>{ft("Try again")}</Text></Pressable></View> : null}
          </>}
          data={visibleItems}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.list,Platform.OS==="ios"?{paddingBottom:100}:null]}
          ItemSeparatorComponent={DirectoryListSeparator}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.surface} />}
          renderItem={({ item, target }) => (
            <DirectoryContextLink href={`/players/${item.id}`} feedbackRadius={12}
              label={item.display_name||item.username||ft("Profile")} detailsLabel="Preview profile" openLabel={ft("Profile")}
              canUseNativeMenu={target==="Cell"&&!offline&&!loading&&!error}
              onAccessibleDetails={()=>{if(target==="Cell")setPeekId(item.id);}}
              onLegacyLongPress={()=>{if(target==="Cell"){haptic("tab");setPeekId(item.id);}}}
              onPressIn={()=>prefetchPlayerProfile(viewer,item.id,offline)}
              onOpen={()=>router.push(`/players/${item.id}`)} style={styles.card}>
              <ProfileAvatar url={target==="Cell" ? item.avatar_url : null} name={item.display_name || item.username || "Player"} size={44} />
              <View style={styles.cardBody}>
                <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
                  <Text style={[styles.playerName,{flexShrink:1}]}>{item.display_name || (item.username ? `@${item.username}` : ft("Profile"))}</Text>
                  {item.player_verified?<Ionicons name="checkmark-circle" size={16} color={theme.accentText} accessibilityLabel={ft("Verified player")}/>:null}
                </View>
                {item.display_name && item.username ? <Text style={styles.handle}>@{item.username}</Text> : null}
                <Text style={styles.meta}>{[item.current_team, item.current_country || item.country].filter(Boolean).join(" · ") || "Team and location not listed"}</Text>
                <Text style={styles.detail}>{[item.position, item.years_pro === null ? null : `${item.years_pro} pro ${item.years_pro === 1 ? "year" : "years"}`].filter(Boolean).join(" · ") || "Professional experience"}</Text>
                {item.free_agent ? <Text style={styles.freeAgent}>Free agent · self-listed</Text> : null}
              </View>
              <Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={17} color={theme.accentText}/>
            </DirectoryContextLink>
          )}
          ListEmptyComponent={error?null:!appliedTerm ? (<View style={styles.empty}>
          <Ionicons accessible={false} name="search-outline" size={28} color={theme.accentText}/>

          <Text style={styles.emptyText}>Enter at least two characters to find matching public profiles.</Text>
        </View>) : loading ? <ContentLoadingPlaceholder variant="players" label={ft("Loading…")} /> : (<View style={styles.empty}><Text style={styles.emptyTitle}>No matching public player profiles found</Text><Text style={styles.emptyText}>Profiles appear here only when they are public, marked as professional, and visible under current privacy and moderation settings.</Text></View>)}
          ListFooterComponent={!appliedTerm || (loading && items.length === 0) ? null : hasMore ? <Button onPress={() => void nextPage()} style={styles.more}>{loading ? <ActivityIndicator color={theme.onButton} /> : <Text style={styles.moreText}>{ft("Load more")}</Text>}</Button> : <Text style={styles.footer}>Only public, non-suspended professional player profiles are shown. Profile details depend on each player’s settings.</Text>}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if (hasMore && !loading && !refreshing) void nextPage(); }}
        />
        {peek?<Sheet open onClose={()=>setPeekId(null)} title={peek.display_name||peek.username||ft("Profile")}><View style={{gap:8}}><ProfileAvatar url={peek.avatar_url} name={peek.display_name||peek.username||"Player"} size={56}/><Text style={{color:theme.foreground,fontWeight:"700"}}>{[peek.current_team,peek.current_country||peek.country].filter(Boolean).join(" · ")}</Text><Text style={{color:theme.muted}}>{peek.position}</Text><Button onPress={()=>{setPeekId(null);router.push(`/players/${peek.id}`);}}>{ft("Profile")}</Button></View></Sheet>:null}
    </SafeAreaView>
  );
}
const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: {flex:1,backgroundColor: theme.background},header: {paddingHorizontal: 4, paddingTop: 6, paddingBottom: 8,backgroundColor: theme.background},back: {color: theme.accent,fontSize:15,fontWeight:"700",marginBottom:18},kicker: {color: theme.accent,fontSize:11,fontWeight:"900",letterSpacing:1.5},title: {color: theme.foreground,fontSize: 24, fontWeight: "400", fontFamily: "HoopCheckDisplay",marginTop:5},subtitle: {color: theme.muted,fontSize:14,lineHeight: 18, marginTop: 4},searchRow: {flexDirection:"row",gap: 8, marginTop: 8},input: {flex:1,minWidth:0,height:48,borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border,paddingHorizontal:12,color: theme.foreground,fontSize:14},searchButton: {backgroundColor: theme.button,alignItems:"center",justifyContent:"center",paddingHorizontal:15},searchButtonText: {color: theme.onButton,fontWeight:"900"},count: {color: theme.muted,fontSize: 12, marginTop: 6},list: {padding:10,paddingBottom: 12},card: {flexDirection:"row",alignItems:"center",minHeight:52,paddingVertical:theme.spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth,borderColor: theme.border,gap:10},avatar: {width:44,height:44,alignItems:"center",justifyContent:"center"},avatarText: {color: theme.accentText,fontSize: 31, fontFamily: "HCBarlowCondensed",fontWeight:"900"},cardBody: { flex: 1, minWidth: 0 },playerName: {color: theme.foreground,...theme.type.section},handle: {color: theme.muted,fontSize:12,marginTop:3},meta: {color: theme.muted,fontSize:12,marginTop:2},detail: {color: theme.muted,fontSize:12,marginTop:2},freeAgent: {color: theme.foreground,fontSize:12,fontWeight:"900",marginTop:6},openArrow: {fontSize:24,color: theme.accent,fontWeight:"800"},loader: {marginTop:45},errorBox: {margin:16,padding:14,backgroundColor: theme.errorSurface,borderRadius:10},error: {color: theme.error},retry: {color: theme.accent,fontWeight:"800",marginTop:8},empty: {padding:30,alignItems:"center"},emptyTitle: {color: theme.foreground,fontWeight:"900",fontSize:17},emptyText: {color: theme.muted,textAlign:"center",marginTop:7,lineHeight:20},more: {minHeight:46,alignItems:"center",justifyContent:"center",backgroundColor: theme.button,borderRadius: theme.radius.control,marginTop:4},moreText: {color: theme.onButton,fontWeight:"800"},footer: {color: theme.muted,fontSize:12,lineHeight:18,paddingHorizontal:8,paddingTop:14,textAlign:"center"}
});

