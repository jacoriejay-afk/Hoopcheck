"use client";
import PremiumBadgeCase from "../../components/PremiumBadgeCase";
import FoundingMemberBadge from "../../components/FoundingMemberBadge";

import { useEffect, useState } from "react";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { HoopIcon, VerifiedBadge } from "../../components/HoopCheckUI";
import Link from "next/link";
import HoopLoading from "../../components/HoopLoading";
import { supabase } from "../../lib/supabase";
import { readOwnProfile } from "../../lib/read-own-profile";
import { readOwnReviews } from "../../lib/own-review-reads";
import { getEffectiveMembership } from "../../lib/billing/client-membership";
import ThemeToast from "../../components/ThemeToast";
import Surface from "../../components/Surface";
import { profileCover } from "../../components/SocialProfileHeader";
import ProfileAppearance from "../../components/ProfileAppearance";
import AccountWorkspaces from "./AccountWorkspaces";
import RoleQuickLinks from "../../components/RoleQuickLinks";
import "../../components/role-quick-links.css";
import { GroupCard, Row } from "../../components/LayoutSystem";
import { useTheme } from "../../components/ThemeProvider";
import { normalizeThemePreference, usesDarkPalette } from "../../lib/theme-preference";
import { webLanguageNames } from "../../components/WebLanguagePicker";
import { useLanguage, type Language } from "../../components/LanguageProvider";
import { nativeText } from "../../apps/mobile/src/native/languageCopy";
import { calculateProfileCompletion } from "../../lib/profile-completion";
import PlayerProfileCompletionCard from "../../components/PlayerProfileCompletionCard";
import PlayerReviewChecklist from "../../components/PlayerReviewChecklist";
import TeamLeaguePicker from "../../components/TeamLeaguePicker";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import ArenaSelfCheckinPanel from "../../components/ArenaSelfCheckinPanel";

type Subscription = {
  plan: "pro" | "premium" | null;
  status: string | null;
  current_period_end: string | null;
  access_status?: string | null;
  cancel_at_period_end: boolean | null;
};

type Profile = {
  account_type: "player"|"coach"|"scout"|"agent"|"fan";
  basketball_type?: "mens"|"womens"|null;
  display_name: string | null;
  username?: string | null;
  first_name: string | null;
  last_name: string | null;
  professional_experience: boolean;
  bio: string | null;
  position: string | null;
  years_pro: number | null;
  current_country: string | null;
  current_country_public: boolean;
  current_team: string | null;
  height?: string | null;
  hometown?: string | null;
  favorite_leagues?: string | null;
  free_agent?: boolean | null;
  selected_team_id?: string | null;
  selected_womens_team_id?: string | null;
  favorite_teams?: string | null;
  profile_visibility: "public" | "private" | "players_only";
  player_verified: boolean; coach_verified?: boolean; coach_profile_id?: string | null; experience_summary?: string | null;
  profile_claimed: boolean;
  avatar_url: string | null;
  avatar_moderation_status: "pending" | "approved" | "rejected";
  moderation_status?: string | null;
  moderation_note?: string | null;
};
type Review = { id: string; status: string; title: string | null; body: string; overall_rating: number; created_at: string; coach_id: string | null; team_id: string | null; league_id: string | null; };
type Target = { id: string; name: string };

const emptyProfile: Profile = {
  account_type: "player",
  display_name: null, first_name: null, last_name: null, professional_experience: false,
  bio: null, position: null, years_pro: null, current_country: null, current_country_public: true, current_team: null, favorite_teams: null,
  profile_visibility: "public", player_verified: false, profile_claimed: true,
  avatar_url: null, avatar_moderation_status: "approved"
};

function SettingsGlyph({name}:{name:string}) {
  const paths:Record<string,string>={user:"M20 21a8 8 0 0 0-16 0 M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10",mail:"M4 5h16v14H4z M4 7l8 6 8-6",lock:"M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",crown:"M2 7l5 4 5-8 5 8 5-4-2 13H4z",moon:"M20 15A8 8 0 0 1 9 4a8 8 0 1 0 11 11z",globe:"M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20",message:"M21 11.5a8.5 8.5 0 0 1-12.8 7.3L3 20l1.2-4.2A8.5 8.5 0 1 1 21 11.5z", "user-plus":"M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M19 8v6 M16 11h6",star:"m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z",activity:"M3 12h4l3-8 4 16 3-8h4", "map-pin":"M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0z M12 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4",eye:"M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",help:"M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",headphones:"M3 14v-3a9 9 0 0 1 18 0v3 M3 14h4v7H5a2 2 0 0 1-2-2z M21 14h-4v7h2a2 2 0 0 0 2-2z",file:"M14 2H6v20h12V8z M14 2v6h6 M9 13h6 M9 17h6",shield:"M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 12l2 2 4-4",logout:"M10 17l5-5-5-5 M15 12H3 M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7",trash:"M3 6h18 M8 6V4h8v2 M19 6l-1 15H6L5 6 M10 11v6 M14 11v6"};
  return <span className="hc-setting-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]||paths.user}/></svg></span>;
}
function SettingsGroup({title,children,danger=false}:{title:string;children:React.ReactNode;danger?:boolean}) {
 return <GroupCard title={title} className={"hc-settings-group"+(danger?" is-danger":"")}>{children}</GroupCard>;
}
function SettingsRow({icon,label,value,href,onClick,danger=false}:{icon:string;label:string;value:string;href?:string;onClick?:()=>void;danger?:boolean}) {
 return <Row icon={<SettingsGlyph name={icon}/>} label={<strong>{label}</strong>} value={value} href={href} onClick={onClick} className={"hc-setting-row"+(danger?" is-danger":"")}/>;
}
function SettingsToggle({icon,label,checked,onChange}:{icon:string;label:string;checked:boolean;onChange:(value:boolean)=>void}) {
 return <div className="hc-setting-row"><SettingsGlyph name={icon}/><span className="hc-setting-copy"><strong>{label}</strong></span><button type="button" role="switch" aria-checked={checked} className={"hc-switch"+(checked?" is-on":"")} onClick={()=>onChange(!checked)}><span/></button></div>;
}

export default function AccountPage() {
  const { theme: themePreference, setTheme: setGlobalTheme } = useTheme();
  const darkAppearance = usesDarkPalette(themePreference, typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const { t,language:preferredLanguage,saveAccountLanguage,languageSaving } = useLanguage();
  const [email, setEmail] = useState("");
  const [cover, setCover] = useState(profileCover(null));
  const [membershipError, setMembershipError] = useState("");
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  useEffect(() => {
    const reveal = () => {
      if (window.location.hash === "#profile-appearance") setAppearanceOpen(true);
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  const [userId, setUserId] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [targets, setTargets] = useState<Record<string, Target>>({});
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [verified, setVerified] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [position, setPosition] = useState("");
  const [yearsPro, setYearsPro] = useState("");
  const [currentCountry, setCurrentCountry] = useState("");
  const [countryPublic, setCountryPublic] = useState(false);
  const [currentTeam, setCurrentTeam] = useState("");
  const [height, setHeight] = useState("");
  const [reviewTeamId, setReviewTeamId] = useState("");
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [favoriteTeam, setFavoriteTeam] = useState("");
  const [hometown, setHometown] = useState("");
  const [nationality, setNationality] = useState("");
  const [interests, setInterests] = useState("");
  const [favoriteLeagues, setFavoriteLeagues] = useState("");
  const [coachingExperience, setCoachingExperience] = useState("");
  const [freeAgent, setFreeAgent] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarStatus, setAvatarStatus] = useState<"pending"|"approved"|"rejected">("approved");
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropPreview, setCropPreview] = useState("");
  const [cropZoom, setCropZoom] = useState(1);
  const [notificationPreferences, setNotificationPreferences] = useState({game_chat_alerts:true,new_follower:true,team_reviews:true,hoopfeed_activity:true});
  const [settingsVisibility, setSettingsVisibility] = useState<"public"|"private"|"players_only">("public");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [passwordModal, setPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [adminRole, setAdminRole] = useState<"admin"|"moderator"|null>(null);
  // Saved career stops navigate here without changing team-review eligibility.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("reviewTeam");
    if (value && /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value)) setReviewTeamId(value);
  }, []);
  useEffect(() => {
    if (loading || window.location.hash !== "#team-review-checklist") return;
    document.getElementById("team-review-checklist")?.scrollIntoView({block:"start"});
  }, [loading, reviewTeamId]);


  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      const sessionMissing = isAuthSessionMissingError(authError) || authError?.code === "session_not_found" || authError?.code === "refresh_token_not_found";
      if (authError && !sessionMissing) throw new Error("We could not verify your sign-in. Try loading your account again.");
      if (!user) {
        const { pathname, search, hash } = window.location;
        window.location.replace(`/login?${new URLSearchParams({ returnTo: pathname + search + hash })}`);
        return;
      }
      setEmail(user.email ?? "");
      setCover(profileCover(user.user_metadata?.hoopcheck_profile_cover));
      setEmailConfirmed(Boolean(user.email_confirmed_at));
      setUserId(user.id);
      const [{ data: profileData, error: profileError }, { data: subscriptionData, error: subscriptionError }, { data: adminRoleData }] = await Promise.all([
        readOwnProfile<Profile>(user.id, "account_type,basketball_type,display_name,username,first_name,last_name,professional_experience,bio,position,years_pro,current_country,current_country_public,current_team,favorite_teams,profile_visibility,player_verified,coach_verified,coach_profile_id,experience_summary,profile_claimed,avatar_url,avatar_moderation_status,moderation_status,moderation_note,height,hometown,nationality,interests,favorite_leagues,free_agent,selected_team_id,selected_womens_team_id"),
        getEffectiveMembership(user.id),
        supabase.rpc("get_current_user_admin_role"),
      ]);
      if (profileError || !profileData) throw new Error("Your profile could not be loaded. Refresh and try again.");
      const nextProfile: Profile = profileData
        ? { ...emptyProfile, ...profileData }
        : emptyProfile;
      setProfile(nextProfile);
      setDisplayName(nextProfile.display_name ?? "");
      setBio(nextProfile.bio ?? "");
      setPosition(nextProfile.position ?? "");
      setYearsPro(nextProfile.years_pro?.toString() ?? "");
      setCurrentCountry(nextProfile.current_country ?? "");
      setCountryPublic(Boolean(nextProfile.current_country_public));
      setCurrentTeam((nextProfile as any).free_agent ? "" : nextProfile.current_team ?? "");
      setHeight(nextProfile.height ?? "");
      setReviewTeamId((nextProfile.basketball_type === "womens" ? nextProfile.selected_womens_team_id : nextProfile.selected_team_id) || "");
      setFavoriteTeam(nextProfile.favorite_teams ?? "");
      setHometown((nextProfile as any).hometown ?? "");
      setNationality((nextProfile as any).nationality ?? "");
      setFreeAgent(Boolean((nextProfile as any).free_agent));
      setInterests((nextProfile as any).interests ?? "");
      setFavoriteLeagues((nextProfile as any).favorite_leagues ?? "");
      setCoachingExperience((nextProfile as any).experience_summary ?? "");
      setSettingsVisibility(nextProfile.profile_visibility);
      setAvatarUrl(nextProfile.avatar_url ?? "");
      setAvatarStatus(nextProfile.avatar_moderation_status ?? "approved");
      setMembershipError(subscriptionError ? "Membership could not be verified. Open Membership and refresh before changing billing." : "");
      setSubscription(subscriptionData ?? null);
      setAdminRole(adminRoleData === "admin" || adminRoleData === "moderator" ? adminRoleData : null);
      setVerified(Boolean(nextProfile.player_verified || (nextProfile as any).coach_verified));
      const rows = await readOwnReviews(user.id);
      if (!active) return;
      setReviews(rows);
      const ids = {
        coaches: rows.flatMap(r => r.coach_id ? [r.coach_id] : []),
        teams: rows.flatMap(r => r.team_id ? [r.team_id] : []),
        leagues: rows.flatMap(r => r.league_id ? [r.league_id] : [])
      };
      const [c,t,l] = await Promise.all([
        ids.coaches.length ? supabase.from("coaches").select("id,name").in("id", ids.coaches) : Promise.resolve({data:[]}),
        ids.teams.length ? supabase.from("teams").select("id,name").in("id", ids.teams) : Promise.resolve({data:[]}),
        ids.leagues.length ? supabase.from("leagues").select("id,name").in("id", ids.leagues) : Promise.resolve({data:[]})
      ]);
      const map: Record<string, Target> = {};
      for (const x of [...(c.data ?? []), ...(t.data ?? []), ...(l.data ?? [])]) map[x.id] = x;
      setTargets(map); setLoading(false);
    }
    void load().catch(error => {
      if (!active) return;
      setLoadError(error instanceof Error ? error.message : "Unable to load your profile.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [loadAttempt]);

  function chooseAvatar(file: File) {
    if (!file.type.startsWith("image/")) { setProfileMessage(t("chooseImageFile")); return; }
    if (file.size > 10 * 1024 * 1024) { setProfileMessage(t("photoMaxSize")); return; }
    setCropFile(file);
    setCropPreview(URL.createObjectURL(file));
    setCropZoom(1);
    setProfileMessage("");
  }

  async function cropAndUploadAvatar() {
    if (!cropFile || !cropPreview) return;
    const image = new Image();
    image.src = cropPreview;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Unable to read that image."));
    });

    const size = 720;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setProfileMessage(t("photoPrepareFailed")); return; }

    const sourceSize = Math.min(image.naturalWidth, image.naturalHeight) / cropZoom;
    const sx = Math.max(0, (image.naturalWidth - sourceSize) / 2);
    const sy = Math.max(0, (image.naturalHeight - sourceSize) / 2);
    ctx.drawImage(image, sx, sy, sourceSize, sourceSize, 0, 0, size, size);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) { setProfileMessage(t("cropPrepareFailed")); return; }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const path = user.id + "/avatar-" + Date.now() + ".jpg";
    const { error: uploadError } = await supabase.storage.from("profile-avatars").upload(path, blob, { upsert: false, contentType: "image/jpeg", cacheControl: "31536000" });
    if (uploadError) { setProfileMessage(uploadError.message); return; }

    const { data } = supabase.storage.from("profile-avatars").getPublicUrl(path);
    const pendingUrl = data.publicUrl + "?v=" + Date.now();
    const { error } = await supabase.from("profiles").update({ avatar_url: pendingUrl }).eq("id", user.id);
    if (error) { setProfileMessage(error.message); return; }

    setAvatarUrl(pendingUrl);
    setProfile(current => ({ ...current, avatar_url: pendingUrl }));
    setAvatarStatus(profile.avatar_moderation_status);
    setCropFile(null);
    setCropPreview("");
    setProfileMessage(t("photoUploaded"));
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!userId || savingProfile) return;
    setSavingProfile(true);
    setProfileMessage("");
    try {
      const name = displayName.trim().slice(0, 80);
      const updates: Record<string, unknown> = {
        display_name: name || null,
        bio: bio.trim().slice(0, 500) || null,
        ...(profile.account_type === "player" ? { position: position.trim() || null } : {}),
        ...(profile.account_type === "player" ? { height: height.trim().slice(0, 24) || null } : {}),
        ...(profile.account_type === "player" ? { current_country: currentCountry.trim() || null } : {}),
        ...(profile.account_type === "player" ? { current_team: !freeAgent ? currentTeam.trim() || null : null } : {}),
        favorite_teams: favoriteTeam.trim().slice(0,500) || null,
        hometown: hometown.trim().slice(0, 120) || null,
        nationality: nationality.trim().slice(0, 80) || null,
        interests: interests.trim().slice(0, 500) || null,
        favorite_leagues: favoriteLeagues.trim().slice(0, 500) || null,
        experience_summary: profile.account_type === "coach" ? coachingExperience.trim().slice(0, 1000) || null : profile.experience_summary ?? null,
        ...(["fan", "agent", "scout"].includes(profile.account_type) ? {} : { profile_visibility: settingsVisibility }),
        ...(profile.account_type === "player" ? { free_agent: freeAgent, current_country_public: countryPublic } : {}),
      };
      const { data, error } = await supabase.from("profiles")
        .update(updates)
        .eq("id", userId)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Your profile was not updated. Please refresh and sign in again.");
      setProfile((current) => ({ ...current, ...updates }));
      setDisplayName(name);
      setProfileMessage(t("profileUpdated"));
      // The shared completion indicator now reflects the saved values immediately.
    } catch (error) {
      setProfileMessage(error instanceof Error ? error.message : t("saveSettingFailed"));
    } finally {
      setSavingProfile(false);
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) { setProfileMessage(t("signOutFailed")); return; }
    window.location.replace("/login");
  }

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      const { data } = await readOwnProfile<{ theme_preference: string | null; preferred_language: string | null; notification_preferences: Record<string, unknown> | null; profile_visibility: string | null; current_country_public: boolean | null }>(userId, "theme_preference,preferred_language,notification_preferences,profile_visibility,current_country_public");
      if (!alive || !data) return;
      const theme = normalizeThemePreference(data.theme_preference);
      const localTheme = localStorage.getItem("hoopcheck-theme");
      const cookieHasTheme = document.cookie.split(";").some((item) => item.trim().startsWith("hoopcheck-theme="));
      if (!localTheme && !cookieHasTheme) setGlobalTheme(theme);
      const notifications = data.notification_preferences && typeof data.notification_preferences === "object" ? data.notification_preferences as Record<string, unknown> : {};
      setNotificationPreferences({
        game_chat_alerts: notifications.game_chat_alerts !== false,
        new_follower: notifications.new_follower !== false,
        team_reviews: notifications.team_reviews !== false,
        hoopfeed_activity: notifications.hoopfeed_activity !== false
      });
      if (data.profile_visibility === "public" || data.profile_visibility === "private" || data.profile_visibility === "players_only") setSettingsVisibility(data.profile_visibility);
      setCountryPublic(Boolean(data.current_country_public));
    })();
    return () => { alive = false; };
  }, [userId, setGlobalTheme]);

  async function saveSetting(values: Record<string, unknown>, success: string) {
    setSettingsMessage("");
    const { error } = await supabase.from("profiles").update(values).eq("id", userId);
    if (error) { setSettingsMessage(t("saveSettingFailed") + error.message); return false; }
    setSettingsMessage(success);
    return true;
  }

  async function changeTheme(next: "system"|"light"|"dark") {
    setGlobalTheme(next);
    await saveSetting({ theme_preference: next }, "Appearance saved.");
  }

  async function changeLanguage(next:string){
    if(!Object.prototype.hasOwnProperty.call(webLanguageNames,next))return;
    setSettingsMessage("");
    const saved=await saveAccountLanguage(userId,next as Language);
    setSettingsMessage(saved?t("languageSaved"):t("accountSyncFailed"));
  }

  async function changeNotification(key: keyof typeof notificationPreferences, checked: boolean) {
    const next = { ...notificationPreferences, [key]: checked };
    setNotificationPreferences(next);
    await saveSetting({ notification_preferences: next }, t("notificationPreferencesSaved"));
  }

  async function changeEmail() {
    const next = window.prompt(t("enterNewEmail"), email)?.trim();
    if (!next || next === email) return;
    const { error } = await supabase.auth.updateUser({ email: next });
    if (error) setSettingsMessage(t("couldNotUpdateEmail") + error.message);
    else setSettingsMessage(t("confirmEmailChange"));
  }

  async function submitPasswordChange() {
    setPasswordMessage("");
    if (newPassword.length < 8) { setPasswordMessage(t("useAtLeast8Characters")); return; }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) { setPasswordMessage(error.message); return; }
    setNewPassword(""); setPasswordModal(false); setSettingsMessage(t("passwordUpdated"));
  }

  async function changeVisibility(next: "public"|"players_only") {
    setSettingsVisibility(next);
    const ok = await saveSetting({ profile_visibility: next }, t("profileVisibilitySaved"));
    if (!ok) setSettingsVisibility(next === "public" ? "players_only" : "public");
    else setProfile(current => ({ ...current, profile_visibility: next }));
  }

  async function changeCountryVisibility(checked: boolean) {
    setCountryPublic(checked);
    const ok = await saveSetting({ current_country_public: checked }, t("hoopFeedCountrySaved"));
    if (!ok) setCountryPublic(!checked);
  }

  // Preserve every existing deep link, including completion fields and review
  // eligibility. Reveal the containing disclosure before scrolling, including
  // the first authenticated render and repeat clicks on the same hash.
  useEffect(() => {
    if (loading || loadError) return;
    const reveal = (hash: string) => {
      if (!hash.startsWith("#")) return;
      let id: string;
      try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
      const target = document.getElementById(id);
      if (!target || !target.closest("main.hc-account-page")) return;
      let section = target.closest("details");
      while (section) {
        section.open = true;
        section = section.parentElement?.closest("details") ?? null;
      }
      target.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const onHash = () => reveal(window.location.hash);
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
      if (link?.closest("main.hc-account-page")) reveal(link.getAttribute("href") || "");
    };
    const frame = requestAnimationFrame(onHash);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, [loading, loadError, userId]);

  if (loading) return <main className="page-shell hc-account-page"><div className="page-container"><HoopLoading label={t("loadingAccount")} /></div></main>;

  if (loadError) return (
    <main className="page-shell hc-account-page"><div className="page-container">
      <AccountWorkspaces key={userId} userId={userId} />
      <section className="state-card error" role="alert">
        <h1>Account unavailable</h1>
        <p>{loadError}</p>
        <button type="button" className="btn" onClick={() => {
          setLoadError(""); setLoading(true); setLoadAttempt(attempt => attempt + 1);
        }}>Retry account</button>
      </section>
    </div></main>
  );

  const entitlements = getHoopCheckEntitlements({ accountType: profile.account_type, subscription });

  return (
    <main className="page-shell hc-account-page"><div className="page-container">
      <header className="hc-account-minimal-header">
        <div className="hc-account-minimal-header__identity">
          <span className="hc-account-minimal-header__avatar">{avatarUrl?<img src={avatarUrl} alt="" />:(displayName||profile.username||"HC").slice(0,1).toUpperCase()}</span>
          <span className="hc-account-minimal-header__copy"><h1>{profile.display_name||profile.username||t("yourAccount")}</h1><small>{profile.username?"@"+profile.username+" · ":""}{t(profile.account_type)}</small></span>
        </div>
        <FoundingMemberBadge key={userId} userId={userId} />
        <Link href="/profile" className="hc-account-minimal-header__link">View profile</Link>
      </header>
      <nav className="hc-account-simple-nav" aria-label={t("accountSettings")}>
        <a href="#account-settings"><HoopIcon name="settings" size={24}/>Settings</a>
        <a href="#profile-editor"><HoopIcon name="edit" size={24}/>Edit details</a>
        <Link href="/messages"><HoopIcon name="message-square" size={24}/>Messages</Link>
        <button type="button" aria-expanded={appearanceOpen} onClick={()=>{setAppearanceOpen(v=>!v);if(!appearanceOpen)window.location.hash="profile-appearance";}}><HoopIcon name="user" size={24}/>Customize</button>
      </nav>
      <details className="hc-account-tools">
        <summary>My tools and workspaces</summary>
        <AccountWorkspaces key={userId} userId={userId} />
        <RoleQuickLinks role={profile.account_type} />
      </details>
      <details className="hc-account-tools" open={appearanceOpen} onToggle={event=>setAppearanceOpen(event.currentTarget.open)}>
        <summary>Profile appearance and social links</summary>
        <ProfileAppearance key={userId} owner={userId} current={cover} onSave={setCover} />
      </details>
      {userId&&entitlements.tier==="premium"?<PremiumBadgeCase key={userId} owner={userId} />:null}
      {profile.account_type === "player" ? <PlayerProfileCompletionCard key={JSON.stringify(profile)} profile={{ ...profile, id: userId }} onPublished={() => { setSettingsVisibility("public"); setProfile(current => ({ ...current, profile_visibility: "public" })); }} /> : (() => { const completion = calculateProfileCompletion({ ...profile, display_name: displayName, bio, avatar_url: avatarUrl, hometown, nationality, interests, favorite_leagues: favoriteLeagues }); const next = completion.nextMissing; return completion.percentage < 100 && next ? <section className="dashboard-card hc-account-profile-completion" style={{marginTop:12}}><strong>Profile {completion.percentage}% complete</strong><p className="muted">Add your {next.label} next.</p><a className="btn" href={"/account#" + (next.key === "avatar_url" ? "profile-editor-field-avatar_url" : "profile-editor-field-" + next.key)}>{next.key === "avatar_url" ? "Add photo" : "Complete profile"}</a></section> : null; })()}
      {(profile as any).moderation_status === "warned" || (profile as any).moderation_status === "flagged" ? <section className="dashboard-card" style={{marginBottom:16,border:"1px solid var(--orange)"}}><strong>{(profile as any).moderation_status === "warned" ? t("accountWarning") : t("profileFlagged")}</strong><p className="muted">{(profile as any).moderation_note || t("supportGuidance")}</p><Link href="/support" className="btn dark">{t("contactSupport")}</Link></section> : null}
      <details className="hc-account-panel"><summary><SettingsGlyph name="shield"/><span>{t("accountSettings")}</span></summary>
      <section id="account-settings" className="hc-settings" aria-label={t("accountSettings")}>
        <SettingsGroup title="Profile & account">
          <SettingsRow icon="user" label={t("editProfile")} value={t("editDetails")} href="#profile-editor" />
          <SettingsRow icon="mail" label={t("email")} value={email || t("notSelected")} onClick={changeEmail} />
        </SettingsGroup>
        {profile.account_type === "player" && <SettingsGroup title="Career & team reviews">
          {profile.account_type === "player" && <SettingsRow icon="file" label="Career Passport" value="Add teams, seasons, and countries" href="/profile#career-passport" />}
          {process.env.NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true"&&<SettingsRow icon="file" label="Private career history" value="Add former teams and verification claims" href="/career-history" />}
          {profile.account_type==="player"&&process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true"&&<SettingsRow icon="file" label="Creator Studio · Reels" value="Manage video submissions and review status" href="/creator-studio?section=reels" />}
          <SettingsRow icon="star" label="Team reviews" value="Check eligibility when ready" href="#team-review-checklist" />
        </SettingsGroup>}
        {process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED==="true"&&userId&&entitlements.canUseLiveGameHub&&["player","fan"].includes(profile.account_type)&&<VerifiedAccountBoundary><ArenaSelfCheckinPanel key={userId} gameId="" historyOnly expectedOwner={userId}/></VerifiedAccountBoundary>}
        <SettingsGroup title="Security & membership">
          <SettingsRow icon="shield" label="Two-factor authentication" value="Authenticator and recovery" href="/account/security" />
          <SettingsRow icon="lock" label={t("changePassword")} value={t("updatePassword")} onClick={() => { setPasswordMessage(""); setPasswordModal(true); }} />
          <SettingsRow icon="crown" label={t("membershipLabel")} value={subscription?.plan === "premium" ? "Premium" : subscription?.plan === "pro" ? t("pro") : t("freePlan")} href="/membership" />
        </SettingsGroup>
        <SettingsGroup title="Appearance & language">
          <div className="hc-setting-row"><SettingsGlyph name="moon"/><div className="hc-setting-copy"><strong>{t("darkMode")}</strong><small>{themePreference === "system" ? t("followsDevice") : themePreference === "midnight" ? "Midnight Black" : themePreference === "dark" ? t("on") : t("off")}</small></div><button type="button" role="switch" aria-label={t("darkMode")} aria-checked={darkAppearance} className={"hc-switch "+(darkAppearance ? "is-on" : "")} onClick={() => changeTheme(darkAppearance ? "light" : "dark")}><span/></button></div>
          {themePreference !== "system" && <div className="hc-setting-subrow"><button type="button" className="hc-text-button" onClick={() => changeTheme("system")}>{t("useDeviceSetting")}</button></div>}
          <div className="hc-setting-row"><SettingsGlyph name="globe"/><div className="hc-setting-copy"><strong>{t("language")}</strong><small>{t("chooseAppLanguage")}</small></div><select aria-label={t("language")} className="hc-setting-select" value={preferredLanguage} disabled={!userId||languageSaving} onChange={e=>void changeLanguage(e.target.value)}>{Object.entries(webLanguageNames).map(([code,name])=><option key={code} value={code} lang={code}>{name}</option>)}</select></div>
          </SettingsGroup>
        <SettingsGroup title="Notifications & messages">
          <SettingsRow icon="message" label="Messages / HoopChat" value="Your conversations and contact requests" href="/messages" />
          <SettingsRow icon="activity" label="Alerts center" value="Activity and game notifications" href="/notifications" />
          <SettingsRow icon="activity" label="Travel Mode" value="Private country preference and basketball discovery" href="/travel-mode" />
          <SettingsToggle icon="message" label={t("gameChatAlerts")} checked={notificationPreferences.game_chat_alerts} onChange={v=>changeNotification("game_chat_alerts",v)} />
          <SettingsToggle icon="user-plus" label={t("newFollower")} checked={notificationPreferences.new_follower} onChange={v=>changeNotification("new_follower",v)} />
          <SettingsToggle icon="star" label={t("teamFollowReview")} checked={notificationPreferences.team_reviews} onChange={v=>changeNotification("team_reviews",v)} />
          <SettingsToggle icon="activity" label={t("hoopFeedActivity")} checked={notificationPreferences.hoopfeed_activity} onChange={v=>changeNotification("hoopfeed_activity",v)} />
        </SettingsGroup>
        <SettingsGroup title="Privacy & visibility">
          {process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true"&&<SettingsRow icon="shield" label="Attendance privacy" value="Export or remove your self-reported attendance" href="/account/attendance-privacy" />}
          <SettingsToggle icon="map-pin" label={t("showCountryOnFeed")} checked={countryPublic} onChange={changeCountryVisibility} />
          {profile.account_type !== "fan" && <div className="hc-setting-row"><SettingsGlyph name="eye"/><div className="hc-setting-copy"><strong>{t("whoCanSeeProfile")}</strong><small>{settingsVisibility === "public" ? t("public") : t("playersOnly")}</small></div><select aria-label={t("whoCanSeeProfile")} className="hc-setting-select" value={settingsVisibility} onChange={e=>changeVisibility(e.target.value as "public"|"players_only")}><option value="public">{t("public")}</option><option value="players_only">{t("playersOnly")}</option></select></div>}
        </SettingsGroup>
        <SettingsGroup title={t("supportSection")}>
          <SettingsRow icon="help" label={t("helpFaq")} value={t("getAnswers")} href="/support" />
          <SettingsRow icon="headphones" label={t("contactSupport")} value={t("getInTouch")} href="/support" />
          <SettingsRow icon="file" label={t("terms")} value={t("readTerms")} href="/terms" />
          <SettingsRow icon="shield" label={t("privacyPolicy")} value={t("readPolicy")} href="/privacy" />
        </SettingsGroup>
        <SettingsGroup title={t("dangerZone")} danger>
          <SettingsRow icon="user" label={nativeText(preferredLanguage,"switchAccount")} value={nativeText(preferredLanguage,"anotherAccount")} onClick={()=>{if(window.confirm(nativeText(preferredLanguage,"switchConfirm")))void signOut();}} />
          <SettingsRow icon="logout" label={t("signOut")} value={t("endSession")} onClick={signOut} danger />
          <SettingsRow icon="trash" label={t("deleteAccount")} value="Request review" href="/privacy-center?request=deletion" danger />
        </SettingsGroup>
        {settingsMessage && <ThemeToast className="hc-settings-message">{settingsMessage}</ThemeToast>}
      </section>
      </details>
      {passwordModal && <div className="hc-modal-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)setPasswordModal(false)}}><section className="hc-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="hc-password-title"><button type="button" className="hc-modal-close" aria-label={t("close")} onClick={()=>setPasswordModal(false)}>×</button><p className="eyebrow">{t("security")}</p><h2 id="hc-password-title">{t("changePassword")}</h2><label htmlFor="hc-new-password">{t("newPassword")}</label><input id="hc-new-password" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder={t("atLeast8CharactersPlaceholder")}/>{passwordMessage && <p role="alert">{passwordMessage}</p>}<button type="button" className="btn" onClick={submitPasswordChange}>{t("updatePassword")}</button></section></div>}
      <details className="hc-account-panel"><summary><SettingsGlyph name="user"/><span>{t("editProfile")}</span></summary>
        <div className="dashboard-card hc-account-editor-content">
          <p className="eyebrow">{t("profileSection")}</p>
          {profile.account_type === "player" && <>
            {avatarUrl && <img src={avatarUrl} alt={t("profileSection")} style={{width:112,height:112,borderRadius:"50%",objectFit:"cover",border:"3px solid var(--orange)",display:"block"}} />}
            <label id="profile-editor-field-avatar_url" htmlFor="avatar-upload" className="muted">{t("playerProfilePicture")}</label>
            <input id="avatar-upload" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f) chooseAvatar(f)}} />
            <p className="muted" style={{fontSize:12}}>{avatarStatus==="pending" ? t("pendingModeration") : avatarStatus==="rejected" ? t("photoRejected") : t("approvedEligiblePublic")}</p>
            {cropPreview && <div className="dashboard-card" style={{marginTop:12}}>
              <span className="card-kicker">{t("cropPhoto")}</span>
              <div style={{width:"min(100%,280px)",aspectRatio:"1",overflow:"hidden",borderRadius:"50%",margin:"12px auto",border:"3px solid var(--orange)",background:"#111"}}>
                <img src={cropPreview} alt={t("cropPhoto")} style={{width:"100%",height:"100%",objectFit:"cover",transform:"scale("+cropZoom+")"}} />
              </div>
              <label className="muted" htmlFor="avatar-zoom">{t("zoom")}</label>
              <input id="avatar-zoom" type="range" min="1" max="3" step="0.05" value={cropZoom} onChange={e=>setCropZoom(Number(e.target.value))} style={{width:"100%"}} />
              <div className="actions">
                <button type="button" className="btn" onClick={()=>void cropAndUploadAvatar()}>{t("useCroppedPhoto")}</button>
                <button type="button" className="btn dark" onClick={()=>{setCropFile(null);setCropPreview("")}}>{t("cancel")}</button>
              </div>
            </div>}
          </>}
          <h2>{profile.account_type === "player" ? t("playerInformation") : profile.account_type === "coach" ? t("coachInformation") : t("profileInformation")} {((profile.account_type === "player" && profile.player_verified) || (profile.account_type === "coach" && profile.coach_verified)) && <VerifiedBadge label={t("verifiedProfessional")} />}</h2>
          <Surface as="form" id="profile-editor" onSubmit={saveProfile} className="account-profile-form" style={{display:"grid",gap:12,marginTop:16}}>
            <label htmlFor="profile-editor-field-display_name" className="muted">{t("displayName")}</label><input id="profile-editor-field-display_name" name="display_name" value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={80} placeholder={t("displayNamePlaceholder")} />
            <label htmlFor="profile-editor-field-bio" className="muted">{profile.account_type === "fan" ? "About me" : profile.account_type === "coach" ? t("coachInformation") : t("playerBio")}</label><textarea id="profile-editor-field-bio" value={bio} onChange={e => setBio(e.target.value)} maxLength={500} rows={4} placeholder={profile.account_type === "fan" ? "Tell other fans a little about yourself." : t("playerBioPlaceholder")} />
            <details className="hc-profile-edit-extra"><summary style={{cursor:"pointer",fontWeight:700,padding:"12px 0"}}>{nativeText(preferredLanguage,"additionalDetails")}</summary><div style={{display:"grid",gap:12,paddingTop:12}}>
            <label className="muted">{t("firstName")}</label><input value={profile.first_name ?? ""} readOnly />
            <label className="muted">{t("lastName")}</label><input value={profile.last_name ?? ""} readOnly />
            <p className="muted" style={{fontSize:12}}>{t("nameLocked")}</p>

            {profile.account_type === "player" && <label htmlFor="position" className="muted">{t("position")}</label>}
            {profile.account_type === "player" && <select id="position" value={position} onChange={event => setPosition(event.target.value)} disabled={savingProfile}><option value="">Choose position</option>{position && !["PG","SG","SF","PF","C"].includes(position) && <option value={position}>{position}</option>}{["PG","SG","SF","PF","C"].map(value => <option key={value} value={value}>{value}</option>)}</select>}
            {profile.account_type === "player" && <label htmlFor="years-pro" className="muted">{t("yearsAsPro")}</label>}
            {profile.account_type === "player" && <p id="player-identity-locked" className="muted" style={{fontSize:11,margin:0}}>Professional years and verified team affiliations are managed through verification. Your position, height, current country, and self-reported team can be edited here.</p>}
            {profile.account_type === "player" && <><input id="years-pro" type="number" value={yearsPro} readOnly aria-describedby="player-identity-locked" /><Link href="/support">Request a verified information update →</Link><label htmlFor="player-height">Height</label><input id="player-height" value={height} onChange={event => setHeight(event.target.value)} maxLength={24} placeholder="e.g. 193 cm or 6′4″" /></> }
            {profile.account_type === "coach" && <><label htmlFor="coaching-experience" className="muted">{t("coachingExperience")}</label><textarea id="coaching-experience" value={coachingExperience} onChange={e=>setCoachingExperience(e.target.value)} maxLength={1000} rows={4} placeholder={t("coachingExperiencePlaceholder")} /><label htmlFor="coach-specialties" className="muted">{t("coachingSpecialties")}</label><textarea id="coach-specialties" value={interests} onChange={e=>setInterests(e.target.value)} maxLength={500} rows={3} placeholder={t("coachingSpecialtiesPlaceholder")} /></>}
            <label htmlFor="profile-editor-field-hometown">{t("hometown")}</label><input id="profile-editor-field-hometown" value={hometown} onChange={e=>setHometown(e.target.value)} maxLength={120} placeholder={t("cityStateRegion")} />
            <label htmlFor="profile-editor-field-nationality">{t("nationality")}</label>
            <select id="profile-editor-field-nationality" value={nationality} onChange={e=>setNationality(e.target.value)} disabled={savingProfile}>
              <option value="">{t("selectNationality")}</option>{nationality && <option value={nationality}>{nationality} (current)</option>}
              <optgroup label={t("africa")}>
                {["Algeria","Angola","Benin","Botswana","Burkina Faso","Burundi","Cameroon","Cape Verde","Central African Republic","Chad","Comoros","Côte d’Ivoire","Democratic Republic of the Congo","Djibouti","Egypt","Equatorial Guinea","Eritrea","Eswatini","Ethiopia","Gabon","Gambia","Ghana","Guinea","Guinea-Bissau","Kenya","Lesotho","Liberia","Libya","Madagascar","Malawi","Mali","Mauritania","Mauritius","Morocco","Mozambique","Namibia","Niger","Nigeria","Republic of the Congo","Rwanda","São Tomé and Príncipe","Senegal","Seychelles","Sierra Leone","Somalia","South Africa","South Sudan","Sudan","Tanzania","Togo","Tunisia","Uganda","Zambia","Zimbabwe"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
              <optgroup label={t("asia")}>
                {["Afghanistan","Armenia","Azerbaijan","Bahrain","Bangladesh","Bhutan","Brunei","Cambodia","China","Chinese Taipei","Cyprus","Georgia","Hong Kong","India","Indonesia","Iran","Iraq","Israel","Japan","Jordan","Kazakhstan","Kuwait","Kyrgyzstan","Laos","Lebanon","Malaysia","Maldives","Mongolia","Myanmar","Nepal","North Korea","Oman","Pakistan","Palestine","Philippines","Qatar","Saudi Arabia","Singapore","South Korea","Sri Lanka","Syria","Tajikistan","Thailand","Timor-Leste","Turkmenistan","United Arab Emirates","Uzbekistan","Vietnam","Yemen"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
              <optgroup label={t("europe")}>
                {["Albania","Andorra","Austria","Belarus","Belgium","Bosnia and Herzegovina","Bulgaria","Croatia","Czechia","Denmark","Estonia","Finland","France","Germany","Greece","Hungary","Iceland","Ireland","Italy","Kosovo","Latvia","Liechtenstein","Lithuania","Luxembourg","Malta","Moldova","Monaco","Montenegro","Netherlands","North Macedonia","Norway","Poland","Portugal","Romania","Russia","San Marino","Serbia","Slovakia","Slovenia","Spain","Sweden","Switzerland","Türkiye","Ukraine","United Kingdom","Vatican City"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
              <optgroup label={t("northAmerica")}>
                {["Antigua and Barbuda","Bahamas","Barbados","Belize","Canada","Costa Rica","Cuba","Dominica","Dominican Republic","El Salvador","Grenada","Guatemala","Haiti","Honduras","Jamaica","Mexico","Nicaragua","Panama","Saint Kitts and Nevis","Saint Lucia","Saint Vincent and the Grenadines","Trinidad and Tobago","United States"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
              <optgroup label={t("southAmerica")}>
                {["Argentina","Bolivia","Brazil","Chile","Colombia","Ecuador","Guyana","Paraguay","Peru","Suriname","Uruguay","Venezuela"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
              <optgroup label={t("oceania")}>
                {["Australia","Fiji","Kiribati","Marshall Islands","Micronesia","Nauru","New Zealand","Palau","Papua New Guinea","Samoa","Solomon Islands","Tonga","Tuvalu","Vanuatu"].map(x=><option key={x} value={x}>{x}</option>)}
              </optgroup>
            </select>
                        {profile.account_type === "player" && <>
              <label htmlFor="current-country" className="muted">{t("currentCountry")}</label><input id="current-country" value={currentCountry} onChange={event => setCurrentCountry(event.target.value)} maxLength={80} />
              <div id="current-team"><TeamLeaguePicker mode="team" label="Current team" returnValue="name" value={currentTeam} onChange={setCurrentTeam} basketballType={profile.basketball_type || "mens"} directorySource={profile.basketball_type === "womens" ? "womens_teams" : "teams"} disabled={savingProfile || freeAgent} onSelectItem={item => { if (item.id) { setReviewTeamId(item.id); setCurrentCountry(item.country); } }} placeholder={freeAgent ? "Free agent — no current team" : "Search and select your current team"} /></div><small className="muted">This updates your profile information. Verified affiliation and review eligibility are handled separately.</small>
            </>}
            <TeamLeaguePicker mode="team" multiple returnValue="name" label="Favorite teams" directorySource={profile.basketball_type === "womens" ? "womens_teams" : profile.basketball_type === "mens" ? "teams" : "both"} values={favoriteTeam.split(",").map(item=>item.trim()).filter(Boolean)} onChangeMany={items=>setFavoriteTeam(items.join(", ").slice(0,500))} basketballType={profile.basketball_type||null} placeholder="Search and add favorite teams" />
                        {profile.account_type === "player" && <label className="checkbox-row"><input type="checkbox" checked={freeAgent} onChange={e=>{setFreeAgent(e.target.checked);if(e.target.checked)setCurrentTeam("");}}/><span>{t("showFreeAgent")}</span></label>}
            {["scout","agent"].includes(profile.account_type) && <>
              <label htmlFor="profile-editor-field-interests" className="muted">{t("basketballInterests")}</label><textarea id="profile-editor-field-interests" value={interests} onChange={e=>setInterests(e.target.value)} maxLength={500} rows={3} placeholder={t("scoutAgentInterestsPlaceholder")} />
              <div id="profile-editor-field-favorite_leagues"><TeamLeaguePicker mode="league" multiple returnValue="name" label={t("leaguesOfInterest")} values={favoriteLeagues.split(",").map(item=>item.trim()).filter(Boolean)} onChangeMany={items=>setFavoriteLeagues(items.join(", ").slice(0,500))} basketballType={profile.basketball_type||null} directorySource={profile.basketball_type==="womens"?"womens_teams":"teams"} placeholder="Search and add leagues" /></div>
            </>}
            {profile.account_type === "fan" && <label htmlFor="profile-editor-field-interests" className="muted">{t("basketballInterests")}</label>}
            {profile.account_type === "fan" && <textarea id="profile-editor-field-interests" value={interests} onChange={e=>setInterests(e.target.value)} maxLength={500} rows={3} placeholder={t("fanInterestsPlaceholder")} />}
            {["scout","agent","fan"].includes(profile.account_type) ? <div className="card"><strong><HoopIcon name="lock" size={16} /> {t("privateProfile")}</strong><p className="muted">{t("privateProfileDescription")}</p></div> : <><label htmlFor="visibility" className="muted">{t("profileVisibility")}</label><select id="visibility" value={settingsVisibility} onChange={e => setSettingsVisibility(e.target.value as "public" | "players_only")}><option value="public">{t("public")}</option><option value="players_only">{t("playersOnly")}</option></select></>}
            <p className="muted">{t("emailLabel")} {email}</p>
            {profile.account_type === "player" && <div className="card" style={{marginTop:4}}><strong>{profile.profile_claimed ? <><VerifiedBadge label={t("profileClaimed")} /> Profile claimed</> : t("claimPlayerProfile")}</strong><p className="muted">{profile.profile_claimed ? t("profileConnected") : t("claimProfileDescription")}</p></div>}
            {profile.account_type === "player" && <div className="card" style={{marginTop:8}}><strong>{profile.player_verified ? <><VerifiedBadge label={t("verifiedPlayer")} /> {t("verifiedPlayer")}</> : t("playerVerification")}</strong><p className="muted">{profile.player_verified ? t("playerBadgeActive") : t("applyVerificationBadge")}</p>{!profile.player_verified && <Link href="/verification" className="btn dark">{t("requestVerification")}</Link>}</div>}
            {profile.account_type === "coach" && <div className="card" style={{marginTop:8,border:"1px solid var(--orange)"}}><strong>{profile.coach_verified ? <><VerifiedBadge label={t("verifiedProfessional")} /> Verified Coach</> : t("coachVerification")}</strong><p className="muted">{profile.coach_verified ? t("coachIdentityVerified") : t("coachVerifyInstructions")}</p>{!profile.coach_verified && <Link href="/verification" className="btn dark">{t("verifyCoach")}</Link>}{profile.coach_verified && <Link href="/dashboard" className="btn dark">{t("requestTeamPlacement")}</Link>}</div>}
            </div></details>
            <button className="btn" type="submit" disabled={savingProfile}>{savingProfile ? t("saving") : t("saveProfile")}</button>
            {profileMessage && <p className="muted">{profileMessage}</p>}
          </Surface>
          {profile.account_type === "player" && <PlayerReviewChecklist userId={userId} basketballType={profile.basketball_type || "mens"} teamId={reviewTeamId} onTeamChange={setReviewTeamId} emailConfirmed={emailConfirmed} isAdmin={!!adminRole} />}
        </div>
      </details>
      <details className="hc-account-panel"><summary><SettingsGlyph name="crown"/><span>{t("membership")}</span></summary>
        <div className="dashboard-card hc-account-membership-content">
          {membershipError ? <p role="alert">{membershipError}</p> : null}
          <p className="eyebrow">{t("membership")}</p><h2>{subscription?.plan === "premium" ? "HoopCheck " + t("premium") : subscription?.plan === "pro" ? "HoopCheck " + t("pro") : t("free") + " " + t("membership")}</h2><p className="muted">{t("status")}: {t(subscription?.status ?? "inactive")}</p>
          {subscription?.current_period_end && <p className="muted">{t("currentPeriodEnds")} {new Date(subscription.current_period_end).toLocaleDateString()}</p>}
          {subscription?.cancel_at_period_end && <p className="muted">Cancellation is scheduled at the end of the current period.</p>}
          {entitlements.canUseRecruitingNetwork && <div className="card" style={{marginTop:16,border:"1px solid var(--orange)"}}><p className="eyebrow">{t("premiumPlayerFeature")}</p><h3 style={{marginBottom:8}}><HoopIcon name="basketball" size={20} /> {t("getRecruitedComingSoon")}</h3><p className="muted">{t("recruitingFeatureDescription")}</p><p className="muted" style={{fontSize:12,marginBottom:0}}>{t("recruitingNetworkDescription")}</p></div>}
          <div className="account-actions hc-account-membership-actions" style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:12}}><Link href="/membership#manage-subscription" className="btn">{t("manageSubscription")}</Link>{subscription?.plan && subscription.status === "active" && !subscription.cancel_at_period_end && <Link href="/membership#manage-subscription" className="btn dark">{t("upgradeSubscription")}</Link>}</div>
        </div>
      </details>
      <section className="dashboard-card hc-account-privacy-row" style={{marginTop:24}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"}}><div><p className="eyebrow">{t("privacy")}</p><h2>{t("managePersonalData")}</h2><p className="muted">{t("privacyRequestDescription")}</p></div><Link href="/privacy-center" className="btn">{t("privacyRequestCenter")}</Link></div></section>

      <section className="dashboard-card hc-account-public-profile" style={{marginTop:24}}><div className="hc-account-section-copy"><p className="eyebrow">{t("publicProfile")}</p><h2>{profile.account_type === "fan" ? "Your fan profile" : t("seeHowPlayersSeeYou")}</h2><p className="muted">{profile.account_type === "fan" ? "Manage your profile details and how your fan account is presented." : settingsVisibility === "public" ? t("previewPublicProfile") : t("profileNotPublicDescription")}</p></div><div className="actions hc-account-public-actions">{profile.account_type === "player" && (settingsVisibility === "public" ? <Link href={userId ? `/players/${encodeURIComponent(userId)}` : "/profile"} className="btn">{t("profilePublic")} <HoopIcon name="arrow-up-right" size={16} /></Link> : <a href="#profile-editor" className="btn">{t("editVisibility")}</a>)}<a href="#profile-editor" className="btn dark">{t("editProfile")}</a></div></section>\n\n      {profile.account_type !== "fan" && (
      <details className="hc-account-panel"><summary><SettingsGlyph name="star"/><span>{t("myReviews")}</span></summary>
      <section id="edit-profile" style={{marginTop:32}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,marginBottom:18}}><div><p className="eyebrow">{t("reviewHistory")}</p><h2>{t("myReviews")}</h2></div><Link href="/search" className="btn">{t("findAnother")}</Link></div>
      {!reviews.length ? <div className="dashboard-card"><h2>{t("noReviewsYet")}</h2><p>{t("shareExperience")}</p></div> :
        <div style={{display:"grid",gap:16}}>{reviews.map(review => { const targetId=review.coach_id??review.team_id??review.league_id??""; const target=targets[targetId]; const href=review.coach_id?"/coaches/"+targetId:review.team_id?"/teams/"+targetId:"/leagues/"+targetId; return <article key={review.id} className="dashboard-card"><div style={{display:"flex",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}><div><span className="card-kicker">{review.coach_id?t("coach").toUpperCase():review.team_id?t("team").toUpperCase():t("leagues").toUpperCase()}</span><h2>{target?.name??t("directoryEntry")}</h2></div><strong>{t(review.status).toUpperCase()}</strong></div>{review.title&&<h3>{review.title}</h3>}<p>{review.body}</p><p className="muted">{t("overall")}: {review.overall_rating}/5 · {new Date(review.created_at).toLocaleDateString()}</p><Link href={href} className="btn dark">{t("viewProfile")}</Link></article>; })}</div>}
      </section>
      </details>

      )}
    </div></main>
  );
}
