import type { SupabaseClient } from "@supabase/supabase-js";
export function verifyOperator(client: SupabaseClient, token: string, now?: () => number): Promise<Readonly<{operatorId: string; sessionId: string}>>;
