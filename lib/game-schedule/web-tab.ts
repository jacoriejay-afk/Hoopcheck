export type ScheduleTab = "upcoming" | "my-teams" | "past";
const schedulePath = "/live-games";

export function readScheduleTab(search: string): ScheduleTab {
  const tabs = new URLSearchParams(search).getAll("tab");
  return tabs.length === 1 && (tabs[0] === "past" || tabs[0] === "my-teams") ? tabs[0] : "upcoming";
}

export function scheduleTabLocation(search: string, hash: string, tab: ScheduleTab): string {
  const params = new URLSearchParams(search);
  params.delete("tab");
  if (tab !== "upcoming") params.set("tab", tab);
  const query = params.toString();
  return schedulePath + (query ? "?" + query : "") + hash;
}

export function scheduleLoginHref(tab: ScheduleTab): string {
  // Only the public tab identifier travels through login, never an arbitrary
  // search parameter or a private followed-team identifier.
  const returnTo = scheduleTabLocation("", "", tab);
  return "/login?" + new URLSearchParams({ returnTo }).toString();
}
