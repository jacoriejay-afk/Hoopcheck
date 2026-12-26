const keys=["more","zoomReset","audience","followersStory","communityStory","externalShare","edit","storyReview","feedDestination","reelSourceDestination"] as const;
type Key=typeof keys[number];
const copy:Record<string,readonly string[]> = {
 en:["More","Reset zoom","Share to","Followers · Story (24h)","Eligible HoopCheck community · Story (24h)","Share outside HoopCheck","Edit","HoopStories · private review","HoopFeed","HoopFeed source for HoopReels"],
 es:["Más","Restablecer zoom","Compartir con","Seguidores · Historia (24 h)","Comunidad elegible de HoopCheck · Historia (24 h)","Compartir fuera de HoopCheck","Editar","HoopStories · revisión privada","HoopFeed","Fuente de HoopFeed para HoopReels"],
 fr:["Plus","Réinitialiser le zoom","Partager avec","Abonnés · Story (24 h)","Communauté HoopCheck éligible · Story (24 h)","Partager hors de HoopCheck","Modifier","HoopStories · examen privé","HoopFeed","Source HoopFeed pour HoopReels"],
 de:["Mehr","Zoom zurücksetzen","Teilen mit","Follower · Story (24 Std.)","Berechtigte HoopCheck-Community · Story (24 Std.)","Außerhalb von HoopCheck teilen","Bearbeiten","HoopStories · private Prüfung","HoopFeed","HoopFeed-Quelle für HoopReels"],
 tr:["Daha fazla","Yakınlaştırmayı sıfırla","Şununla paylaş","Takipçiler · Hikâye (24 sa.)","Uygun HoopCheck topluluğu · Hikâye (24 sa.)","HoopCheck dışında paylaş","Düzenle","HoopStories · özel inceleme","HoopFeed","HoopReels için HoopFeed kaynağı"],
 pt:["Mais","Repor zoom","Partilhar com","Seguidores · Story (24 h)","Comunidade HoopCheck elegível · Story (24 h)","Partilhar fora do HoopCheck","Editar","HoopStories · revisão privada","HoopFeed","Fonte do HoopFeed para HoopReels"],
 it:["Altro","Ripristina zoom","Condividi con","Follower · Storia (24 h)","Community HoopCheck idonea · Storia (24 h)","Condividi fuori da HoopCheck","Modifica","HoopStories · revisione privata","HoopFeed","Fonte HoopFeed per HoopReels"],
 el:["Περισσότερα","Επαναφορά ζουμ","Κοινοποίηση σε","Ακόλουθοι · Ιστορία (24 ώ.)","Επιλέξιμη κοινότητα HoopCheck · Ιστορία (24 ώ.)","Κοινοποίηση εκτός HoopCheck","Επεξεργασία","HoopStories · ιδιωτικός έλεγχος","HoopFeed","Πηγή HoopFeed για HoopReels"],
 ar:["المزيد","إعادة ضبط التكبير","مشاركة مع","المتابعون · قصة (24 ساعة)","مجتمع HoopCheck المؤهل · قصة (24 ساعة)","مشاركة خارج HoopCheck","تعديل","HoopStories · مراجعة خاصة","HoopFeed","مصدر HoopFeed لـ HoopReels"],
 ru:["Ещё","Сбросить зум","Поделиться с","Подписчики · история (24 ч)","Допущенное сообщество HoopCheck · история (24 ч)","Поделиться вне HoopCheck","Изменить","HoopStories · личная проверка","HoopFeed","Источник HoopFeed для HoopReels"],
 az:["Daha çox","Yaxınlaşdırmanı sıfırla","Paylaş","İzləyicilər · Hekayə (24 saat)","Uyğun HoopCheck icması · Hekayə (24 saat)","HoopCheck xaricində paylaş","Redaktə et","HoopStories · şəxsi baxış","HoopFeed","HoopReels üçün HoopFeed mənbəyi"],
 pl:["Więcej","Zresetuj zoom","Udostępnij","Obserwujący · relacja (24 h)","Uprawniona społeczność HoopCheck · relacja (24 h)","Udostępnij poza HoopCheck","Edytuj","HoopStories · prywatna weryfikacja","HoopFeed","Źródło HoopFeed dla HoopReels"],
 zh:["更多","重置缩放","分享至","关注者 · 限时动态（24小时）","符合条件的 HoopCheck 社区 · 限时动态（24小时）","在 HoopCheck 外分享","编辑","HoopStories · 私密审核","HoopFeed","HoopReels 的 HoopFeed 来源"],
 ja:["その他","ズームをリセット","共有先","フォロワー · ストーリー（24時間）","対象のHoopCheckコミュニティ · ストーリー（24時間）","HoopCheck外に共有","編集","HoopStories · 非公開レビュー","HoopFeed","HoopReels用HoopFeedソース"],
 sr:["Više","Resetuj zum","Podeli sa","Pratioci · Priča (24 h)","Podobna HoopCheck zajednica · Priča (24 h)","Podeli van HoopCheck-a","Uredi","HoopStories · privatni pregled","HoopFeed","HoopFeed izvor za HoopReels"],
 fi:["Lisää","Palauta zoomaus","Jaa","Seuraajat · tarina (24 h)","Kelpoinen HoopCheck-yhteisö · tarina (24 h)","Jaa HoopCheckin ulkopuolelle","Muokkaa","HoopStories · yksityinen tarkistus","HoopFeed","HoopFeed-lähde HoopReelsille"],
 he:["עוד","איפוס זום","שיתוף עם","עוקבים · סטורי (24 שעות)","קהילת HoopCheck הזכאית · סטורי (24 שעות)","שיתוף מחוץ ל-HoopCheck","עריכה","HoopStories · בדיקה פרטית","HoopFeed","מקור HoopFeed ל-HoopReels"],
 lt:["Daugiau","Atkurti mastelį","Bendrinti su","Sekėjai · istorija (24 val.)","Tinkama HoopCheck bendruomenė · istorija (24 val.)","Bendrinti už HoopCheck ribų","Redaguoti","HoopStories · privati peržiūra","HoopFeed","HoopFeed šaltinis HoopReels"],
 uk:["Більше","Скинути масштаб","Поділитися з","Підписники · історія (24 год)","Допущена спільнота HoopCheck · історія (24 год)","Поділитися поза HoopCheck","Редагувати","HoopStories · приватна перевірка","HoopFeed","Джерело HoopFeed для HoopReels"]
};
export function hoopCamTighteningText(language:string,key:Key){return (copy[language]??copy.en)[keys.indexOf(key)];}
