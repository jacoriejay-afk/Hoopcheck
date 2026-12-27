// Existing inbox settings and generic notices, never actor or comment content.
const copy={
 en:["HoopFeed comment alerts","HoopFeed reply alerts","Check preference","Allow","Disable","Enabled","Disabled","Preference unavailable.","New HoopFeed comment","New HoopFeed reply","Open HoopFeed to view your activity."],
 es:["Alertas de comentarios de HoopFeed","Alertas de respuestas de HoopFeed","Consultar preferencia","Permitir","Desactivar","Activadas","Desactivadas","Preferencia no disponible.","Nuevo comentario en HoopFeed","Nueva respuesta en HoopFeed","Abre HoopFeed para ver tu actividad."],
 fr:["Alertes de commentaires HoopFeed","Alertes de réponses HoopFeed","Vérifier la préférence","Autoriser","Désactiver","Activées","Désactivées","Préférence indisponible.","Nouveau commentaire HoopFeed","Nouvelle réponse HoopFeed","Ouvrez HoopFeed pour voir votre activité."],
 de:["HoopFeed-Kommentarhinweise","HoopFeed-Antworthinweise","Einstellung prüfen","Erlauben","Deaktivieren","Aktiviert","Deaktiviert","Einstellung nicht verfügbar.","Neuer HoopFeed-Kommentar","Neue HoopFeed-Antwort","Öffne HoopFeed für deine Aktivitäten."],
 tr:["HoopFeed yorum bildirimleri","HoopFeed yanıt bildirimleri","Tercihi kontrol et","İzin ver","Devre dışı bırak","Etkin","Devre dışı","Tercih kullanılamıyor.","Yeni HoopFeed yorumu","Yeni HoopFeed yanıtı","Etkinliğini görmek için HoopFeed’i aç."],
 pt:["Alertas de comentários do HoopFeed","Alertas de respostas do HoopFeed","Consultar preferência","Permitir","Desativar","Ativados","Desativados","Preferência indisponível.","Novo comentário no HoopFeed","Nova resposta no HoopFeed","Abra o HoopFeed para ver sua atividade."],
 it:["Avvisi commenti HoopFeed","Avvisi risposte HoopFeed","Verifica preferenza","Consenti","Disattiva","Attivati","Disattivati","Preferenza non disponibile.","Nuovo commento su HoopFeed","Nuova risposta su HoopFeed","Apri HoopFeed per vedere la tua attività."],
 el:["Ειδοποιήσεις σχολίων HoopFeed","Ειδοποιήσεις απαντήσεων HoopFeed","Έλεγχος προτίμησης","Να επιτρέπεται","Απενεργοποίηση","Ενεργές","Ανενεργές","Η προτίμηση δεν είναι διαθέσιμη.","Νέο σχόλιο στο HoopFeed","Νέα απάντηση στο HoopFeed","Άνοιξε το HoopFeed για τη δραστηριότητά σου."],
 ar:["تنبيهات التعليقات في HoopFeed","تنبيهات الردود في HoopFeed","تحقق من التفضيل","السماح","تعطيل","مفعّلة","معطّلة","التفضيل غير متاح.","تعليق جديد في HoopFeed","رد جديد في HoopFeed","افتح HoopFeed للاطلاع على نشاطك."],
 ru:["Уведомления о комментариях HoopFeed","Уведомления об ответах HoopFeed","Проверить настройку","Разрешить","Отключить","Включены","Отключены","Настройка недоступна.","Новый комментарий в HoopFeed","Новый ответ в HoopFeed","Откройте HoopFeed, чтобы посмотреть активность."],
 az:["HoopFeed şərh bildirişləri","HoopFeed cavab bildirişləri","Seçimi yoxla","İcazə ver","Söndür","Aktivdir","Söndürülüb","Seçim əlçatan deyil.","HoopFeed-də yeni şərh","HoopFeed-də yeni cavab","Fəaliyyətinizə baxmaq üçün HoopFeed-i açın."],
 pl:["Alerty komentarzy HoopFeed","Alerty odpowiedzi HoopFeed","Sprawdź ustawienie","Zezwól","Wyłącz","Włączone","Wyłączone","Ustawienie niedostępne.","Nowy komentarz w HoopFeed","Nowa odpowiedź w HoopFeed","Otwórz HoopFeed, aby zobaczyć aktywność."],
 zh:["HoopFeed 评论提醒","HoopFeed 回复提醒","检查偏好","允许","停用","已启用","已停用","偏好不可用。","新的 HoopFeed 评论","新的 HoopFeed 回复","打开 HoopFeed 查看你的活动。"],
 ja:["HoopFeed コメント通知","HoopFeed 返信通知","設定を確認","許可","無効にする","有効","無効","設定を利用できません。","新しい HoopFeed のコメント","新しい HoopFeed の返信","HoopFeed を開いてアクティビティを確認してください。"],
 sr:["Обавештења о коментарима HoopFeed","Обавештења о одговорима HoopFeed","Провери подешавање","Дозволи","Искључи","Укључено","Искључено","Подешавање није доступно.","Нови коментар на HoopFeed","Нови одговор на HoopFeed","Отвори HoopFeed да видиш своју активност."],
 fi:["HoopFeed-kommentti-ilmoitukset","HoopFeed-vastausilmoitukset","Tarkista asetus","Salli","Poista käytöstä","Käytössä","Pois käytöstä","Asetus ei ole käytettävissä.","Uusi HoopFeed-kommentti","Uusi HoopFeed-vastaus","Avaa HoopFeed nähdäksesi toimintasi."],
 he:["התראות תגובות ב-HoopFeed","התראות תשובות ב-HoopFeed","בדיקת העדפה","אפשר","השבת","מופעלות","מושבתות","ההעדפה אינה זמינה.","תגובה חדשה ב-HoopFeed","תשובה חדשה ב-HoopFeed","פתח את HoopFeed כדי לראות את הפעילות שלך."],
 lt:["HoopFeed komentarų pranešimai","HoopFeed atsakymų pranešimai","Patikrinti nuostatą","Leisti","Išjungti","Įjungta","Išjungta","Nuostata nepasiekiama.","Naujas HoopFeed komentaras","Naujas HoopFeed atsakymas","Atidarykite HoopFeed ir peržiūrėkite savo veiklą."],
 uk:["Сповіщення про коментарі HoopFeed","Сповіщення про відповіді HoopFeed","Перевірити налаштування","Дозволити","Вимкнути","Увімкнено","Вимкнено","Налаштування недоступне.","Новий коментар у HoopFeed","Нова відповідь у HoopFeed","Відкрийте HoopFeed, щоб переглянути свою активність."],
} as const;
export const FEED_COMMENT_ALERT_KINDS=["comment","reply"] as const;
export type FeedCommentAlertKind=typeof FEED_COMMENT_ALERT_KINDS[number];
export function feedCommentAlertCopy(language:string,kind:FeedCommentAlertKind){
 const [commentLabel,replyLabel,check,allow,disable,enabled,disabled,unavailable,commentTitle,replyTitle,body]=Object.hasOwn(copy,language)?copy[language as keyof typeof copy]:copy.en;
 return {label:kind==="comment"?commentLabel:replyLabel,check,allow,disable,enabled,disabled,unavailable,title:kind==="comment"?commentTitle:replyTitle,body};
}
export function feedCommentNoticeKind(notice:{target_type:string;notification_type:string}):FeedCommentAlertKind|null{
 return notice.target_type!=="feed_post"?null:notice.notification_type==="feed_post_comment"?"comment":notice.notification_type==="feed_post_reply"?"reply":null;
}
export function feedCommentNoticeCopy(language:string,notice:{target_type:string;notification_type:string}){
 const kind=feedCommentNoticeKind(notice);
 return kind===null?null:feedCommentAlertCopy(language,kind);
}
