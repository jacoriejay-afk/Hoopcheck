import { useEditorialType } from "../src/editorialType";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { fixtureScheduleState } from "../../../lib/game-schedule";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { LinearGradient } from "expo-linear-gradient";
import { EntityArtwork } from "./EntityArtwork";
import { useEntryTheme } from "../src/theme";
import type { LiveGame, GameTeam } from "../src/native/liveGames";
import { gameDisplayState, providerReceiptLabel, nativeScoreDisplay, recentScoreMotion } from "../src/native/gameFreshness";

/**
 * Short, one-shot pulse only when a previously rendered LIVE score changes.
 * Initial loads, final/scheduled games, missing scores and Reduce Motion stay still.
 * No guessed score, animation timer, subscription or data-status change.
 */
function ScoreValue({ gameId, name, score, live, color, fontSize, fontFamily }: {
  gameId: string; name: string; score: number | null; live: boolean; color: string; fontSize: number; fontFamily?: string;
}) {
  const reduced = useMotionSetting();
  const previous = useRef<{ gameId: string; score: number | null; live: boolean } | null>(null);
  const scale = useSharedValue(1);
  useEffect(() => {
    const last = previous.current;
    previous.current = { gameId, score, live };
    cancelAnimation(scale);
    if (reduced || !live || !last?.live || last.gameId !== gameId || last.score == null || score == null || last.score === score) {
      scale.set(1);
      return;
    }
    scale.set(withSequence(
      withTiming(1.12, { duration: 140 }),
      withSpring(1, motion.spring),
    ));
    return () => cancelAnimation(scale);
  }, [gameId, score, live, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.Text selectable accessibilityLabel={`${name}: ${score == null ? "score not reported" : score}`}
    style={[{ color, fontSize, fontFamily, fontWeight: "700", letterSpacing: -.6, fontVariant: ["tabular-nums"] }, animated]}>
    {score ?? "—"}
  </Animated.Text>;
}

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** A decorative travelling orange highlight; never determines game status. */
function LiveBorder({ width, height, running }: { width: number; height: number; running: boolean }) {
  const theme = useEntryTheme();
  const phase = useSharedValue(0);
  const radius = 10;
  const perimeter = Math.max(1, 2 * (width + height - 4) - (8 - 2 * Math.PI) * radius);
  useEffect(() => {
    cancelAnimation(phase);
    phase.set(0);
    if (running) phase.set(withRepeat(withTiming(1, { duration: 2800, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(phase);
  }, [running, phase]);
  const travel = useAnimatedProps(() => ({ strokeDashoffset: -phase.get() * perimeter }));
  const geometry = { x: 1, y: 1, width: Math.max(0, width - 2), height: Math.max(0, height - 2), rx: radius, fill: "none" as const };
  if (width < 24 || height < 24) return null;
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height}>
      <Rect {...geometry} stroke={theme.accent} strokeWidth={1} strokeOpacity={0.24} />
      {running ? <>
        <AnimatedRect {...geometry} stroke={theme.accent} strokeOpacity={0.32} strokeWidth={2} strokeLinecap="round" strokeDasharray={[perimeter * 0.24, perimeter * 0.76]} animatedProps={travel} />
        <AnimatedRect {...geometry} stroke={theme.accent} strokeOpacity={0.7} strokeWidth={2} strokeLinecap="round" strokeDasharray={[perimeter * 0.13, perimeter * 0.87]} animatedProps={travel} />
        <AnimatedRect {...geometry} stroke={theme.accentSoft} strokeWidth={2} strokeLinecap="round" strokeDasharray={[perimeter * 0.06, perimeter * 0.94]} animatedProps={travel} />
      </> : <Rect {...geometry} stroke={theme.accent} strokeWidth={1.5} strokeOpacity={0.75} />}
    </Svg>
  </View>;
}

/** Same score hierarchy in Home, league groups and game detail. Null is never zero. */
export function Scoreboard({ game, teams, checkedAtMs, nowMs, featured = false, active = false, scheduleOnly = false }: { game: LiveGame; teams: Record<string, GameTeam>; checkedAtMs?: number; nowMs?: number; featured?: boolean; active?: boolean; scheduleOnly?: boolean }) {
  const t = useEntryTheme();
  const state = gameDisplayState(game, nowMs, checkedAtMs);
  const display = nativeScoreDisplay(game, nowMs);
  const live = state.isLive && !display.warning;
  const motionLive = active && live && recentScoreMotion(game.score_updated_at, nowMs);
  const reduced = useMotionSetting();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const showBorder = featured && live;
  const host = teams[game.team_id];
  const visitor = teams[game.opponent_team_id || ""];
  const home = host?.name || "Home team";
  const away = visitor?.name || game.opponent_name || "Opponent";
  if (scheduleOnly) return <GameFixtureCard game={game} teams={teams} nowMs={nowMs} featured={featured}/>;
  return <View onLayout={featured ? ({ nativeEvent: { layout } }) => setSize(previous => previous.width === layout.width && previous.height === layout.height ? previous : { width: layout.width, height: layout.height }) : undefined} style={{ gap: featured ? 11 : 8, borderLeftWidth: live && !showBorder ? 3 : 0, borderLeftColor: t.button, padding: featured ? 15 : 6, borderRadius: featured ? 12 : 0, backgroundColor: featured ? t.surface : "transparent", overflow: "hidden" }}>
    {featured ? <LinearGradient pointerEvents="none" colors={t.dark?["#252525","#171717",live?"#382015":"#1B1B1B"]:["#FFFFFF","#F7F7F5",live?"#FFEEE3":"#F7F7F5"]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/> : null}
    {showBorder ? <LiveBorder width={size.width} height={size.height} running={motionLive && !reduced} /> : null}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm, alignItems: "center" }}>
      <View style={{ backgroundColor: live ? t.accentSurface : t.chip, paddingHorizontal: t.spacing.sm, paddingVertical: t.spacing.xs, borderRadius: 7 }}><Text style={{ color: live ? t.accent : t.onChip, ...t.type.caption, fontWeight: "700" }}>{display.warning && state.isLive ? "Awaiting score update" : state.label}{live && display.showPeriod && game.period_label ? ` · ${game.period_label}` : ""}</Text></View>
      <Text style={{ color: t.muted, ...t.type.caption }}>{game.scheduled_at && Number.isFinite(Date.parse(game.scheduled_at)) ? new Date(game.scheduled_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Tip-off not confirmed"}</Text>
    </View>
    {([{ name: home, score: display.homeScore, logo: host?.logo_url, bg: host?.logo_bg }, { name: away, score: display.awayScore, logo: visitor?.logo_url, bg: visitor?.logo_bg }]).map((team, index) => <View key={index} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <EntityArtwork name={team.name} kind="teams" size={featured ? 40 : 32} logoUrl={team.logo} logoBg={team.bg} />
      <Text style={{ flex: 1, minWidth: 0, color: t.foreground, ...t.type.section }}>{team.name}</Text>
      <ScoreValue gameId={game.id} name={team.name} score={team.score} live={motionLive} color={t.foreground} fontSize={featured ? 36 : 28} fontFamily={featured?t.type.display.fontFamily:t.type.ui.fontFamily} />
    </View>)}
    {display.homeScore == null || display.awayScore == null ? <Text style={{ color: t.muted, ...t.type.caption }}>Score not reported</Text> : null}
    {game.status === "live" ? <Text style={{ color: t.muted, ...t.type.caption }}>{providerReceiptLabel(game.score_updated_at, nowMs)}</Text> : null}
    {display.sourceLabel ? <Text style={{ color: t.muted, ...t.type.caption }}>{display.sourceLabel}</Text> : null}
    {display.warning ? <Text accessibilityRole="alert" style={{ color: t.muted, ...t.type.caption }}>{display.warning}</Text> : null}
    {state.needsVerification ? <Text style={{ color: t.muted, ...t.type.caption }}>{display.homeScore != null && display.awayScore != null ? "Last reported score · " : ""}Provider status not verified. Results may be delayed.</Text> : null}
  </View>;
}

/** Shared schedule-only fixture card for Home, lists and room deep links. */
export function GameFixtureCard({game,teams,nowMs,featured=false,compact=false,asphalt=false}:{
  game:LiveGame;teams:Record<string,GameTeam>;checkedAtMs?:number;nowMs?:number;featured?:boolean;active?:boolean;compact?:boolean;asphalt?:boolean;
}) {
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const [firstRenderedAt]=useState(()=>Date.now());
  const fixture=fixtureScheduleState(game,nowMs??firstRenderedAt);
  const teamsInGame=[teams[game.team_id]??{name:"Home team",logo_url:null,logo_bg:null},
    teams[game.opponent_team_id??""]??{name:game.opponent_name||"Opponent",logo_url:null,logo_bg:null}];
  const type=useEditorialType();
  const time=Number.isFinite(fixture.tipoff)?new Date(fixture.tipoff).toLocaleString(language, {month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}):"Tip-off not confirmed";
  if(asphalt) {
    const validTime = Number.isFinite(fixture.tipoff);
    const clock = validTime ? new Date(fixture.tipoff).toLocaleTimeString(language, {hour:"numeric", minute:"2-digit"}) : "—";
    const matchup = `${teamsInGame[0].name} vs ${teamsInGame[1].name}`;
    return <View testID="scheduled-game-card" style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:12,padding:10,minHeight:65}}>
      <View style={{borderEndColor:theme.border,borderEndWidth:1,paddingEnd:10}}>
        <Text accessible={false} style={{...type("numbers",clock),color:theme.accentText}}>{clock}</Text>
        <Text style={{...theme.type.caption,color:theme.muted}}>{fixture.label}</Text>
      </View>
      <View style={{flex:1,minWidth:126}}>
        <Text style={{...type("section",matchup),fontSize:17,lineHeight:23,color:theme.foreground}}>{matchup}</Text>
        <Text style={{...theme.type.caption,color:theme.muted}}>{time}{fixture.changed&&validTime?" · Original time":""}</Text>
      </View>
    </View>;
  }
  if(compact)return <View testID="scheduled-game-card" style={{gap:4,padding:10,borderRadius:16,backgroundColor:theme.surface}}>
    <Text style={{color:theme.foreground,...theme.type.section}}>{teamsInGame[0].name} vs {teamsInGame[1].name}</Text>
    <Text style={{color:theme.muted,...theme.type.caption}}>{fixture.label} · {time}{fixture.changed&&Number.isFinite(fixture.tipoff)?" · Original time":""}</Text>
  </View>;
  return <View testID="scheduled-game-card" style={{gap:9,padding:featured?14:8,borderRadius:16,backgroundColor:featured?theme.surface:"transparent"}}>
    <Text style={{color:theme.accentText,...theme.type.caption}}>{fixture.label}</Text>
    <Text style={{color:theme.muted,...theme.type.caption}}>{time}{fixture.changed&&Number.isFinite(fixture.tipoff)?" · Original time":""}</Text>
    {teamsInGame.map((team,index)=><View key={index} style={{flexDirection:"row",alignItems:"center",gap:8}}>
      <EntityArtwork name={team.name} kind="teams" size={featured?38:30} logoUrl={team.logo_url} logoBg={team.logo_bg}/>
      <Text style={{flex:1,minWidth:0,color:theme.foreground,...theme.type.section}}>{team.name}</Text>
    </View>)}
  </View>;
}
