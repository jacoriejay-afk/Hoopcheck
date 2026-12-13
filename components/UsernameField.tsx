"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";
import { nativeText,type NativeLanguage,type NativeLanguageKey } from "../apps/mobile/src/native/languageCopy";

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
type Availability = "idle" | "checking" | "available" | "taken" | "invalid" | "error";

export type UsernameFieldHandle = {
  validate: () => Promise<{ valid: boolean; message?: string }>;
  focus: () => void;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  language?:NativeLanguage;
};

const UsernameField = forwardRef<UsernameFieldHandle, Props>(function UsernameField(
  { value, onChange, disabled = false,language:overrideLanguage }, ref
) {
  const {language:accountLanguage}=useLanguage();
  const language=overrideLanguage??accountLanguage;
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const [availability, setAvailability] = useState<Availability>("idle");
  const [error, setError] = useState<NativeLanguageKey|"">("");

  const normalized = value.trim().toLowerCase();

  const checkAvailability = useCallback(async (candidate: string): Promise<{ valid: boolean; message?: string }> => {
    if (!USERNAME_PATTERN.test(candidate)) {
      setAvailability("invalid");
      setError("usernameRule");
      return { valid: false, message: nativeText(language,"usernameRule") };
    }
    const requestId = ++requestRef.current;
    setAvailability("checking");
    setError("");
    try {
      const { data, error: rpcError } = await supabase.rpc("is_username_available", {
        candidate_username: candidate,
      });
      if (requestId !== requestRef.current) return { valid: false };
      if (rpcError) throw rpcError;
      if (data !== true) {
        setAvailability("taken");
        setError("usernameTaken");
        return { valid: false, message: nativeText(language,"usernameTaken") };
      }
      setAvailability("available");
      setError("");
      return { valid: true };
    } catch (checkError) {
      if (requestId !== requestRef.current) return { valid: false };
      console.error("Username availability check failed:", checkError);
      setAvailability("error");
      setError("usernameCheckFailed");
      return { valid: false, message: nativeText(language,"usernameCheckFailed") };
    }
  }, [language]);

  useEffect(() => {
    if (!normalized) {
      requestRef.current++;
      setAvailability("idle");
      setError("");
      return;
    }
    if (!USERNAME_PATTERN.test(normalized)) {
      requestRef.current++;
      setAvailability("invalid");
      setError("usernameRule");
      return;
    }
    const timer = window.setTimeout(() => { void checkAvailability(normalized); }, 450);
    return () => window.clearTimeout(timer);
  }, [normalized, checkAvailability]);

  useImperativeHandle(ref, () => ({
    validate: async () => checkAvailability(normalized),
    focus: () => {
      inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      inputRef.current?.focus({ preventScroll: true });
    },
  }), [normalized, checkAvailability]);

  const message = error ? nativeText(language,error) : availability === "available" ? "✓ "+nativeText(language,"usernameAvailable") : "";
  return (
    <div className="hc-username-field">
      <label htmlFor="username">{nativeText(language,"username").toLocaleUpperCase(language)}</label>
      <input
        ref={inputRef}
        id="username"
        name="username"
        value={value}
        onChange={(event) => { requestRef.current++; onChange(event.target.value.replace(/\s+/g, "").toLowerCase()); }}
        onBlur={() => { if (normalized) void checkAvailability(normalized); }}
        autoComplete="username"
        autoCapitalize="none"
        inputMode="text"
        spellCheck={false}
        placeholder="yourname"
        required
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby="username-rule username-feedback"
        className={error ? "is-invalid" : ""}
      />
      <p id="username-rule" className="hc-username-rule">{nativeText(language,"usernameRule")}</p>
      <p
        id="username-feedback"
        className={availability === "available" ? "hc-username-feedback is-available" : "hc-username-feedback"}
        role={error ? "alert" : "status"}
        aria-live="polite"
      >
        {availability === "checking" ? "Checking availability…" : message}
      </p>
    </div>
  );
});

export default UsernameField;
