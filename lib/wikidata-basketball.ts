/**
 * BI-3: Wikidata connector for basketball directory enrichment.
 *
 * Patterns follow the existing hoopdata-* ingestion stack: a pure mapping
 * layer, a flag-gated sync entry point, provider-rights awareness, and
 * coverage reporting that never overstates what the source holds.
 *
 * COVERAGE HONESTY (read before trusting any number from this module):
 * Wikidata's basketball coverage is SPARSE and uneven. It is strong for
 * NBA / EuroLeague notables and national-team players, thin for
 * domestic-league role players, and thinner still for women's leagues.
 * Height, position, nationality and team history are frequently missing,
 * and career stops are often incomplete or stale. Treat every mapped row
 * as a lead to verify, never as certified directory data: rows produced
 * here carry source "wikidata" and must pass the same review as any other
 * unverified directory source before display.
 *
 * RIGHTS: Wikidata content is CC0 (public-domain dedication), so reuse is
 * not gated on a commercial licence the way Eurobasket/Proballers data is.
 * Provenance is still recorded (directory_sources.connector_key =
 * "wikidata", source = "wikidata") and the sync entry point stays behind
 * HOOPCHECK_WIKIDATA_SYNC_ENABLED, default off. "wikidata" is not yet in
 * DATA_PROVIDERS in lib/hoopdata-provider-rights.ts; adding it there is a
 * separate reviewed change, so this module does not call
 * evaluateProviderRights.
 *
 * Tests use recorded fixtures only (scripts/fixtures/wikidata-*.json);
 * no test performs network access.
 */

export const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";
export const WIKIDATA_SOURCE = "wikidata";

export function wikidataSyncEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.HOOPCHECK_WIKIDATA_SYNC_ENABLED === "true";
}

const qidPattern = /^Q[1-9][0-9]*$/;
export const isWikidataQid = (v: unknown): v is string => typeof v === "string" && qidPattern.test(v);

export type WikidataPlayer = {
  qid: string;
  name: string;
  birthdate: string | null; // YYYY-MM-DD
  nationality: string | null;
  heightMeters: number | null;
  position: string | null;
  currentTeamName: string | null;
};

export type WikidataTeam = {
  qid: string;
  name: string;
  country: string | null;
  leagueName: string | null;
};

/** HoopCheck directory shapes (surveyed from the restored production
 * schema): profiles carry display_name/first_name/last_name/birthdate/
 * nationality/country/height/position; player_career_stops carry
 * team_name/league_name/country/seasons/position; teams carry
 * name/country/city/league_name/external_id/source. */
export type DirectoryPlayerProfile = {
  externalId: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  birthdate: string | null;
  nationality: string | null;
  country: string | null;
  height: string | null;
  position: string | null;
  currentTeam: string | null;
  source: typeof WIKIDATA_SOURCE;
};

const clean = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

function bindingValue(row: Record<string, unknown>, key: string): string | null {
  const cell = row[key] as { value?: unknown } | undefined;
  return clean(cell?.value);
}

function qidFromUri(uri: string | null): string | null {
  const match = uri?.match(/\/(Q[1-9][0-9]*)$/);
  return match ? match[1] : null;
}

/** Parse a SPARQL JSON result (application/sparql-results+json) for the
 * player query built by buildWikidataPlayerSparql. Malformed rows are
 * skipped, never guessed at. */
export function parseWikidataPlayers(payload: unknown): WikidataPlayer[] {
  const rows = (payload as { results?: { bindings?: unknown } })?.results?.bindings;
  if (!Array.isArray(rows)) return [];
  const out: WikidataPlayer[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const qid = qidFromUri(bindingValue(row, "player"));
    const name = bindingValue(row, "playerLabel");
    if (!qid || !name) continue;
    const birthRaw = bindingValue(row, "birthdate");
    const birthdate = birthRaw && /^\d{4}-\d{2}-\d{2}/.test(birthRaw) ? birthRaw.slice(0, 10) : null;
    const heightRaw = bindingValue(row, "height");
    const height = heightRaw !== null && Number.isFinite(Number(heightRaw)) ? Number(heightRaw) : null;
    out.push({
      qid,
      name,
      birthdate,
      nationality: bindingValue(row, "nationalityLabel"),
      heightMeters: height !== null && height > 0 && height < 3 ? height : null,
      position: bindingValue(row, "positionLabel"),
      currentTeamName: bindingValue(row, "teamLabel"),
    });
  }
  return out;
}

export function parseWikidataTeams(payload: unknown): WikidataTeam[] {
  const rows = (payload as { results?: { bindings?: unknown } })?.results?.bindings;
  if (!Array.isArray(rows)) return [];
  const out: WikidataTeam[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const qid = qidFromUri(bindingValue(row, "team"));
    const name = bindingValue(row, "teamLabel");
    if (!qid || !name) continue;
    out.push({
      qid,
      name,
      country: bindingValue(row, "countryLabel"),
      leagueName: bindingValue(row, "leagueLabel"),
    });
  }
  return out;
}

export function mapWikidataPlayerToDirectory(player: WikidataPlayer): DirectoryPlayerProfile {
  const parts = player.name.split(/\s+/).filter(Boolean);
  return {
    externalId: player.qid,
    displayName: player.name,
    firstName: parts.length > 1 ? parts.slice(0, -1).join(" ") : null,
    lastName: parts.length > 1 ? parts[parts.length - 1] : null,
    birthdate: player.birthdate,
    nationality: player.nationality,
    country: player.nationality,
    height: player.heightMeters !== null ? `${Math.round(player.heightMeters * 100)} cm` : null,
    position: player.position,
    currentTeam: player.currentTeamName,
    source: WIKIDATA_SOURCE,
  };
}

export function mapWikidataTeamToDirectory(team: WikidataTeam): {
  externalId: string; name: string; country: string | null; leagueName: string | null; source: typeof WIKIDATA_SOURCE;
} {
  return { externalId: team.qid, name: team.name, country: team.country, leagueName: team.leagueName, source: WIKIDATA_SOURCE };
}

/** Field-completeness audit in the spirit of lib/hoopdata-coverage-audit.ts:
 * reports what the source actually holds so sparse coverage is visible
 * instead of silently absorbed. Never certifies coverage. */
export function auditWikidataPlayerCoverage(players: readonly WikidataPlayer[]) {
  const total = players.length;
  const count = (pick: (p: WikidataPlayer) => unknown) => players.filter((p) => pick(p) !== null && pick(p) !== undefined).length;
  return {
    source: WIKIDATA_SOURCE,
    total,
    withBirthdate: count((p) => p.birthdate),
    withNationality: count((p) => p.nationality),
    withHeight: count((p) => p.heightMeters),
    withPosition: count((p) => p.position),
    withCurrentTeam: count((p) => p.currentTeamName),
    complete: players.filter((p) => p.birthdate && p.nationality && p.heightMeters && p.position && p.currentTeamName).length,
  };
}

export function buildWikidataPlayerSparql(qids: readonly string[]): string {
  const valid = [...new Set(qids.filter(isWikidataQid))];
  if (!valid.length || valid.length > 100) throw Error("Invalid Wikidata player query");
  const values = valid.map((q) => `wd:${q}`).join(" ");
  return [
    "SELECT ?player ?playerLabel ?birthdate ?nationalityLabel ?height ?positionLabel ?teamLabel WHERE {",
    `  VALUES ?player { ${values} }`,
    "  ?player wdt:P31 wd:Q5; wdt:P106 wd:Q3665646.",
    "  OPTIONAL { ?player wdt:P569 ?birthdate. }",
    "  OPTIONAL { ?player wdt:P27 ?nationality. }",
    "  OPTIONAL { ?player wdt:P2048 ?height. }",
    "  OPTIONAL { ?player wdt:P413 ?position. }",
    "  OPTIONAL { ?player wdt:P54 ?team. }",
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }',
    "}",
  ].join("\n");
}

export function buildWikidataTeamSparql(qids: readonly string[]): string {
  const valid = [...new Set(qids.filter(isWikidataQid))];
  if (!valid.length || valid.length > 100) throw Error("Invalid Wikidata team query");
  const values = valid.map((q) => `wd:${q}`).join(" ");
  return [
    "SELECT ?team ?teamLabel ?countryLabel ?leagueLabel WHERE {",
    `  VALUES ?team { ${values} }`,
    "  ?team wdt:P31/wdt:P279* wd:Q13393265.",
    "  OPTIONAL { ?team wdt:P17 ?country. }",
    "  OPTIONAL { ?team wdt:P118 ?league. }",
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }',
    "}",
  ].join("\n");
}

type Requester = typeof fetch;

/** Flag-gated sync entry point. Default off; when off it throws before any
 * network use. When on, it fetches SPARQL JSON for the given QIDs and
 * returns mapped directory rows plus the coverage audit. It performs no
 * database writes itself — persistence stays with the reviewed
 * directory-sync path, with source "wikidata" recorded for provenance. */
export async function syncWikidataPlayers(
  qids: readonly string[],
  env: Record<string, string | undefined> = process.env,
  request: Requester = fetch,
): Promise<{ players: DirectoryPlayerProfile[]; coverage: ReturnType<typeof auditWikidataPlayerCoverage> }> {
  if (!wikidataSyncEnabled(env)) throw Error("Wikidata sync is disabled");
  const url = `${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(buildWikidataPlayerSparql(qids))}&format=json`;
  const response = await request(url, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "HoopCheck/1.0 (directory enrichment; contact jacoriejay@gmail.com)" },
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw Error(`Wikidata request failed (${response.status})`);
  const players = parseWikidataPlayers(await response.json());
  return { players: players.map(mapWikidataPlayerToDirectory), coverage: auditWikidataPlayerCoverage(players) };
}
