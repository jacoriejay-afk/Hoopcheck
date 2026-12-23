import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { nativePrivateStoryReactionsEnabled, privateStoryReactionsClient, storyReactionKinds, type StoryReactionKind, type StoryReactionScope, type StoryReactionState } from "../../../lib/hoopfeed/private-story-reactions";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";

// Explicit source hold while production cannot execute the RPCs. An env-only change cannot expose it.
const signedStoryReactionsAccepted: boolean = false;
export const storyReactionBarEnabled = signedStoryReactionsAccepted && nativePrivateStoryReactionsEnabled;
const client = privateStoryReactionsClient(supabase, "native");
// Module scope keeps the current-time read out of the component render scope
// (react-hooks/purity); the toggle handler still checks expiry at press time.
const storyScopeExpired = (expiresAt: string) => Date.parse(expiresAt) <= Date.now();

type IoniconName = ComponentProps<typeof Ionicons>["name"];
const reactionPresentation: Record<StoryReactionKind, { icon: IoniconName; iconReacted: IoniconName; label: string }> = {
  check: { icon: "checkmark-circle-outline", iconReacted: "checkmark-circle", label: "Check" },
  heart: { icon: "heart-outline", iconReacted: "heart", label: "Heart" },
  fire: { icon: "flame-outline", iconReacted: "flame", label: "Fire" },
};

export function StoryReactionBar({ scope, active }: { scope: StoryReactionScope; active: boolean }) {
  const theme = useEntryTheme(), { owner, author, story, expiresAt } = scope;
  const [state, setState] = useState<StoryReactionState | null>(null), [busyKind, setBusyKind] = useState<StoryReactionKind | null>(null), [status, setStatus] = useState("");
  const request = useRef<AbortController | null>(null), invalid = useRef(false);
  const activeRef = useRef(active), scopeRef = useRef(scope);
  useLayoutEffect(() => { activeRef.current = active; scopeRef.current = scope; }, [active, scope]);
  useEffect(() => {
    const subscription = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_OUT" && session?.user.id === owner) return;
      invalid.current = true; request.current?.abort();
      setState(null); setBusyKind(null); setStatus("");
    });
    return () => subscription.data.subscription.unsubscribe();
  }, [owner]);
  useEffect(() => {
    setState(null); setStatus("");
    if (!storyReactionBarEnabled || !active || invalid.current || Date.parse(expiresAt) <= Date.now()) return;
    const ctrl = new AbortController(); request.current = ctrl;
    void client.state(scopeRef.current, ctrl.signal).then(next => {
      if (!ctrl.signal.aborted && !invalid.current && activeRef.current && next) setState(next);
    }).catch(() => { /* Without verified reaction state, no bar is shown. */ });
    return () => { ctrl.abort(); if (request.current === ctrl) request.current = null; };
  }, [active, owner, author, story, expiresAt]);
  async function toggle(kind: StoryReactionKind) {
    if (!storyReactionBarEnabled || !state || !activeRef.current || invalid.current || busyKind || storyScopeExpired(expiresAt)) return;
    const ctrl = new AbortController(); request.current = ctrl; setBusyKind(kind); setStatus("");
    try {
      const reacted = await client.set(scopeRef.current, kind, !state[kind], ctrl.signal);
      if (ctrl.signal.aborted || invalid.current || !activeRef.current) return;
      setState(current => current ? {
        check: kind === "check" ? reacted : current.check,
        heart: kind === "heart" ? reacted : current.heart,
        fire: kind === "fire" ? reacted : current.fire,
      } : current);
    } catch {
      if (!ctrl.signal.aborted && !invalid.current && activeRef.current) setStatus("Reaction not confirmed. Retry.");
    } finally {
      if (request.current === ctrl) request.current = null;
      setBusyKind(null);
    }
  }
  if (!storyReactionBarEnabled || !active || !state) return null;
  return <View style={{ padding: 10, gap: 8, borderRadius: 16, backgroundColor: theme.background }}>
    <View style={{ flexDirection: "row", gap: 8 }}>
      {storyReactionKinds.map(kind => {
        const reacted = state[kind], presentation = reactionPresentation[kind];
        return <Pressable key={kind} accessibilityLabel={`${presentation.label} reaction`} accessibilityState={{ selected: reacted, busy: busyKind === kind }}
          disabled={busyKind !== null} onPress={() => void toggle(kind)}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: reacted ? theme.foreground : theme.border, borderRadius: 12 }}>
          <Ionicons name={reacted ? presentation.iconReacted : presentation.icon} size={20} color={reacted ? theme.foreground : theme.muted} />
          <Text style={{ color: reacted ? theme.foreground : theme.muted, fontWeight: reacted ? "700" : "400" }}>{presentation.label}</Text>
        </Pressable>;
      })}
    </View>
    {status ? <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{status}</Text> : null}
  </View>;
}
