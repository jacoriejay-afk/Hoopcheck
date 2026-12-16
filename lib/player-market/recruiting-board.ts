import type { MarketRecruiterApplicant, MarketRecruiterJob, MarketRecruiterTeam } from "./player-market-client.ts";

/** Derived only from current, already-authorized Recruiter HQ pages. No extra reads or mutations. */
export function recruitingBoard(teams: readonly MarketRecruiterTeam[],jobs: readonly MarketRecruiterJob[],selected:string,applicants:readonly MarketRecruiterApplicant[],now:number){
 const authorized=new Set(teams.map(t=>t.team_id)), seen=new Set<string>();
 const current=jobs.filter(job=>{
  if(!authorized.has(job.team_id)||seen.has(job.id))return false;
  seen.add(job.id);
  return true;
 });
 const active=current.filter(job=>job.status==="active");
 const actionable=Number.isFinite(now)?active.filter(job=>{
  const cutoff=Date.parse(job.deadline);
  return cutoff >= now && cutoff<=now+7*86400000;
 }).sort((a,b)=>Date.parse(a.deadline)-Date.parse(b.deadline)||a.id.localeCompare(b.id)):[];
 const job=current.find(j=>j.id===selected);
 const stages={submitted:0,viewed:0,shortlisted:0};
 const applicantIds=new Set<string>();
 if(job)for(const row of applicants){
  if(row.opportunity_id!==job.id||applicantIds.has(row.id))continue;
  if(row.status==="submitted"||row.status==="viewed"||row.status==="shortlisted"){stages[row.status]++;applicantIds.add(row.id);}
 }
 return {active:active.length,drafts:current.filter(job=>job.status==="draft").length,dueSoon:actionable,selectedTitle:job?.title??null,stages};
}

/** Shared localized copy, scoped to the gated recruiting board. */
const boardCopy = {
  "en": {
    "title": "Recruiting board",
    "opportunities": "Authorized opportunities on this page: {active} active, {drafts} drafts.",
    "deadlines": "Deadlines in the next seven days",
    "empty": "No upcoming deadlines in this page of active opportunities.",
    "applicants": "{submitted} new, {viewed} viewed, {shortlisted} shortlisted on this applicant page."
  },
  "es": {
    "title": "Panel de contratación",
    "opportunities": "Oportunidades autorizadas en esta página: {active} activas, {drafts} borradores.",
    "deadlines": "Plazos en los próximos siete días",
    "empty": "No hay plazos próximos en esta página de oportunidades activas.",
    "applicants": "{submitted} nuevas, {viewed} vistas, {shortlisted} preseleccionadas en esta página de candidaturas."
  },
  "fr": {
    "title": "Tableau de recrutement",
    "opportunities": "Opportunités autorisées sur cette page : {active} actives, {drafts} brouillons.",
    "deadlines": "Échéances dans les sept prochains jours",
    "empty": "Aucune échéance prochaine sur cette page d’opportunités actives.",
    "applicants": "{submitted} nouvelles, {viewed} consultées, {shortlisted} présélectionnées sur cette page de candidatures."
  },
  "de": {
    "title": "Recruiting-Übersicht",
    "opportunities": "Autorisierte Stellen auf dieser Seite: {active} aktiv, {drafts} Entwürfe.",
    "deadlines": "Fristen in den nächsten sieben Tagen",
    "empty": "Keine bevorstehenden Fristen auf dieser Seite mit aktiven Stellen.",
    "applicants": "{submitted} neu, {viewed} angesehen, {shortlisted} in der engeren Auswahl auf dieser Bewerbungsseite."
  },
  "tr": {
    "title": "İşe alım panosu",
    "opportunities": "Bu sayfadaki yetkili ilanlar: {active} aktif, {drafts} taslak.",
    "deadlines": "Önümüzdeki yedi gün içindeki son tarihler",
    "empty": "Bu aktif ilan sayfasında yaklaşan son tarih yok.",
    "applicants": "Bu başvuru sayfasında {submitted} yeni, {viewed} görüntülenen, {shortlisted} kısa listeye alınan başvuru."
  },
  "pt": {
    "title": "Painel de recrutamento",
    "opportunities": "Oportunidades autorizadas nesta página: {active} ativas, {drafts} rascunhos.",
    "deadlines": "Prazos nos próximos sete dias",
    "empty": "Não há prazos próximos nesta página de oportunidades ativas.",
    "applicants": "{submitted} novas, {viewed} vistas, {shortlisted} pré-selecionadas nesta página de candidaturas."
  },
  "it": {
    "title": "Pannello di reclutamento",
    "opportunities": "Opportunità autorizzate in questa pagina: {active} attive, {drafts} bozze.",
    "deadlines": "Scadenze nei prossimi sette giorni",
    "empty": "Nessuna scadenza imminente in questa pagina di opportunità attive.",
    "applicants": "{submitted} nuove, {viewed} visualizzate, {shortlisted} preselezionate in questa pagina di candidature."
  },
  "el": {
    "title": "Πίνακας προσλήψεων",
    "opportunities": "Εγκεκριμένες ευκαιρίες σε αυτή τη σελίδα: {active} ενεργές, {drafts} πρόχειρες.",
    "deadlines": "Προθεσμίες τις επόμενες επτά ημέρες",
    "empty": "Δεν υπάρχουν προσεχείς προθεσμίες σε αυτή τη σελίδα ενεργών ευκαιριών.",
    "applicants": "{submitted} νέες, {viewed} προβλήθηκαν, {shortlisted} προεπιλέχθηκαν σε αυτή τη σελίδα αιτήσεων."
  },
  "ar": {
    "title": "لوحة التوظيف",
    "opportunities": "الفرص المصرح بها في هذه الصفحة: {active} نشطة، {drafts} مسودات.",
    "deadlines": "المواعيد النهائية خلال الأيام السبعة المقبلة",
    "empty": "لا توجد مواعيد نهائية قريبة في هذه الصفحة من الفرص النشطة.",
    "applicants": "في صفحة الطلبات هذه: {submitted} جديدة، {viewed} تمت مشاهدتها، {shortlisted} ضمن القائمة المختصرة."
  },
  "ru": {
    "title": "Панель подбора игроков",
    "opportunities": "Доступные вакансии на этой странице: {active} активных, {drafts} черновиков.",
    "deadlines": "Сроки в ближайшие семь дней",
    "empty": "На этой странице активных вакансий нет ближайших сроков.",
    "applicants": "На этой странице заявок: {submitted} новых, {viewed} просмотренных, {shortlisted} отобранных."
  },
  "az": {
    "title": "İşə qəbul paneli",
    "opportunities": "Bu səhifədə icazəli imkanlar: {active} aktiv, {drafts} qaralama.",
    "deadlines": "Növbəti yeddi gün ərzində son tarixlər",
    "empty": "Aktiv imkanların bu səhifəsində yaxın son tarix yoxdur.",
    "applicants": "Bu müraciət səhifəsində {submitted} yeni, {viewed} baxılmış, {shortlisted} qısa siyahıya alınmış müraciət."
  },
  "pl": {
    "title": "Panel rekrutacji",
    "opportunities": "Autoryzowane oferty na tej stronie: {active} aktywnych, {drafts} szkiców.",
    "deadlines": "Terminy w ciągu najbliższych siedmiu dni",
    "empty": "Brak nadchodzących terminów na tej stronie aktywnych ofert.",
    "applicants": "Na tej stronie zgłoszeń: {submitted} nowych, {viewed} wyświetlonych, {shortlisted} zakwalifikowanych."
  },
  "zh": {
    "title": "招募面板",
    "opportunities": "本页已授权的机会：{active} 个进行中，{drafts} 个草稿。",
    "deadlines": "未来七天的截止日期",
    "empty": "本页进行中的机会没有临近的截止日期。",
    "applicants": "本页申请：{submitted} 个新申请，{viewed} 个已查看，{shortlisted} 个已入围。"
  },
  "ja": {
    "title": "採用ボード",
    "opportunities": "このページの承認済み募集：有効 {active} 件、下書き {drafts} 件。",
    "deadlines": "今後7日間の締切",
    "empty": "このページの有効な募集には間近の締切がありません。",
    "applicants": "この応募ページ：新規 {submitted} 件、閲覧済み {viewed} 件、候補入り {shortlisted} 件。"
  },
  "sr": {
    "title": "Panel za regrutovanje",
    "opportunities": "Odobrene prilike na ovoj stranici: {active} aktivnih, {drafts} nacrta.",
    "deadlines": "Rokovi u narednih sedam dana",
    "empty": "Na ovoj stranici aktivnih prilika nema predstojećih rokova.",
    "applicants": "Na ovoj stranici prijava: {submitted} novih, {viewed} pregledanih, {shortlisted} u užem izboru."
  },
  "fi": {
    "title": "Rekrytointinäkymä",
    "opportunities": "Valtuutetut haut tällä sivulla: {active} aktiivista, {drafts} luonnosta.",
    "deadlines": "Määräajat seuraavan seitsemän päivän aikana",
    "empty": "Tällä aktiivisten hakujen sivulla ei ole lähestyviä määräaikoja.",
    "applicants": "Tällä hakemussivulla: {submitted} uutta, {viewed} katsottua, {shortlisted} jatkoon valittua."
  },
  "he": {
    "title": "לוח גיוס",
    "opportunities": "הזדמנויות מורשות בעמוד זה: {active} פעילות, {drafts} טיוטות.",
    "deadlines": "מועדי סיום בשבעת הימים הקרובים",
    "empty": "אין מועדי סיום קרובים בעמוד זה של הזדמנויות פעילות.",
    "applicants": "בעמוד המועמדויות הזה: {submitted} חדשות, {viewed} נצפו, {shortlisted} ברשימה המצומצמת."
  },
  "lt": {
    "title": "Atrankos skydelis",
    "opportunities": "Leidžiamos galimybės šiame puslapyje: {active} aktyvių, {drafts} juodraščių.",
    "deadlines": "Terminai per artimiausias septynias dienas",
    "empty": "Šiame aktyvių galimybių puslapyje nėra artėjančių terminų.",
    "applicants": "Šiame paraiškų puslapyje: {submitted} naujų, {viewed} peržiūrėtų, {shortlisted} atrinktų."
  },
  "uk": {
    "title": "Панель підбору гравців",
    "opportunities": "Дозволені вакансії на цій сторінці: {active} активних, {drafts} чернеток.",
    "deadlines": "Кінцеві терміни протягом наступних семи днів",
    "empty": "На цій сторінці активних вакансій немає найближчих кінцевих термінів.",
    "applicants": "На цій сторінці заявок: {submitted} нових, {viewed} переглянутих, {shortlisted} відібраних."
  }
};
export function recruitingBoardCopy(language:string){
 const key=language.toLowerCase().split(/[-_]/)[0] as keyof typeof boardCopy;
 return boardCopy[key]??boardCopy.en;
}
export function formatBoardCounts(template:string,counts:Record<string,number>,language:string){
 return template.replace(/\{(active|drafts|submitted|viewed|shortlisted)\}/g,(_,key:string)=>new Intl.NumberFormat(language).format(counts[key]??0));
}
