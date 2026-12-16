import { followsFixture } from "./browse.ts";
import { fixtureScheduleState } from "./index.ts";

type BriefingFixture = { id: string; team_id: string; opponent_team_id: string | null; status: string; scheduled_at: string | null };
const sevenDays = 7 * 86400000;

/** Personal view of the existing schedule only. Does not grant schedule access or send notifications. */
export function followedTeamBriefing<T extends BriefingFixture>(fixtures: readonly T[], followed: ReadonlySet<string>, now: number, locale?: string, timeZone?: string) {
  if (!Number.isFinite(now)) return [];
  let localDay: Intl.DateTimeFormat;
  let dayLabel: Intl.DateTimeFormat;
  try {
    localDay = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayLabel = new Intl.DateTimeFormat(locale, { timeZone, weekday: "long", month: "short", day: "numeric" });
  } catch { return []; }
  const picks = new Map<string, { fixture: T; at: number }>();
  for (const fixture of fixtures) {
    if (!fixture.id || fixture.status !== "scheduled" || !followsFixture(fixture, followed)) continue;
    const state = fixtureScheduleState(fixture, now);
    if (!state.upcoming || state.tipoff > now + sevenDays) continue;
    if (!picks.has(fixture.id)) picks.set(fixture.id, { fixture, at: state.tipoff });
  }
  const days = new Map<string, { key: string; label: string; first: T; count: number }>();
  for (const pick of [...picks.values()].sort((a,b) => a.at-b.at || a.fixture.id.localeCompare(b.fixture.id))) {
    const key = localDay.format(pick.at);
    const existing = days.get(key);
    if (existing) existing.count++;
    else days.set(key, { key, label: dayLabel.format(pick.at), first: pick.fixture, count: 1 });
  }
  return [...days.values()];
}

const copy = {
 en:["Your teams this week","Next seven days from the current schedule, in your local time.","No fixtures for your followed teams in the current schedule."],
 es:["Tus equipos esta semana","Los próximos siete días del calendario actual, en tu hora local.","No hay partidos de tus equipos seguidos en el calendario actual."],
 fr:["Vos équipes cette semaine","Les sept prochains jours du calendrier actuel, à votre heure locale.","Aucun match de vos équipes suivies dans le calendrier actuel."],
 de:["Deine Teams diese Woche","Die nächsten sieben Tage im aktuellen Spielplan, in deiner Ortszeit.","Im aktuellen Spielplan stehen keine Spiele deiner gefolgten Teams."],
 tr:["Bu hafta takımların","Güncel programın önümüzdeki yedi günü, yerel saatinle.","Güncel programda takip ettiğin takımların maçı yok."],
 pt:["As suas equipas esta semana","Os próximos sete dias do calendário atual, na sua hora local.","Não há jogos das equipas que segue no calendário atual."],
 it:["Le tue squadre questa settimana","I prossimi sette giorni del calendario attuale, nell’ora locale.","Il calendario attuale non contiene partite delle squadre che segui."],
 el:["Οι ομάδες σου αυτή την εβδομάδα","Οι επόμενες επτά ημέρες του τρέχοντος προγράμματος, σε τοπική ώρα.","Δεν υπάρχουν αγώνες των ομάδων που ακολουθείς στο τρέχον πρόγραμμα."],
 ar:["فرقك هذا الأسبوع","الأيام السبعة المقبلة من الجدول الحالي حسب توقيتك المحلي.","لا توجد مباريات للفرق التي تتابعها في الجدول الحالي."],
 ru:["Ваши команды на этой неделе","Следующие семь дней текущего расписания по вашему местному времени.","В текущем расписании нет матчей команд, на которые вы подписаны."],
 az:["Bu həftə komandaların","Cari cədvəlin növbəti yeddi günü, yerli vaxtınla.","Cari cədvəldə izlədiyin komandaların oyunu yoxdur."],
 pl:["Twoje drużyny w tym tygodniu","Najbliższe siedem dni aktualnego terminarza w Twoim czasie lokalnym.","W aktualnym terminarzu nie ma meczów obserwowanych drużyn."],
 zh:["本周关注的球队","按你当地时间查看当前赛程的未来七天。","当前赛程中没有你关注的球队的比赛。"],
 ja:["今週のフォローチーム","現在の試合日程から、現地時刻で今後7日間を表示します。","現在の試合日程にフォローチームの試合はありません。"],
 sr:["Твоји тимови ове недеље","Наредних седам дана из тренутног распореда, по локалном времену.","У тренутном распореду нема утакмица тимова које пратиш."],
 fi:["Joukkueesi tällä viikolla","Seuraavat seitsemän päivää nykyisestä otteluohjelmasta paikallista aikaa.","Nykyisessä otteluohjelmassa ei ole seuraamiesi joukkueiden otteluita."],
 he:["הקבוצות שלך השבוע","שבעת הימים הבאים בלוח המשחקים הנוכחי, לפי השעה המקומית שלך.","אין משחקים של הקבוצות שבמעקב שלך בלוח הנוכחי."],
 lt:["Jūsų komandos šią savaitę","Artimiausios septynios dabartinio tvarkaraščio dienos vietos laiku.","Dabartiniame tvarkaraštyje nėra jūsų sekamų komandų rungtynių."],
 uk:["Ваші команди цього тижня","Наступні сім днів із поточного розкладу за вашим місцевим часом.","У поточному розкладі немає матчів команд, за якими ви стежите."],
} as const satisfies Record<string, readonly [string,string,string]>;
export function fanBriefingCopy(locale: string) {
  return copy[Object.hasOwn(copy,locale)? locale as keyof typeof copy : "en"];
}
