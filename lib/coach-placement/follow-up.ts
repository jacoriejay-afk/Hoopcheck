/** A generic reminder that never contains application, team, account, or reviewer data. */
export function placementFollowUpCalendar(date: string, uid: string, now = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[0-9a-f-]{36}$/i.test(uid) || !Number.isFinite(now.valueOf())) throw Error("Enter a valid follow-up date.");
  const start = Date.parse(date + "T00:00:00.000Z");
  const day = 86400000;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== date ||
      start < today || start > today + 366 * day || new Date(start + day).getUTCFullYear() > 9999) {
    throw Error("Choose a follow-up date between today and one year from now.");
  }
  const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HoopCheck//Placement follow-up//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", "UID:" + uid + "@hoopcheck.online", "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + toDay(start), "DTEND;VALUE=DATE:" + toDay(start + day),
    "SUMMARY:Coach placement follow-up", "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function placementMilestoneDate(value: unknown, locale?: string): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  try { return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date); }
  catch { return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date); }
}

// Shared presentation copy only; access checks remain on the calling surfaces.
const followUpKeys = ["title","description","date","export","accessError","prepared","dateError","exportError","cleanupError","submitted","reviewed"] as const;
type FollowUpKey = typeof followUpKeys[number];
const followUpCopy = {
  "en": [
    "Placement follow-up",
    "Choose your own date to follow up. This is not a team deadline. HoopCheck does not save the date or send an alert.",
    "Follow-up date",
    "Export follow-up to calendar",
    "Could not confirm Premium Coach access. Refresh your membership and try again.",
    "Calendar file prepared. Add it to your calendar to keep the date.",
    "Choose a valid date within the next year and try again.",
    "Could not export this date. Check your membership and choose a date within the next year.",
    "Temporary calendar file could not be removed.",
    "Submitted",
    "Reviewed"
  ],
  "es": [
    "Seguimiento de la solicitud",
    "Elige tu propia fecha de seguimiento. No es un plazo del equipo. HoopCheck no guarda la fecha ni envía alertas.",
    "Fecha de seguimiento",
    "Exportar seguimiento al calendario",
    "No se pudo confirmar el acceso de entrenador Premium. Actualiza tu membresía e inténtalo de nuevo.",
    "Archivo de calendario preparado. Añádelo a tu calendario para guardar la fecha.",
    "Elige una fecha válida dentro del próximo año e inténtalo de nuevo.",
    "No se pudo exportar la fecha. Comprueba tu membresía y elige una fecha dentro del próximo año.",
    "No se pudo eliminar el archivo temporal del calendario.",
    "Enviada",
    "Revisada"
  ],
  "fr": [
    "Suivi de la candidature",
    "Choisissez votre date de suivi. Ce n’est pas une échéance du club. HoopCheck ne conserve pas la date et n’envoie pas d’alerte.",
    "Date de suivi",
    "Exporter le suivi vers le calendrier",
    "Impossible de confirmer l’accès Coach Premium. Actualisez votre abonnement et réessayez.",
    "Fichier calendrier prêt. Ajoutez-le à votre calendrier pour conserver la date.",
    "Choisissez une date valide dans l’année à venir et réessayez.",
    "Impossible d’exporter cette date. Vérifiez votre abonnement et choisissez une date dans l’année à venir.",
    "Impossible de supprimer le fichier calendrier temporaire.",
    "Envoyée",
    "Examinée"
  ],
  "de": [
    "Bewerbung nachverfolgen",
    "Wähle dein eigenes Datum zum Nachfassen. Es ist keine Frist des Teams. HoopCheck speichert das Datum nicht und sendet keine Benachrichtigung.",
    "Datum zum Nachfassen",
    "Termin in den Kalender exportieren",
    "Coach-Premium-Zugang konnte nicht bestätigt werden. Aktualisiere deine Mitgliedschaft und versuche es erneut.",
    "Kalenderdatei erstellt. Füge sie deinem Kalender hinzu.",
    "Wähle ein gültiges Datum innerhalb des nächsten Jahres und versuche es erneut.",
    "Datum konnte nicht exportiert werden. Prüfe deine Mitgliedschaft und wähle ein Datum innerhalb des nächsten Jahres.",
    "Temporäre Kalenderdatei konnte nicht gelöscht werden.",
    "Eingereicht",
    "Geprüft"
  ],
  "tr": [
    "Başvuru takibi",
    "Takip için kendi tarihinizi seçin. Bu, takımın son başvuru tarihi değildir. HoopCheck tarihi kaydetmez veya bildirim göndermez.",
    "Takip tarihi",
    "Takibi takvime aktar",
    "Premium Antrenör erişimi doğrulanamadı. Üyeliğinizi yenileyip tekrar deneyin.",
    "Takvim dosyası hazır. Tarihi saklamak için takviminize ekleyin.",
    "Önümüzdeki bir yıl içinde geçerli bir tarih seçip tekrar deneyin.",
    "Tarih aktarılamadı. Üyeliğinizi kontrol edin ve önümüzdeki bir yıl içinde bir tarih seçin.",
    "Geçici takvim dosyası silinemedi.",
    "Gönderildi",
    "İncelendi"
  ],
  "pt": [
    "Acompanhamento da candidatura",
    "Escolha a sua data de acompanhamento. Não é um prazo da equipa. O HoopCheck não guarda a data nem envia alertas.",
    "Data de acompanhamento",
    "Exportar acompanhamento para o calendário",
    "Não foi possível confirmar o acesso de treinador Premium. Atualize a sua subscrição e tente novamente.",
    "Ficheiro de calendário preparado. Adicione-o ao calendário para guardar a data.",
    "Escolha uma data válida no próximo ano e tente novamente.",
    "Não foi possível exportar a data. Verifique a subscrição e escolha uma data no próximo ano.",
    "Não foi possível eliminar o ficheiro temporário de calendário.",
    "Enviada",
    "Analisada"
  ],
  "it": [
    "Follow-up della candidatura",
    "Scegli la tua data di follow-up. Non è una scadenza della squadra. HoopCheck non salva la data né invia avvisi.",
    "Data di follow-up",
    "Esporta il follow-up nel calendario",
    "Impossibile confermare l’accesso Allenatore Premium. Aggiorna l’abbonamento e riprova.",
    "File calendario pronto. Aggiungilo al calendario per conservare la data.",
    "Scegli una data valida entro il prossimo anno e riprova.",
    "Impossibile esportare la data. Verifica l’abbonamento e scegli una data entro il prossimo anno.",
    "Impossibile eliminare il file calendario temporaneo.",
    "Inviata",
    "Esaminata"
  ],
  "el": [
    "Παρακολούθηση αίτησης",
    "Επίλεξε τη δική σου ημερομηνία επικοινωνίας. Δεν είναι προθεσμία της ομάδας. Το HoopCheck δεν αποθηκεύει την ημερομηνία ούτε στέλνει ειδοποίηση.",
    "Ημερομηνία επικοινωνίας",
    "Εξαγωγή στο ημερολόγιο",
    "Δεν επιβεβαιώθηκε η πρόσβαση Premium προπονητή. Ανανέωσε τη συνδρομή σου και δοκίμασε ξανά.",
    "Το αρχείο ημερολογίου είναι έτοιμο. Πρόσθεσέ το στο ημερολόγιό σου.",
    "Επίλεξε έγκυρη ημερομηνία μέσα στον επόμενο χρόνο και δοκίμασε ξανά.",
    "Δεν έγινε εξαγωγή. Έλεγξε τη συνδρομή σου και επίλεξε ημερομηνία μέσα στον επόμενο χρόνο.",
    "Δεν διαγράφηκε το προσωρινό αρχείο ημερολογίου.",
    "Υποβλήθηκε",
    "Εξετάστηκε"
  ],
  "ar": [
    "متابعة الطلب",
    "اختر تاريخ المتابعة بنفسك. هذا ليس موعدًا نهائيًا للفريق. لا يحفظ HoopCheck التاريخ ولا يرسل تنبيهًا.",
    "تاريخ المتابعة",
    "تصدير المتابعة إلى التقويم",
    "تعذّر تأكيد وصول المدرب Premium. حدّث عضويتك وحاول مجددًا.",
    "ملف التقويم جاهز. أضفه إلى تقويمك للاحتفاظ بالتاريخ.",
    "اختر تاريخًا صالحًا خلال السنة المقبلة وحاول مجددًا.",
    "تعذّر تصدير التاريخ. تحقّق من عضويتك واختر تاريخًا خلال السنة المقبلة.",
    "تعذّر حذف ملف التقويم المؤقت.",
    "تم الإرسال",
    "تمت المراجعة"
  ],
  "ru": [
    "Отслеживание заявки",
    "Выберите свою дату для повторного обращения. Это не срок, установленный командой. HoopCheck не сохраняет дату и не отправляет уведомление.",
    "Дата повторного обращения",
    "Экспортировать в календарь",
    "Не удалось подтвердить доступ тренера Premium. Обновите данные подписки и повторите попытку.",
    "Файл календаря готов. Добавьте его в календарь, чтобы сохранить дату.",
    "Выберите допустимую дату в течение следующего года и повторите попытку.",
    "Не удалось экспортировать дату. Проверьте подписку и выберите дату в течение следующего года.",
    "Не удалось удалить временный файл календаря.",
    "Отправлено",
    "Рассмотрено"
  ],
  "az": [
    "Müraciətin izlənməsi",
    "Təkrar əlaqə üçün tarixi özünüz seçin. Bu, komandanın son tarixi deyil. HoopCheck tarixi saxlamır və bildiriş göndərmir.",
    "İzləmə tarixi",
    "İzləməni təqvimə ixrac et",
    "Premium məşqçi girişi təsdiqlənmədi. Üzvlüyünüzü yeniləyib təkrar cəhd edin.",
    "Təqvim faylı hazırdır. Tarixi saxlamaq üçün təqviminizə əlavə edin.",
    "Növbəti bir il ərzində düzgün tarix seçib təkrar cəhd edin.",
    "Tarix ixrac olunmadı. Üzvlüyünüzü yoxlayın və növbəti bir il ərzində tarix seçin.",
    "Müvəqqəti təqvim faylı silinmədi.",
    "Göndərildi",
    "Nəzərdən keçirildi"
  ],
  "pl": [
    "Monitorowanie zgłoszenia",
    "Wybierz własny termin ponownego kontaktu. To nie jest termin wyznaczony przez drużynę. HoopCheck nie zapisuje daty ani nie wysyła powiadomienia.",
    "Data ponownego kontaktu",
    "Eksportuj termin do kalendarza",
    "Nie udało się potwierdzić dostępu trenera Premium. Odśwież członkostwo i spróbuj ponownie.",
    "Plik kalendarza jest gotowy. Dodaj go do kalendarza, aby zachować datę.",
    "Wybierz prawidłową datę w ciągu najbliższego roku i spróbuj ponownie.",
    "Nie udało się wyeksportować daty. Sprawdź członkostwo i wybierz datę w ciągu najbliższego roku.",
    "Nie udało się usunąć tymczasowego pliku kalendarza.",
    "Przesłano",
    "Sprawdzono"
  ],
  "zh": [
    "申请跟进",
    "自行选择跟进日期。这不是球队的截止日期。HoopCheck 不会保存日期或发送提醒。",
    "跟进日期",
    "将跟进事项导出到日历",
    "无法确认高级教练会员权限。请刷新会员状态后重试。",
    "日历文件已生成。请将其添加到日历以保存日期。",
    "请选择未来一年内的有效日期后重试。",
    "无法导出日期。请检查会员状态并选择未来一年内的日期。",
    "无法删除临时日历文件。",
    "已提交",
    "已审核"
  ],
  "ja": [
    "応募のフォローアップ",
    "自分でフォローアップ日を選んでください。チームが設定した締め切りではありません。HoopCheck は日付を保存せず、通知も送信しません。",
    "フォローアップ日",
    "カレンダーにエクスポート",
    "Premium コーチのアクセス権を確認できませんでした。メンバーシップを更新して再試行してください。",
    "カレンダーファイルが準備できました。カレンダーに追加してください。",
    "今後1年以内の有効な日付を選んで再試行してください。",
    "日付をエクスポートできませんでした。メンバーシップを確認し、今後1年以内の日付を選んでください。",
    "一時カレンダーファイルを削除できませんでした。",
    "提出済み",
    "確認済み"
  ],
  "sr": [
    "Праћење пријаве",
    "Изаберите свој датум за поновни контакт. То није рок тима. HoopCheck не чува датум нити шаље обавештење.",
    "Датум поновног контакта",
    "Извези у календар",
    "Приступ за Premium тренера није потврђен. Освежите чланство и покушајте поново.",
    "Датотека календара је спремна. Додајте је у календар да сачувате датум.",
    "Изаберите важећи датум у наредних годину дана и покушајте поново.",
    "Датум није извезен. Проверите чланство и изаберите датум у наредних годину дана.",
    "Привремена датотека календара није обрисана.",
    "Послато",
    "Прегледано"
  ],
  "fi": [
    "Hakemuksen seuranta",
    "Valitse oma seurantapäiväsi. Se ei ole joukkueen määräaika. HoopCheck ei tallenna päivää eikä lähetä ilmoitusta.",
    "Seurantapäivä",
    "Vie seurantapäivä kalenteriin",
    "Premium-valmentajan käyttöoikeutta ei voitu vahvistaa. Päivitä jäsenyystiedot ja yritä uudelleen.",
    "Kalenteritiedosto on valmis. Lisää se kalenteriisi.",
    "Valitse kelvollinen päivä seuraavan vuoden ajalta ja yritä uudelleen.",
    "Päivää ei voitu viedä. Tarkista jäsenyytesi ja valitse päivä seuraavan vuoden ajalta.",
    "Väliaikaista kalenteritiedostoa ei voitu poistaa.",
    "Lähetetty",
    "Tarkastettu"
  ],
  "he": [
    "מעקב אחר הבקשה",
    "בחרו תאריך למעקב. זה אינו מועד אחרון שקבעה הקבוצה. HoopCheck אינו שומר את התאריך ואינו שולח התראה.",
    "תאריך למעקב",
    "ייצוא המעקב ליומן",
    "לא ניתן לאמת גישת מאמן Premium. רעננו את המינוי ונסו שוב.",
    "קובץ היומן מוכן. הוסיפו אותו ליומן כדי לשמור את התאריך.",
    "בחרו תאריך תקף במהלך השנה הקרובה ונסו שוב.",
    "לא ניתן לייצא את התאריך. בדקו את המינוי ובחרו תאריך במהלך השנה הקרובה.",
    "לא ניתן למחוק את קובץ היומן הזמני.",
    "נשלחה",
    "נבדקה"
  ],
  "lt": [
    "Paraiškos stebėjimas",
    "Pasirinkite savo susisiekimo datą. Tai nėra komandos nustatytas terminas. „HoopCheck“ datos nesaugo ir nesiunčia pranešimo.",
    "Susisiekimo data",
    "Eksportuoti į kalendorių",
    "Nepavyko patvirtinti „Premium“ trenerio prieigos. Atnaujinkite narystės informaciją ir bandykite dar kartą.",
    "Kalendoriaus failas paruoštas. Įtraukite jį į kalendorių, kad išsaugotumėte datą.",
    "Pasirinkite tinkamą datą per ateinančius metus ir bandykite dar kartą.",
    "Nepavyko eksportuoti datos. Patikrinkite narystę ir pasirinkite datą per ateinančius metus.",
    "Nepavyko pašalinti laikino kalendoriaus failo.",
    "Pateikta",
    "Peržiūrėta"
  ],
  "uk": [
    "Відстеження заявки",
    "Виберіть власну дату повторного звернення. Це не кінцевий термін команди. HoopCheck не зберігає дату й не надсилає сповіщення.",
    "Дата повторного звернення",
    "Експортувати до календаря",
    "Не вдалося підтвердити доступ тренера Premium. Оновіть дані підписки та повторіть спробу.",
    "Файл календаря готовий. Додайте його до календаря, щоб зберегти дату.",
    "Виберіть дійсну дату протягом наступного року та повторіть спробу.",
    "Не вдалося експортувати дату. Перевірте підписку й виберіть дату протягом наступного року.",
    "Не вдалося видалити тимчасовий файл календаря.",
    "Подано",
    "Розглянуто"
  ]
} as const;
export function coachFollowUpText(locale: string, key: FollowUpKey): string {
  const language = Object.hasOwn(followUpCopy, locale) ? locale as keyof typeof followUpCopy : "en";
  return followUpCopy[language][followUpKeys.indexOf(key)];
}
