export const PASSPORT_SHARE_SCOPE: "verified_entries";
export const MIN_EXPIRY_MS: number;
export const MAX_EXPIRY_MS: number;
export const DEFAULT_EXPIRY_MS: number;
export function generateShareToken(): string;
export function isShareTokenShape(value: unknown): boolean;
export function hashShareToken(token: string): string;
export function isTokenHashShape(value: unknown): boolean;
export function resolveExpiry(nowMs: number, expiresInHours?: number): string;
export function tokenIsLive(row: { revoked_at?: string | null; expires_at?: string } | null, nowMs: number): boolean;
export type PublicPassportView = {
  player: { name: string; position: string | null; verified: boolean };
  entries: { team: string; league: string | null; country: string | null; seasons: string; state: "verified" }[];
  expiresAt: string;
};
export function buildPublicPassportView(input: {
  profile: { account_type?: string; moderation_status?: string; profile_visibility?: string; display_name?: string | null; position?: string | null; player_verified?: boolean } | null;
  stops: { is_public?: boolean; team_id?: string | null; team_name?: string; league_name?: string | null; country?: string; seasons?: string }[] | null;
  verifiedTeamIds: string[];
  expiresAt: string;
}): PublicPassportView | null;
