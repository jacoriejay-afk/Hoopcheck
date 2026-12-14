import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { requestStaff, type Club } from "../../../lib/team-hq/staff-client.mjs";
import { supabase } from "../src/lib/supabase";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { Button, Input } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

type Target = Club & { reviewId: string };

export function OfficialReply(target: Target) {
  if (process.env.EXPO_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED !== "true" ||
      process.env.EXPO_PUBLIC_TEAM_HQ_REPLIES_ACCEPTED !== "true") return null;
  return <EligibleReply {...target} />;
}

function EligibleReply(target: Target) {
  const { account } = useNativeAccount();
  const active = useActiveScreen();
  if (!active || !account || !["coach", "manager"].includes(account.user.accountType)) return null;
  return <ReplyForm key={[account.user.id,target.directory,target.clubId,target.reviewId].join("/")} {...target} owner={account.user.id} />;
}

function ReplyForm({ owner, ...target }: Target & { owner: string }) {
  const theme = useEntryTheme();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function submit() {
    if (pending.current || sent || !body.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      await requestStaff({
        enabled:true, scoped:true, ownerId:owner, signal:controller.signal,
        operation:{action:"reply_submit", ...target, body:body.trim()},
        getSession:async () => {
          const {data:{session},error} = await supabase.auth.getSession();
          return !error && session ? {userId:session.user.id,token:session.access_token} : null;
        },
        rpc:(_operation,token,signal) => supabase.rpc("team_hq_scoped_reply",{
          p_directory:target.directory,p_club:target.clubId,p_review:target.reviewId,p_body:body.trim()
        }).setHeader("Authorization","Bearer "+token).abortSignal(signal)
      });
      if (controller.signal.aborted) return;
      setSent(true);
      setBody("");
      setMessage("Official reply submitted for moderation.");
    } catch {
      if (!controller.signal.aborted) setMessage("Submission could not be confirmed. Refresh this review before retrying.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <View style={{gap:theme.spacing.sm}}>
    {!open && <Button secondary onPress={() => setOpen(true)}>Reply as club staff</Button>}
    {open && !sent && <>
      <Input accessibilityLabel="Official review reply" placeholder="Official review reply" multiline maxLength={2000} editable={!busy} value={body} onChangeText={setBody}/>
      <Button disabled={busy || !body.trim()} onPress={() => void submit()}>Submit for moderation</Button>
      <Button secondary disabled={busy} onPress={() => {setOpen(false);setBody("");setMessage("");}}>Cancel</Button>
    </>}
    {message && <Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text>}
  </View>;
}
