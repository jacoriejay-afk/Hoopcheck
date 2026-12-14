import type { NativeLanguage } from "./languageCopy";

type Copy = readonly [instruction: string, automatic: string, automaticDetail: string,
  clear: string, clearDetail: string, tinted: string, tintedDetail: string, solid: string, solidDetail: string,
  current: string, transparency: string, error: string];
const copy = {
  en:["Choose the finish for navigation across HoopCheck.","Automatic","Default finish","Clear","Subtle edge","Tinted","HoopCheck orange edge","Solid","No transparency","Current finish: ","Reduce Transparency always takes priority.","Couldn’t save glass appearance. Try again."],
  es:["Elige el acabado de la navegación en HoopCheck.","Automático","Acabado predeterminado","Transparente","Borde sutil","Tintado","Borde naranja HoopCheck","Opaco","Sin transparencia","Acabado actual: ","Reducir transparencia siempre tiene prioridad.","No se pudo guardar el acabado. Inténtalo de nuevo."],
  fr:["Choisissez le style de navigation de HoopCheck.","Automatique","Style par défaut","Transparent","Bord discret","Teinté","Bord orange HoopCheck","Opaque","Sans transparence","Style actuel : ","Réduire la transparence reste prioritaire.","Impossible d’enregistrer le style. Réessayez."],
  de:["Wähle den Navigationsstil für HoopCheck.","Automatisch","Standardstil","Klar","Dezenter Rand","Getönt","Oranger HoopCheck-Rand","Deckend","Ohne Transparenz","Aktueller Stil: ","Transparenz reduzieren hat immer Vorrang.","Der Stil konnte nicht gespeichert werden. Versuche es erneut."],
  tr:["HoopCheck gezinme görünümünü seç.","Otomatik","Varsayılan görünüm","Şeffaf","Hafif kenar","Renkli","Turuncu HoopCheck kenarı","Opak","Saydamlık yok","Geçerli görünüm: ","Saydamlığı Azalt her zaman önceliklidir.","Görünüm kaydedilemedi. Tekrar dene."],
  pt:["Escolha o acabamento da navegação no HoopCheck.","Automático","Acabamento padrão","Transparente","Borda discreta","Tonalizado","Borda laranja HoopCheck","Opaco","Sem transparência","Acabamento atual: ","Reduzir Transparência sempre tem prioridade.","Não foi possível salvar o acabamento. Tente novamente."],
  it:["Scegli lo stile di navigazione in HoopCheck.","Automatico","Stile predefinito","Trasparente","Bordo discreto","Tinto","Bordo arancione HoopCheck","Opaco","Senza trasparenza","Stile attuale: ","Riduci trasparenza ha sempre la precedenza.","Impossibile salvare lo stile. Riprova."],
  el:["Επίλεξε την εμφάνιση πλοήγησης στο HoopCheck.","Αυτόματη","Προεπιλεγμένη εμφάνιση","Διαφανής","Διακριτικό περίγραμμα","Χρωματιστή","Πορτοκαλί περίγραμμα HoopCheck","Αδιαφανής","Χωρίς διαφάνεια","Τρέχουσα εμφάνιση: ","Η μείωση διαφάνειας έχει πάντα προτεραιότητα.","Δεν ήταν δυνατή η αποθήκευση. Δοκίμασε ξανά."],
  ar:["اختر مظهر التنقل في HoopCheck.","تلقائي","المظهر الافتراضي","شفاف","حافة خفيفة","ملوّن","حافة HoopCheck البرتقالية","معتم","بلا شفافية","المظهر الحالي: ","تكون الأولوية دائمًا لإعداد تقليل الشفافية.","تعذّر حفظ المظهر. حاول مرة أخرى."],
  ru:["Выберите оформление навигации в HoopCheck.","Автоматически","Оформление по умолчанию","Прозрачное","Ненавязчивый контур","Тонированное","Оранжевый контур HoopCheck","Непрозрачное","Без прозрачности","Текущее оформление: ","Уменьшение прозрачности всегда имеет приоритет.","Не удалось сохранить оформление. Попробуйте ещё раз."],
  az:["HoopCheck üçün naviqasiya görünüşünü seçin.","Avtomatik","Standart görünüş","Şəffaf","Zərif kənar","Çalarlı","HoopCheck narıncı kənarı","Qeyri-şəffaf","Şəffaflıq yoxdur","Cari görünüş: ","Şəffaflığı azaltmaq həmişə üstün tutulur.","Görünüşü saxlamaq mümkün olmadı. Yenidən cəhd edin."],
  pl:["Wybierz wygląd nawigacji w HoopCheck.","Automatyczny","Wygląd domyślny","Przezroczysty","Delikatna krawędź","Barwiony","Pomarańczowa krawędź HoopCheck","Nieprzezroczysty","Bez przezroczystości","Bieżący wygląd: ","Redukcja przezroczystości zawsze ma pierwszeństwo.","Nie udało się zapisać wyglądu. Spróbuj ponownie."],
  zh:["选择 HoopCheck 的导航外观。","自动","默认外观","透明","细微描边","着色","HoopCheck 橙色描边","不透明","无透明效果","当前外观：","“降低透明度”设置始终优先。","无法保存外观。请重试。"],
  ja:["HoopCheckのナビゲーションの外観を選択します。","自動","デフォルトの外観","クリア","控えめな縁取り","色合いあり","HoopCheckのオレンジの縁取り","不透明","透明効果なし","現在の外観：","「透明度を下げる」設定が常に優先されます。","外観を保存できませんでした。もう一度お試しください。"],
  sr:["Izaberi izgled navigacije u HoopCheck-u.","Automatski","Podrazumevani izgled","Proziran","Suptilna ivica","Toniran","Narandžasta HoopCheck ivica","Neproziran","Bez providnosti","Trenutni izgled: ","Smanjenje providnosti uvek ima prednost.","Čuvanje izgleda nije uspelo. Pokušaj ponovo."],
  fi:["Valitse HoopCheckin navigoinnin ulkoasu.","Automaattinen","Oletusulkoasu","Läpinäkyvä","Hillitty reuna","Sävytetty","HoopCheckin oranssi reuna","Peittävä","Ei läpinäkyvyyttä","Nykyinen ulkoasu: ","Vähennä läpinäkyvyyttä -asetus on aina etusijalla.","Ulkoasua ei voitu tallentaa. Yritä uudelleen."],
  he:["בחרו את מראה הניווט ב־HoopCheck.","אוטומטי","מראה ברירת מחדל","שקוף","שוליים עדינים","בגוון","שוליים בכתום של HoopCheck","אטום","ללא שקיפות","המראה הנוכחי: ","ההגדרה להפחתת השקיפות תמיד קודמת.","לא ניתן היה לשמור את המראה. נסו שוב."],
  lt:["Pasirinkite „HoopCheck“ naršymo išvaizdą.","Automatinė","Numatytoji išvaizda","Skaidri","Subtilus kraštas","Tonuota","Oranžinis „HoopCheck“ kraštas","Nepermatoma","Be skaidrumo","Dabartinė išvaizda: ","Skaidrumo mažinimo nuostata visada turi pirmenybę.","Nepavyko išsaugoti išvaizdos. Bandykite dar kartą."],
  uk:["Виберіть оформлення навігації в HoopCheck.","Автоматичне","Типове оформлення","Прозоре","Ледь помітна рамка","Тоноване","Помаранчева рамка HoopCheck","Непрозоре","Без прозорості","Поточне оформлення: ","Зменшення прозорості завжди має пріоритет.","Не вдалося зберегти оформлення. Спробуйте ще раз."],
} satisfies Record<NativeLanguage, Copy>;

export function glassFinishCopy(language: NativeLanguage) {
  const [instruction, auto, autoDetail, clear, clearDetail, tinted, tintedDetail, solid, solidDetail, current, transparency, error] = copy[language];
  return { instruction, current, transparency, error, options: {
    system: {title:auto, detail:autoDetail}, clear: {title:clear, detail:clearDetail},
    tinted: {title:tinted, detail:tintedDetail}, solid: {title:solid, detail:solidDetail},
  } };
}
