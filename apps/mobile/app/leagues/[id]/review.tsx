import { useHaptics } from "../../../src/native/haptics";
import { requireOnline, useNetwork } from "../../../src/native/network";
import { OfflineBanner } from "../../../components/OfflineBanner";
import { traceFlow } from "../../../src/native/telemetry";
import { useEntryTheme } from "../../../src/theme";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { AppText as Text } from "../../../components/AppText";
import { BrandHeading } from "../../../components/BrandHeading";
import { Button } from "../../../src/primitives";
import { leaveReview } from "../../../src/native/reviewBack";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";
import { confirmedReviewSubmission } from "../../../src/native/verifiedReviewSeasons";
import { firstPartyJsonFetch } from "../../../src/native/firstPartyJsonFetch";
import { readReviewAccess, sameReviewSession } from "../../../src/native/reviewAccess";
import { buildCoachReviewPayload, coachReviewErrorMessage, COACH_REVIEW_RATING_FIELDS, validateCoachReviewDraft, type CoachReviewRatings } from "../../../src/native/coachReview";

const API_BASE_URL = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim().replace(/\/+$/, "") ?? "";
const EMPTY_RATINGS: CoachReviewRatings = { overall_rating: 0, communication_rating: 0, professionalism_rating: 0, development_rating: 0, payment_rating: 0 };

export default function LeagueReviewScreen() {
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const haptic = useHaptics();
  const { offline } = useNetwork();
  const params = useLocalSearchParams<{ id?: string | string[]; leagueName?: string | string[] }>();
  const leagueId = Array.isArray(params.id) ? params.id[0] : params.id;
  const leagueName = Array.isArray(params.leagueName) ? params.leagueName[0] : params.leagueName;
  const [canWrite, setCanWrite] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false), [checkError, setCheckError] = useState(""), [revision, setRevision] = useState(0);
  const authVersion = useRef(0);
  const owner = useRef<string | null>(null), invalidated = useRef(false);
  const [sessionInvalidated, setSessionInvalidated] = useState(false);
  const [identityReady, setIdentityReady] = useState(false);
  function observeIdentity(id: string | undefined) {
    if (invalidated.current) return false;
    if (!id || (owner.current !== null && owner.current !== id)) {
      invalidated.current = true; authVersion.current++; setSessionInvalidated(true);
      setCanWrite(null); setTitle(""); setBody(""); setAnonymous(false);
      setRatings(EMPTY_RATINGS);
      setChecking(false); setCheckError(""); setError(""); setSubmitting(false);
      return false;
    }
    owner.current = id; setIdentityReady(true); return true;
  }
  const [ratings, setRatings] = useState<CoachReviewRatings>(EMPTY_RATINGS);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittedLeague = useRef<string | null>(null), submissionLock = useRef(false);
  const [confirmedLeague, setConfirmedLeague] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { observeIdentity(session?.user.id); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (invalidated.current) return;
    let live = true; const generation = authVersion.current; const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    setCanWrite(null); setCheckError(""); setChecking(true);
    void (async () => { try {
      if (!leagueId || offline) throw Error("Reconnect to check review eligibility.");
      if (!API_BASE_URL) throw Error("Review access is temporarily unavailable.");
      const { data: { session } } = await supabase.auth.getSession();
      if (!live || !observeIdentity(session?.user.id) || !session) return;
      const access = await readReviewAccess(API_BASE_URL, session.access_token, leagueId, controller.signal, firstPartyJsonFetch, "league");
      const { data: after } = await supabase.auth.getSession();
      if (live && generation === authVersion.current && observeIdentity(after.session?.user.id) && sameReviewSession(session,after.session)) setCanWrite(access.canWrite);
    } catch { if (live && !invalidated.current) setCheckError("Review eligibility could not load. Retry when connected."); } finally { clearTimeout(timeout); if (live && !invalidated.current) setChecking(false); } })();
    return () => { live = false; clearTimeout(timeout); controller.abort(); };
  }, [leagueId, offline, revision]);
  useEffect(() => { if (error) haptic("error"); }, [error, haptic]);

  async function submitReview() {
    if (submissionLock.current || submittedLeague.current === leagueId || invalidated.current || !owner.current) return;
    const submittedVersion = authVersion.current;
    setError("");
    if (!leagueId) { setError("This league could not be identified. Return to the league profile and try again."); return; }
    if (canWrite !== true) { setError("Your account is not eligible to review this league."); return; }
    if (!API_BASE_URL) { setError("Review submission is temporarily unavailable. Try again later."); return; }
    const draft = { ratings, title, body, anonymous };
    const validation = validateCoachReviewDraft(draft);
    if (validation) { setError(validation); return; }
    submissionLock.current=true;
    setSubmitting(true);
    try {
      await requireOnline();
      const { data, error: sessionError } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (invalidated.current || submittedVersion !== authVersion.current) return;
      if (sessionError || !token || !observeIdentity(data.session?.user.id)) {
        setError("Your session has expired. Sign in again before submitting a review.");
        return;
      }
      if (!data.session || !(await readReviewAccess(API_BASE_URL,token,leagueId,undefined,firstPartyJsonFetch,"league")).canWrite) { setError("League review eligibility could not be confirmed."); return; }
      const {data:latest}=await supabase.auth.getSession();
      if(invalidated.current || submittedVersion!==authVersion.current || !sameReviewSession(data.session,latest.session)) return;
      const {coach_id: _target,...fields}=buildCoachReviewPayload(leagueId,draft);
      const response = await traceFlow("posting", () => firstPartyJsonFetch(API_BASE_URL + "/api/reviews", {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...fields, league_id:leagueId }),
      }));
      const result = await response.json().catch(() => ({})) as { error?: string; id?: string; status?: string };
      if (invalidated.current || submittedVersion !== authVersion.current) return;
      if (!response.ok) {
        setError(coachReviewErrorMessage(response.status, result.error).replace("this coach","this league"));
        return;
      }
      const {data:after}=await supabase.auth.getSession();
      if(invalidated.current || submittedVersion!==authVersion.current || !sameReviewSession(data.session,after.session))return;
      if (!confirmedReviewSubmission(response.status,result)) { setError("Submission could not be confirmed. Check your review history before retrying."); return; }
      submittedLeague.current=leagueId;
      setConfirmedLeague(leagueId);
      haptic("reviewSubmitted");
    } catch (cause) {
      if (invalidated.current || submittedVersion !== authVersion.current) return;
      setError(cause instanceof Error && cause.message.includes("offline") ? cause.message : "Could not connect to HoopCheck. Nothing was confirmed as sent. Your text stays here; reconnect and try again.");
    } finally {
      submissionLock.current=false;
      setSubmitting(false);
    }
  }

  if (sessionInvalidated) return <SafeAreaView style={styles.safe}><View style={styles.content}><Text accessibilityRole="alert" style={styles.noticeText}>Your session changed. Reopen this review form.</Text><Pressable onPress={() => leaveReview(router, "leagues/[id]/review", params)}><Text style={styles.back}>Back to league</Text></Pressable></View></SafeAreaView>;
  if (!identityReady) return <SafeAreaView style={styles.safe}><View style={styles.content}><ActivityIndicator color={theme.accent} /><Text style={styles.noticeText}>Checking your account…</Text></View></SafeAreaView>;
  if (leagueId && confirmedLeague===leagueId) return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BrandHeading accessibilityRole="header">Review submitted</BrandHeading>
        <Text accessibilityLiveRegion="polite" style={styles.subtitle}>Your review was sent for moderation. It won’t appear publicly unless approved.</Text>
        <Button secondary onPress={() => router.replace({pathname:"/leagues/[id]",params:{id:leagueId}})}>Back to league</Button>
      </ScrollView>
    </SafeAreaView>
  );
  return (
    <SafeAreaView style={styles.safe}>
      <OfflineBanner savedAt={null} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => leaveReview(router, "leagues/[id]/review", params)}><Text style={styles.back}>‹ Back to league</Text></Pressable>
        <Text style={styles.kicker}>PLAYER EXPERIENCE</Text>
        <Text style={styles.heading}>Review {leagueName || "this league"}</Text>
        <Text style={styles.subtitle}>Share a factual account of your experience to help players make informed decisions. Reviews are moderated before publication.</Text>
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Who can submit?</Text>
          <Text style={styles.noticeText}>Submission requires a confirmed email, verified professional player profile, active HoopCheck membership, and the existing league review eligibility requirements. The server checks these requirements.</Text>
        </View>
        {checking ? <ActivityIndicator color={theme.accent} /> : checkError ? <><Text accessibilityRole="alert" style={styles.noticeText}>{checkError}</Text><Pressable accessibilityRole="button" onPress={() => setRevision(v => v + 1)}><Text style={styles.back}>Retry</Text></Pressable></> : canWrite === false ? <Text style={styles.noticeText}>Your account is not eligible to review this league yet. Eligibility requires an active membership.</Text> : null}
        {COACH_REVIEW_RATING_FIELDS.map(field => (
          <View key={field.key} style={styles.ratingGroup}>
            <Text style={styles.label}>{field.label.toUpperCase()}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={field.label} style={styles.stars}>
              {[1, 2, 3, 4, 5].map(value => (
                <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`${field.label}: ${value} out of 5`} accessibilityState={{ checked: ratings[field.key] === value }} onPress={() => setRatings(current => ({ ...current, [field.key]: value }))} style={[styles.starButton, ratings[field.key] >= value && styles.starSelected]}>
                  <Text style={[styles.starText, ratings[field.key] >= value && styles.starTextSelected]}>{value}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        <Text style={styles.label}>TITLE (OPTIONAL)</Text>
        <TextInput accessibilityLabel="Review title (optional)" value={title} onChangeText={setTitle} placeholder="Summarize your experience" placeholderTextColor={theme.muted} style={styles.input} maxLength={120} />
        <Text style={styles.label}>YOUR REVIEW</Text>
        <TextInput accessibilityLabel="Your review" value={body} onChangeText={setBody} placeholder="Describe your experience with specific, factual details. Avoid personal information and claims you cannot support." placeholderTextColor={theme.muted} style={[styles.input, styles.textArea]} multiline textAlignVertical="top" maxLength={5000} />
        <Text style={styles.charCount}>{body.length}/5000 characters (minimum 20)</Text>
        <View style={styles.anonymousRow}>
          <View style={styles.anonymousCopy}>
            <Text style={styles.anonymousTitle}>Submit anonymously</Text>
            <Text style={styles.anonymousHint}>Your public review will not display your name. HoopCheck still processes your account to verify eligibility and moderate submissions.</Text>
          </View>
          <Switch accessibilityLabel="Submit anonymously" value={anonymous} onValueChange={setAnonymous} trackColor={{ false: theme.border, true: theme.accent }} />
        </View>
        {error ? <View accessibilityRole="alert" style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}
        <Pressable accessibilityRole="button" disabled={submitting || offline || canWrite !== true} onPress={() => void submitReview()} style={[styles.submit, submitting && styles.disabled]}>
          {submitting ? <ActivityIndicator color={theme.foreground} /> : <Text style={styles.submitText}>{offline ? "Reconnect to submit · nothing sent" : "Submit for moderation"}</Text>}
        </Pressable>
        <Text style={styles.footer}>Do not include private contact details, threats, discriminatory language, or information about another person that they would reasonably expect to remain private.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: ReturnType<typeof useEntryTheme>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingBottom: 38, width: "100%", maxWidth: 640, alignSelf: "center" },
  back: { color: theme.accent, fontSize: 15, fontWeight: "800", marginBottom: 24 },
  kicker: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  heading: { color: theme.foreground, fontFamily: "HoopCheckDisplay", fontSize: 34, lineHeight: 40, marginTop: 8 },
  subtitle: { color: theme.muted, fontSize: 14, lineHeight: 21, marginTop: 10, marginBottom: 18 },
  notice: { backgroundColor: theme.accentSurface, borderColor: theme.border, borderWidth: 0, borderLeftWidth: 3, borderLeftColor: theme.accent, borderRadius: 8, padding: 16, marginBottom: 22 },
  noticeTitle: { color: theme.foreground, fontWeight: "900", fontSize: 14 },
  noticeText: { color: theme.foreground, fontSize: 13, lineHeight: 19, marginTop: 5 },
  label: { color: theme.muted, fontSize: 11, fontWeight: "900", letterSpacing: 0.8, marginBottom: 8 },
  input: { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, minHeight: 48, paddingHorizontal: 13, paddingVertical: 12, color: theme.foreground, fontSize: 15, marginBottom: 18 },
  ratingGroup: { marginBottom: 20 },
  stars: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  starButton: { minWidth: 44, minHeight: 44, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" },
  starSelected: { backgroundColor: theme.accentSurface, borderColor: theme.accent },
  starText: { color: theme.muted, fontSize: 15, fontWeight: "800" },
  starTextSelected: { color: theme.accentText },
  textArea: { minHeight: 150, paddingTop: 13 },
  charCount: { color: theme.muted, fontSize: 12, alignSelf: "flex-end", marginTop: -10, marginBottom: 18 },
  anonymousRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius.card, padding: 14, marginBottom: 16 },
  anonymousCopy: { flex: 1, minWidth: 0 },
  anonymousTitle: { color: theme.foreground, fontSize: 14, fontWeight: "800" },
  anonymousHint: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  errorBox: { backgroundColor: theme.errorSurface, borderRadius: 10, padding: 12, marginBottom: 14 },
  errorText: { color: theme.error, fontSize: 13, lineHeight: 19 },
  submit: { minHeight: 52, borderRadius: 10, backgroundColor: theme.button, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 10 },
  submitText: { textAlign: "center", color: theme.onButton, fontSize: 15, fontWeight: "900" },
  disabled: { opacity: 0.65 },
  footer: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 18 },
});
