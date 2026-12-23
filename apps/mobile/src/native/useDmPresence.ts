import { useEffect } from "react";
import { AppState } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import { directMessagesClient } from "../../../../lib/hoopchat/dm1-client";

/** Minimum gap between presence touches while the app stays foregrounded. */
export const DM_PRESENCE_MIN_INTERVAL_MS = 60_000;

/**
 * WS9-B presence refresher: touches public.hoop_dm_touch_presence() when a
 * DM screen becomes active/foregrounded and at most once per 60s while
 * foregrounded. There is NO background polling and no interval timer —
 * the only triggers are mount (while active) and AppState foreground
 * transitions. WS9-A's RPC applies its own 30s server-side throttle.
 */
export function useDmPresence(
  client: SupabaseClient, owner: string, active: boolean,
) {
  useEffect(() => {
    if (!active || !owner) return;
    const api = directMessagesClient(client, owner);
    let lastTouchedAt = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastTouchedAt < DM_PRESENCE_MIN_INTERVAL_MS) return;
      lastTouchedAt = now;
      void api.touchPresence().catch(() => { /* Presence is best-effort. */ });
    };
    if (AppState.currentState === "active") touch();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") touch();
    });
    return () => subscription.remove();
  }, [client, owner, active]);
}
