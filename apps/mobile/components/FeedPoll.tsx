import { firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { feedAction, readPollTotals } from "../src/native/feedClient";
import { useEntryTheme } from "../src/theme";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type PollSnapshot = { scope: string; counts: Record<number, number>; mine: number | null };
export function FeedPoll({ userId, postId, options, enabled }: { userId: string; postId: string; options: string[]; enabled: boolean }) {
  const theme = useEntryTheme();
  const scope = JSON.stringify([userId, postId, options, enabled]);
  const current = useRef({ scope, epoch: 0 });
  const pending = useRef<symbol | null>(null);
  const [snapshot, setSnapshot] = useState<PollSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    current.current = { scope, epoch: current.current.epoch + 1 };
    pending.current = null; setBusy(false); setSnapshot(null); setError("");
    return () => { current.current = {scope:"",epoch:current.current.epoch+1}; pending.current=null; };
  }, [scope]);
  const visible = enabled && snapshot?.scope === scope ? snapshot : null;
  useEffect(() => {
    let active = true;
    if (!enabled) return;
    const epoch = current.current.epoch;
    const valid = () => active && current.current.scope === scope && current.current.epoch === epoch;
    setSnapshot(null); setError("");
    void readPollTotals(supabase, postId, userId).then(rows => {
      if (!valid()) return;
      const counts: Record<number, number> = {};
      let mine: number | null = null;
      for (const row of rows) {
        const index = Number(row.option_index), count = Number(row.votes_count);
        if (!Number.isInteger(index) || index < 0 || index >= options.length || !Number.isSafeInteger(count) || count < 0) throw Error("Invalid poll totals");
        counts[index] = count;
        if (row.voted_by_me === true) mine = index;
      }
      setSnapshot({scope,counts,mine});
    }).catch(() => { if (valid()) { setSnapshot(null); setError("Poll totals unavailable. Tap an option to vote or change your vote."); } });
    return () => { active = false; };
  }, [scope, userId, postId, options.length, enabled, revision]);
  async function vote(index: number) {
    if (!enabled || pending.current || !Number.isInteger(index) || index < 0 || index >= options.length) return;
    const epoch = current.current.epoch, request = Symbol("vote");
    pending.current = request; setBusy(true); setError("");
    const valid = () => current.current.scope === scope && current.current.epoch === epoch && pending.current === request;
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (!valid()) return;
      if (authError || !data.session || data.session.user.id !== userId || !data.session.access_token) throw new Error("Sign in again before voting.");
      const token = data.session.access_token;
      await feedAction(origin, token, "vote", postId, index, firstPartyTextFormFetch);
      if (!valid()) return;
      const after = await supabase.auth.getSession();
      if (!valid()) return;
      if(after.error || after.data.session?.user.id !== userId || after.data.session?.access_token !== token) throw Error("Account changed. Refresh the poll before voting again.");
      setSnapshot(null); setRevision(value => value + 1);
    } catch (failure) { if (valid()) { setSnapshot(null); setError(failure instanceof Error ? failure.message : "Vote could not be confirmed."); } }
    finally { if (valid()) { pending.current = null; setBusy(false); } }
  }
  return <View style={{ gap: 8 }}>
    {options.map((option, index) => <Pressable key={index} accessibilityRole="button" aria-pressed={visible?.mine === index} accessibilityState={{ selected: visible?.mine === index, disabled: busy || !enabled }} disabled={busy || !enabled} onPress={() => void vote(index)} style={{ minHeight: 48, padding: 12, borderRadius: theme.radius.control, backgroundColor: visible?.mine === index ? theme.accentSurface : theme.chip, borderWidth: 1, borderColor: visible?.mine === index ? theme.accent : theme.border }}>
      <Text style={{ color: theme.foreground }}>{option}{visible?.counts[index] === undefined ? "" : ` · ${visible.counts[index]}`}{visible?.mine === index ? " ✓" : ""}</Text>
    </Pressable>)}
    {error && enabled ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{error}</Text> : null}
  </View>;
}
