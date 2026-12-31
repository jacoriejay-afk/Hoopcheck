import type { MembershipTier } from "../membership-tier";

export type BundleRole = "player" | "fan" | "coach" | "agent" | "scout" | "manager";
export type RoleBundle = {
  title: string;
  goal: string;
  pro: string[];
  criteria: [string, string, string];
  season: [string, string, string];
};

export const ROLE_BUNDLES: Record<BundleRole, RoleBundle> = {
  player: {
    title: "Career Edition", goal: "Prepare for your next basketball move.",
    pro: ["Complete your career profile", "Research teams and leagues", "Read coach and team reviews", "Prepare questions for your next club"],
    criteria: ["Team reliability", "Playing opportunity", "Career fit"],
    season: ["Review your profile and shortlist potential clubs", "Compare club research and prepare your questions", "Review your options and update your career materials"],
  },
  fan: {
    title: "Courtside Edition", goal: "Build your own basketball viewing guide.",
    pro: ["Choose teams to follow", "Plan your next game to watch", "Explore your team's community", "Review the teams you follow"],
    criteria: ["Team interest", "Game excitement", "Community interest"],
    season: ["Choose your teams and viewing priorities", "Compare matchups and note your favorites", "Review the season and plan what to follow next"],
  },
  coach: {
    title: "Coaching Edition", goal: "Organize your next team research session.",
    pro: ["Define your roster research priorities", "Review relevant team profiles", "Compare coaching and league context", "Prepare questions for your staff"],
    criteria: ["Position fit", "Team needs", "Evidence quality"],
    season: ["Define roster priorities and research targets", "Compare research and prepare staff questions", "Review decisions and update priorities"],
  },
  agent: {
    title: "Representation Edition", goal: "Prepare a structured client research plan.",
    pro: ["Review your professional profile", "Organize client research priorities", "Research relevant clubs and leagues", "Prepare questions for club discussions"],
    criteria: ["Club fit", "Reliability evidence", "Opportunity alignment"],
    season: ["Set client research priorities", "Compare club options and prepare discussions", "Review progress and update representation plans"],
  },
  scout: {
    title: "Talent Edition", goal: "Structure your scouting research.",
    pro: ["Define the position you are researching", "Review relevant player profiles", "Check available team and league context", "Prepare evaluation questions"],
    criteria: ["Position fit", "Evidence quality", "Development fit"],
    season: ["Define evaluation criteria and research targets", "Compare prospects using available evidence", "Review your evaluations and next steps"],
  },
  manager: {
    title: "Club Edition", goal: "Prepare a clearer club research plan.",
    pro: ["Review your authorized club information", "Define team research priorities", "Review relevant league and club context", "Prepare questions for your staff"],
    criteria: ["Club priorities", "Operational fit", "Evidence quality"],
    season: ["Set club priorities with your staff", "Compare options and document open questions", "Review progress and update club priorities"],
  },
};

export function bundleRole(value: unknown): BundleRole | null {
  if (value === "club_admin") return "manager";
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ROLE_BUNDLES, value) ? value as BundleRole : null;
}

export type Worksheet = {
  checks: boolean[];
  phases: boolean[];
  names: [string, string];
  ratings: [number[], number[]];
  weights: number[];
};

export function newWorksheet(): Worksheet {
  return { checks: [false, false, false, false], phases: [false, false, false], names: ["", ""], ratings: [[0, 0, 0], [0, 0, 0]], weights: [1, 1, 1] };
}

export function worksheetAccess(tier: MembershipTier | undefined) {
  return { pro: tier === "pro" || tier === "premium", premium: tier === "premium" };
}

/** A score is shown only when every criterion has a valid rating and weight. */
export function weightedScore(ratings: number[], weights: number[]): number | null {
  if (ratings.length !== 3 || weights.length !== 3 ||
      ratings.some(n => !Number.isInteger(n) || n < 1 || n > 5) ||
      weights.some(n => !Number.isInteger(n) || n < 1 || n > 3)) return null;
  return Math.round(ratings.reduce((sum, n, i) => sum + n * weights[i], 0) / weights.reduce((a, b) => a + b, 0) * 20);
}

export function worksheetText(bundle: RoleBundle, sheet: Worksheet, premium: boolean): string {
  const lines = ["HoopCheck · " + bundle.title, "Pro research checklist",
    ...bundle.pro.map((task, i) => (sheet.checks[i] ? "[x] " : "[ ] ") + task)];
  if (premium) {
    lines.push("", "Premium comparison");
    bundle.criteria.forEach((criterion, i) => lines.push(criterion + " · weight " + sheet.weights[i] +
      " · A " + (sheet.ratings[0][i] || "—") + "/5 · B " + (sheet.ratings[1][i] || "—") + "/5"));
    sheet.names.forEach((name, i) => lines.push((name.trim() || (i === 0 ? "Option A" : "Option B")) +
      " · " + (weightedScore(sheet.ratings[i], sheet.weights) === null ? "Incomplete" : weightedScore(sheet.ratings[i], sheet.weights) + "/100")));
    lines.push("", "Volume 01 · 90-day plan");
    bundle.season.forEach((task, i) => lines.push((sheet.phases[i] ? "[x] " : "[ ] ") + "Days " + (i * 30 + 1) + "–" + ((i + 1) * 30) + " · " + task));
  }
  return lines.join("\n");
}

/** Device saves omit option names. A saved worksheet never grants membership access. */
export function encodeProgress(role: BundleRole, sheet: Worksheet, premium: boolean): string {
  return JSON.stringify({ version: 1, role, checks: sheet.checks,
    ...(premium ? { phases: sheet.phases, ratings: sheet.ratings, weights: sheet.weights } : {}) });
}

export function decodeProgress(raw: string, role: BundleRole, premium: boolean): Worksheet | null {
  if (raw.length > 2000) return null;
  try {
    const data = JSON.parse(raw);
    const bools = (v: unknown, length: number): v is boolean[] =>
      Array.isArray(v) && v.length === length && v.every(x => typeof x === "boolean");
    const numbers = (v: unknown, min: number, max: number): v is number[] =>
      Array.isArray(v) && v.length === 3 && v.every(x => Number.isInteger(x) && x >= min && x <= max);
    if (!data || data.version !== 1 || data.role !== role || !bools(data.checks, 4)) return null;
    const sheet = newWorksheet();
    sheet.checks = data.checks;
    if (premium && data.phases !== undefined) {
      if (!bools(data.phases, 3) || !numbers(data.weights, 1, 3) ||
          !Array.isArray(data.ratings) || data.ratings.length !== 2 ||
          !data.ratings.every((row: unknown) => numbers(row, 0, 5))) return null;
      sheet.phases = data.phases;
      sheet.weights = data.weights;
      sheet.ratings = data.ratings;
    }
    return sheet;
  } catch { return null; }
}
