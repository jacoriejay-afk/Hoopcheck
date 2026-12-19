import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { summarizeCareer, careerCountryStamps } from "../src/native/careerSummary";
import { countryFlag } from "../src/countryFlag";
import { careerSpotlightCopy, careerSpotlightCountry } from "../../../lib/career/spotlight";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Button, SectionHeader } from "../src/primitives";
import { Skeleton } from "./Motion";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import type { PlayerViewer } from "../src/native/playerProfiles";
import { readVisibleCareer, CareerConnectionRequired, type CareerStop } from "../src/native/visibleCareer";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { passportStateLabels } from "../src/native/passportEntries.ts";
/** Existing website career contract and RLS; peer players also need an accepted connection. */
export function PlayerCareer({ playerId, viewer, passportOnly = false }: { playerId: string; viewer: PlayerViewer; passportOnly?: boolean }) {
  const t = useEntryTheme(),router=useRouter(),{language}=useNativeLanguage();
  const [revision, setRevision] = useState(0);
  const { account, loading:accountLoading, retry } = useNativeAccount();
  const foreground = useActiveScreen();
  const uid = account?.user.id;
  const role = account?.user.accountType;
  const accountMatches = uid === viewer.id && role === viewer.accountType;
  const scope = JSON.stringify([playerId, viewer.id, viewer.accountType, revision]);
  const [snapshot, setSnapshot] = useState<{ scope: string; rows: CareerStop[]; loading: boolean; error: string; limited: boolean } | null>(null);
  useEffect(() => {
    if (!courtsideFeatures.careerStatistics) return;
    setSnapshot(null);
    if (!foreground || !accountMatches) return;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    async function load() {
      try {
        const result = await readVisibleCareer(supabase, playerId, viewer, controller.signal);
        if (live && !controller.signal.aborted) setSnapshot({ scope, ...result, loading: false, error: "" });
      } catch (error) {
        if (live) setSnapshot({ scope, rows: [], loading: false, error: error instanceof CareerConnectionRequired ? "Connect with this player to view their career history." : "Career history could not be verified. Check your connection and access, then retry.", limited: false });
      } finally { clearTimeout(timer); }
    }
    void load();
    return () => { live = false; controller.abort(); clearTimeout(timer); };
  }, [playerId, viewer.id, viewer.accountType, scope, foreground, accountMatches]);
  if (!courtsideFeatures.careerStatistics) return <View style={{ gap: t.spacing.sm, marginBottom: t.spacing.lg }}><SectionHeader>{passportOnly ? "Career Passport · Countries" : "Career journey"}</SectionHeader><Text style={{ color: t.muted }}>Career history is unavailable in this release.</Text></View>;
  if (!foreground) return null;
  if (!accountMatches && accountLoading) return <View style={{gap:t.spacing.sm}}><Skeleton review /></View>;
  if (!accountMatches) return <View style={{ gap: t.spacing.sm }}><SectionHeader>{passportOnly ? "Career Passport · Countries" : "Career journey"}</SectionHeader><Text style={{ color: t.muted }}>Verify your account to view career history.</Text><Button secondary onPress={retry}>Verify career access</Button></View>;
  const state = snapshot?.scope === scope ? snapshot : { rows: [], loading: true, error: "", limited: false };
  const summary = summarizeCareer(state.rows);
  const stamps = careerCountryStamps(state.rows);
  const suggestion=!passportOnly&&!state.loading&&!state.error&&playerId===uid&&role==="player"&&account?.features.canWriteHoopFeed===true
    ?careerSpotlightCountry(state.rows,countryFlag):null;
  const spotlight=suggestion?careerSpotlightCopy(language,suggestion):null;
  const stampInk = t.dark ? "#FFF1E7" : "#542A20";
  const stampBorder = t.dark ? "#FF995B" : "#B86743";
  const stampPaper = t.dark ? "#262539" : "#FFF9EE";
  return <View style={{ gap: t.spacing.md, marginBottom: t.spacing.xl }}>
    {!passportOnly && !state.loading && !state.error ? <View style={{ gap: t.spacing.sm }}>
      <SectionHeader>HoopMilestones · Career history</SectionHeader>
      <Text style={{ color: t.muted, ...t.type.caption }}>Based on the career records visible to your account. These are not game averages.</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>{[{ label: "Recorded stops", value: summary.stops }, { label: "Teams", value: summary.teams }, { label: "Countries", value: summary.countries }].map(item => <View key={item.label} style={{ flexGrow: 1, minWidth: 88, padding: t.spacing.md, borderRadius: t.radius.control, backgroundColor: t.surface, gap: t.spacing.xs }}><Text style={{ color: t.foreground, ...t.type.title, fontVariant: ["tabular-nums"] }}>{item.value}</Text><Text style={{ color: t.muted, ...t.type.caption }}>{item.label}</Text></View>)}</View>
      {state.limited ? <Text style={{ color: t.muted, ...t.type.caption }}>Showing totals for the first 100 visible career stops.</Text> : null}
    </View> : null}
    {!state.loading && !state.error && stamps.length > 0 ? <View style={{ gap: t.spacing.sm }}>
      <SectionHeader>Career Passport · Countries</SectionHeader>
      <Text style={{ color: t.muted, ...t.type.caption }}>Countries recorded in the career history visible to your account. These are not verified travel or identity records.</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
        {stamps.map(country => {
          const key = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
          const stops = state.rows.filter(stop => key(stop.country || "") === key(country));
          const teams = [...new Set(stops.map(stop => stop.team_name?.trim()).filter(Boolean))];
          const seasons = [...new Set(stops.map(stop => stop.seasons?.trim()).filter(Boolean))];
          return <View key={country} style={{ flexBasis: "46%", flexGrow: 1, minWidth: 120, minHeight: 136, backgroundColor: stampPaper, borderWidth: 2, borderStyle: "dashed", borderColor: stampBorder, borderRadius: 17, padding: 4 }}>
            <View style={{ flex: 1, borderWidth: 1, borderColor: t.dark ? "#714C43" : "#EAD3BD", borderRadius: 11, padding: 8, gap: 5 }}>
              <Text style={{ color: stampInk, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>{countryFlag(country) || "🌍"}  CAREER PASSPORT</Text>
              <Text style={{ color: stampInk, fontFamily: t.type.display.fontFamily, fontSize: 23, lineHeight: 27 }}>{country}</Text>
              <Text style={{ color: stampInk, fontSize: 12, fontWeight: "700" }}>{teams.slice(0, 2).join(" · ")}{teams.length > 2 ? ` +${teams.length - 2} teams` : ""}</Text>
              <Text style={{ color: stampInk, fontSize: 11, fontWeight: "700", marginTop: "auto" }}>{seasons.slice(0, 2).join(" / ") || "Season not listed"}</Text>
              {viewer.id === playerId && stops.some(stop => !stop.is_public) ? <Text style={{ color: stampInk, fontSize: 10 }}>Includes private</Text> : null}
            </View>
          </View>;
        })}
      </View>
    </View> : null}
    {spotlight ? <View style={{gap:t.spacing.sm,padding:t.spacing.md,borderRadius:t.radius.card,backgroundColor:t.surface}}>
      <SectionHeader>{spotlight.title}</SectionHeader>
      <Text style={{color:t.muted,...t.type.body}}>{spotlight.prompt}</Text>
      <Button secondary onPress={()=>router.push({pathname:"/feed",params:{compose:"1"}})}>{spotlight.action}</Button>
    </View> : null}
    {passportOnly && !state.loading && !state.error && stamps.length === 0 ? <><SectionHeader>Career Passport · Countries</SectionHeader><Text style={{ color: t.muted }}>No recorded country stamps are available yet.</Text></> : null}
    {!passportOnly || state.loading || state.error ? <SectionHeader>{passportOnly ? "Career Passport · Countries" : "Career journey"}</SectionHeader> : null}
    {state.loading ? <Skeleton review /> : state.error ? <><Text accessibilityRole="alert" style={{ color: t.muted }}>{state.error}</Text>{state.error.startsWith("Connect with this player")?null:<Button secondary onPress={() => setRevision(value => value + 1)}>Retry career history</Button>}</> : passportOnly ? null : !state.rows.length ? <Text style={{ color: t.muted }}>No career stops are available to display. Playing history is supplied by the player.</Text> : state.rows.map((stop, index) => <View key={stop.id} style={{ flexDirection: "row", gap: t.spacing.md }}>
      <View style={{ width: 28, alignItems: "center", borderLeftWidth: 2, borderLeftColor: t.border }}><Text style={{ color: t.accent, ...t.type.caption }}>{String(index + 1).padStart(2, "0")}</Text></View>
      <View style={{ flex: 1, padding: t.spacing.lg, backgroundColor: "transparent", borderRadius: 0, gap: t.spacing.sm }}><Text style={{ color: t.accent, ...t.type.caption }}>{stop.seasons} · {passportStateLabels["self-reported"]}</Text><Text style={{ color: t.foreground, ...t.type.section }}>{stop.team_name}</Text><Text style={{ color: t.muted }}>{[stop.league_name, stop.country, stop.position].filter(Boolean).join(" · ")}</Text>{viewer.id === playerId ? <Text style={{ color: t.muted, ...t.type.caption }}>{stop.is_public ? "Public career stop" : "Private career stop · visible to you"}</Text> : null}</View>
    </View>)}
  </View>;
}
