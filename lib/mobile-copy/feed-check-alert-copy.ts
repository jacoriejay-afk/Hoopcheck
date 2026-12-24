// Canonical DB notice remains generic; UI localizes without actor identifiers.
const copy={
 en:["HoopFeed Check alerts","Allow","Disable","Preference saved.","Preference unavailable.","New HoopFeed Check","Open HoopFeed to view your activity."],
 es:["Alertas de Checks de HoopFeed","Permitir","Desactivar","Preferencia guardada.","Preferencia no disponible.","Nuevo Check en HoopFeed","Abre HoopFeed para ver tu actividad."],
 fr:["Alertes Check HoopFeed","Autoriser","Désactiver","Préférence enregistrée.","Préférence indisponible.","Nouveau Check HoopFeed","Ouvrez HoopFeed pour voir votre activité."],
 de:["HoopFeed-Check-Meldungen","Erlauben","Deaktivieren","Einstellung gespeichert.","Einstellung nicht verfügbar.","Neuer HoopFeed-Check","Öffne HoopFeed für deine Aktivitäten."],
 tr:["HoopFeed Check bildirimleri","İzin ver","Devre dışı bırak","Tercih kaydedildi.","Tercih kullanılamıyor.","Yeni HoopFeed Check","Etkinliğini görmek için HoopFeed’i aç."],
 pt:["Alertas de Checks do HoopFeed","Permitir","Desativar","Preferência salva.","Preferência indisponível.","Novo Check no HoopFeed","Abra o HoopFeed para ver sua atividade."],
 it:["Avvisi Check di HoopFeed","Consenti","Disattiva","Preferenza salvata.","Preferenza non disponibile.","Nuovo Check su HoopFeed","Apri HoopFeed per vedere la tua attività."],
 el:["Ειδοποιήσεις HoopFeed Check","Να επιτρέπεται","Απενεργοποίηση","Η προτίμηση αποθηκεύτηκε.","Η προτίμηση δεν είναι διαθέσιμη.","Νέο HoopFeed Check","Άνοιξε το HoopFeed για τη δραστηριότητά σου."],
 ar:["تنبيهات Check في HoopFeed","السماح","تعطيل","تم حفظ التفضيل.","التفضيل غير متاح.","Check جديد في HoopFeed","افتح HoopFeed للاطلاع على نشاطك."],
 ru:["Уведомления Check в HoopFeed","Разрешить","Отключить","Настройка сохранена.","Настройка недоступна.","Новый Check в HoopFeed","Откройте HoopFeed, чтобы посмотреть активность."],
 az:["HoopFeed Check bildirişləri","İcazə ver","Söndür","Seçim saxlanıldı.","Seçim əlçatan deyil.","Yeni HoopFeed Check","Fəaliyyətinizə baxmaq üçün HoopFeed-i açın."],
 pl:["Alerty Check w HoopFeed","Zezwól","Wyłącz","Ustawienie zapisano.","Ustawienie niedostępne.","Nowy Check w HoopFeed","Otwórz HoopFeed, aby zobaczyć aktywność."],
 zh:["HoopFeed Check 提醒","允许","停用","偏好已保存。","偏好不可用。","新的 HoopFeed Check","打开 HoopFeed 查看你的活动。"],
 ja:["HoopFeed Check 通知","許可","無効にする","設定を保存しました。","設定を利用できません。","新しい HoopFeed Check","HoopFeed を開いてアクティビティを確認してください。"],
 sr:["HoopFeed Check обавештења","Дозволи","Искључи","Подешавање је сачувано.","Подешавање није доступно.","Нови HoopFeed Check","Отвори HoopFeed да видиш своју активност."],
 fi:["HoopFeed Check -ilmoitukset","Salli","Poista käytöstä","Asetus tallennettu.","Asetus ei ole käytettävissä.","Uusi HoopFeed Check","Avaa HoopFeed nähdäksesi toimintasi."],
 he:["התראות Check ב-HoopFeed","אפשר","השבת","ההעדפה נשמרה.","ההעדפה אינה זמינה.","Check חדש ב-HoopFeed","פתח את HoopFeed כדי לראות את הפעילות שלך."],
 lt:["HoopFeed Check pranešimai","Leisti","Išjungti","Nuostata išsaugota.","Nuostata nepasiekiama.","Naujas HoopFeed Check","Atidarykite HoopFeed ir peržiūrėkite savo veiklą."],
 uk:["Сповіщення Check у HoopFeed","Дозволити","Вимкнути","Налаштування збережено.","Налаштування недоступне.","Новий Check у HoopFeed","Відкрийте HoopFeed, щоб переглянути свою активність."],
} as const;
export function feedCheckAlertCopy(language:string){
 const [label,allow,disable,saved,unavailable,title,body]=Object.hasOwn(copy,language)?copy[language as keyof typeof copy]:copy.en;
 return {label,allow,disable,saved,unavailable,title,body};
}
