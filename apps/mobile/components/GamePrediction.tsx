import { countLabel } from "../src/native/countCopy.ts";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { withGamePredictionSession, gamePredictionTransport } from "../src/native/gamePredictionSession";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {formatNativeNumber} from "../src/native/languageFormat";
import { useEntryTheme } from "../src/theme";
import { requireOnline } from "../src/native/network";
import { pickGameWinner, readPrediction, predictionMatchupReady, type LiveGame, type Prediction } from "../src/native/liveGames";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";

type PredictionProps = { game: LiveGame; userId: string; homeName: string; awayName: string; active: boolean };
export function GamePrediction(props: PredictionProps) {
  return <PredictionSurface key={JSON.stringify([props.userId,props.game.id,props.game.team_id,props.game.opponent_team_id,props.active])} {...props}/>;
}
function PredictionSurface({game,userId,homeName,awayName,active}:PredictionProps) {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const scope = `${userId}:${game.id}`;
  const [snapshot, setSnapshot] = useState<{ scope: string; data: Prediction } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingPick,setPendingPick]=useState<string|null>(null);
  const [needsReadback,setNeedsReadback]=useState(false);
  const pending = useRef<AbortController | null>(null);
  const polling = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    mounted.current = true;
    const subscription = supabase.auth.onAuthStateChange(event => {
      if (event === "INITIAL_SESSION") return;
      generation.current++;
      polling.current?.abort(); polling.current = null;
      pending.current?.abort(); pending.current = null;
      setSnapshot(null); setBusy(false); setPendingPick(null);setNeedsReadback(false); setMessage(""); setRevision(value => value + 1);
    });
    return () => {
      mounted.current = false; generation.current++;
      polling.current?.abort(); pending.current?.abort();
      subscription.data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    let valid = true;
    const refresh = async () => {
      setNow(Date.now());
      if (polling.current || pending.current) return;
      const controller = new AbortController(); polling.current = controller;
      const epoch = generation.current, timer = setTimeout(() => controller.abort(), 15000);
      const current = () => valid && mounted.current && generation.current === epoch && polling.current === controller;
      try {
        await awaitAbortable(() => requireOnline(), controller.signal, "Predictions could not load.");
        const prediction = await withGamePredictionSession(() => supabase.auth.getSession(), userId, controller.signal, token => readPrediction(origin, token, game.id, gamePredictionTransport(firstPartyJsonFetch, controller.signal)));
        if (current() && !controller.signal.aborted) { setSnapshot({ scope, data: prediction });setNeedsReadback(false); }
      } catch { if (current()) setNeedsReadback(true); }
      finally { clearTimeout(timer); if (polling.current === controller) polling.current = null; }
    };
    void refresh(); const timer = setInterval(() => void refresh(), 15000);
    return () => { valid = false; clearInterval(timer); polling.current?.abort(); polling.current = null; };
  }, [active, game.id, game.status, game.home_score, game.away_score, userId, scope, revision]);
  const data = active && snapshot?.scope === scope ? snapshot.data : null;
  const tip = Date.parse(game.scheduled_at || "");
  useEffect(() => {
    if (!active || !Number.isFinite(tip)) return;
    const remaining = tip - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining + 10, 2147483647));
    return () => clearTimeout(timer);
  }, [active, tip]);
  const teams = [{ id: game.team_id, name: homeName, side: "Home" }, { id: game.opponent_team_id, name: awayName, side: "Away" }];
  const bothMapped = predictionMatchupReady(game);
  const visiblePick=data?(pendingPick??data.my_pick):null;
  const locked = !active || !data || needsReadback || data.locked || !bothMapped || game.status !== "scheduled" || !Number.isFinite(tip) || now >= tip;
  async function pick(teamId: string, pressedAt: number) {
    if (locked || pending.current || data?.my_pick===teamId || !teams.some(team => team.id === teamId) || pressedAt >= tip) return;
    polling.current?.abort(); polling.current = null;
    const controller = new AbortController(); pending.current = controller;
    const epoch = generation.current, timer = setTimeout(() => controller.abort(), 15000);
    const current = () => mounted.current && generation.current === epoch && pending.current === controller;
    setPendingPick(teamId);setBusy(true); setMessage("");
    try {
      await awaitAbortable(() => requireOnline(), controller.signal, "Pick could not be confirmed.");
      const saved = await withGamePredictionSession(() => supabase.auth.getSession(), userId, controller.signal, async (token, verify) => {
        const transport = gamePredictionTransport(firstPartyJsonFetch, controller.signal);
        if (Date.now() >= tip) throw Error("Picks are locked at tip-off.");
        await pickGameWinner(origin, token, game.id, teamId, transport);
        await verify();
        const result = await readPrediction(origin, token, game.id, transport);
        if (result.my_pick !== teamId) throw Error("Pick could not be confirmed. Check your selection before retrying.");
        return result;
      });
      if (current() && !controller.signal.aborted) { setSnapshot({ scope, data: saved }); setMessage("Pick saved. You can change it until tip-off."); }
    } catch (failure) { if (current()) { setMessage(failure instanceof Error ? failure.message : "Pick could not be confirmed.");setNeedsReadback(true);setRevision(value => value + 1); } }
    finally { clearTimeout(timer); if (pending.current === controller) { pending.current = null; if (mounted.current && generation.current === epoch) {setPendingPick(null);setBusy(false);} } }
  }
  return <View style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 21, fontWeight: "800" }}>Pick the winner</Text>
    <Text style={{ color: theme.muted }}>{!bothMapped ? "Predictions unavailable until both teams are verified." : !data ? "Verifying predictions…"  : needsReadback ? "Checking your current pick before you can change it." : locked ? "Picks are closed for this game." : "One pick per game. Change it until tip-off."}</Text>
    {teams.map(team => <Pressable key={team.side} accessibilityRole="button" aria-pressed={Boolean(team.id && visiblePick === team.id)} accessibilityState={{ selected: Boolean(team.id && visiblePick === team.id), disabled: locked || busy }} disabled={locked || busy} onPress={() => { if(team.id) void pick(team.id, Date.now()); }} style={{ minHeight: 48, padding: 12, borderRadius: theme.radius.control, backgroundColor: Boolean(team.id && visiblePick === team.id) ? theme.accentSurface : theme.chip }}><Text style={{ color: theme.foreground }}>{team.name || team.side + " team"}{Boolean(team.id && visiblePick === team.id) ? pendingPick ? " · Saving…" : " ✓ Your pick" : ""}</Text></Pressable>)}
    {data?.results ? <Text style={{ color: theme.foreground }}>{formatNativeNumber(language,data.results.winner_percent)}% picked the winner · {formatNativeNumber(language,data.results.correct_picks)} correct of {formatNativeNumber(language,data.results.total_picks)}</Text> : data ? <Text style={{color:theme.muted}}>{formatNativeNumber(language,data.total_picks)} {countLabel(data.total_picks,"pick","picks")}</Text> : null}
    {pendingPick?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Saving pick…</Text>:null}
    {needsReadback&&!busy?<Pressable accessibilityRole="button" onPress={()=>setRevision(value=>value+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent}}>Check current pick</Text></Pressable>:null}
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{message}</Text> : null}
  </View>;
}
