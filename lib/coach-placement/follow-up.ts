/** A generic reminder that never contains application, team, account, or reviewer data. */
export function placementFollowUpCalendar(date: string, uid: string, now = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[0-9a-f-]{36}$/i.test(uid) || !Number.isFinite(now.valueOf())) throw Error("Enter a valid follow-up date.");
  const start = Date.parse(date + "T00:00:00.000Z");
  const day = 86400000;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== date ||
      start < today || start > today + 366 * day || new Date(start + day).getUTCFullYear() > 9999) {
    throw Error("Choose a follow-up date between today and one year from now.");
  }
  const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HoopCheck//Placement follow-up//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", "UID:" + uid + "@hoopcheck.online", "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + toDay(start), "DTEND;VALUE=DATE:" + toDay(start + day),
    "SUMMARY:Coach placement follow-up", "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function placementMilestoneDate(value: unknown, locale?: string): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  try { return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date); }
  catch { return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date); }
}
