import {readGroupActivity,createGroupActivityRefresh,type GroupActivity} from "../../../src/native/groupActivity";
import {groupActivityCountText,groupActivityText} from "../../../../../lib/mobile-copy/group-activity-copy";
import {formatNativeNumber} from "../../../src/native/languageFormat";
import {useNativeLanguage} from "../../../src/native/NativeLanguageProvider";
import {fanGroupStarters,fanGroupStarterDraft} from "../../../../../lib/social/fan-group-starters";
import { clubCommentTarget } from "../../../../../lib/social/club-comment-link";
import { ClubBrandStudio } from "../../../components/ClubBrandStudio";
import { DestructiveActionSheet } from "../../../components/DestructiveActionSheet";
import { firstPartyTextFormFetch } from "../../../src/native/firstPartyJsonFetch";
import { GroupMasthead } from "../../../components/GroupCourtside";
import { EntityArtwork } from "../../../components/EntityArtwork";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, TextInput, View, type ViewToken } from "react-native";
import { AppText as Text } from "../../../components/AppText";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useNativeDraft } from "../../../src/native/drafts";
import { Button, GlassCard } from "../../../src/primitives";
import { GroupImage } from "../../../components/GroupImage";
import { GroupComments } from "../../../components/GroupComments";
import { supabase } from "../../../src/lib/supabase";
import { useEntryTheme } from "../../../src/theme";
import { useNativeAccount } from "../../../src/native/useNativeAccount";
import { useActiveScreen } from "../../../src/native/useActiveScreen";
import { requireOnline, useNetwork } from "../../../src/native/network";
import { clubGroupAction, readClubGroupAccess, readClubGroupPage, type GroupAction, type GroupPost } from "../../../src/native/clubGroups";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
const commentActionsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS === "true";
type Access = Awaited<ReturnType<typeof readClubGroupAccess>>;
type Snapshot = { scope: string; access: Access; posts: GroupPost[]; page: number; more: boolean };
export default function ClubGroup() {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const supporterDraftInput=useRef<TextInput>(null);
  const router = useRouter();
  const { teamId: parameter, post, comment, directory } = useLocalSearchParams<{ teamId?: string; post?:string; comment?:string; directory?:string }>();
  const requireWomensMirror = directory === "women";
  const target = useMemo(() => commentActionsEnabled ? clubCommentTarget(post,comment) : null,[post,comment]);
  const teamId = typeof parameter === "string" ? parameter : "";
  const { account, loading: accountLoading, error: accountError, retry, refreshOnFocus } = useNativeAccount();
  const { offline } = useNetwork();
  const active = useActiveScreen();
  useFocusEffect(refreshOnFocus);
  const uid = account?.user.id;
  const canBrowse = Boolean(uid && active && !offline);
  const canJoin = account?.features.canUseFanGroups === true;
  const scope = `${uid ?? ""}:${teamId}:${target?.post??""}:${target?.comment??""}:${requireWomensMirror ? "women" : "legacy"}`;
  const viewer = useRef({ scope, active: canBrowse });
  useLayoutEffect(() => { viewer.current = { scope, active: canBrowse }; }, [scope, canBrowse]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [text, setDraft] = useNativeDraft(`group:post:${teamId}`, uid);
  const [busyScope, setBusyScope] = useState<string | null>(null);
  const busy = busyScope === scope;
  const pending = useRef(new Set<string>());
  const generation = useRef(0);
  const activityReader=useRef<ReturnType<typeof createGroupActivityRefresh>|null>(null);
  const [groupActivity,setGroupActivity]=useState<{scope:string;value:GroupActivity}|null>(null);
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [report, setReport] = useState<{ scope: string; postId: string; text: string } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null);
  const [visible, setVisible] = useState(new Set<string>());
  const viewability = useMemo(() => ({ viewAreaCoveragePercentThreshold: 20 }), []);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<GroupPost>[] }) => setVisible(new Set(viewableItems.filter(item => item.isViewable).map(item => item.item.id))), []);
  const canReadPosts = useCallback((access: Access) => (canJoin && access.member) || access.moderator, [canJoin]);
  const refreshActivity=useCallback((access:Access,current:number)=>{
    if(process.env.EXPO_PUBLIC_HOOPGROUPS_FAN_RECENT_ACTIVITY_ENABLED!=="true"||!uid||!access.member||!canJoin){
      activityReader.current?.cancel();setGroupActivity(null);return;
    }
    setGroupActivity(null);
    activityReader.current?.run(async signal=>{
      const {data:{session}}=await supabase.auth.getSession();
      if(signal.aborted||session?.user.id!==uid||!session.access_token)return null;
      const value=await readGroupActivity(supabase,teamId,"fan","Bearer "+session.access_token,signal);
      const {data:{session:after}}=await supabase.auth.getSession();
      return !signal.aborted&&after?.user.id===uid&&after.access_token===session.access_token?value:null;
    },value=>{if(viewer.current.scope===scope&&viewer.current.active&&generation.current===current)setGroupActivity(value?{scope,value}:null);});
  },[uid,teamId,scope,canJoin]);
  const load = useCallback(async (page = 0) => {
    if (!uid || !canBrowse) return;
    const current = ++generation.current;
    activityReader.current?.cancel();setGroupActivity(null);
    setLoading(true); setError("");
    try {
      const access = await readClubGroupAccess(supabase, teamId, uid, requireWomensMirror);
      const result = canReadPosts(access) ? await readClubGroupPage(supabase, teamId, page, target?.post) : { posts: [], more: false };
      if (current !== generation.current || viewer.current.scope !== scope || !viewer.current.active) return;
      setSnapshot(previous => ({ scope, access, posts: page && previous?.scope === scope ? [...new Map([...previous.posts, ...result.posts].map(post => [post.id, post])).values()] : result.posts, page, more: result.more }));
      refreshActivity(access,current);
    } catch { if (current === generation.current) { setSnapshot(null); setError("Group access or posts could not load. Refresh to try again."); } }
    finally { if (current === generation.current) setLoading(false); }
  }, [uid, canBrowse, teamId, scope, canReadPosts,target,refreshActivity,requireWomensMirror]);
  useEffect(() => {
    const reader=createGroupActivityRefresh();activityReader.current=reader;setGroupActivity(null);
    setSnapshot(null); setOpenComments({}); setNotice(""); setError(""); setConfirmRemoval(null); setConfirmLeave(false);
    if (canBrowse) void load();
    // Revalidate membership while visible without repeatedly resetting paged history.
    let valid = true;
    const poll = setInterval(() => {
      if (!uid || !canBrowse) return;
      const current = generation.current;
      void readClubGroupAccess(supabase, teamId, uid, requireWomensMirror).then(access => {
        if (valid && current === generation.current && viewer.current.scope === scope) {setSnapshot(previous => previous?.scope === scope ? { ...previous, access, posts: canReadPosts(access) ? previous.posts : [], more: canReadPosts(access) && previous.more } : previous);refreshActivity(access,current); }
      }).catch(() => { if (valid && current === generation.current) { setSnapshot(null); setError("Group access could not be verified. Refresh to try again."); } });
    }, 30000);
    // This ref counts async request generations; it does not reference a mounted node.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { valid = false; reader.dispose(); if(activityReader.current===reader)activityReader.current=null; clearInterval(poll); generation.current++; };
  }, [canBrowse, uid, teamId, scope, load, canReadPosts,refreshActivity,requireWomensMirror]);
  const current = canBrowse && snapshot?.scope === scope ? snapshot : null;
  const access = current?.access;
  const participates = Boolean(canJoin && access?.member);
  async function act(action: GroupAction, values: { text?: string; postId?: string } = {}) {
    if (!uid || !canBrowse || !access || pending.current.has(scope)) return false;
    pending.current.add(scope); setBusyScope(scope); setNotice("");
    try {
      await requireOnline();
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || data.session?.user.id !== uid || viewer.current.scope !== scope || !viewer.current.active) throw new Error("Session changed. Sign in again.");
      await clubGroupAction(origin, data.session.access_token, teamId, action, values, firstPartyTextFormFetch);
      if (viewer.current.scope !== scope || !viewer.current.active) return false;
      if (action === "leave") setSnapshot(null);
      if (action === "report_post") setNotice("Report sent to HoopCheck moderators.");
      else await load();
      return true;
    } catch (failure) { if (viewer.current.scope === scope) setNotice(failure instanceof Error ? failure.message : "The action could not be confirmed. Your draft is retained."); return false; }
    finally { pending.current.delete(scope); setBusyScope(previous => previous === scope ? null : previous); }
  }
  const copy = { color: theme.foreground };
  const touch = { minHeight: 44, justifyContent: "center" as const, paddingHorizontal: 8 };
  return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100} style={{ flex: 1, backgroundColor: theme.background }}>
    <FlatList data={current?.posts ?? []} keyExtractor={post => post.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 14, alignSelf: "center", maxWidth: 700, width: "100%" }} viewabilityConfig={viewability} onViewableItemsChanged={onViewable} initialNumToRender={4} windowSize={5} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      ListHeaderComponent={<View style={{ gap: 14 }}>
        <Button secondary onPress={() => router.push("/team-hub/groups")}>All club groups</Button>
        <GroupMasthead variant="fanCourt" eyebrow="CLUB COMMUNITY" title={access?.name || "Team Fan Group"}
          description={access ? `${access.teamName} supporters · ${access.memberCount === null ? groupActivityText(language,"unavailable") : groupActivityCountText(language,"members",formatNativeNumber(language,access.memberCount))}` : undefined}
          emblem={access ? <EntityArtwork name={access.teamName} kind="teams" size={48} /> : undefined} />
        {access ? <>{participates&&groupActivity?.scope===scope&&groupActivity.value.recentMembers!==null&&groupActivity.value.coverage!=="unavailable"?<Text style={{color:theme.muted}}>{groupActivityCountText(language,groupActivity.value.coverage,formatNativeNumber(language,groupActivity.value.recentMembers))}</Text>:null}<Text style={{color:theme.muted}}>The home court for match-night talk, club updates and supporter traditions.</Text><ClubBrandStudio directory={access.teamPath.startsWith("/womens/")?"women":"men"} clubId={teamId} owner={uid}/><Button secondary onPress={() => router.push(access.teamPath as "/teams")}>Club profile</Button>
          {!canJoin && !access.moderator ? <Text style={copy}>Your current account can browse club information. Joining and posting in Team Fan Groups require a fan account or appointed moderator access.</Text> : null}
          {canJoin ? <Button secondary={access.member} disabled={busy} onPress={() => { if (access.member && access.moderator) setConfirmLeave(true); else void act(access.member ? "leave" : "join"); }}>{access.member ? "Leave club group" : "Join club group"}</Button> : null}
          {confirmLeave && access.member && access.moderator ? <View style={{ gap: 8 }}><Text style={copy}>Leaving also removes your fan co-moderator appointment.</Text><Button secondary disabled={busy} onPress={() => void act("leave").then(ok => { if (ok) setConfirmLeave(false); })}>Confirm leave club group</Button><Button secondary onPress={() => setConfirmLeave(false)}>Stay in group</Button></View> : null}
          {!access.member && !access.moderator && canJoin ? <Text style={{ color: theme.muted }}>Join to see the conversation.</Text> : null}
        </> : null}
        {offline || accountError || error ? <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>{offline ? "Reconnect to verify group access." : error || accountError}</Text><Button secondary disabled={offline} onPress={() => { retry(); void load(); }}>Verify group access again</Button></View> : null}
        {accountLoading || loading && !current ? <Text style={{ color: theme.muted }}>Verifying club group…</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{notice}</Text> : null}
        {target && current && !loading && canReadPosts(current.access) && !current.posts.some(post=>post.id===target.post) ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>The shared post could not be loaded. You can still browse the group.</Text> : null}
        {participates ? <View style={{ gap: 10, padding: 12, borderBottomWidth: 1, borderColor: theme.border, borderRadius: 0, backgroundColor: "transparent" }}><Text accessibilityRole="header" style={{ ...copy, fontWeight: "800", fontSize: 15 }}>Share with supporters</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:6}} accessibilityLabel="Supporter discussion starters">{fanGroupStarters.map(starter=><Button key={starter.id} secondary disabled={busy} onPress={()=>{if(!viewer.current.active||viewer.current.scope!==scope)return;setDraft(previous=>fanGroupStarterDraft(previous,starter.id));supporterDraftInput.current?.focus();}}>{starter.label}</Button>)}</View><TextInput ref={supporterDraftInput} accessibilityLabel="Club group post" multiline maxLength={2000} value={text} onChangeText={setDraft} placeholder="Share something with the club group" placeholderTextColor={theme.muted} style={{ ...copy, minHeight: 70, maxHeight: 160, padding: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.input, borderRadius: theme.radius.control }} /><Button disabled={busy || !text.trim()} onPress={() => void act("create_post", { text }).then(ok => { if (ok) setDraft(previous => previous === text ? "" : previous); })}>{busy ? "Checking safety…" : "Post to club group"}</Button></View> : null}
      </View>}
      renderItem={({ item: post }) => <GlassCard style={{ padding: theme.spacing.lg, gap: theme.spacing.md, borderRadius: theme.courtside.card.radius }}>
        <Text style={{ ...copy, fontSize: 17, fontWeight: "800" }}>{post.profiles?.display_name || "HoopCheck member"}</Text><Text style={{ color: theme.muted }}>{post.is_pinned ? "Pinned · " : ""}{new Date(post.created_at).toLocaleString()}</Text><Text style={{ ...copy, lineHeight: 23 }}>{post.body}</Text>
        {post.image_url ? <GroupImage key={`${uid}:${post.id}`} userId={uid!} teamId={teamId} reference={post.image_url} enabled={active && visible.has(post.id)} /> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Pressable accessibilityRole="button" accessibilityState={{expanded: openComments[post.id] ?? target?.post===post.id}} aria-expanded={openComments[post.id] ?? target?.post===post.id} onPress={() => setOpenComments(previous => ({ ...previous, [post.id]: !(previous[post.id] ?? target?.post===post.id) }))} style={touch}><Text style={{ color: theme.accent }}>{(openComments[post.id] ?? target?.post===post.id) ? "Hide comments" : "Comments"}</Text></Pressable>
          {participates ? <Pressable accessibilityRole="button" onPress={() => setReport({ scope, postId: post.id, text: "" })} style={touch}><Text style={{ color: theme.accent }}>Report post</Text></Pressable> : null}
          {access?.moderator ? <><Pressable accessibilityRole="button" disabled={busy || post.is_pinned} onPress={() => void act("pin_post", { postId: post.id })} style={touch}><Text style={{ color: theme.accent }}>{post.is_pinned ? "Pinned" : "Pin post"}</Text></Pressable><Pressable accessibilityRole="button" disabled={busy || confirmRemoval!==null} onPress={() => setConfirmRemoval(post.id)} style={touch}><Text style={{ color: theme.accent }}>Remove post</Text></Pressable></> : null}
        </View>
        {report?.scope === scope && report.postId === post.id ? <View style={{ gap: 8 }}><TextInput accessibilityLabel="Group post report reason" value={report.text} maxLength={500} onChangeText={value => setReport({ scope, postId: post.id, text: value })} style={{ ...copy, minHeight: 48, padding: 12, backgroundColor: theme.input }} /><Button secondary disabled={busy || report.text.trim().length < 3} onPress={() => void act("report_post", { postId: post.id, text: report.text }).then(ok => { if (ok) setReport(null); })}>Send group report</Button><Button secondary onPress={() => setReport(null)}>Cancel group report</Button></View> : null}

        {(openComments[post.id] ?? target?.post===post.id) ? <GroupComments key={`${uid}:${post.id}:${target?.comment??""}`} userId={uid!} teamId={teamId} postId={post.id} canWrite={participates} focusComment={target?.post===post.id?target.comment:undefined} /> : null}
      </GlassCard>}
      ListFooterComponent={current?.more ? <Button secondary disabled={loading || busy} onPress={() => void load(current.page + 1)}>More group posts</Button> : access && canReadPosts(access) && !current?.posts.length && !loading ? <Text style={{ color: theme.muted }}>{target ? "This shared comment is unavailable." : "No club group posts yet."}</Text> : null}
    />
    <DestructiveActionSheet open={Boolean(confirmRemoval&&access?.moderator&&canBrowse)}
      title="Remove this post?" body="The post will no longer be visible in this club fan group."
      actionLabel="Confirm remove post" cancelLabel="Keep post" busyLabel="Removing…" busy={busy}
      onCancel={()=>setConfirmRemoval(null)} onConfirm={()=>{if(confirmRemoval&&access?.moderator&&current?.posts.some(post=>post.id===confirmRemoval))void act("remove_post",{postId:confirmRemoval}).then(ok=>{if(ok)setConfirmRemoval(value=>value===confirmRemoval?null:value);});}}/>
  </KeyboardAvoidingView>;
}
