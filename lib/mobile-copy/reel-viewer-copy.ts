// UI text only. Catalog captions, account names and report IDs are never translated.
const keys=["loading","unavailable","empty","hide","hideCreator","openFeed","checkComment","actions","signIn","membershipRequired"] as const;
type Key=typeof keys[number];
type Strings=readonly [string,string,string,string,string,string,string,string,string,string];
export const reelViewerCopy={
 en:["Checking approved Reels…","HoopReels is not available to this account","No approved Reels are available.","Hide Reel","Hide creator","Open HoopFeed","Check & comment","Reel actions","Sign in to watch Reels","HoopFeed membership required"],
 es:["Comprobando Reels aprobados…","HoopReels no está disponible para esta cuenta","No hay Reels aprobados disponibles.","Ocultar Reel","Ocultar creador","Abrir HoopFeed","Dar Check y comentar","Acciones del Reel","Inicia sesión para ver Reels","Se requiere una membresía de HoopFeed"],
 fr:["Vérification des Reels approuvés…","HoopReels n’est pas disponible pour ce compte","Aucun Reel approuvé n’est disponible.","Masquer le Reel","Masquer le créateur","Ouvrir HoopFeed","Donner un Check et commenter","Actions du Reel","Connectez-vous pour regarder les Reels","Abonnement HoopFeed requis"],
 de:["Freigegebene Reels werden geprüft…","HoopReels ist für dieses Konto nicht verfügbar","Keine freigegebenen Reels verfügbar.","Reel ausblenden","Creator ausblenden","HoopFeed öffnen","Check geben und kommentieren","Reel-Aktionen","Zum Ansehen von Reels anmelden","HoopFeed-Mitgliedschaft erforderlich"],
 tr:["Onaylı Reels kontrol ediliyor…","HoopReels bu hesapta kullanılamıyor","Onaylı Reel bulunmuyor.","Reel’i gizle","İçerik üreticisini gizle","HoopFeed’i aç","Check ver ve yorum yap","Reel işlemleri","Reels izlemek için giriş yap","HoopFeed üyeliği gerekli"],
 pt:["A verificar os Reels aprovados…","O HoopReels não está disponível para esta conta","Não há Reels aprovados disponíveis.","Ocultar Reel","Ocultar criador","Abrir HoopFeed","Dar Check e comentar","Ações do Reel","Inicie sessão para ver Reels","É necessária uma subscrição HoopFeed"],
 it:["Verifica dei Reel approvati…","HoopReels non è disponibile per questo account","Non ci sono Reel approvati disponibili.","Nascondi Reel","Nascondi creator","Apri HoopFeed","Metti un Check e commenta","Azioni del Reel","Accedi per guardare i Reel","Abbonamento HoopFeed richiesto"],
 el:["Έλεγχος εγκεκριμένων Reels…","Το HoopReels δεν είναι διαθέσιμο για αυτόν τον λογαριασμό","Δεν υπάρχουν διαθέσιμα εγκεκριμένα Reels.","Απόκρυψη Reel","Απόκρυψη δημιουργού","Άνοιγμα HoopFeed","Check και σχόλιο","Ενέργειες Reel","Συνδεθείτε για να δείτε Reels","Απαιτείται συνδρομή HoopFeed"],
 ar:["جارٍ التحقق من المقاطع المعتمدة…","HoopReels غير متاح لهذا الحساب","لا توجد مقاطع Reel معتمدة.","إخفاء المقطع","إخفاء المنشئ","فتح HoopFeed","إضافة Check والتعليق","إجراءات المقطع","سجّل الدخول لمشاهدة المقاطع","يلزم اشتراك HoopFeed"],
 ru:["Проверяем одобренные ролики…","HoopReels недоступен для этого аккаунта","Нет доступных одобренных роликов.","Скрыть ролик","Скрыть автора","Открыть HoopFeed","Поставить Check и комментировать","Действия с роликом","Войдите, чтобы смотреть ролики","Требуется подписка HoopFeed"],
 az:["Təsdiqlənmiş Reels yoxlanılır…","HoopReels bu hesab üçün əlçatan deyil","Təsdiqlənmiş Reel yoxdur.","Reel-i gizlət","Müəllifi gizlət","HoopFeed-i aç","Check ver və şərh yaz","Reel əməliyyatları","Reels izləmək üçün daxil ol","HoopFeed üzvlüyü tələb olunur"],
 pl:["Sprawdzanie zatwierdzonych rolek…","HoopReels jest niedostępny dla tego konta","Brak dostępnych zatwierdzonych rolek.","Ukryj rolkę","Ukryj twórcę","Otwórz HoopFeed","Dodaj Check i skomentuj","Działania rolki","Zaloguj się, aby oglądać rolki","Wymagane członkostwo HoopFeed"],
 zh:["正在检查已批准的短片…","此账户无法使用 HoopReels","没有可观看的已批准短片。","隐藏短片","隐藏创作者","打开 HoopFeed","送出 Check 并评论","短片操作","登录后观看短片","需要 HoopFeed 会员资格"],
 ja:["承認済みのリールを確認中…","このアカウントでは HoopReels を利用できません","視聴できる承認済みリールはありません。","リールを非表示","投稿者を非表示","HoopFeed を開く","Check とコメント","リールの操作","ログインしてリールを視聴","HoopFeed のメンバーシップが必要です"],
 sr:["Provera odobrenih snimaka…","HoopReels nije dostupan za ovaj nalog","Nema dostupnih odobrenih snimaka.","Sakrij snimak","Sakrij autora","Otvori HoopFeed","Daj Check i komentariši","Radnje za snimak","Prijavi se za gledanje snimaka","Potrebno je HoopFeed članstvo"],
 fi:["Hyväksyttyjä Reelsejä tarkistetaan…","HoopReels ei ole käytettävissä tällä tilillä","Hyväksyttyjä Reelsejä ei ole saatavilla.","Piilota Reel","Piilota tekijä","Avaa HoopFeed","Anna Check ja kommentoi","Reel-toiminnot","Kirjaudu sisään katsoaksesi Reelsejä","HoopFeed-jäsenyys vaaditaan"],
 he:["בודקים סרטונים שאושרו…","HoopReels לא זמין לחשבון הזה","אין סרטוני Reel מאושרים זמינים.","הסתרת סרטון","הסתרת היוצר","פתיחת HoopFeed","מתן Check ותגובה","פעולות בסרטון","יש להתחבר כדי לצפות בסרטונים","נדרש מינוי ל-HoopFeed"],
 lt:["Tikrinami patvirtinti vaizdo įrašai…","Šiai paskyrai HoopReels neprieinamas","Nėra prieinamų patvirtintų vaizdo įrašų.","Slėpti įrašą","Slėpti kūrėją","Atidaryti HoopFeed","Pažymėti Check ir komentuoti","Įrašo veiksmai","Prisijunkite, kad galėtumėte žiūrėti","Reikalinga HoopFeed narystė"],
 uk:["Перевіряємо схвалені ролики…","HoopReels недоступний для цього облікового запису","Немає доступних схвалених роликів.","Приховати ролик","Приховати автора","Відкрити HoopFeed","Поставити Check і коментувати","Дії з роликом","Увійдіть, щоб дивитися ролики","Потрібна підписка HoopFeed"],
} satisfies Record<string,Strings>;
export function reelViewerText(language:string,key:Key){
 const copy=Object.hasOwn(reelViewerCopy,language)?reelViewerCopy[language as keyof typeof reelViewerCopy]:reelViewerCopy.en;
 return copy[keys.indexOf(key)];
}
