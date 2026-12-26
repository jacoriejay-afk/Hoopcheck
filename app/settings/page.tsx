"use client";

import { settingsAlertText } from "../../lib/mobile-copy/settings-alert-copy";
import { alertDirection,localizedAlerts } from "../../lib/alerts/localized-copy";
import { readOwnProfile } from "../../lib/read-own-profile";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { webLanguageNames } from "../../components/WebLanguagePicker";
import { useLanguage, type Language } from "../../components/LanguageProvider";
import { useTheme } from "../../components/ThemeProvider";
import ThemeToast from "../../components/ThemeToast";
import FollowAccountPrivacy from "../../components/FollowAccountPrivacy";
import {followAccountsEnabled} from "../../lib/follow-account-web-contract";
import BlockedAccountsSettings from "../../components/BlockedAccountsSettings";
import { normalizeThemePreference } from "../../lib/theme-preference";

export default function SettingsPage() {
  const { t, language, saveAccountLanguage,languageSaving } = useLanguage();
  const { theme, setTheme } = useTheme();
  const local=(key:Parameters<typeof settingsAlertText>[1])=>settingsAlertText(language,key);
  const labels=localizedAlerts(language);
  const [notifications, setNotifications] = useState(true);
  const [owner,setOwner]=useState("");
  const [languageMessage,setLanguageMessage]=useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [isPlayer, setIsPlayer] = useState(false);

  useEffect(() => {
    const localTheme = localStorage.getItem("hoopcheck-theme");
    if (localTheme) setTheme(normalizeThemePreference(localTheme));

    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user) return;
      const [{ data: profile }, { data: prefs }] = await Promise.all([
        readOwnProfile<{account_type:string|null;theme_preference:string|null;preferred_language:string|null}>(user.id, "id,account_type,theme_preference,preferred_language"),
        supabase.from("user_preferences").select("notifications_enabled").eq("user_id", user.id).maybeSingle(),
      ]);
      if (!active) return;
      const latest=await supabase.auth.getSession();
      if(!active||latest.data.session?.user.id!==user.id)return;
      setOwner(user.id);
      setIsPlayer(profile?.account_type === "player");
      const cookieHasTheme = document.cookie.split(";").some((item) => item.trim().startsWith("hoopcheck-theme="));
      if (profile?.theme_preference && !localTheme && !cookieHasTheme) setTheme(normalizeThemePreference(profile.theme_preference));
      if (typeof prefs?.notifications_enabled === "boolean") setNotifications(prefs.notifications_enabled);
    });
    return () => { active = false; };
  }, [setTheme]);


  async function changeLanguage(next:Language){
    setLanguageMessage("");
    const ok=await saveAccountLanguage(owner,next);
    if(!ok)setLanguageMessage(t("accountSyncFailed"));
  }

  async function save(nextTheme = theme, nextNotifications = notifications) {
    setTheme(nextTheme);
    setNotifications(nextNotifications);
    setSaving(true);
    setSaveMessage("");

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (user) {
        const syncTheme = nextTheme !== "midnight";
        const [{ error: profileError }, { error: preferencesError }] = await Promise.all([
          syncTheme ? supabase.from("profiles").update({theme_preference:nextTheme}).eq("id", user.id) : Promise.resolve({error:null}),
          // user_preferences has theme + notifications_enabled; language belongs to profiles.
          supabase.from("user_preferences").upsert({
            user_id: user.id,
            ...(syncTheme ? { theme: nextTheme } : {}),
            notifications_enabled: nextNotifications,
            updated_at: new Date().toISOString(),
          }, { onConflict: "user_id" }),
        ]);
        if (profileError) throw profileError;
        if (preferencesError) throw preferencesError;
      }
      setSaveMessage("");
    } catch (error) {
      console.error("HoopCheck settings save failed:", error);
      setSaveMessage(t("accountSyncFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="settings-page hc-settings-page" dir={alertDirection(language)}>
      <section className="settings-shell">
        <div className="eyebrow">{t("controlCenter")}</div>
        <h1>{t("settings")}</h1>
        <p className="muted">{t("settingsIntro")}</p>
        <nav className="hc-settings-shortcuts hc-settings-organized-nav" aria-label={t("settings")}>
          <Link href="/account#account-settings">{local("profileAccount")}</Link>
          {isPlayer&&<Link href="/profile#career-passport">Career history</Link>}
          {isPlayer&&<Link href="/account#team-review-checklist">{labels.reviews}</Link>}
          <Link href="/membership">{t("membership")}</Link>
          <Link href="/account/security">{t("security")}</Link>
          <Link href="/privacy-center">{t("privacy")}</Link>
          <Link href="/notifications">{t("notifications")}</Link>
          <Link href="/notifications?tab=messages">{labels.messages}</Link>
          <Link href="/support">{local("support")}</Link>
        </nav>
        <div className="settings-grid">
          <section className="settings-card">
            <span className="card-kicker">{t("language").toUpperCase()}</span>
            <h2>{t("chooseLanguage")}</h2>
            <p className="muted">{t("languageHelp")}</p>
            <select aria-label={t("chooseLanguage")} className="language-select" value={language} disabled={!owner||languageSaving} onChange={(e) => void changeLanguage(e.target.value as Language)}>
              {Object.entries(webLanguageNames).map(([code,name])=><option key={code} value={code} lang={code}>{name}</option>)}
            </select>
            {languageSaving?<p role="status">{t("saving")}</p>:null}
            {languageMessage?<p role="alert">{languageMessage}</p>:null}
          </section>
          <section className="settings-card">
            <span className="card-kicker">{t("visualMode")}</span>
            <h2>{t("chooseAtmosphere")}</h2>
            <div className="theme-options">
              {(["system", "dark", "light", "midnight"] as const).map((option) => (
                <button key={option} className={"theme-option " + (theme === option ? "active" : "")} onClick={() => {
                  if (option === "midnight") setTheme(option);
                  else void save(option, notifications);
                }} type="button" aria-pressed={theme === option}>
                  <strong>{option === "system" ? t("useDeviceSetting") : option === "dark" ? t("darkMode") : option === "midnight" ? "Midnight Black" : t("lightMode")}</strong>
                  <small>{option === "system" ? t("followDeviceAppearance") : option === "dark" ? t("asphaltBlack") : option === "midnight" ? "Deep black surfaces on this device" : t("cleanHardwood")}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="settings-card">
            <span className="card-kicker">{t("notifications")}</span>
            <h2>{t("basketballAlerts")}</h2>
            <p className="muted">{t("followTeamsForAlerts")}</p>
            <button type="button" className={"toggle " + (notifications ? "on" : "")} onClick={() => void save(theme, !notifications)} aria-pressed={notifications}>
              <span />{local(notifications?"notificationsOn":"notificationsOff")}
            </button>
            <Link href="/search" className="btn dark">{t("findSomethingToFollow")}</Link>
          </section>
          <section className="settings-card">
            <span className="card-kicker">ACCOUNT TOOLS</span>
            <h2>Your HoopCheck workspace</h2>
            <p className="muted">Keep profile editing, career history and reviews separate from app preferences.</p>
            <div className="hc-settings-workspace-links">
              <Link href="/account">{t("editProfile")}</Link>
              {isPlayer&&<Link href="/profile#career-passport">Career Passport</Link>}
              {isPlayer&&<Link href="/account#team-review-checklist">{t("writeReview")}</Link>}
              <Link href="/account/security">{t("security")}</Link>
            </div>
          </section>
          {followAccountsEnabled&&owner&&<FollowAccountPrivacy key={owner} owner={owner}/>}
          <BlockedAccountsSettings />
        </div>
        <ThemeToast className="settings-save" tone={saving ? "info" : saveMessage ? "error" : "success"}>{saving ? t("saving") : saveMessage || t("saved") + " " + t("otherPreferencesAutoSave")}</ThemeToast>
      </section>
    </main>
  );
}
