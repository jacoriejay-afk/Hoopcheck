"use client";
import {accountPickerKey,parseRememberedEmails,rememberEmail} from "../../lib/auth/remembered-accounts";
import {launchAccountText} from "../../lib/mobile-copy/launch-account-copy";
import { useLanguage } from "../../components/LanguageProvider";
import WebLanguagePicker from "../../components/WebLanguagePicker";
import { nativeText,type NativeLanguageKey } from "../../apps/mobile/src/native/languageCopy";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthPasswordField from "../../components/AuthPasswordField";
import { AuthCaptcha, useAuthCaptcha } from "../../components/AuthCaptcha";
import GoogleSignInButton from "../../components/GoogleSignInButton";
import { googleAuthMessage } from "../../lib/google-auth";
import { supabase } from "../../lib/supabase";
import { recoveryRequestMessage, requestRecoveryEmail } from "../../lib/auth/password-recovery";

export default function LoginPage() {
  const {guestLanguage:language,setGuestLanguage}=useLanguage();
  const t=(key:NativeLanguageKey)=>nativeText(language,key);
  const router = useRouter();
  const captcha = useAuthCaptcha();
  const emailInput = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [remember,setRemember]=useState(false),[accounts,setAccounts]=useState<string[]>([]);
  useEffect(()=>{try{setAccounts(parseRememberedEmails(localStorage.getItem(accountPickerKey)));}catch{}},[]);
  function clearAccounts(){try{localStorage.removeItem(accountPickerKey);}catch{}setAccounts([]);setRemember(false);}
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageIsSuccess, setMessageIsSuccess] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);
  const [loading, setLoading] = useState(false);
  const [returnTo, setReturnTo] = useState("");
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const candidate = query.get("returnTo") || "";
    if (query.get("recover") === "1") emailInput.current?.focus();
    if (query.has("google_error")) setMessage(googleAuthMessage(query.get("google_error")));
    if (query.has("auth_error")) {
      setMessage("This email confirmation link is invalid, expired, or already used. Try signing in or request a fresh email from your signup screen.");
    }
    if (candidate.startsWith("/") && !candidate.startsWith("//") && !candidate.includes("\\\\") && !candidate.includes("\\") && !candidate.startsWith("/login")) setReturnTo(candidate);
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || resetLoading) return;
    setLoading(true);
    setMessage("");
    setMessageIsSuccess(false);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      // A stalled auth request must never leave the submit button spinning forever.
      // Redirect only after Supabase confirms an authenticated user.
      const authResult = await Promise.race([
        supabase.auth.signInWithPassword({ email: normalizedEmail, password, options: { captchaToken: captcha.takeToken() } }),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => reject(new Error("Login is taking too long. Please check your connection and try again.")), 15000);
        }),
      ]);
      if (authResult.error) throw authResult.error;
      if (!authResult.data.user || !authResult.data.session) {
        throw new Error("Login could not be completed. Please try again.");
      }

      // Account type and onboarding requirements are handled by the workspace.
      // Do not block a successful login on a separate profiles query or
      // apply player-only fields to fans, coaches, agents and club managers.
      if(remember){try{localStorage.setItem(accountPickerKey,JSON.stringify(rememberEmail(parseRememberedEmails(localStorage.getItem(accountPickerKey)),normalizedEmail)));}catch{}}
      const destination = returnTo || "/dashboard";
      setMessage("Login successful! Opening HoopCheck…");
      setMessageIsSuccess(true);
      // Keep the authenticated Supabase client alive across navigation. A full
      // document reload can force Safari to rehydrate auth cookies before the
      // dashboard sees the freshly authenticated session.
      router.replace(destination);
    } catch (error) {
      console.error("Login failed:", error);
      setMessage(error instanceof Error ? error.message : "Unable to sign in right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    const normalizedEmail = email.trim().toLowerCase();
    setMessageIsSuccess(false);

    if (!normalizedEmail) {
      setMessage("Enter your email address first, then select Forgot password.");
      emailInput.current?.focus();
      return;
    }
    if (!emailInput.current?.reportValidity()) return;
    if (loading || resetLoading) return;

    setResetLoading(true);
    setMessage("");

    try {
      const captchaToken = captcha.takeToken();
      const started = await requestRecoveryEmail(() => supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: new URL("/reset-password", window.location.origin).href,
        captchaToken,
      }));
      if (!started) { setMessage("Wait one minute before requesting another recovery email."); return; }
      setResetRequested(true);
      setMessageIsSuccess(true);
      setMessage(recoveryRequestMessage);
    } catch {
      setMessage("Complete a fresh security check and try again.");
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <main className="hc-auth-page hc-entry-auth">
      <section className="hc-auth-form-section" aria-labelledby="sign-in-title">
        <div className="hc-auth-card hc-sign-in-card">
          <h1 id="sign-in-title">{t("welcomeBack")}</h1>
          <p className="hc-entry-subtitle">{t("signInSubtitle")}</p>
          <WebLanguagePicker id="login-language" language={language} onChange={setGuestLanguage} disabled={loading||resetLoading}/>

          {accounts.length>0?<section aria-label="Choose an account"><p>Choose an account</p>{accounts.map(account=><button type="button" className="btn dark" key={account} disabled={loading||resetLoading} onClick={()=>{setEmail(account);setPassword("");}}>{account}</button>)}<button type="button" className="hc-auth-action" disabled={loading||resetLoading} onClick={()=>{setEmail("");setPassword("");setRemember(false);}}>Use another account</button><button type="button" className="hc-auth-action" disabled={loading||resetLoading} onClick={clearAccounts}>Forget saved accounts</button></section>:null}
          <form onSubmit={handleLogin}>
            <label htmlFor="email">{t("email")}</label>
            <input ref={emailInput} id="email" className="input" type="email" value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com" autoComplete="email" required />

            <label htmlFor="password">{t("password")}</label>
            <AuthPasswordField id="password" className="input" value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t("password")} autoComplete="current-password" required />

            <label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} disabled={loading||resetLoading}/> Remember email on this device (not on shared devices)</label>
            <AuthCaptcha key={captcha.revision} onToken={captcha.onToken} />
            <button type="button" onClick={handlePasswordReset} disabled={loading || resetLoading || !captcha.ready} className="hc-auth-action hc-reset-link">
              {resetLoading ? launchAccountText(language,"sendingReset") : resetRequested ? launchAccountText(language,"resendReset") : t("forgotPassword")}
            </button>

            <button type="submit" className="btn hc-auth-submit" disabled={loading || resetLoading || !captcha.ready}>
              {loading ? t("signingIn") : t("signIn")}
            </button>
          </form>

          {message && <p className="hc-auth-feedback" role={messageIsSuccess ? "status" : "alert"}>{message}</p>}

          <div className="hc-auth-divider">{launchAccountText(language,"or")}</div>
          <GoogleSignInButton disabled={loading || resetLoading} />

          <p className="hc-auth-footer">
            {t("newMember")}{" "}
            <Link href="/signup" className="hc-auth-action">{t("create")}</Link>
          </p>
        </div>
      </section>

    </main>
  );
}
