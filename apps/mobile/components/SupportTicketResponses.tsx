import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { parseSupportThread, supportMessageLimit } from "../../../lib/support-ticket-messages";
import { supabase } from "../src/lib/supabase";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

const errorCopy = "Responses could not load. Try again.";
const ticketPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function SupportTicketResponses({ ticketId, uid }: { ticketId: string; uid: string }) {
  const t = useEntryTheme();
  const [invalidated, setInvalidated] = useState(false);
  const [revision, setRevision] = useState(0);
  const scope = `${uid}:${ticketId}:${revision}`;
  const [state, setState] = useState<{ scope: string; thread?: ReturnType<typeof parseSupportThread>; failed?: boolean } | null>(null);
  useEffect(() => {
    if (invalidated) return;
    let live = true;
    const controller = new AbortController();
    const { signal } = controller;
    const deadline = setTimeout(() => controller.abort(), 15000);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION" && (event === "SIGNED_OUT" || session?.user.id !== uid)) {
        controller.abort();
        setInvalidated(true);
        setState(null);
      }
    });
    async function load() {
      const read = <T,>(work: () => PromiseLike<T>) => awaitAbortable(work, signal, errorCopy);
      try {
        if (!ticketPattern.test(ticketId)) throw Error(errorCopy);
        const before = await read(() => supabase.auth.getSession());
        const session = before.data.session;
        if (before.error || !session?.access_token || session.user.id !== uid) throw Error(errorCopy);
        const result = await read(() => supabase.from("support_ticket_messages")
          .select("id,ticket_id,author_id,body,created_at").eq("ticket_id", ticketId)
          .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(supportMessageLimit + 1)
          .setHeader("Authorization", "Bearer " + session.access_token).abortSignal(signal));
        const after = await read(() => supabase.auth.getSession());
        if (result.error || after.error || after.data.session?.user.id !== uid || after.data.session.access_token !== session.access_token) throw Error(errorCopy);
        if (live) setState({ scope, thread: parseSupportThread(result.data, ticketId) });
      } catch {
        if (live) setState({ scope, failed: true });
      } finally {
        clearTimeout(deadline);
      }
    }
    void load();
    return () => {
      live = false;
      controller.abort();
      clearTimeout(deadline);
      subscription.unsubscribe();
    };
  }, [invalidated, scope, ticketId, uid]);
  const current = state?.scope === scope ? state : null;
  if (invalidated) return <Text accessibilityRole="alert" style={{ color: t.muted }}>Your session changed. Reopen Support.</Text>;
  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ color: t.foreground, fontWeight: "800" }}>Private responses</Text>
    {!current ? <Text accessibilityRole="progressbar" style={{ color: t.muted }}>Loading responses…</Text>
      : current.failed ? <Text accessibilityRole="alert" style={{ color: t.muted }}>{errorCopy}</Text>
      : !current.thread?.messages.length ? <Text style={{ color: t.muted }}>No responses yet.</Text>
      : <>
        {current.thread.older ? <Text style={{ color: t.muted }}>Showing the most recent 30 responses.</Text> : null}
        {current.thread.messages.map(message => <View key={message.id} style={{ gap: 3 }}>
          <Text style={{ color: t.foreground, fontWeight: "700" }}>{message.author_id === uid ? "You" : "HoopCheck support"}</Text>
          <Text style={{ color: t.muted }}>{new Date(message.created_at).toLocaleString()}</Text>
          <Text selectable style={{ color: t.foreground }}>{message.body}</Text>
        </View>)}
      </>}
    {current ? <Button secondary onPress={() => setRevision(value => value + 1)}>{current.failed ? "Retry responses" : "Refresh responses"}</Button> : null}
  </View>;
}
