export const overviewClubId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const clubOverviewMax=20;
export type ClubOverviewRow={id:string;name:string;fanMembers:number|null;publishedWeek:number|null;pendingJoins:number|null;openReports:number|null};
export function overviewClubIds(rows:readonly {entity_id:unknown}[]):string[]|null{
 if(rows.length>clubOverviewMax||rows.some(row=>typeof row.entity_id!=="string"||!overviewClubId.test(row.entity_id)))return null;
 return [...new Set(rows.map(row=>String(row.entity_id).toLowerCase()))].sort();
}
export function overviewCount(value:unknown):number|null{
 if(typeof value!=="number"&&(typeof value!=="string"||!/^\d{1,10}$/.test(value)))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function parseClubOverview(input:unknown,owner:string):ClubOverviewRow[]|null{
 if(!input||typeof input!=="object"||!("ownerId" in input)||input.ownerId!==owner||!("clubs" in input)||!Array.isArray(input.clubs)||input.clubs.length>clubOverviewMax)return null;
 const used=new Set<string>();
 const clubs:ClubOverviewRow[]=[];
 for(const value of input.clubs){
  if(!value||typeof value!=="object"||Object.keys(value).length!==6||typeof value.id!=="string"||!overviewClubId.test(value.id)||used.has(value.id.toLowerCase())||typeof value.name!=="string"||!value.name.trim()||value.name.length>150)return null;
  used.add(value.id.toLowerCase());
  const counts=[value.fanMembers,value.publishedWeek,value.pendingJoins,value.openReports];
  if(counts.some(n=>n!==null&&(typeof n!=="number"||overviewCount(n)===null)))return null;
  clubs.push({id:value.id,name:value.name,fanMembers:value.fanMembers,publishedWeek:value.publishedWeek,pendingJoins:value.pendingJoins,openReports:value.openReports});
 }
 return clubs;
}

// Presentation only: this catalog cannot grant club access.
const clubOverviewKeys = ["title","description","unavailable","checking","timeout","changed","invalid","refresh","members","posts","joins","reports","missing","empty","retry","premium"] as const;
export type ClubOverviewCopyKey = typeof clubOverviewKeys[number];
const clubOverviewCopy = {
  "en": [
    "Multi-team overview",
    "Community totals for your active, approved men’s clubs. Unavailable counts are not zeros.",
    "Club Admin overview is unavailable.",
    "Checking club access…",
    "Club overview did not load. Try again.",
    "Club access changed. Reopen this screen.",
    "Club overview could not be verified.",
    "Refresh overview",
    "Fan group members",
    "Published community posts, last 7 days",
    "Pending join requests",
    "Open reports",
    "Unavailable",
    "No active approved men’s club claims.",
    "Retry",
    "Club Admin Premium"
  ],
  "es": [
    "Resumen de varios equipos",
    "Totales de comunidad de tus clubes masculinos activos y aprobados. Los datos no disponibles no equivalen a cero.",
    "El resumen de administración de clubes no está disponible.",
    "Comprobando acceso al club…",
    "No se cargó el resumen. Inténtalo de nuevo.",
    "El acceso al club cambió. Vuelve a abrir esta pantalla.",
    "No se pudo verificar el resumen.",
    "Actualizar resumen",
    "Miembros de grupos de aficionados",
    "Publicaciones de comunidad, últimos 7 días",
    "Solicitudes de ingreso pendientes",
    "Denuncias abiertas",
    "No disponible",
    "No hay clubes masculinos activos con una solicitud de gestión aprobada.",
    "Reintentar",
    "Administrador de club Premium"
  ],
  "fr": [
    "Vue multi-équipes",
    "Totaux communautaires de vos clubs masculins actifs et approuvés. Les chiffres indisponibles ne sont pas des zéros.",
    "La vue administrateur de club est indisponible.",
    "Vérification de l’accès au club…",
    "La vue n’a pas chargé. Réessayez.",
    "L’accès au club a changé. Rouvrez cet écran.",
    "Impossible de vérifier la vue.",
    "Actualiser la vue",
    "Membres des groupes de supporters",
    "Publications communautaires, 7 derniers jours",
    "Demandes d’adhésion en attente",
    "Signalements ouverts",
    "Indisponible",
    "Aucun club masculin actif dont la gestion a été approuvée.",
    "Réessayer",
    "Administrateur de club Premium"
  ],
  "de": [
    "Mehrteamübersicht",
    "Community-Zahlen deiner aktiven, genehmigten Herrenvereine. Nicht verfügbare Zahlen sind keine Nullwerte.",
    "Die Vereinsadmin-Übersicht ist nicht verfügbar.",
    "Vereinszugriff wird geprüft…",
    "Übersicht konnte nicht geladen werden. Versuche es erneut.",
    "Vereinszugriff hat sich geändert. Öffne diese Ansicht erneut.",
    "Übersicht konnte nicht verifiziert werden.",
    "Übersicht aktualisieren",
    "Mitglieder der Fangruppen",
    "Community-Beiträge der letzten 7 Tage",
    "Offene Beitrittsanfragen",
    "Offene Meldungen",
    "Nicht verfügbar",
    "Keine aktiven Herrenvereine mit genehmigter Verwaltungsberechtigung.",
    "Erneut versuchen",
    "Vereinsadmin Premium"
  ],
  "tr": [
    "Çoklu takım özeti",
    "Aktif ve onaylı erkek kulüplerinizin topluluk toplamları. Kullanılamayan sayılar sıfır değildir.",
    "Kulüp yöneticisi özeti kullanılamıyor.",
    "Kulüp erişimi denetleniyor…",
    "Özet yüklenemedi. Tekrar deneyin.",
    "Kulüp erişimi değişti. Bu ekranı yeniden açın.",
    "Özet doğrulanamadı.",
    "Özeti yenile",
    "Taraftar grubu üyeleri",
    "Son 7 günde yayımlanan topluluk gönderileri",
    "Bekleyen katılım istekleri",
    "Açık bildirimler",
    "Kullanılamıyor",
    "Aktif ve onaylı erkek kulübü yönetim yetkisi yok.",
    "Tekrar dene",
    "Premium kulüp yöneticisi"
  ],
  "pt": [
    "Visão de várias equipas",
    "Totais da comunidade dos seus clubes masculinos ativos e aprovados. Os números indisponíveis não são zeros.",
    "A visão de administração de clubes está indisponível.",
    "A verificar acesso ao clube…",
    "Não foi possível carregar a visão. Tente novamente.",
    "O acesso ao clube mudou. Reabra este ecrã.",
    "Não foi possível verificar a visão.",
    "Atualizar visão",
    "Membros de grupos de adeptos",
    "Publicações da comunidade, últimos 7 dias",
    "Pedidos de adesão pendentes",
    "Denúncias abertas",
    "Indisponível",
    "Não há clubes masculinos ativos com gestão aprovada.",
    "Tentar novamente",
    "Administrador de clube Premium"
  ],
  "it": [
    "Panoramica multi-squadra",
    "Totali della comunità dei tuoi club maschili attivi e approvati. I dati non disponibili non equivalgono a zero.",
    "La panoramica amministratore club non è disponibile.",
    "Verifica dell’accesso al club…",
    "Impossibile caricare la panoramica. Riprova.",
    "L’accesso al club è cambiato. Riapri questa schermata.",
    "Impossibile verificare la panoramica.",
    "Aggiorna panoramica",
    "Membri dei gruppi di tifosi",
    "Post della comunità pubblicati negli ultimi 7 giorni",
    "Richieste di adesione in sospeso",
    "Segnalazioni aperte",
    "Non disponibile",
    "Nessun club maschile attivo con gestione approvata.",
    "Riprova",
    "Amministratore club Premium"
  ],
  "el": [
    "Επισκόπηση πολλών ομάδων",
    "Σύνολα κοινότητας των ενεργών, εγκεκριμένων ανδρικών συλλόγων σου. Τα μη διαθέσιμα στοιχεία δεν είναι μηδενικά.",
    "Η επισκόπηση διαχειριστή συλλόγου δεν είναι διαθέσιμη.",
    "Έλεγχος πρόσβασης στον σύλλογο…",
    "Η επισκόπηση δεν φορτώθηκε. Δοκίμασε ξανά.",
    "Η πρόσβαση άλλαξε. Άνοιξε ξανά την οθόνη.",
    "Η επισκόπηση δεν επαληθεύτηκε.",
    "Ανανέωση επισκόπησης",
    "Μέλη ομάδων φιλάθλων",
    "Δημοσιεύσεις κοινότητας, τελευταίες 7 ημέρες",
    "Εκκρεμή αιτήματα συμμετοχής",
    "Ανοιχτές αναφορές",
    "Μη διαθέσιμο",
    "Δεν υπάρχουν ενεργοί ανδρικοί σύλλογοι με εγκεκριμένη διαχείριση.",
    "Δοκίμασε ξανά",
    "Διαχειριστής συλλόγου Premium"
  ],
  "ar": [
    "نظرة عامة على عدة فرق",
    "إجماليات المجتمع لأنديتك الرجالية النشطة والمعتمدة. الأعداد غير المتاحة لا تعني صفرًا.",
    "نظرة مسؤول النادي غير متاحة.",
    "جارٍ التحقق من صلاحية الوصول إلى النادي…",
    "تعذّر تحميل النظرة العامة. حاول مجددًا.",
    "تغيّرت صلاحية الوصول إلى النادي. أعد فتح الشاشة.",
    "تعذّر التحقق من النظرة العامة.",
    "تحديث النظرة العامة",
    "أعضاء مجموعات المشجعين",
    "منشورات المجتمع المنشورة خلال آخر 7 أيام",
    "طلبات الانضمام المعلقة",
    "البلاغات المفتوحة",
    "غير متاح",
    "لا توجد أندية رجالية نشطة ذات إدارة معتمدة.",
    "إعادة المحاولة",
    "مسؤول النادي Premium"
  ],
  "ru": [
    "Обзор нескольких команд",
    "Показатели сообщества ваших активных одобренных мужских клубов. Недоступные значения не равны нулю.",
    "Обзор администратора клуба недоступен.",
    "Проверка доступа к клубу…",
    "Не удалось загрузить обзор. Повторите попытку.",
    "Доступ к клубу изменился. Откройте экран заново.",
    "Не удалось подтвердить данные обзора.",
    "Обновить обзор",
    "Участники групп болельщиков",
    "Публикации сообщества за последние 7 дней",
    "Ожидающие заявки на вступление",
    "Открытые жалобы",
    "Недоступно",
    "Нет активных мужских клубов с одобренным правом управления.",
    "Повторить",
    "Администратор клуба Premium"
  ],
  "az": [
    "Çoxkomandalı icmal",
    "Aktiv və təsdiqlənmiş kişi klublarınızın icma göstəriciləri. Əlçatan olmayan göstəricilər sıfır deyil.",
    "Klub administratoru icmalı əlçatan deyil.",
    "Kluba giriş yoxlanılır…",
    "İcmal yüklənmədi. Yenidən cəhd edin.",
    "Kluba giriş dəyişib. Ekranı yenidən açın.",
    "İcmalı təsdiqləmək mümkün olmadı.",
    "İcmalı yenilə",
    "Azarkeş qruplarının üzvləri",
    "Son 7 gündə yayımlanan icma paylaşımları",
    "Gözləyən qoşulma sorğuları",
    "Açıq şikayətlər",
    "Əlçatan deyil",
    "İdarəetməsi təsdiqlənmiş aktiv kişi klubu yoxdur.",
    "Yenidən cəhd et",
    "Premium klub administratoru"
  ],
  "pl": [
    "Przegląd wielu drużyn",
    "Statystyki społeczności aktywnych, zatwierdzonych klubów męskich. Niedostępne wartości nie oznaczają zera.",
    "Przegląd administratora klubu jest niedostępny.",
    "Sprawdzanie dostępu do klubu…",
    "Nie udało się wczytać przeglądu. Spróbuj ponownie.",
    "Dostęp do klubu uległ zmianie. Otwórz ekran ponownie.",
    "Nie udało się zweryfikować przeglądu.",
    "Odśwież przegląd",
    "Członkowie grup kibiców",
    "Opublikowane posty społeczności z ostatnich 7 dni",
    "Oczekujące prośby o dołączenie",
    "Otwarte zgłoszenia",
    "Niedostępne",
    "Brak aktywnych klubów męskich z zatwierdzonym uprawnieniem do zarządzania.",
    "Spróbuj ponownie",
    "Administrator klubu Premium"
  ],
  "zh": [
    "多球队概览",
    "你已获批准的活跃男子俱乐部的社区总数。无法获取的数据不代表零。",
    "俱乐部管理员概览不可用。",
    "正在检查俱乐部访问权限…",
    "概览加载失败。请重试。",
    "俱乐部访问权限已变更。请重新打开此页面。",
    "无法验证概览。",
    "刷新概览",
    "球迷群组成员",
    "最近7天发布的社区帖子",
    "待处理的加入申请",
    "未处理的举报",
    "不可用",
    "没有管理权限已获批准的活跃男子俱乐部。",
    "重试",
    "高级俱乐部管理员"
  ],
  "ja": [
    "複数チームの概要",
    "承認済みの活動中の男子クラブのコミュニティ集計です。取得できない数値はゼロではありません。",
    "クラブ管理者の概要は利用できません。",
    "クラブへのアクセス権を確認中…",
    "概要を読み込めませんでした。再試行してください。",
    "クラブへのアクセス権が変更されました。この画面を開き直してください。",
    "概要を確認できませんでした。",
    "概要を更新",
    "ファングループのメンバー",
    "過去7日間に公開されたコミュニティ投稿",
    "保留中の参加申請",
    "未対応の報告",
    "利用不可",
    "管理が承認された活動中の男子クラブはありません。",
    "再試行",
    "Premium クラブ管理者"
  ],
  "sr": [
    "Преглед више тимова",
    "Збирни подаци заједнице ваших активних, одобрених мушких клубова. Недоступне вредности нису нуле.",
    "Преглед администратора клуба није доступан.",
    "Провера приступа клубу…",
    "Преглед није учитан. Покушајте поново.",
    "Приступ клубу је промењен. Поново отворите екран.",
    "Преглед није потврђен.",
    "Освежи преглед",
    "Чланови навијачких група",
    "Објаве заједнице у последњих 7 дана",
    "Захтеви за приступање на чекању",
    "Отворене пријаве",
    "Недоступно",
    "Нема активних мушких клубова са одобреним управљањем.",
    "Покушај поново",
    "Premium администратор клуба"
  ],
  "fi": [
    "Usean joukkueen yleiskatsaus",
    "Aktiivisten, hyväksyttyjen miesten seurojesi yhteisöluvut. Puuttuvat luvut eivät tarkoita nollaa.",
    "Seuran ylläpitäjän yleiskatsaus ei ole käytettävissä.",
    "Tarkistetaan seuran käyttöoikeutta…",
    "Yleiskatsaus ei latautunut. Yritä uudelleen.",
    "Seuran käyttöoikeus muuttui. Avaa näkymä uudelleen.",
    "Yleiskatsausta ei voitu vahvistaa.",
    "Päivitä yleiskatsaus",
    "Kannattajaryhmien jäsenet",
    "Julkaistut yhteisöviestit viimeisen 7 päivän aikana",
    "Odottavat liittymispyynnöt",
    "Avoimet ilmoitukset",
    "Ei saatavilla",
    "Ei aktiivisia miesten seuroja, joiden hallintaoikeus on hyväksytty.",
    "Yritä uudelleen",
    "Premium-seuraylläpitäjä"
  ],
  "he": [
    "סקירה של מספר קבוצות",
    "נתוני הקהילה של מועדוני הגברים הפעילים והמאושרים שלך. נתון שאינו זמין אינו אפס.",
    "סקירת מנהל המועדון אינה זמינה.",
    "בודק הרשאות גישה למועדון…",
    "הסקירה לא נטענה. נסו שוב.",
    "הרשאת הגישה למועדון השתנתה. פתחו מסך זה מחדש.",
    "לא ניתן לאמת את הסקירה.",
    "רענון הסקירה",
    "חברים בקבוצות אוהדים",
    "פוסטים שפורסמו בקהילה ב־7 הימים האחרונים",
    "בקשות הצטרפות ממתינות",
    "דיווחים פתוחים",
    "לא זמין",
    "אין מועדוני גברים פעילים עם הרשאת ניהול מאושרת.",
    "נסו שוב",
    "מנהל מועדון Premium"
  ],
  "lt": [
    "Kelių komandų apžvalga",
    "Jūsų aktyvių, patvirtintų vyrų klubų bendruomenės rodikliai. Nepasiekiami rodikliai nėra nuliai.",
    "Klubo administratoriaus apžvalga nepasiekiama.",
    "Tikrinama prieiga prie klubo…",
    "Apžvalga neįkelta. Bandykite dar kartą.",
    "Prieiga prie klubo pasikeitė. Atidarykite ekraną iš naujo.",
    "Nepavyko patvirtinti apžvalgos.",
    "Atnaujinti apžvalgą",
    "Sirgalių grupių nariai",
    "Paskelbti bendruomenės įrašai per pastarąsias 7 dienas",
    "Laukiančios prisijungimo užklausos",
    "Neišnagrinėti pranešimai",
    "Nepasiekiama",
    "Nėra aktyvių vyrų klubų su patvirtinta valdymo teise.",
    "Bandyti dar kartą",
    "„Premium“ klubo administratorius"
  ],
  "uk": [
    "Огляд кількох команд",
    "Показники спільнот ваших активних схвалених чоловічих клубів. Недоступні показники не дорівнюють нулю.",
    "Огляд адміністратора клубу недоступний.",
    "Перевірка доступу до клубу…",
    "Не вдалося завантажити огляд. Спробуйте ще раз.",
    "Доступ до клубу змінився. Відкрийте цей екран знову.",
    "Не вдалося підтвердити огляд.",
    "Оновити огляд",
    "Учасники груп уболівальників",
    "Опубліковані дописи спільноти за останні 7 днів",
    "Запити на вступ, що очікують розгляду",
    "Відкриті скарги",
    "Недоступно",
    "Немає активних чоловічих клубів із підтвердженим правом керування.",
    "Спробувати ще раз",
    "Адміністратор клубу Premium"
  ]
} as const;
export function clubOverviewText(locale:string,key:ClubOverviewCopyKey):string {
 const baseLocale=locale.toLowerCase().split(/[-_]/)[0];
 const language=Object.hasOwn(clubOverviewCopy,baseLocale)?baseLocale as keyof typeof clubOverviewCopy:"en";
 return clubOverviewCopy[language][clubOverviewKeys.indexOf(key)];
}

/** A token rotation invalidates the old receipt, even for the same account. */
export function clubOverviewSessionAction(event:string,sessionOwner:string|null,owner:string):"keep"|"reload"|"clear"{
 if(event==="INITIAL_SESSION")return "keep";
 if(sessionOwner!==owner||event==="SIGNED_OUT")return "clear";
 return event==="TOKEN_REFRESHED"||event==="USER_UPDATED"||event==="SIGNED_IN"||event==="MFA_CHALLENGE_VERIFIED"?"reload":"clear";
}
