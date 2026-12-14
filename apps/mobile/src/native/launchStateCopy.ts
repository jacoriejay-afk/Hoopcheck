// Localizes UI-only availability headings, never user content or backend errors.
import type {NativeLanguage} from "./languageCopy.ts";
const keys=["HoopFeed couldn’t load","Privacy check incomplete","More posts to check","Post unavailable","Nothing saved yet","No matching posts","You’re caught up","Player Market is not available yet"] as const;
const phrases={
 en:keys,
 es:["No se pudo cargar HoopFeed","Verificación de privacidad incompleta","Hay más publicaciones por ver","Publicación no disponible","Todavía no has guardado nada","No hay publicaciones que coincidan","Estás al día","Player Market aún no está disponible"],
 fr:["Impossible de charger HoopFeed","Vérification de confidentialité incomplète","D’autres publications à consulter","Publication indisponible","Aucune publication enregistrée","Aucune publication correspondante","Vous êtes à jour","Player Market n’est pas encore disponible"],
 de:["HoopFeed konnte nicht geladen werden","Datenschutzprüfung nicht abgeschlossen","Weitere Beiträge verfügbar","Beitrag nicht verfügbar","Noch nichts gespeichert","Keine passenden Beiträge","Du bist auf dem Laufenden","Player Market ist noch nicht verfügbar"],
 tr:["HoopFeed yüklenemedi","Gizlilik kontrolü tamamlanmadı","Daha fazla gönderi var","Gönderiye erişilemiyor","Henüz kayıtlı gönderi yok","Eşleşen gönderi yok","Son gönderilere ulaştın","Player Market henüz kullanılamıyor"],
 pt:["Não foi possível carregar o HoopFeed","Verificação de privacidade por concluir","Há mais publicações para ver","Publicação indisponível","Ainda não guardaste nada","Não há publicações correspondentes","Estás a par de tudo","O Player Market ainda não está disponível"],
 it:["Impossibile caricare HoopFeed","Verifica della privacy non completata","Altri post da vedere","Post non disponibile","Non hai ancora salvato nulla","Nessun post corrispondente","Sei in pari","Player Market non è ancora disponibile"],
 el:["Δεν ήταν δυνατή η φόρτωση του HoopFeed","Ο έλεγχος απορρήτου δεν ολοκληρώθηκε","Υπάρχουν περισσότερες αναρτήσεις","Η ανάρτηση δεν είναι διαθέσιμη","Δεν έχετε αποθηκεύσει τίποτα ακόμα","Δεν βρέθηκαν αντίστοιχες αναρτήσεις","Έχετε δει τις νεότερες αναρτήσεις","Το Player Market δεν είναι ακόμη διαθέσιμο"],
 ar:["تعذّر تحميل HoopFeed","لم يكتمل التحقق من الخصوصية","توجد منشورات أخرى للاطلاع عليها","المنشور غير متاح","لم تحفظ أي منشورات بعد","لا توجد منشورات مطابقة","اطّلعت على أحدث المنشورات","Player Market غير متاح بعد"],
 ru:["Не удалось загрузить HoopFeed","Проверка приватности не завершена","Доступны другие публикации","Публикация недоступна","Пока ничего не сохранено","Подходящих публикаций нет","Вы просмотрели все новые публикации","Player Market пока недоступен"],
 az:["HoopFeed yüklənmədi","Məxfilik yoxlaması tamamlanmadı","Baxmaq üçün başqa paylaşımlar var","Paylaşım əlçatan deyil","Hələ heç nə saxlanmayıb","Uyğun paylaşım yoxdur","Yeni paylaşımların hamısına baxdınız","Player Market hələ əlçatan deyil"],
 pl:["Nie udało się załadować HoopFeed","Sprawdzanie prywatności nie zostało ukończone","Są kolejne wpisy do przejrzenia","Wpis niedostępny","Nie zapisano jeszcze żadnych wpisów","Brak pasujących wpisów","Jesteś na bieżąco","Player Market nie jest jeszcze dostępny"],
 zh:["无法加载 HoopFeed","隐私检查未完成","还有更多帖子","帖子不可用","尚未保存帖子","没有匹配的帖子","你已看完最新帖子","Player Market 尚未开放"],
 ja:["HoopFeedを読み込めませんでした","プライバシーの確認が完了していません","他にも投稿があります","投稿を表示できません","保存した投稿はまだありません","該当する投稿はありません","最新の投稿はすべて既読です","Player Marketはまだ利用できません"],
 sr:["HoopFeed nije mogao da se učita","Provera privatnosti nije završena","Ima još objava za pregled","Objava nije dostupna","Još ništa nije sačuvano","Nema odgovarajućih objava","Pregledali ste sve nove objave","Player Market još nije dostupan"],
 fi:["HoopFeedin lataaminen epäonnistui","Tietosuojatarkistus on kesken","Lisää julkaisuja nähtävissä","Julkaisu ei ole saatavilla","Et ole vielä tallentanut mitään","Ei hakua vastaavia julkaisuja","Olet ajan tasalla","Player Market ei ole vielä käytettävissä"],
 he:["לא ניתן לטעון את HoopFeed","בדיקת הפרטיות לא הושלמה","יש פוסטים נוספים לצפייה","הפוסט אינו זמין","עדיין לא נשמרו פוסטים","אין פוסטים תואמים","צפית בכל הפוסטים החדשים","Player Market עדיין אינו זמין"],
 lt:["Nepavyko įkelti HoopFeed","Privatumo patikra nebaigta","Yra daugiau įrašų","Įrašas nepasiekiamas","Dar nėra išsaugotų įrašų","Nerasta atitinkančių įrašų","Peržiūrėjote visus naujus įrašus","Player Market dar nepasiekiamas"],
 uk:["Не вдалося завантажити HoopFeed","Перевірку приватності не завершено","Є ще дописи для перегляду","Допис недоступний","Поки нічого не збережено","Немає відповідних дописів","Ви переглянули всі нові дописи","Player Market ще недоступний"],
} as const satisfies Record<NativeLanguage,readonly [string,string,string,string,string,string,string,string]>;
export function launchStateText(language:NativeLanguage,label:string):string|null{
  const index=keys.findIndex(key=>key===label);
  return index<0?null:(phrases[language]??phrases.en)[index];
}
