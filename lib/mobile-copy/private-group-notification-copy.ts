export const PRIVATE_GROUP_ALERTS_CHANGED="hoopcheck:private-group-alerts-changed";
const copy={
 en:["Mute group alerts","Unmute group alerts","Group alert preference unavailable.","This private group alert is no longer available.","New private group activity","Open HoopChat to view it.","Try again"],
 es:["Silenciar avisos del grupo","Reactivar avisos del grupo","Preferencia de avisos no disponible.","Este aviso de grupo privado ya no está disponible.","Nueva actividad en un grupo privado","Abre HoopChat para verla.","Reintentar"],
 fr:["Désactiver les alertes du groupe","Réactiver les alertes du groupe","Préférence d’alerte indisponible.","Cette alerte de groupe privé n’est plus disponible.","Nouvelle activité dans un groupe privé","Ouvrez HoopChat pour la consulter.","Réessayer"],
 de:["Gruppenhinweise stummschalten","Gruppenhinweise aktivieren","Einstellung für Gruppenhinweise nicht verfügbar.","Dieser Hinweis ist nicht mehr verfügbar.","Neue Aktivität in einer privaten Gruppe","Öffne HoopChat, um sie anzusehen.","Erneut versuchen"],
 tr:["Grup bildirimlerini sessize al","Grup bildirimlerini aç","Grup bildirim tercihi kullanılamıyor.","Bu özel grup bildirimi artık kullanılamıyor.","Özel grupta yeni etkinlik","Görüntülemek için HoopChat’i aç.","Yeniden dene"],
 pt:["Silenciar alertas do grupo","Reativar alertas do grupo","Preferência de alertas indisponível.","Este alerta de grupo privado não está mais disponível.","Nova atividade em grupo privado","Abra o HoopChat para ver.","Tentar novamente"],
 it:["Silenzia avvisi del gruppo","Riattiva avvisi del gruppo","Preferenza avvisi non disponibile.","Questo avviso del gruppo privato non è più disponibile.","Nuova attività nel gruppo privato","Apri HoopChat per vederla.","Riprova"],
 el:["Σίγαση ειδοποιήσεων ομάδας","Ενεργοποίηση ειδοποιήσεων ομάδας","Η ρύθμιση ειδοποιήσεων δεν είναι διαθέσιμη.","Αυτή η ειδοποίηση ιδιωτικής ομάδας δεν είναι πλέον διαθέσιμη.","Νέα δραστηριότητα σε ιδιωτική ομάδα","Άνοιξε το HoopChat για να τη δεις.","Δοκίμασε ξανά"],
 ar:["كتم تنبيهات المجموعة","إلغاء كتم تنبيهات المجموعة","إعداد تنبيهات المجموعة غير متاح.","تنبيه المجموعة الخاصة هذا لم يعد متاحًا.","نشاط جديد في مجموعة خاصة","افتح HoopChat لعرضه.","حاول مجددًا"],
 ru:["Отключить уведомления группы","Включить уведомления группы","Настройки уведомлений группы недоступны.","Это уведомление приватной группы больше недоступно.","Новая активность в приватной группе","Откройте HoopChat для просмотра.","Повторить"],
 az:["Qrup bildirişlərini susdur","Qrup bildirişlərini aktiv et","Qrup bildiriş ayarı əlçatan deyil.","Bu şəxsi qrup bildirişi artıq əlçatan deyil.","Şəxsi qrupda yeni fəaliyyət","Baxmaq üçün HoopChat-i açın.","Yenidən cəhd edin"],
 pl:["Wycisz alerty grupy","Włącz alerty grupy","Ustawienie alertów grupy jest niedostępne.","Ten alert prywatnej grupy jest już niedostępny.","Nowa aktywność w prywatnej grupie","Otwórz HoopChat, aby ją zobaczyć.","Spróbuj ponownie"],
 zh:["将群组提醒静音","恢复群组提醒","无法获取群组提醒设置。","此私密群组提醒已不可用。","私密群组有新活动","打开 HoopChat 查看。","重试"],
 ja:["グループ通知をミュート","グループ通知のミュートを解除","グループ通知の設定を取得できません。","この非公開グループ通知は利用できません。","非公開グループに新着アクティビティ","HoopChat を開いて確認してください。","再試行"],
 sr:["Isključi obaveštenja grupe","Uključi obaveštenja grupe","Podešavanje obaveštenja nije dostupno.","Ovo obaveštenje privatne grupe više nije dostupno.","Nova aktivnost u privatnoj grupi","Otvori HoopChat da je vidiš.","Pokušaj ponovo"],
 fi:["Mykistä ryhmän ilmoitukset","Ota ryhmän ilmoitukset käyttöön","Ryhmän ilmoitusasetusta ei voitu tarkistaa.","Tämä yksityisryhmän ilmoitus ei ole enää saatavilla.","Uutta toimintaa yksityisryhmässä","Avaa HoopChat nähdäksesi sen.","Yritä uudelleen"],
 he:["השתק התראות קבוצה","בטל השתקת התראות קבוצה","הגדרת התראות הקבוצה אינה זמינה.","התראת הקבוצה הפרטית הזו אינה זמינה עוד.","פעילות חדשה בקבוצה פרטית","פתחו את HoopChat כדי לצפות בה.","נסו שוב"],
 lt:["Nutildyti grupės pranešimus","Įjungti grupės pranešimus","Grupės pranešimų nuostata nepasiekiama.","Šis privačios grupės pranešimas nebepasiekiamas.","Nauja veikla privačioje grupėje","Atidarykite „HoopChat“, kad peržiūrėtumėte.","Bandyti dar kartą"],
 uk:["Вимкнути сповіщення групи","Увімкнути сповіщення групи","Налаштування сповіщень групи недоступне.","Це сповіщення приватної групи більше недоступне.","Нова активність у приватній групі","Відкрийте HoopChat, щоб переглянути.","Спробувати ще раз"]
} as const satisfies Record<string,readonly [string,string,string,string,string,string,string]>;
export function privateGroupNoticeCopy(language:string){
 const [mute,unmute,unavailable,targetUnavailable,title,body,retry]=Object.hasOwn(copy,language)?copy[language as keyof typeof copy]:copy.en;
 return {mute,unmute,unavailable,targetUnavailable,title,body,retry};
}
