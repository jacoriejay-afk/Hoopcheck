// Presentation boundary only. The server must scope the accepted projection to
// the signed viewer and exact visible post; this parser grants no access.
export type GroupCreditKind = "tag" | "collaboration";
export type GroupCreditRow = Readonly<{ kind: GroupCreditKind; displayName: string }>;
export type GroupCreditLine = Readonly<{ kind: GroupCreditKind; label: "With" | "Tagged"; text: string }>;
const maxScalarLength = 80;
const maxNamesPerKind = 3;
function normalizeName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  // No control/bidi override characters or identifiers in a display-only row.
  if (/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u.test(input)) return null;
  const name = input.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!name || Array.from(name).length > maxScalarLength) return null;
  if (/^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|https?:\/\/\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/iu.test(name)) return null;
  return name;
}
export function groupCreditLines(viewerProjection: unknown): readonly GroupCreditLine[] {
  if (!Array.isArray(viewerProjection) || viewerProjection.length > maxNamesPerKind * 2) return [];
  const names: Record<GroupCreditKind, string[]> = { collaboration: [], tag: [] };
  for (const row of viewerProjection) {
    if (row == null || typeof row !== "object" || Array.isArray(row)) return [];
    // Refuse response shapes that can carry pending state, IDs or other fields.
    if (Object.keys(row).sort().join(",") !== "displayName,kind") return [];
    const {kind, displayName} = row as Partial<GroupCreditRow>;
    if (kind !== "tag" && kind !== "collaboration") return [];
    const name = normalizeName(displayName);
    if (!name || names[kind].length >= maxNamesPerKind) return [];
    names[kind].push(name);
  }
  const lines: GroupCreditLine[] = [];
  if (names.collaboration.length) lines.push({kind:"collaboration",label:"With",text:names.collaboration.join(", ")});
  if (names.tag.length) lines.push({kind:"tag",label:"Tagged",text:names.tag.join(", ")});
  return lines;
}
