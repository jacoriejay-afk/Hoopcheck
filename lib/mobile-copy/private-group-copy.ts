// Copy for the invite-only chat UI, not public HoopGroups or server records.
import {groupAccessText} from "./group-access-copy";
import {composerText} from "./feed-composer-copy";
import {messagingCopy} from "./messaging-copy";
import {nativeFeatureText} from "../../apps/mobile/src/native/featureCopy";

const names=["title","description","offline","name","create","empty","contacts","noContacts"] as const;
type Keys=typeof names[number];
type Tuple<T extends readonly string[]>={readonly [I in keyof T]:string};
const values={
 en:["Private group chats","Invite-only conversations. Separate from HoopGroups communities.","Reconnect to access private groups.","Private group name","Create private group","No private group chats yet.","Find accepted contacts to invite","No matching accepted contacts in this inbox page."],
 es:["Chats de grupo privados","Conversaciones solo por invitación, separadas de las comunidades de HoopGroups.","Vuelve a conectarte para acceder a los grupos privados.","Nombre del grupo privado","Crear grupo privado","Aún no hay chats de grupo privados.","Buscar contactos aceptados para invitar","No hay contactos aceptados que coincidan en esta página."],
 fr:["Discussions de groupe privées","Discussions sur invitation, distinctes des communautés HoopGroups.","Reconnectez-vous pour accéder aux groupes privés.","Nom du groupe privé","Créer un groupe privé","Aucune discussion de groupe privée pour le moment.","Rechercher des contacts acceptés à inviter","Aucun contact accepté ne correspond sur cette page."],
 de:["Private Gruppenchats","Unterhaltungen nur auf Einladung, getrennt von HoopGroups-Communitys.","Stelle die Verbindung wieder her, um private Gruppen zu öffnen.","Name der privaten Gruppe","Private Gruppe erstellen","Noch keine privaten Gruppenchats.","Bestätigte Kontakte zum Einladen suchen","Keine passenden bestätigten Kontakte auf dieser Seite."],
 tr:["Özel grup sohbetleri","Yalnızca davetle girilen sohbetler. HoopGroups topluluklarından ayrıdır.","Özel gruplara erişmek için yeniden bağlan.","Özel grup adı","Özel grup oluştur","Henüz özel grup sohbeti yok.","Davet etmek için onaylı kişileri bul","Bu sayfada eşleşen onaylı kişi yok."],
 pt:["Conversas de grupo privadas","Conversas por convite, separadas das comunidades HoopGroups.","Volta a ligar-te para acederes a grupos privados.","Nome do grupo privado","Criar grupo privado","Ainda não há conversas de grupo privadas.","Procurar contactos aceites para convidar","Não há contactos aceites correspondentes nesta página."],
 it:["Chat di gruppo private","Conversazioni solo su invito, separate dalle community di HoopGroups.","Riconnettiti per accedere ai gruppi privati.","Nome del gruppo privato","Crea un gruppo privato","Non ci sono ancora chat di gruppo private.","Cerca contatti accettati da invitare","Nessun contatto accettato corrisponde in questa pagina."],
 el:["Ιδιωτικές ομαδικές συνομιλίες","Συνομιλίες μόνο με πρόσκληση, ξεχωριστές από τις κοινότητες HoopGroups.","Συνδέσου ξανά για πρόσβαση στις ιδιωτικές ομάδες.","Όνομα ιδιωτικής ομάδας","Δημιουργία ιδιωτικής ομάδας","Δεν υπάρχουν ακόμη ιδιωτικές ομαδικές συνομιλίες.","Αναζήτηση αποδεκτών επαφών για πρόσκληση","Δεν υπάρχουν αντίστοιχες αποδεκτές επαφές σε αυτή τη σελίδα."],
 ar:["محادثات جماعية خاصة","محادثات بالدعوة فقط، منفصلة عن مجتمعات HoopGroups.","أعد الاتصال للوصول إلى المجموعات الخاصة.","اسم المجموعة الخاصة","إنشاء مجموعة خاصة","لا توجد محادثات جماعية خاصة بعد.","ابحث عن جهات الاتصال المقبولة لدعوتها","لا توجد جهات اتصال مقبولة مطابقة في هذه الصفحة."],
 ru:["Приватные групповые чаты","Чаты только по приглашениям, отдельно от сообществ HoopGroups.","Подключитесь снова, чтобы открыть приватные группы.","Название приватной группы","Создать приватную группу","Приватных групповых чатов пока нет.","Найти подтверждённые контакты для приглашения","На этой странице нет подходящих подтверждённых контактов."],
 az:["Şəxsi qrup söhbətləri","Yalnız dəvətlə açılan söhbətlər. HoopGroups icmalarından ayrıdır.","Şəxsi qrupları açmaq üçün yenidən qoşul.","Şəxsi qrupun adı","Şəxsi qrup yarat","Hələ şəxsi qrup söhbəti yoxdur.","Dəvət üçün təsdiqlənmiş əlaqələri tap","Bu səhifədə uyğun təsdiqlənmiş əlaqə yoxdur."],
 pl:["Prywatne czaty grupowe","Rozmowy tylko na zaproszenie, niezależne od społeczności HoopGroups.","Połącz się ponownie, aby otworzyć prywatne grupy.","Nazwa prywatnej grupy","Utwórz prywatną grupę","Nie ma jeszcze prywatnych czatów grupowych.","Znajdź zaakceptowane kontakty do zaproszenia","Brak pasujących zaakceptowanych kontaktów na tej stronie."],
 zh:["私密群聊","仅限受邀者加入，与 HoopGroups 社区分开。","请重新联网以访问私密群组。","私密群组名称","创建私密群组","暂无私密群聊。","查找可邀请的已接受联系人","当前页面没有匹配的已接受联系人。"],
 ja:["非公開のグループチャット","招待制の会話です。HoopGroups コミュニティとは別です。","再接続して非公開グループを開いてください。","非公開グループ名","非公開グループを作成","非公開のグループチャットはまだありません。","招待する承認済みの連絡先を探す","このページに一致する承認済みの連絡先がありません。"],
 sr:["Приватни групни разговори","Разговори само на позив, одвојени од HoopGroups заједница.","Повежи се поново за приступ приватним групама.","Назив приватне групе","Креирај приватну групу","Још нема приватних групних разговора.","Пронађи прихваћене контакте за позив","На овој страници нема одговарајућих прихваћених контаката."],
 fi:["Yksityiset ryhmäkeskustelut","Kutsulla käytäviä keskusteluja, erillään HoopGroups-yhteisöistä.","Muodosta yhteys uudelleen päästäksesi yksityisiin ryhmiin.","Yksityisen ryhmän nimi","Luo yksityinen ryhmä","Ei vielä yksityisiä ryhmäkeskusteluja.","Etsi kutsuttavia hyväksyttyjä yhteystietoja","Tällä sivulla ei ole sopivia hyväksyttyjä yhteystietoja."],
 he:["צ׳אטים קבוצתיים פרטיים","שיחות בהזמנה בלבד, בנפרד מקהילות HoopGroups.","יש להתחבר מחדש כדי לגשת לקבוצות פרטיות.","שם הקבוצה הפרטית","יצירת קבוצה פרטית","עדיין אין צ׳אטים קבוצתיים פרטיים.","חיפוש אנשי קשר שאושרו להזמנה","אין בעמוד הזה אנשי קשר מאושרים תואמים."],
 lt:["Privatūs grupių pokalbiai","Pokalbiai tik su kvietimu, atskirai nuo „HoopGroups“ bendruomenių.","Prisijunk iš naujo, kad atvertum privačias grupes.","Privačios grupės pavadinimas","Kurti privačią grupę","Privačių grupių pokalbių dar nėra.","Rasti patvirtintus adresatus, kuriuos galima pakviesti","Šiame puslapyje nėra atitinkančių patvirtintų adresatų."],
 uk:["Приватні групові чати","Розмови лише за запрошеннями, окремо від спільнот HoopGroups.","Підключіться знову, щоб відкрити приватні групи.","Назва приватної групи","Створити приватну групу","Приватних групових чатів ще немає.","Знайти прийнятих контактів для запрошення","На цій сторінці немає відповідних прийнятих контактів."],
} as const satisfies Record<string,Tuple<typeof names>>;
const enhancedCopy = {
 en:["Reply","Replying to","Original message unavailable","Someone is typing…","Message reactions"],
 es:["Responder","En respuesta a","Mensaje original no disponible","Alguien está escribiendo…","Reacciones al mensaje"],
 fr:["Répondre","En réponse à","Message d’origine indisponible","Quelqu’un écrit…","Réactions au message"],
 de:["Antworten","Antwort auf","Originalnachricht nicht verfügbar","Jemand schreibt…","Reaktionen auf die Nachricht"],
 tr:["Yanıtla","Yanıtlanan mesaj","Orijinal mesaj kullanılamıyor","Birisi yazıyor…","Mesaj tepkileri"],
 pt:["Responder","Em resposta a","Mensagem original indisponível","Alguém está escrevendo…","Reações à mensagem"],
 it:["Rispondi","In risposta a","Messaggio originale non disponibile","Qualcuno sta scrivendo…","Reazioni al messaggio"],
 el:["Απάντηση","Απάντηση στο μήνυμα","Το αρχικό μήνυμα δεν είναι διαθέσιμο","Κάποιος πληκτρολογεί…","Αντιδράσεις στο μήνυμα"],
 ar:["رد","الرد على","الرسالة الأصلية غير متاحة","أحد المشاركين يكتب…","التفاعلات مع الرسالة"],
 ru:["Ответить","Ответ на сообщение","Исходное сообщение недоступно","Кто-то печатает…","Реакции на сообщение"],
 az:["Cavab ver","Cavab verilən mesaj","Orijinal mesaj əlçatan deyil","Kimsə yazır…","Mesaja reaksiyalar"],
 pl:["Odpowiedz","Odpowiedź na","Oryginalna wiadomość jest niedostępna","Ktoś pisze…","Reakcje na wiadomość"],
 zh:["回复","正在回复","原消息不可用","有人正在输入…","消息回应"],
 ja:["返信","返信先","元のメッセージを表示できません","誰かが入力中…","メッセージへのリアクション"],
 sr:["Odgovori","Odgovor na","Originalna poruka nije dostupna","Neko kuca…","Reakcije na poruku"],
 fi:["Vastaa","Vastaus viestiin","Alkuperäinen viesti ei ole saatavilla","Joku kirjoittaa…","Viestin reaktiot"],
 he:["השב","בתגובה להודעה","ההודעה המקורית אינה זמינה","מישהו מקליד…","תגובות להודעה"],
 lt:["Atsakyti","Atsakymas į","Pirminis pranešimas nepasiekiamas","Kažkas rašo…","Reakcijos į pranešimą"],
 uk:["Відповісти","Відповідь на","Початкове повідомлення недоступне","Хтось друкує…","Реакції на повідомлення"]
} as const satisfies Record<keyof typeof values,readonly [string,string,string,string,string]>;
export function privateGroupCopy(language:string){
 const locale=Object.hasOwn(values,language)?language as keyof typeof values:"en";
 const valuesForLanguage=values[locale];
 const [reply,replying,originalUnavailable,typing,reactions]=enhancedCopy[locale];
 const own=Object.fromEntries(names.map((name,index)=>[name,valuesForLanguage[index]])) as Record<Keys,string>;
 const ft=(text:string)=>nativeFeatureText(locale,text);
 const generic=messagingCopy(language);
 const existing=(english:string,other:string)=>locale==="en"?english:other;
 return {...own,unread:generic.unread,invite:groupAccessText(language,"Invite"),
  accept:groupAccessText(language,"Accept"),decline:groupAccessText(language,"Decline"),
  requests:generic.requests,checking:existing("Checking private groups…",ft("Loading…")),
  refresh:existing("Refresh private groups",ft("Refresh")),back:existing("Back to private groups",generic.back),
  participants:existing("Participants",groupAccessText(language,"Manage members")),
  noMessages:ft("No messages yet."),earlier:existing("Earlier messages",ft("Load more")),
  mark:existing("Mark loaded group messages read",ft("Mark as read")),
  message:existing("Private group message",ft("Write a message…")),placeholder:existing("Write a message",ft("Write a message…")),
  send:existing("Send group message",composerText(language,"send")),cancel:ft("Cancel"),leave:ft("Leave group"),
  reply,replying,originalUnavailable,typing,reactions,
  remove:existing("Remove participant",groupAccessText(language,"Remove member")),
 };
}
