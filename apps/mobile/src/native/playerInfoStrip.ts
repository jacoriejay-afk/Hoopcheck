import type { PlayerProfile } from "./playerProfiles.ts";

export type PlayerInfoCell = { key: "experience" | "team" | "status"; label: string; value: string | null };

/** The profile info strip cells: Pro Experience · Current Team · Status.
 * Status derives only from existing profile data — the free-agent flag the
 * editor and directory already use. A self-reported team never proves a signed contract. The
 * Player Market's opt-in availability has no per-profile read, so it is
 * never guessed here. A null value means "not recorded": the strip renders
 * it as an "Add yours" prompt on the owner's own profile and omits the
 * cell on anyone else's — never as a rendered fact. */
export function playerInfoCells(player: PlayerProfile): PlayerInfoCell[] {
  const team = player.current_team?.trim() ? player.current_team.trim() : null;
  return [
    { key: "experience", label: "Pro experience", value: player.years_pro !== null && player.years_pro > 0 ? `${player.years_pro} ${player.years_pro === 1 ? "year" : "years"}` : null },
    { key: "team", label: "Current team", value: team },
    { key: "status", label: "Status", value: player.free_agent === true ? "Free agent" : null },
  ];
}
