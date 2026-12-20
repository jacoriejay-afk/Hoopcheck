import { countLabel } from "../src/native/countCopy.ts";
import { clubCommentUrl, exactClubComment } from "../../../lib/social/club-comment-link";
import { useCommentChecks } from "../src/native/commentActions";
import { firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import { useEffect, useRef, useState } from "react";
import { Share, Text, TextInput, View } from "react-native";
import { useNativeDraft } from "../src/native/drafts";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { requireOnline } from "../src/native/network";
import { clubGroupAction, readGroupComments, type GroupComment } from "../src/native/clubGroups";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
const commentActionsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS === "true";
export function GroupComments({ postId, teamId, userId, canWrite, focusComment:requestedComment }: { postId: string; teamId: string; userId: string; canWrite: boolean; focusComment?:string }) {
  const focusComment = commentActionsEnabled ? requestedComment : undefined;
  const theme = useEntryTheme();
  const [rows, setRows] = useState<GroupComment[]>([]);
  const checks = useCommentChecks(supabase,"clubgroup",userId,postId,rows.map(row=>row.id),commentActionsEnabled);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useNativeDraft(`group:comment:${postId}`, userId);
  const [error, setError] = useState("");
  const request = useRef(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let valid = true;
    setLoading(true); setError("");
    const read = focusComment ? supabase.rpc("clubgroup_exact_comment",{p_post:postId,p_comment:focusComment}).then(({data,error})=>{
      if(error)throw error;
      const row=exactClubComment(data,postId,focusComment);
      return {comments:row?[{...row,author_id:"",created_at:"",profiles:null}]:[],more:false};
    }):readGroupComments(supabase,postId,page);
    void Promise.resolve(read).then(result => {
      if (!valid) return;
      setRows(previous => page ? [...new Map([...previous, ...result.comments].map(row => [row.id, row])).values()] : result.comments); setMore(result.more);
    }).catch(() => { if (valid) { setRows([]); setError("Comments could not load. Try again."); } }).finally(() => { if (valid) setLoading(false); });
    return () => { valid = false; };
  }, [postId, page, revision,focusComment]);
  async function send() {
    if (!canWrite || request.current || !draft.trim()) return;
    request.current = true; setSending(true); setError("");
    const text = draft;
    try {
      await requireOnline();
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || data.session?.user.id !== userId) throw new Error("Session changed. Sign in again.");
      await clubGroupAction(origin, data.session.access_token, teamId, "comment", { postId, text }, firstPartyTextFormFetch);
      setDraft(current => current === text ? "" : current); setPage(0); setRevision(value => value + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Comment could not be confirmed. Your draft is retained."); }
    finally { request.current = false; setSending(false); }
  }
  return <View style={{ gap: 12 }}>
    {rows.map(comment => <View key={comment.id} style={{ gap: 4 }}><Text style={{ color: theme.foreground, fontWeight: "800" }}>{comment.profiles?.display_name || "HoopCheck member"}</Text><Text style={{ color: theme.foreground }}>{comment.body}</Text>{checks.rows[comment.id] ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{canWrite ? <Button secondary disabled={Boolean(checks.pending[comment.id])} onPress={()=>void checks.toggle(comment.id)}>{checks.rows[comment.id].checked ? "Remove Check" : "Check"} · {checks.rows[comment.id].total}</Button> : <Text style={{color:theme.muted}}>{checks.rows[comment.id].total} {countLabel(checks.rows[comment.id].total,"Check","Checks")}</Text>}<Button secondary onPress={()=>{const url=clubCommentUrl(teamId,postId,comment.id);if(url)void Share.share({message:url}).catch(()=>setError("Could not share this comment."));}}>Share comment</Button></View> : null}{checks.failure===comment.id?<Text accessibilityRole="alert" style={{color:theme.muted}}>Could not update this Check.</Text>:null}</View>)}
    {loading ? <Text style={{ color: theme.muted }}>Loading comments…</Text> : !rows.length && !error ? <Text style={{ color: theme.muted }}>{focusComment?"This shared comment is unavailable.":"No comments yet."}</Text> : null}
    {more ? <Button secondary disabled={loading} onPress={() => setPage(value => value + 1)}>More comments</Button> : null}
    {canWrite ? <><TextInput accessibilityLabel="Club group comment" maxLength={1000} placeholder="Write a comment" placeholderTextColor={theme.muted} value={draft} onChangeText={setDraft} style={{ minHeight: 48, color: theme.foreground, backgroundColor: theme.input, padding: 12, borderRadius: theme.radius.control }} /><Button secondary disabled={sending || !draft.trim()} onPress={() => void send()}>{sending ? "Checking safety…" : "Send comment"}</Button></> : null}
    {error ? <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>{error}</Text><Button secondary onPress={() => setRevision(value => value + 1)}>Retry comments</Button></View> : null}
  </View>;
}
