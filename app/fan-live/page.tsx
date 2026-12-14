"use client";
import { getEffectiveMembership } from "../../lib/billing/client-membership";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FanBasketballSideSwitch from "../../components/FanBasketballSideSwitch";
import { useFanBasketballSide } from "../../components/FanBasketballSideSwitch";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import { GAME_CHAT_OPEN_EARLY_MINUTES, getGameAvailability, isGameChatOpen, formatPregameCountdown, formatViewerLocalTime } from "../../lib/game-availability";
import { gameRoomBadge, getLiveGameStatusPresentation, readWithScoreTimestamp } from "../../lib/live-game-status";
import "./fan-live.css";
import "../game-predictions.css";
import ArenaSelfCheckinPanel from "../../components/ArenaSelfCheckinPanel";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import { isUuid } from "../../lib/arena-checkin";
import GameWinnerPrediction from "../../components/GameWinnerPrediction";
import TeamLogo from "../../components/TeamLogo";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";
import { readGameRoom, reportGameMessage, setGameChatControl } from "../../apps/mobile/src/native/liveGames";

type Game = { id:string; team_id:string; opponent_team_id:string|null; opponent_name:string; status:string; home_score:number|null; away_score:number|null; started_at:string|null; ends_at:string|null; scheduled_at:string|null; league_name:string|null; country:string|null; period_label:string|null; score_updated_at?:string|null };
type Team = { id:string; name:string; logo_url?:string|null; logo_bg?:"transparent"|"light"|"dark"|null };
type ChatMessage = { id:string; body:string; created_at:string; user_id:string; pending?:boolean; failed?:boolean };
type Profile = { display_name:string|null; avatar_url:string|null };

const initials = (name:string) => name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase() || "HC";
const renderTeamLogo = (team:Team|null|undefined) => <TeamLogo name={team?.name||"Team"} logoUrl={team?.logo_url} logoBg={team?.logo_bg} size={44} className="hc-live-team-logo" />;

// Use the same 60-minute pregame / 2-hour verified postgame lifecycle as
// the main directory. Database RLS remains authoritative for message writes.
const gameFields = "id,team_id,opponent_team_id,opponent_name,status,home_score,away_score,started_at,ends_at,scheduled_at,league_name,country,period_label" as const;
const roomFields = (withTimestamp: boolean): typeof gameFields | `${typeof gameFields},score_updated_at` =>
  withTimestamp ? `${gameFields},score_updated_at` : gameFields;
const POSTGAME_CHAT_ENABLED = process.env.NEXT_PUBLIC_LIVE_POSTGAME_CHAT_ENABLED==="true";
const roomOpen = (game:Game, now=new Date()) => isGameChatOpen({
  status:game.status, scheduledAt:game.scheduled_at, startedAt:game.started_at, endsAt:game.ends_at, now
}, POSTGAME_CHAT_ENABLED);

const canPostToRoom = (game:Game, now=new Date()) => {
  const status=getLiveGameStatusPresentation(game,now);
  return !status.isUnverified && roomOpen(game,now) &&
    (!status.isVerifiedFinal || process.env.NEXT_PUBLIC_LIVE_POSTGAME_CHAT_ENABLED==="true");
};

export default function FanLivePage() {
  const [games,setGames]=useState<Game[]>([]);
  const [roomSearch,setRoomSearch]=useState("");
  const [teams,setTeams]=useState<Record<string,Team>>({});
  const [selected,setSelected]=useState<Game|null>(null);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [profiles,setProfiles]=useState<Record<string,Profile>>({});
  const [body,setBody]=useState("");
  const [loading,setLoading]=useState(true);
  const [allowed,setAllowed]=useState(false);
  const [chatEnabled,setChatEnabled]=useState(false);
  const [userId,setUserId]=useState<string|null>(null);
  const [accountType,setAccountType]=useState("");
  const [sending,setSending]=useState(false);
  const [message,setMessage]=useState("");
  const [gamesLoadError,setGamesLoadError]=useState(false);
  const [presenceSample,setPresenceSample]=useState<{gameId:string;count:number;observedAt:number}|null>(null);
  const [roomPresenceCounts,setRoomPresenceCounts]=useState<Record<string,number>>({});
  const [roomPresenceObservedAt,setRoomPresenceObservedAt]=useState<number|null>(null);
  const [gameStream,setGameStream]=useState<"connecting"|"live"|"fallback">("connecting");
  const [chatStream,setChatStream]=useState<"connecting"|"live"|"fallback">("connecting");
  const [chatHistoryState,setChatHistoryState]=useState<"checking"|"available"|"failed">("checking");
  const [sessionRevision,setSessionRevision]=useState(0);
  const sessionEpoch=useRef(0);
  const requestOwner=useRef<string|null>(null);
  const chatRefresh=useRef<(() => void)|null>(null);
  const [serverRoomOpen,setServerRoomOpen]=useState<{gameId:string;open:boolean}|null>(null);
  const [mutedUsers,setMutedUsers]=useState<Set<string>>(new Set());
  const [blockedUsers,setBlockedUsers]=useState<Set<string>>(new Set());
  const [reporting,setReporting]=useState<string|null>(null);
  const [reportReason,setReportReason]=useState("harassment");
  const [reportDetails,setReportDetails]=useState("");
  const [clock,setClock]=useState(()=>new Date());
  const basketballSide = useFanBasketballSide();
  const pathname = usePathname();
  const roomId = pathname?.match(/^\/fan-live\/room\/([0-9a-f-]{36})\/?$/i)?.[1] || null;
  const inRoom = Boolean(pathname?.startsWith("/fan-live/room/"));
  const scrollRef = useRef<HTMLDivElement|null>(null);
  const activeRoomRef = useRef<string|null>(null);
  const activeRoomOwner=useRef<string|null>(null);
  const composerRef = useRef<HTMLInputElement|null>(null);
  const followLatestRef = useRef(true);
  const sendingRef = useRef(false);

  const load = useCallback(async (showLoader=false) => {
    if(showLoader) setLoading(true);
    const epoch=sessionEpoch.current;
    const {data:{session}}=await supabase.auth.getSession();
    if(epoch!==sessionEpoch.current)return;
    const user=session?.user;
    const stillCurrent=()=>epoch===sessionEpoch.current&&requestOwner.current===user?.id;
    if(requestOwner.current!==user?.id)requestOwner.current=user?.id??null;
    if(!user){setUserId(null);setAccountType("");setAllowed(false);setChatEnabled(false);setGames([]);setSelected(null);setRoomPresenceCounts({});setRoomPresenceObservedAt(null);setPresenceSample(null);setLoading(false);return;}
    setUserId(user.id);
    const [{data:profile},{data:subscription,error:membershipError},{data:isAdmin}] = await Promise.all([
      supabase.from("profiles").select("account_type").eq("id",user.id).maybeSingle(),
      getEffectiveMembership(user.id),
      supabase.rpc("is_current_user_admin_or_moderator")
    ]);
    if (!stillCurrent()) return;
    if (membershipError) { setAllowed(false); setChatEnabled(false); setGames([]); setSelected(null); setRoomPresenceCounts({}); setRoomPresenceObservedAt(null); setPresenceSample(null); setLoading(false); setMessage("Membership could not be verified. Refresh to retry; your billing has not changed."); return; }
    setAccountType(profile?.account_type || "");
    const entitlements = getHoopCheckEntitlements({ accountType: profile?.account_type, subscription, isAdmin: isAdmin === true });
    const fanCanChat = profile?.account_type === "fan" && entitlements.canUseLiveGameChat;
    const playerCanChat = profile?.account_type === "player" && entitlements.canUseLiveGameChat;
    const moderatorCanChat = entitlements.canUseLiveGameChat && isAdmin === true;
    const playerCanPredict = profile?.account_type === "player";
    setChatEnabled(Boolean(fanCanChat || playerCanChat || moderatorCanChat));
    setAllowed(Boolean(fanCanChat || playerCanChat || moderatorCanChat || playerCanPredict));
    if (!fanCanChat && !playerCanChat && !moderatorCanChat && !playerCanPredict) {
      setGames([]); setSelected(null); setLoading(false); return;
    }
    // Keep the room list focused on current fixtures; historical provider rows are retained in the database for reconciliation.
    const recentWindowStart = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
    const gameResult = profile?.account_type === "player" && !playerCanChat
      ? await fetch("/api/game-predictions?mode=games", { headers: { Authorization: "Bearer " + (session?.access_token || "") }, cache: "no-store" })
          .then(async response => { const json = await response.json(); return { data: json.games || [], error: response.ok ? null : new Error("player-game-list-unavailable") }; })
      : await readWithScoreTimestamp(withTimestamp => supabase.from("fan_live_games").select(roomFields(withTimestamp)).in("status",["scheduled","live","final","finished","cancelled","postponed","abandoned"]).gte("scheduled_at",recentWindowStart).order("scheduled_at",{ascending:true,nullsFirst:false}).limit(500));
    // Resolve direct links by their exact game ID. A current game can sit
    // outside a seven-day list or beyond the 500-row discovery limit.
    // RLS still applies: only eligible viewers can fetch protected game rows.
    const directRoomResult = roomId && (fanCanChat || playerCanChat || moderatorCanChat)
      ? await readWithScoreTimestamp(withTimestamp => supabase.from("fan_live_games")
          .select(roomFields(withTimestamp)).eq("id",roomId).maybeSingle())
      : null;
    if (!stillCurrent()) return;
    setGamesLoadError(Boolean(gameResult.error && !directRoomResult?.data));
    if(gameResult.error) setMessage("Game updates are temporarily unavailable. Reconnecting…");
    const rawList=(gameResult.data||[]) as unknown as Game[];
    const rawGames=directRoomResult?.data
      ? Array.from(new Map([...rawList,directRoomResult.data as unknown as Game].map(game=>[game.id,game])).values())
      : rawList;
    const candidateIds=Array.from(new Set(rawGames.flatMap(g=>[g.team_id,g.opponent_team_id].filter((x):x is string=>Boolean(x)))));
    const [{data:sideRows},{data:womensSideRows}]=await Promise.all([
      candidateIds.length
        ? supabase.from("teams").select("id").in("id",candidateIds).eq("basketball_type",basketballSide==="womens"?"womens":"mens")
        : Promise.resolve({data:[] as {id:string}[]}),
      (basketballSide==="womens" || Boolean(roomId)) && candidateIds.length
        ? supabase.from("womens_teams").select("id").in("id",candidateIds)
        : Promise.resolve({data:[] as {id:string}[]}),
    ]);
    if (!stillCurrent()) return;
    const sideIds=new Set([...(sideRows||[]),...(womensSideRows||[])].map((row:any)=>row.id));
    // A fixture belongs to the selected basketball side whether that side is stored
    // as the home team or the opponent; do not silently drop away-team women's games.
    const staleScheduledCutoff=Date.now()-4*60*60_000;
    const next=rawGames.filter(g=>{
      // Deep links must open their original game even when the viewer last browsed the opposite basketball side.
      if(!sideIds.has(g.team_id)&&!sideIds.has(g.opponent_team_id||"")&&g.id!==roomId)return false;
      // A scheduled fixture several hours past tip-off is not evidence of a live game.
      // Hide it until the provider confirms the result; never fabricate a final score.
      if(g.id!==roomId && g.status==="scheduled"&&g.scheduled_at){
        const tipoff=Date.parse(g.scheduled_at);
        if(Number.isFinite(tipoff)&&tipoff<staleScheduledCutoff)return false;
      }
      return true;
    });
    setGames(next);
    if (fanCanChat || playerCanChat || moderatorCanChat) {
      const freshAfter=new Date(Date.now()-75_000).toISOString();
      const observedAt=Date.now();
      const {data:present,error:presenceError,count:presenceTotal}=await supabase.from("fan_live_chat_presence")
        .select("game_id,user_id",{count:"exact"}).gte("last_seen_at",freshAfter).limit(2000);
      if (!stillCurrent()) return;
      const complete=!presenceError&&present!==null&&presenceTotal===present.length;
      const counts:Record<string,number>={};
      const seen=new Set<string>();
      for(const row of complete?(present||[]):[]){
        const key=row.game_id+":"+row.user_id;
        if(seen.has(key))continue;
        seen.add(key);counts[row.game_id]=(counts[row.game_id]||0)+1;
      }
      setRoomPresenceCounts(counts);setRoomPresenceObservedAt(complete?observedAt:null);
    } else {setRoomPresenceCounts({});setRoomPresenceObservedAt(null);}
    const ids=Array.from(new Set(next.flatMap(g=>[g.team_id,g.opponent_team_id].filter((x):x is string=>Boolean(x)))));
    const [{data:teamRows},{data:womensTeamRows}]=await Promise.all([
      ids.length?supabase.from("teams").select("id,name,logo_url,logo_bg").in("id",ids):Promise.resolve({data:[] as Team[]}),
      (basketballSide==="womens" || Boolean(roomId)) && ids.length?supabase.from("womens_teams").select("id,name,logo_url,logo_bg").in("id",ids):Promise.resolve({data:[] as Team[]}),
    ]);
    if (!stillCurrent()) return;
    setTeams(Object.fromEntries([...(teamRows||[]),...(womensTeamRows||[])].map((t:Team)=>[t.id,t])));
    // A room URL must resolve to that exact game; never fall back to a different match.
    setSelected(roomId ? next.find(g=>g.id===roomId) || null : null);
    setClock(new Date()); setLoading(false);
  },[basketballSide,roomId,sessionRevision]);

  const loadMessages=useCallback(async(gameId:string,owner:string,epoch:number)=> {
    const current=()=>activeRoomRef.current===gameId&&activeRoomOwner.current===owner&&sessionEpoch.current===epoch;
    try {
      const room=await readGameRoom(supabase,gameId,owner,{includeClosedHistory:true,includeAvatars:true});
      if(!current())return false;
      setMutedUsers(new Set(room.controls.filter(x=>x.is_muted).map(x=>x.target_user_id)));
      setBlockedUsers(new Set(room.controls.filter(x=>x.is_blocked).map(x=>x.target_user_id)));
      setProfiles(Object.fromEntries(Object.entries(room.names).map(([id,name])=>[id,{display_name:name,avatar_url:room.avatars[id]??null}])));
      setMessages(previous=>{
        const byId=new Map<string,ChatMessage>(room.messages.map(x=>[x.id,x]));
        for(const local of previous) if(local.user_id===owner&&(local.pending||local.failed)&&!byId.has(local.id))byId.set(local.id,local);
        return Array.from(byId.values()).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id.localeCompare(b.id)).slice(-200);
      });
      setChatHistoryState("available");
      return true;
    } catch {
      if(current()){setChatHistoryState("failed");setMessages(previous=>previous.filter(item=>item.user_id===owner&&(item.pending||item.failed)));setProfiles({});}
      return false;
    }
  },[]);

  const refreshPresence=useCallback(async(gameId:string,owner:string)=>{
    const epoch=sessionEpoch.current;
    const {data,error:sessionError}=await supabase.auth.getSession();
    if(sessionError||data.session?.user.id!==owner||activeRoomOwner.current!==owner||activeRoomRef.current!==gameId||sessionEpoch.current!==epoch)return;
    const bearer="Bearer "+data.session.access_token;
    const freshAfter=new Date(Date.now()-75_000).toISOString();
    const observedAt=Date.now();
    const {count,error}=await supabase.from("fan_live_chat_presence").select("user_id",{count:"exact",head:true}).eq("game_id",gameId).gt("last_seen_at",freshAfter).setHeader("Authorization",bearer);
    if(activeRoomRef.current===gameId&&activeRoomOwner.current===owner&&sessionEpoch.current===epoch)
      setPresenceSample(current=>current?.gameId===gameId&&current.observedAt>observedAt?current:error||count===null?null:{gameId,count,observedAt});
  },[]);

  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange(event=>{
      if(event==="INITIAL_SESSION")return;
      sessionEpoch.current++;
      requestOwner.current=null; activeRoomOwner.current=null; activeRoomRef.current=null;
      setUserId(null); setChatEnabled(false); setAllowed(false);setSelected(null);setMessages([]);setProfiles({});setServerRoomOpen(null);
      setPresenceSample(null);setRoomPresenceCounts({});setRoomPresenceObservedAt(null);setChatHistoryState("checking");
      setSessionRevision(value=>value+1);
    });
    return()=>{sessionEpoch.current++;data.subscription.unsubscribe();};
  },[]);
  useEffect(()=>{void load(true);},[load]);
  useEffect(()=>{
    // Preserve older links sent by notifications and installed native clients.
    if(inRoom || typeof window==="undefined")return;
    const oldId=new URLSearchParams(window.location.search).get("gameId");
    if(oldId && /^[0-9a-f-]{36}$/i.test(oldId))window.location.replace("/fan-live/room/"+encodeURIComponent(oldId));
  },[inRoom]);
  useEffect(()=>{
    activeRoomRef.current=selected?.id||null;
    activeRoomOwner.current=userId;
    followLatestRef.current=true;
    setMessages([]);setProfiles({});setPresenceSample(null);setReporting(null);setMessage("");setBody("");setSending(false);setChatHistoryState("checking");
  },[selected?.id,userId]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{setClock(new Date());void load();},20_000);
    const onVisible=()=>{if(document.visibilityState==="visible"){setClock(new Date());void load();}};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
  },[load]);

  // Score/status records come from the provider-backed database. Supabase
  // Realtime updates the directory as soon as an ingest commits; the 20s
  // refresh above remains the fallback if a websocket is interrupted.
  useEffect(()=>{
    const channel=supabase.channel("fan-live-directory-game-updates")
      .on("postgres_changes",{event:"*",schema:"public",table:"fan_live_games"},()=>{void load();})
      .subscribe(status=>{
        if(status==="SUBSCRIBED")setGameStream("live");
        else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")setGameStream("fallback");
      });
    return()=>{void supabase.removeChannel(channel);};
  },[load]);

  // Postgres owns room opening/closing; UI eligibility alone must never
  // suggest a message can be sent if the server-side room guard denies it.
  useEffect(()=>{
    if(!selected?.id||!chatEnabled||!roomOpen(selected,clock)){setServerRoomOpen(null);return;}
    const gameId=selected.id;
    let current=true;
    void supabase.rpc("fan_live_chat_room_open",{p_game_id:gameId}).then(({data,error})=>{
      if(current)setServerRoomOpen({gameId,open:!error&&data===true});
    });
    return()=>{current=false;};
  },[selected?.id,selected?.status,selected?.ends_at,chatEnabled,clock]);

  useEffect(()=>{
    if(!selected||!chatEnabled||!userId||serverRoomOpen?.gameId!==selected.id||serverRoomOpen.open!==true)return;
    let stopped=false, inFlight=false;
    const gameId=selected.id, owner=userId, epoch=sessionEpoch.current;
    const current=()=>!stopped&&activeRoomRef.current===gameId&&activeRoomOwner.current===owner&&epoch===sessionEpoch.current;
    const isForeground=()=>document.visibilityState==="visible"&&navigator.onLine;
    const heartbeat=async()=>{
      if(!current()||!isForeground()||inFlight||!canPostToRoom(selected,new Date()))return;
      inFlight=true;
      try {
        const {data,error:sessionError}=await supabase.auth.getSession();
        if(sessionError||data.session?.user.id!==owner||!current()||!isForeground())return;
        const bearer="Bearer "+data.session.access_token;
        const {error}=await supabase.from("fan_live_chat_presence").upsert({game_id:gameId,user_id:owner,last_seen_at:new Date().toISOString()},{onConflict:"game_id,user_id"}).setHeader("Authorization",bearer);
        if(error||!current())return;
        await refreshPresence(gameId,owner);
      } finally { inFlight=false; }
    };
    void heartbeat();
    const timer=window.setInterval(()=>{void heartbeat();},20_000);
    function onVisible(){if(isForeground())void heartbeat();}
    document.addEventListener("visibilitychange",onVisible);window.addEventListener("online",onVisible);
    // Do not delete a user/game row on teardown: the same user may still
    // be in the room on another device. Expire this sample after the TTL.
    return()=>{stopped=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);window.removeEventListener("online",onVisible);};
  },[selected?.id,selected?.status,selected?.scheduled_at,selected?.ends_at,chatEnabled,userId,serverRoomOpen?.gameId,serverRoomOpen?.open,refreshPresence]);

  useEffect(()=>{
    if(!selected||!chatEnabled||!userId){setMessages([]);setPresenceSample(null);return;}
    const gameId=selected.id, owner=userId, epoch=sessionEpoch.current;
    let stopped=false,running=false,dirty=false;
    let timer:number|undefined;
    let channel:ReturnType<typeof supabase.channel>|null=null;
    const current=()=>!stopped&&sessionEpoch.current===epoch&&activeRoomRef.current===gameId&&activeRoomOwner.current===owner;
    const foreground=()=>document.visibilityState==="visible"&&navigator.onLine;
    const refresh=async()=>{
      if(!current()||!foreground())return;
      if(running){dirty=true;return;}
      running=true;
      try{
        const verified=await loadMessages(gameId,owner,epoch);
        if(!current())return;
        if(!verified&&channel){void supabase.removeChannel(channel);channel=null;setChatStream("fallback");}
        if(verified&&!channel&&foreground()){
          channel=supabase.channel("fan-live-chat-messages-"+owner+"-"+gameId)
           .on("postgres_changes",{event:"INSERT",schema:"public",table:"fan_live_chat_messages",filter:"game_id=eq."+gameId},schedule)
           .subscribe(status=>{
            if(!current()||!foreground())return;
            if(status==="SUBSCRIBED"){setChatStream("live");schedule();}
            else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")setChatStream("fallback");
           });
        }
      } finally {running=false;if(dirty&&current()){dirty=false;schedule();}}
    };
    function schedule(){if(!current()||!foreground()||timer!==undefined)return;timer=window.setTimeout(()=>{timer=undefined;void refresh();},250);}
    function onVisibility(){
      if(foreground()){schedule();void refreshPresence(gameId,owner);}
      else if(channel){void supabase.removeChannel(channel);channel=null;setChatStream("fallback");}
    }
    chatRefresh.current=schedule;setChatStream("connecting");void refresh();
    const recovery=window.setInterval(schedule,15_000);
    document.addEventListener("visibilitychange",onVisibility);window.addEventListener("online",onVisibility);window.addEventListener("offline",onVisibility);
    return()=>{
      stopped=true;chatRefresh.current=null;window.clearInterval(recovery);window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("online",onVisibility);window.removeEventListener("offline",onVisibility);
      if(channel)void supabase.removeChannel(channel);
    };
  },[selected?.id,chatEnabled,userId,loadMessages,refreshPresence]);

  useEffect(()=>{
    const list=scrollRef.current;
    if(list && followLatestRef.current)list.scrollTop=list.scrollHeight; // Never jump the viewport or interrupt readers of older messages.
  },[messages.length,selected?.id]);

  async function send(textOverride?:string, retryId?:string){
    const text=(textOverride??body).trim();
    if(!text||text.length>500||!selected||!userId||!chatEnabled||sendingRef.current)return;
    if(serverRoomOpen?.gameId!==selected.id||serverRoomOpen.open!==true||!canPostToRoom(selected,new Date())){setMessage("This game chat is read-only or still connecting.");return;}
    const gameId=selected.id, owner=userId, epoch=sessionEpoch.current;
    const current=()=>activeRoomRef.current===gameId&&activeRoomOwner.current===owner&&sessionEpoch.current===epoch;
    const {data:verified,error:sessionError}=await supabase.auth.getSession();
    if(sessionError||verified.session?.user.id!==owner||!current()||sendingRef.current)return;
    const bearer="Bearer "+verified.session.access_token;
    const localId=retryId&&isUuid(retryId)?retryId:crypto.randomUUID();
    const optimistic:ChatMessage={id:localId,body:text,created_at:new Date().toISOString(),user_id:userId,pending:true};
    sendingRef.current=true;
    setMessages(current=>[...current.filter(m=>m.id!==retryId),optimistic].slice(-200));
    if(textOverride===undefined)setBody("");
    setSending(true);setMessage("");
    const result=await supabase.from("fan_live_chat_messages").insert({id:localId,game_id:gameId,user_id:owner,body:text}).select("id,body,created_at,user_id").setHeader("Authorization",bearer).single()
      .then(response=>({data:response.data,error:response.error}),()=>({data:null,error:{message:"Connection interrupted"}}));
    let {data}=result;
    const {error}=result;
    // A failed receipt can still have committed. Look up only this exact,
    // caller-owned message; a retry also reuses the same primary key.
    if(current()&&(!data||error)){
      const proof=await supabase.from("fan_live_chat_messages").select("id,body,created_at,user_id")
        .eq("game_id",gameId).eq("id",localId).eq("user_id",owner).setHeader("Authorization",bearer).maybeSingle()
        .then(response=>response.error?null:response.data,()=>null);
      if(proof?.id===localId&&proof.user_id===owner&&proof.body===text)data=proof;
    }
    sendingRef.current=false;
    if(!current())return;
    setSending(false);
    if(!data){
      setMessages(current=>current.map(m=>m.id===localId?{...m,failed:true,pending:false}:m));
      setMessage(error?.message.includes("SLOW_MODE")?"Slow mode: wait two seconds between messages.":error?.message.includes("CHAT_CLOSED")?"Chat closed — final score.":"Message failed to send. Tap Retry to try again.");
      return;
    }
    const saved=data as ChatMessage;
    if(saved.user_id!==owner||saved.body!==text||saved.id!==localId){
      setMessages(previous=>previous.map(item=>item.id===localId?{...item,pending:false,failed:true}:item));
      chatRefresh.current?.();return;
    }
    setMessages(previous=>previous.map(item=>item.id===localId?saved:item));
    chatRefresh.current?.();
  }

  async function retry(item:ChatMessage){
    if(!item.failed||item.user_id!==userId)return;
    await send(item.body,item.id);
  }

  async function controlUser(targetId:string,kind:"is_blocked"|"is_muted"){
    if(!userId||!selected||targetId===userId)return;
    const owner=userId, gameId=selected.id, epoch=sessionEpoch.current;
    const current=()=>activeRoomOwner.current===owner&&activeRoomRef.current===gameId&&epoch===sessionEpoch.current;
    const next=kind==="is_blocked"?!blockedUsers.has(targetId):!mutedUsers.has(targetId);
    try {
      await setGameChatControl(supabase,owner,targetId,kind==="is_blocked"?next:blockedUsers.has(targetId),kind==="is_muted"?next:mutedUsers.has(targetId));
      if(!current())return;
      if(kind==="is_blocked")setBlockedUsers(prev=>{const s=new Set(prev);next?s.add(targetId):s.delete(targetId);return s;});
      else setMutedUsers(prev=>{const s=new Set(prev);next?s.add(targetId):s.delete(targetId);return s;});
      chatRefresh.current?.();
    }catch{if(current())setMessage("Couldn't update chat controls. Please try again.");}
  }

  async function reportMessage(item:ChatMessage){
    if(!userId||!selected||item.pending)return;
    const owner=userId, gameId=selected.id, epoch=sessionEpoch.current;
    const current=()=>activeRoomOwner.current===owner&&activeRoomRef.current===gameId&&epoch===sessionEpoch.current;
    try {
      await reportGameMessage(supabase,gameId,owner,item,reportReason,reportDetails);
      if(current()){setReporting(null);setReportDetails("");setMessage("Report sent to HoopCheck moderators.");}
    } catch(failure){if(current())setMessage(failure instanceof Error?failure.message:"Couldn't submit report. Please try again.");}
  }

  const selectedStatus=selected?getLiveGameStatusPresentation(selected,clock):null;
  const home=selected?teams[selected.team_id]:null;
  const away=selected?(teams[selected.opponent_team_id||""]||{id:"",name:selected.opponent_name}):null;
  const availability=selected?getGameAvailability({status:selected.status,scheduledAt:selected.scheduled_at,startedAt:selected.started_at,endsAt:selected.ends_at,now:clock}):null;
  const isClosed=availability?.state==="CLOSED" || (availability?.phase==="post-game" && !POSTGAME_CHAT_ENABLED);
  const presenceCount=chatEnabled&&presenceSample&&presenceSample.gameId===selected?.id&&clock.getTime()-presenceSample.observedAt<75_000?presenceSample.count:null;
  const countdown=selected&&!selectedStatus?.isUnverified?formatPregameCountdown(selected.status,selected.scheduled_at,clock):null;
  const canSend=Boolean(chatEnabled&&serverRoomOpen?.gameId===selected?.id&&serverRoomOpen?.open&&selected&&canPostToRoom(selected,clock));
  const shownMessages=useMemo(()=>messages.filter(m=>!blockedUsers.has(m.user_id)&&!mutedUsers.has(m.user_id)),[messages,blockedUsers,mutedUsers]);
  const roomPresenceFresh=chatEnabled&&roomPresenceObservedAt!==null&&clock.getTime()-roomPresenceObservedAt<75_000;
  const listedGames=useMemo(()=>{
    const q=roomSearch.trim().toLocaleLowerCase();
    const matches=!q?games:games.filter(game=>[
      teams[game.team_id]?.name||"",teams[game.opponent_team_id||""]?.name||"",
      game.opponent_name,game.league_name||"",game.country||""
    ].some(value=>value.toLocaleLowerCase().includes(q)));
    return [...matches].sort((a,b)=>Number(b.status==="live")-Number(a.status==="live")||
      (roomPresenceFresh?(roomPresenceCounts[b.id]||0)-(roomPresenceCounts[a.id]||0):0)||
      (Date.parse(a.scheduled_at||"")||0)-(Date.parse(b.scheduled_at||"")||0));
  },[games,roomSearch,teams,roomPresenceCounts,roomPresenceFresh]);

  if(loading)return <main className="page-shell hc-live-room"><div className="page-container"><HoopLoading label="Loading Live Game Hub…" /></div></main>;
  if(!userId)return <main className="page-shell hc-live-room"><div className="page-container"><section className="hero-card"><p className="eyebrow">LIVE GAME HUB</p><h1>LIVE GAME CHAT</h1><p className="muted">Sign in to access Live Game Hub features available to your account.</p><Link className="btn" href="/login">Sign in</Link></section></div></main>;

  return <main className={"page-shell hc-live-room "+(inRoom?"hc-live-room--chat":"hc-live-room--directory")}>
      {!inRoom&&<FanBasketballSideSwitch />}<div className="page-container">
    <nav className="hc-live-room-nav" aria-label="Live game navigation"><Link href="/live-games">← Live Games</Link>{inRoom&&<Link href="/fan-live">All chat rooms</Link>}</nav>
    <header className="hc-live-room-heading"><div><p className="eyebrow">HOOPCHECK · COURTSIDE</p><h1>{inRoom?"Game chat":"Game chat rooms"}</h1><p>{inRoom?"One game. One conversation.":"Pick a matchup and join its dedicated live conversation."}</p></div>{inRoom&&selected&&roomOpen(selected,clock)&&<span className="hc-live-presence-chip"><i className="hc-live-pulse-dot"/> {chatEnabled&&presenceCount!==null?`${presenceCount} here`:"Presence unavailable"}</span>}</header>
    {allowed&&<p className="hc-live-room-sync" role="status">{gameStream==="live"?"Game database connected · scores follow provider updates":"Game updates reconnecting · checking every 20 seconds"}{inRoom&&chatEnabled?" · "+(chatStream==="live"?"Chat connected live":"Chat recovering from stored messages"):""}</p>}
    {allowed && gamesLoadError && <section className="dashboard-card" role="alert"><h2>Game list temporarily unavailable</h2><p className="muted">Your membership is recognized, but the game service could not load. Please retry rather than upgrading again.</p><button type="button" className="btn" onClick={()=>void load(true)}>Retry games</button></section>}
    {!allowed ? <section className="dashboard-card hc-live-empty-state">
      {accountType === "fan" ? <><h2>Fan Pro or Premium required for Live Games</h2><p className="muted">Existing eligible fan memberships can browse fixtures and join game chats. New paid fan products are unavailable.</p><Link href="/membership" className="btn">Membership status</Link></>
        : !userId ? <><h2>Sign in to view Live Games</h2><Link href="/login" className="btn">Sign In</Link></>
        : <><h2>Live Games are available to players and fans</h2><p className="muted">An active Pro or Premium membership is required for the full Live Game Hub.</p><Link href="/membership" className="btn">View Membership</Link></>}
    </section> : !games.length&&!inRoom?<section className="dashboard-card"><h2>No games available</h2><p className="muted">Check back when the game schedule is updated.</p><Link href="/live-games" className="btn">Browse Games</Link></section>:<section className={"hc-live-room-grid "+(inRoom?"hc-live-room-grid--solo":"hc-live-room-grid--directory")}>
      {!inRoom&&<aside className="hc-live-room-list" aria-label="Choose a game chat room"><div className="hc-live-room-list-heading"><span className="card-kicker">COURTSIDE · CHAT DIRECTORY</span><span>{listedGames.length} rooms</span><input className="hc-live-room-search" type="search" value={roomSearch} onChange={event=>setRoomSearch(event.target.value)} placeholder="Find a team or league…" aria-label="Search game chat rooms" /></div>{listedGames.length===0&&<p role="status">No game rooms match this search.</p>}{listedGames.map(game=>{const a=teams[game.team_id],b=teams[game.opponent_team_id||""]||{id:"",name:game.opponent_name},status=getLiveGameStatusPresentation(game,clock),joining=chatEnabled&&canPostToRoom(game,clock);return <Link key={game.id} href={"/fan-live/room/"+encodeURIComponent(game.id)} className="hc-live-room-game" aria-label={"Open chat for "+(a?.name||"Home")+" versus "+b.name}><div className="hc-live-room-game-teams">{renderTeamLogo(a)}<div><strong>{a?.name||"Team"} vs {b.name}</strong><span>{game.home_score??"—"} : {game.away_score??"—"} · {status.showPeriod?game.period_label:status.label}</span></div></div><span className={"hc-live-room-game-status"+(status.isVerifiedLive?" is-live":"")}>{!chatEnabled?"MEMBERS ONLY":status.isVerifiedLive?"● LIVE":gameRoomBadge(status,joining)}</span><span className="hc-live-room-game-join">{chatEnabled&&<small>{roomPresenceFresh?`${roomPresenceCounts[game.id]||0} here`:"Presence unavailable"}</small>}<strong>{joining?"JOIN CHAT":"VIEW ROOM"} <span aria-hidden="true">→</span></strong></span></Link>})}</aside>}
      {inRoom&&!selected&&<section className="hc-live-room-state" role="status"><h2>Room unavailable</h2><p>This matchup could not be found for this basketball category, or it is no longer on the current schedule.</p><Link href="/fan-live">Browse chat rooms</Link></section>}
      {inRoom&&selected&&<section id="live-chat-room" className="hc-live-room-panel" aria-label="Selected game chat room">
        <header className="hc-live-room-scoreboard"><div className="hc-live-room-team">{renderTeamLogo(home)}<strong>{home?.name||"Team"}</strong></div><div className="hc-live-room-score"><span className={"hc-live-badge"+(selectedStatus?.isVerifiedLive?" is-live":"")}>{selectedStatus?.isVerifiedLive?<><i/> LIVE</>:selectedStatus?gameRoomBadge(selectedStatus,canPostToRoom(selected,clock)):"STATUS UNKNOWN"}</span><strong>{selected.home_score??"—"} <span>:</span> {selected.away_score??"—"}</strong><small>{selectedStatus?.showPeriod?selected.period_label:selectedStatus?.isUnverified?"Provider update pending":selected.league_name||"Score updates automatically"}</small></div><div className="hc-live-room-team">{renderTeamLogo(away)}<strong>{away?.name||selected.opponent_name}</strong></div></header>
        {countdown&&<p className="hc-live-room-notice">{countdown}</p>}
        {canSend&&selectedStatus&&!selectedStatus.isUnverified&&availability?.chatOpen&&(!selectedStatus.isVerifiedFinal||process.env.NEXT_PUBLIC_LIVE_POSTGAME_CHAT_ENABLED==="true")&&<div className="hc-live-room-notice" aria-label="Game atmosphere"><strong>{availability.phase==="pre-game"?"Pregame fan lobby":selectedStatus.isVerifiedFinal?"Postgame discussion":"Game atmosphere"}</strong><p>{presenceCount===null?"Live participation unavailable":`${presenceCount} active ${presenceCount===1?"member":"members"} in this HoopCheck game room`}. Counts reflect online room participation, not arena attendance.</p></div>}
        {process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED === "true" && userId && chatEnabled && ["player", "fan"].includes(accountType) && isUuid(selected.id) &&
          <details className="hc-live-room-predictions">
            <summary>Arena Check-in</summary>
            <VerifiedAccountBoundary><ArenaSelfCheckinPanel key={userId + ":" + selected.id} gameId={selected.id} expectedOwner={userId} /></VerifiedAccountBoundary>
          </details>}
        {selected.opponent_team_id&&<details className="hc-live-room-predictions"><summary>Game predictions</summary><GameWinnerPrediction game={selected} homeName={home?.name||"Home"} awayName={away?.name||selected.opponent_name}/></details>}

        {isClosed&&<div className="hc-live-closed-state"><span className="hc-live-closed-icon">✓</span><h2>{selectedStatus?.isUnverified?"Game result not confirmed":selectedStatus?.isVerifiedFinal?"Game finished · chat closed":"Chat unavailable"}</h2><small>Previous messages remain read-only. The provider has not confirmed this result if the status is pending.</small></div>}
        {!chatEnabled?<div className="hc-live-empty-state"><div className="hc-live-empty-ball">●</div>{accountType==="fan"?<><h2>Fan Pro or Premium required for Live Game Chat</h2><p>Existing eligible fan memberships can join the live conversation. New paid fan products are unavailable.</p><Link href="/membership" className="btn">Membership status</Link></>:accountType==="player"?<><h2>Player Pro or Premium required for Live Game Chat</h2><p>An active Pro or Premium player membership unlocks live game chat for men's and women's fixtures.</p><Link href="/membership" className="btn">View Membership</Link></>:!userId?<><h2>Sign in to join Live Game Chat</h2><Link href="/login" className="btn">Sign In</Link></>:<><h2>Live Game Chat is for eligible players and fans</h2><p>Active Pro and Premium player and fan memberships can join the live conversation.</p></>}</div>:!isClosed&&!roomOpen(selected,clock)?<div className="hc-live-empty-state"><h2>Chat opens {GAME_CHAT_OPEN_EARLY_MINUTES} minutes before tip-off</h2><p>{formatViewerLocalTime(selected.scheduled_at)}</p></div>:<div className="hc-live-chat-shell">
          <div className="hc-live-chat-toolbar"><span><i className="hc-live-pulse-dot"/> {presenceCount===null?"Presence unavailable":`${presenceCount} ${presenceCount===1?"member":"members"} here`} · {chatStream==="live"?"Live messages":"Recovering messages"}</span><span>1 message / 2 seconds</span></div>
          <div ref={scrollRef} className="hc-live-chat-messages" onScroll={event=>{const el=event.currentTarget;followLatestRef.current=el.scrollHeight-el.scrollTop-el.clientHeight<140;}} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Live chat messages">
            {!shownMessages.length?<div className="hc-live-empty-state"><div className="hc-live-empty-ball">●</div><h2>{chatHistoryState==="checking"?"Verifying chat history…":chatHistoryState==="failed"?"Chat history unavailable":isClosed?"No messages recorded":"You're first in — start the conversation"}</h2><p>{chatHistoryState==="available"?(isClosed?"This room has ended.":"Kick off the conversation while you watch."):"No chat messages can be verified right now."}</p>{chatHistoryState==="failed"&&<button className="btn" type="button" onClick={()=>chatRefresh.current?.()}>Retry chat</button>}</div>:shownMessages.map(item=><article key={item.id} className={"hc-live-chat-message"+(item.user_id===userId?" is-own":"")+(item.failed?" is-failed":"")}>
              <div className="hc-live-chat-avatar">{profiles[item.user_id]?.avatar_url?<img src={profiles[item.user_id].avatar_url!} alt=""/>:initials(profiles[item.user_id]?.display_name||"HoopCheck member")}</div><div className="hc-live-chat-message-body"><div className="hc-live-chat-message-meta"><strong>{item.user_id===userId?"You":profiles[item.user_id]?.display_name||"Fan"}</strong><time>{new Date(item.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time>{item.pending&&<span>Sending…</span>}{item.failed&&<button type="button" disabled={!canSend||sending} onClick={()=>void retry(item)}>Retry</button>}</div><p>{item.body}</p>{item.user_id!==userId&&!item.pending&&<details className="hc-live-message-menu"><summary aria-label="Message moderation options">•••</summary><div><button type="button" onClick={()=>void controlUser(item.user_id,"is_muted")}>{mutedUsers.has(item.user_id)?"Unmute member":"Mute member"}</button><button type="button" onClick={()=>void controlUser(item.user_id,"is_blocked")}>{blockedUsers.has(item.user_id)?"Unblock member":"Block member"}</button><button type="button" onClick={()=>setReporting(item.id)}>Report message</button></div></details>}</div>
            </article>)}

          </div>
          {!canSend&&!isClosed&&<p className="hc-live-chat-readonly" role="status">{serverRoomOpen?.gameId!==selected?.id?"Checking game-room access…":"The room is read-only until the game database opens chat."}</p>}
          {canSend&&<div className="hc-live-reaction-rail" aria-label="Quick game reactions"><span>Quick reactions · sends to chat</span>{["🔥","🏀","👏","😮"].map(reaction=><button key={reaction} type="button" aria-label={"Send "+reaction+" reaction"} disabled={sending} onClick={()=>void send(reaction)}>{reaction}</button>)}</div>}
          {canSend&&<form className="hc-live-chat-compose" onSubmit={e=>{e.preventDefault();void send();}}><input ref={composerRef} value={body} maxLength={500} onChange={e=>setBody(e.target.value)} placeholder="React to the game…" aria-label="Chat message" disabled={isClosed}/><span>{body.length}/500</span><button className="btn" type="submit" disabled={!body.trim()||sending||isClosed}>{sending?"Sending…":"Send"}</button></form>}
          {canSend&&<p className="hc-live-chat-rules">Keep it respectful. Links are displayed as plain text. Slow mode: one message every two seconds.</p>}
        </div>}
        {message&&<p className="hc-live-room-notice" role="status">{message}</p>}
        {reporting&&<div className="hc-live-report-panel"><h3>Report message</h3><label>Reason<select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="hate">Hate or abuse</option><option value="threat">Threat</option><option value="other">Other</option></select></label><label>Details (optional)<textarea maxLength={500} value={reportDetails} onChange={e=>setReportDetails(e.target.value)} placeholder="Add context for moderators"/></label><div><button className="btn" type="button" onClick={()=>{const item=messages.find(m=>m.id===reporting);if(item)void reportMessage(item);}}>Submit report</button><button className="btn dark" type="button" onClick={()=>setReporting(null)}>Cancel</button></div></div>}
      </section>}
    </section>}
    <p className="hc-live-room-footnote">Game scores reflect the most recent verified provider sync, not every chat message. Messages are saved in the game database and stay subject to moderation and membership access.</p>
  </div></main>;
}
