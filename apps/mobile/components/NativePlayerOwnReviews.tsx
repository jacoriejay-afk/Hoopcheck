import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { readWithDeadline } from "../src/native/readDeadline";
import { useEntryTheme } from "../src/theme";
import { Button } from "../src/primitives";
import { ContentLoadingPlaceholder } from "./ContentLoadingPlaceholder";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { projectOwnReviewsPage, type OwnProfileReview } from "../src/native/ownProfileReviews";

/** The Reviews tab on the owner's own profile: the team/league/coach reviews
 * this player has written, read through the existing owner-scoped
 * get_own_reviews_page RPC (the same source as the web account's My
 * Reviews). No per-author read exists for other players' profiles, and
 * review anonymity rules bar inventing one, so this mounts only for the
 * owner. */
export function NativePlayerOwnReviews({ owner }: { owner: string }) {
  const theme = useEntryTheme();
  const router = useRouter();
  const { language } = useNativeLanguage();
  const ft = (value: string) => nativeFeatureText(language, value);
  const [state, setState] = useState<{ owner: string; rows: OwnProfileReview[]; failed: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    setState(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    async function load() {
      try {
        const session = await readWithDeadline(() => supabase.auth.getSession());
        if (session.error || !session.data.session || session.data.session.user.id !== owner) throw Error("Account changed");
        const { access_token: token } = session.data.session;
        const header = "Bearer " + token;
        const rows: OwnProfileReview[] = [];
        let after: string | null = null;
        for (let pageIndex = 0; pageIndex < 3; pageIndex++) {
          const result = await supabase.rpc("get_own_reviews_page", { p_expected_owner: owner, p_after: after }).setHeader("Authorization", header).abortSignal(controller.signal);
          if (result.error) throw Error("Reviews unavailable");
          const page = projectOwnReviewsPage(result.data, owner, after);
          if (!page) throw Error("Reviews unavailable");
          rows.push(...page);
          if (page.length < 100) break;
          after = page[page.length - 1].id;
        }
        const afterSession = await readWithDeadline(() => supabase.auth.getSession());
        if (!live.current || controller.signal.aborted || afterSession.error || afterSession.data.session?.user.id !== owner || afterSession.data.session.access_token !== token) return;
        rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));
        setState({ owner, rows, failed: false });
      } catch { if (live.current) setState({ owner, rows: [], failed: true }); }
      finally { clearTimeout(timer); }
    }
    void load();
    return () => { live.current = false; controller.abort(); clearTimeout(timer); };
  }, [owner, revision]);
  const current = state?.owner === owner ? state : null;
  if (!current) return <ContentLoadingPlaceholder variant="feed" label={ft("Loading reviews…")} />;
  if (current.failed) return <View style={{ gap: 8, paddingVertical: 8 }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>{ft("Your reviews could not be loaded.")}</Text><Button secondary onPress={() => setRevision(value => value + 1)}>{ft("Retry reviews")}</Button></View>;
  if (!current.rows.length) return <Text style={{ color: theme.muted, paddingVertical: 8 }}>{ft("No reviews yet. Reviews you write for teams, leagues and coaches will appear here.")}</Text>;
  return <View style={{ gap: 10, paddingVertical: 8 }}>
    {current.rows.map(review => {
      const kind = review.coach_id ? "Coach" : review.team_id ? "Team" : "League";
      const targetId = review.coach_id ?? review.team_id ?? review.league_id;
      const content = <>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: theme.accentText, ...theme.type.caption, fontWeight: "800", letterSpacing: .5 }}>{ft(kind).toUpperCase()}</Text>
          <Text style={{ color: theme.muted, ...theme.type.caption }}>{review.overall_rating}/5 · {new Date(review.created_at).toLocaleDateString()} · {review.status}</Text>
        </View>
        {review.title ? <Text style={{ color: theme.foreground, ...theme.type.section }}>{review.title}</Text> : null}
        <Text style={{ color: theme.foreground, ...theme.type.body }}>{review.body}</Text>
      </>;
      const style = { gap: 6, padding: 12, borderRadius: theme.radius.card, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface } as const;
      return targetId ? <Pressable key={review.id} accessibilityRole="link" accessibilityLabel={`${ft(kind)} review, ${review.overall_rating}/5`} onPress={() => router.push({ pathname: review.coach_id ? "/coaches/[id]" : review.team_id ? "/teams/[id]" : "/leagues/[id]", params: { id: targetId } })} style={style}>{content}</Pressable>
        : <View key={review.id} style={style}>{content}</View>;
    })}
  </View>;
}
