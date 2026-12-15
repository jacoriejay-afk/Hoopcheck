export const helpAnswers = [
  {id:"account",question:"How do I edit my profile?",answer:"Open Account and choose Edit profile. Update your display name, bio, photo or other permitted details and save. Verified identity changes require support review."},
  {id:"verification",question:"How do I get verified?",answer:"Eligible players and coaches can open the Verification Center to see requirements and submit evidence. A badge is awarded only after the required checks; buying membership does not automatically verify you."},
  {id:"billing",question:"How do I manage my membership?",answer:"Open Membership to view your plan. Manage or restore purchases through the original purchase provider where applicable. Contact support if your access does not match your purchase."},
  {id:"reviews",question:"Who can write or read reviews?",answer:"Review access depends on account type, membership and eligibility. Fans cannot write player reviews. Check the review screen for your current access."},
  {id:"schedule",question:"Where are upcoming games?",answer:"Open Game Schedule or a team or league page for available fixtures. Schedules depend on provider coverage and can change."},
  {id:"safety",question:"How do I report a scam or incorrect information?",answer:"Use Help & Support to submit a private ticket with the relevant details. Never share passwords, payment details, authenticator codes or private documents in a support message."},
  {id:"privacy",question:"How do I manage or delete my data?",answer:"Open Account settings and the Privacy Request Center to see available data export and deletion options."},
] as const;
export function matchingHelpAnswers(query:string) {
  const stop=new Set(["how","what","where","when","why","who","can","could","would","should","the","this","that","with","from","about","have","has","are","was","will","you","your","does","did","get","for","and","please","help","hoopcheck"]);
  const tokenize=(s:string)=>s.toLowerCase().split(/[^a-z0-9]+/).filter(word=>word.length>2&&!stop.has(word));
  const terms=[...new Set(tokenize(query.slice(0,160)))];
  if(!terms.length)return [];
  const aliases:Record<(typeof helpAnswers)[number]["id"],string>={account:"profile photo name avatar bio login switch account",verification:"verify verified verification badge identity passport",billing:"billing subscription premium pro membership payment refund purchase restore cancel",reviews:"review reviews ratings rating write",schedule:"schedule games game fixtures fixture match",safety:"scam fraud report unsafe incorrect correction security",privacy:"privacy data export delete deletion"};
  return helpAnswers.map(item=>{
    const keywords=new Set(tokenize(item.question+" "+aliases[item.id]));
    const body=new Set(tokenize(item.answer));
    return {item,score:terms.reduce((total,word)=>total+(keywords.has(word)?3:body.has(word)?1:0),0)};
  }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(row=>row.item);
}

type HelpArticle={id:(typeof helpAnswers)[number]["id"];question:string;answer:string};
const translations:Record<string,readonly string[]> = {
  "es": [
    "Centro de ayuda|Respuestas de la biblioteca de ayuda; sin acceso a tu cuenta privada.|Pregunta a HoopBot|Membresía, verificación, reseñas…|No hay un artículo coincidente. Usa el ticket privado de abajo.|Preguntas frecuentes|Página oficial de HoopCheck",
    "Editar perfil|En Cuenta, elige Editar perfil y guarda los cambios permitidos. Los cambios de identidad verificada requieren revisión.",
    "Verificación|Jugadores y entrenadores elegibles pueden presentar pruebas en el Centro de verificación. Pagar una membresía no otorga una insignia.",
    "Membresía y pagos|Consulta tu plan en Membresía. Gestiona o restaura compras con el proveedor original. Contacta con soporte si hay discrepancias.",
    "Reseñas|El acceso depende del tipo de cuenta, membresía y elegibilidad. Los aficionados no pueden escribir reseñas de jugadores.",
    "Calendario de partidos|Consulta el calendario o la página del equipo o liga. Las fechas dependen de la cobertura y pueden cambiar.",
    "Estafas y denuncias|Envía un ticket privado a soporte. Nunca compartas contraseñas, datos de pago, códigos de autenticación ni documentos privados.",
    "Privacidad y eliminación de datos|En Configuración de cuenta, abre el Centro de solicitudes de privacidad para ver opciones de exportación y eliminación."
  ],
  "fr": [
    "Centre d’aide|Réponses de la bibliothèque d’aide, sans accès à votre compte privé.|Demander à HoopBot|Abonnement, vérification, avis…|Aucun article correspondant. Utilisez le ticket privé ci-dessous.|Questions fréquentes|Page officielle HoopCheck",
    "Modifier le profil|Dans Compte, choisissez Modifier le profil et enregistrez les changements autorisés. Toute modification d’identité vérifiée nécessite un examen.",
    "Vérification|Les joueurs et entraîneurs éligibles peuvent soumettre des preuves au Centre de vérification. Un abonnement ne garantit pas de badge.",
    "Abonnement et paiement|Consultez votre offre dans Abonnement. Gérez ou restaurez vos achats auprès du fournisseur initial. Contactez l’assistance en cas d’écart.",
    "Avis|L’accès dépend du type de compte, de l’abonnement et de l’éligibilité. Les fans ne peuvent pas écrire d’avis de joueurs.",
    "Calendrier des matchs|Consultez le calendrier ou la page de l’équipe ou de la ligue. Les dates dépendent de la couverture et peuvent changer.",
    "Fraude et signalement|Envoyez un ticket privé à l’assistance. Ne communiquez jamais mots de passe, données de paiement, codes d’authentification ou documents privés.",
    "Confidentialité et suppression des données|Dans les paramètres du compte, ouvrez le centre des demandes de confidentialité pour l’exportation et la suppression."
  ],
  "de": [
    "Hilfezentrum|Antworten aus der Hilfebibliothek; kein Zugriff auf dein privates Konto.|HoopBot fragen|Mitgliedschaft, Verifizierung, Bewertungen…|Kein passender Artikel. Nutze das private Support-Ticket unten.|Häufige Fragen|Offizielle HoopCheck-Seite",
    "Profil bearbeiten|Öffne Konto und Profil bearbeiten. Speichere erlaubte Änderungen. Änderungen der verifizierten Identität müssen geprüft werden.",
    "Verifizierung|Berechtigte Spieler und Trainer können Nachweise im Verifizierungszentrum einreichen. Eine Mitgliedschaft garantiert kein Abzeichen.",
    "Mitgliedschaft und Zahlung|Sieh deinen Tarif unter Mitgliedschaft. Verwalte oder stelle Käufe beim ursprünglichen Anbieter wieder her. Bei Abweichungen kontaktiere den Support.",
    "Bewertungen|Der Zugriff hängt von Kontotyp, Mitgliedschaft und Berechtigung ab. Fans können keine Spielerbewertungen schreiben.",
    "Spielplan|Öffne den Spielplan oder die Team- oder Ligaseite. Termine hängen von der Datenabdeckung ab und können sich ändern.",
    "Betrug melden|Sende ein privates Support-Ticket. Teile niemals Passwörter, Zahlungsdaten, Authentifizierungscodes oder private Dokumente.",
    "Datenschutz und Löschung|Öffne in den Kontoeinstellungen das Datenschutz-Anfragezentrum für Datenexport und Löschung."
  ],
  "tr": [
    "Yardım merkezi|Yardım kütüphanesinden yanıtlar; özel hesabınıza erişim yoktur.|HoopBot’a sor|Üyelik, doğrulama, değerlendirmeler…|Eşleşen makale yok. Aşağıdaki özel destek talebini kullanın.|Sık sorulan sorular|Resmî HoopCheck sayfası",
    "Profil düzenleme|Hesap bölümünde Profili düzenle seçeneğini açıp izin verilen değişiklikleri kaydedin. Doğrulanmış kimlik değişiklikleri inceleme gerektirir.",
    "Doğrulama|Uygun oyuncular ve antrenörler Doğrulama Merkezi’nde kanıt sunabilir. Üyelik satın almak rozet garantisi vermez.",
    "Üyelik ve ödeme|Üyelik bölümünde planınızı görün. Satın alımları ilk sağlayıcıdan yönetin veya geri yükleyin. Uyuşmazlıkta destekle iletişime geçin.",
    "Değerlendirmeler|Erişim hesap türüne, üyeliğe ve uygunluğa bağlıdır. Taraftarlar oyuncu değerlendirmesi yazamaz.",
    "Maç takvimi|Maç takvimini veya takım ya da lig sayfasını açın. Tarihler veri kapsamına bağlıdır ve değişebilir.",
    "Dolandırıcılık bildirimi|Özel destek talebi gönderin. Şifre, ödeme bilgisi, doğrulama kodu veya özel belge paylaşmayın.",
    "Gizlilik ve veri silme|Hesap ayarlarından Gizlilik Talep Merkezi’ni açarak veri dışa aktarma ve silme seçeneklerine ulaşın."
  ],
  "pt": [
    "Centro de ajuda|Respostas da biblioteca de ajuda, sem acesso à sua conta privada.|Perguntar ao HoopBot|Subscrição, verificação, avaliações…|Nenhum artigo correspondente. Utilize o pedido privado abaixo.|Perguntas frequentes|Página oficial HoopCheck",
    "Editar perfil|Em Conta, escolha Editar perfil e guarde as alterações permitidas. Alterações à identidade verificada exigem análise.",
    "Verificação|Jogadores e treinadores elegíveis podem apresentar provas no Centro de verificação. A subscrição não garante um distintivo.",
    "Subscrição e pagamento|Consulte o plano em Subscrição. Gira ou restaure compras através do fornecedor original. Contacte o apoio em caso de divergência.",
    "Avaliações|O acesso depende do tipo de conta, subscrição e elegibilidade. Os adeptos não podem escrever avaliações de jogadores.",
    "Calendário de jogos|Consulte o calendário ou a página da equipa ou liga. As datas dependem da cobertura e podem mudar.",
    "Fraude e denúncia|Envie um pedido privado ao apoio. Nunca partilhe palavras-passe, dados de pagamento, códigos de autenticação ou documentos privados.",
    "Privacidade e eliminação de dados|Nas definições da conta, abra o centro de pedidos de privacidade para exportação e eliminação."
  ],
  "it": [
    "Centro assistenza|Risposte dalla guida, senza accesso al tuo account privato.|Chiedi a HoopBot|Abbonamento, verifica, recensioni…|Nessun articolo corrispondente. Usa il ticket privato qui sotto.|Domande frequenti|Pagina ufficiale HoopCheck",
    "Modifica profilo|In Account scegli Modifica profilo e salva le modifiche consentite. Le modifiche all’identità verificata richiedono un controllo.",
    "Verifica|Giocatori e allenatori idonei possono inviare prove nel Centro verifica. L’abbonamento non garantisce un badge.",
    "Abbonamento e pagamenti|Consulta il piano in Abbonamento. Gestisci o ripristina gli acquisti tramite il fornitore originale. Contatta l’assistenza in caso di discrepanze.",
    "Recensioni|L’accesso dipende dal tipo di account, abbonamento e idoneità. I tifosi non possono scrivere recensioni dei giocatori.",
    "Calendario partite|Apri il calendario o la pagina della squadra o lega. Le date dipendono dalla copertura e possono cambiare.",
    "Truffe e segnalazioni|Invia un ticket privato. Non condividere password, dati di pagamento, codici di autenticazione o documenti privati.",
    "Privacy e cancellazione dati|Nelle impostazioni dell’account apri il centro richieste privacy per esportare o cancellare i dati."
  ],
  "el": [
    "Κέντρο βοήθειας|Απαντήσεις από τη βιβλιοθήκη βοήθειας, χωρίς πρόσβαση στον ιδιωτικό λογαριασμό σας.|Ρωτήστε το HoopBot|Συνδρομή, επαλήθευση, αξιολογήσεις…|Δεν βρέθηκε άρθρο. Χρησιμοποιήστε το ιδιωτικό αίτημα παρακάτω.|Συχνές ερωτήσεις|Επίσημη σελίδα HoopCheck",
    "Επεξεργασία προφίλ|Στον λογαριασμό επιλέξτε επεξεργασία προφίλ και αποθηκεύστε τις επιτρεπόμενες αλλαγές. Η αλλαγή επαληθευμένης ταυτότητας απαιτεί έλεγχο.",
    "Επαλήθευση|Επιλέξιμοι παίκτες και προπονητές υποβάλλουν αποδεικτικά στο κέντρο επαλήθευσης. Η συνδρομή δεν εγγυάται σήμα.",
    "Συνδρομή και πληρωμή|Δείτε το πλάνο στη συνδρομή. Διαχειριστείτε ή επαναφέρετε αγορές στον αρχικό πάροχο. Για αποκλίσεις επικοινωνήστε με την υποστήριξη.",
    "Αξιολογήσεις|Η πρόσβαση εξαρτάται από τον τύπο λογαριασμού, τη συνδρομή και την επιλεξιμότητα. Οι φίλαθλοι δεν γράφουν αξιολογήσεις παικτών.",
    "Πρόγραμμα αγώνων|Ανοίξτε το πρόγραμμα ή τη σελίδα ομάδας ή λίγκας. Οι ημερομηνίες εξαρτώνται από την κάλυψη και αλλάζουν.",
    "Απάτη και αναφορά|Στείλτε ιδιωτικό αίτημα υποστήριξης. Μην κοινοποιείτε κωδικούς, στοιχεία πληρωμής, κωδικούς ταυτοποίησης ή ιδιωτικά έγγραφα.",
    "Απόρρητο και διαγραφή δεδομένων|Στις ρυθμίσεις λογαριασμού ανοίξτε το κέντρο αιτημάτων απορρήτου για εξαγωγή ή διαγραφή δεδομένων."
  ],
  "ar": [
    "مركز المساعدة|إجابات من مكتبة المساعدة دون الوصول إلى حسابك الخاص.|اسأل HoopBot|العضوية، التحقق، المراجعات…|لا توجد مقالة مطابقة. استخدم تذكرة الدعم الخاصة أدناه.|الأسئلة الشائعة|صفحة HoopCheck الرسمية",
    "تعديل الملف الشخصي|افتح الحساب واختر تعديل الملف الشخصي واحفظ التغييرات المسموح بها. يتطلب تغيير الهوية الموثقة مراجعة.",
    "التحقق من الهوية|يمكن للاعبين والمدربين المؤهلين تقديم الأدلة في مركز التحقق. شراء العضوية لا يضمن الشارة.",
    "العضوية والدفع|راجع خطتك في العضوية. أدر المشتريات أو استعدها عبر المزود الأصلي. اتصل بالدعم عند وجود اختلاف.",
    "المراجعات|يعتمد الوصول على نوع الحساب والعضوية والأهلية. لا يمكن للمشجعين كتابة مراجعات اللاعبين.",
    "جدول المباريات|افتح جدول المباريات أو صفحة الفريق أو الدوري. تعتمد المواعيد على التغطية وقد تتغير.",
    "الاحتيال والإبلاغ|أرسل تذكرة دعم خاصة. لا تشارك كلمات المرور أو بيانات الدفع أو رموز المصادقة أو المستندات الخاصة.",
    "الخصوصية وحذف البيانات|افتح مركز طلبات الخصوصية في إعدادات الحساب للاطلاع على خيارات تصدير البيانات وحذفها."
  ],
  "ru": [
    "Центр помощи|Ответы из справочной библиотеки без доступа к личному аккаунту.|Спросить HoopBot|Подписка, верификация, отзывы…|Подходящей статьи нет. Используйте закрытое обращение ниже.|Частые вопросы|Официальная страница HoopCheck",
    "Редактирование профиля|В разделе аккаунта откройте редактирование профиля и сохраните разрешённые изменения. Изменение подтверждённой личности требует проверки.",
    "Верификация|Игроки и тренеры, соответствующие требованиям, могут подать доказательства в центре верификации. Подписка не гарантирует значок.",
    "Подписка и оплата|Посмотрите тариф в разделе подписки. Управляйте покупками или восстанавливайте их у исходного поставщика. При расхождениях обратитесь в поддержку.",
    "Отзывы|Доступ зависит от типа аккаунта, подписки и права доступа. Болельщики не могут писать отзывы игроков.",
    "Расписание матчей|Откройте расписание или страницу команды или лиги. Даты зависят от покрытия и могут меняться.",
    "Мошенничество и жалобы|Отправьте закрытое обращение в поддержку. Не передавайте пароли, платёжные данные, коды аутентификации или личные документы.",
    "Конфиденциальность и удаление данных|В настройках аккаунта откройте центр запросов конфиденциальности для экспорта и удаления данных."
  ],
  "az": [
    "Yardım mərkəzi|Yardım kitabxanasından cavablar; şəxsi hesabınıza giriş yoxdur.|HoopBot-a sual verin|Üzvlük, təsdiqləmə, rəylər…|Uyğun məqalə yoxdur. Aşağıdakı məxfi dəstək sorğusundan istifadə edin.|Tez-tez verilən suallar|Rəsmi HoopCheck səhifəsi",
    "Profili redaktə etmək|Hesab bölməsində Profili redaktə et seçin və icazə verilən dəyişiklikləri saxlayın. Təsdiqlənmiş şəxsiyyət dəyişiklikləri yoxlama tələb edir.",
    "Təsdiqləmə|Uyğun oyunçular və məşqçilər Təsdiqləmə Mərkəzinə sübut təqdim edə bilərlər. Üzvlük nişana zəmanət vermir.",
    "Üzvlük və ödəniş|Üzvlük bölməsində planınıza baxın. Alışları ilkin provayder vasitəsilə idarə və ya bərpa edin. Uyğunsuzluqda dəstəyə müraciət edin.",
    "Rəylər|Giriş hesab növündən, üzvlükdən və uyğunluqdan asılıdır. Azarkeşlər oyunçu rəyi yaza bilməz.",
    "Oyun cədvəli|Oyun cədvəlini və ya komanda, liqa səhifəsini açın. Tarixlər əhatə dairəsindən asılıdır və dəyişə bilər.",
    "Dələduzluq və şikayət|Məxfi dəstək sorğusu göndərin. Şifrə, ödəniş məlumatı, autentifikasiya kodu və şəxsi sənəd paylaşmayın.",
    "Məxfilik və məlumatların silinməsi|Hesab ayarlarında məlumat ixracı və silinməsi üçün Məxfilik Sorğuları Mərkəzini açın."
  ],
  "pl": [
    "Centrum pomocy|Odpowiedzi z biblioteki pomocy bez dostępu do prywatnego konta.|Zapytaj HoopBot|Subskrypcja, weryfikacja, recenzje…|Brak pasującego artykułu. Użyj prywatnego zgłoszenia poniżej.|Częste pytania|Oficjalna strona HoopCheck",
    "Edycja profilu|W sekcji Konto wybierz Edytuj profil i zapisz dozwolone zmiany. Zmiany zweryfikowanej tożsamości wymagają sprawdzenia.",
    "Weryfikacja|Uprawnieni gracze i trenerzy mogą przesłać dowody w centrum weryfikacji. Subskrypcja nie gwarantuje odznaki.",
    "Subskrypcja i płatność|Sprawdź plan w sekcji subskrypcji. Zarządzaj zakupami lub przywracaj je u pierwotnego dostawcy. W razie rozbieżności skontaktuj się z pomocą.",
    "Recenzje|Dostęp zależy od rodzaju konta, subskrypcji i uprawnień. Kibice nie mogą pisać recenzji graczy.",
    "Terminarz meczów|Otwórz terminarz lub stronę drużyny albo ligi. Daty zależą od dostępności danych i mogą się zmieniać.",
    "Oszustwo i zgłoszenia|Wyślij prywatne zgłoszenie. Nigdy nie udostępniaj haseł, danych płatniczych, kodów uwierzytelniania ani prywatnych dokumentów.",
    "Prywatność i usuwanie danych|W ustawieniach konta otwórz centrum wniosków dotyczących prywatności, aby eksportować lub usuwać dane."
  ],
  "zh": [
    "帮助中心|答案来自帮助资料库，不会访问你的私人账号。|询问 HoopBot|会员、认证、评价…|没有匹配的文章。请使用下方的私人支持工单。|常见问题|HoopCheck 官方页面",
    "编辑个人资料|打开账号并选择编辑个人资料，保存允许的更改。已认证身份的更改需要审核。",
    "身份认证|符合条件的球员和教练可在认证中心提交证明。购买会员不保证获得徽章。",
    "会员与付款|在会员页面查看方案，通过原购买渠道管理或恢复购买。如有不一致请联系支持。",
    "评价权限|访问取决于账号类型、会员等级和资格。球迷不能撰写球员评价。",
    "比赛赛程|查看比赛赛程或球队、联赛页面。日期取决于数据覆盖范围且可能变化。",
    "诈骗与举报|提交私人支持工单。切勿分享密码、付款信息、认证验证码或私人文件。",
    "隐私与删除数据|在账号设置中打开隐私请求中心，查看数据导出和删除选项。"
  ],
  "ja": [
    "ヘルプセンター|ヘルプ資料から回答します。非公開アカウントにはアクセスしません。|HoopBot に質問|会員、認証、レビュー…|該当する記事がありません。下の非公開サポートチケットをご利用ください。|よくある質問|HoopCheck 公式ページ",
    "プロフィール編集|アカウントからプロフィール編集を開き、許可された変更を保存してください。認証済みの身元変更には審査が必要です。",
    "本人認証|対象の選手とコーチは認証センターで証拠を提出できます。会員登録だけではバッジは保証されません。",
    "会員と支払い|会員ページでプランを確認し、元の購入先で購入管理または復元を行ってください。不一致はサポートへ。",
    "レビュー|アクセスはアカウント種別、会員資格、適格性によります。ファンは選手レビューを書けません。",
    "試合日程|試合日程またはチーム・リーグページをご覧ください。日程はデータの提供範囲により変わる場合があります。",
    "詐欺と通報|非公開サポートチケットを送信してください。パスワード、支払い情報、認証コード、非公開書類は共有しないでください。",
    "プライバシーとデータ削除|アカウント設定のプライバシーリクエストセンターでデータのエクスポートと削除を確認してください。"
  ],
  "sr": [
    "Центар за помоћ|Одговори из библиотеке помоћи, без приступа приватном налогу.|Питај HoopBot|Чланство, верификација, рецензије…|Нема одговарајућег чланка. Користите приватни захтев испод.|Честа питања|Званична HoopCheck страница",
    "Уређивање профила|У налогу отворите уређивање профила и сачувајте дозвољене измене. Промена верификованог идентитета захтева проверу.",
    "Верификација|Играчи и тренери који испуњавају услове могу приложити доказе у центру за верификацију. Чланство не гарантује значку.",
    "Чланство и плаћање|Погледајте план у чланству. Управљајте куповинама или их вратите преко првобитног добављача. За неслагања контактирајте подршку.",
    "Рецензије|Приступ зависи од врсте налога, чланства и испуњености услова. Навијачи не могу писати рецензије играча.",
    "Распоред утакмица|Отворите распоред или страницу тима или лиге. Датуми зависе од покривености подацима и могу се мењати.",
    "Превара и пријава|Пошаљите приватни захтев подршци. Не делите лозинке, податке о плаћању, кодове за аутентификацију или приватне документе.",
    "Приватност и брисање података|У подешавањима налога отворите центар захтева за приватност за извоз и брисање података."
  ],
  "fi": [
    "Ohjekeskus|Vastaukset ohjekirjastosta, ei pääsyä yksityiselle tilillesi.|Kysy HoopBotilta|Jäsenyys, vahvistus, arvostelut…|Sopivaa artikkelia ei löytynyt. Käytä alla olevaa yksityistä tukipyyntöä.|Usein kysytyt kysymykset|HoopCheckin virallinen sivu",
    "Profiilin muokkaus|Avaa tilin profiilin muokkaus ja tallenna sallitut muutokset. Vahvistetun henkilöllisyyden muutokset tarkistetaan.",
    "Vahvistus|Ehdot täyttävät pelaajat ja valmentajat voivat toimittaa todisteita vahvistuskeskukseen. Jäsenyys ei takaa merkkiä.",
    "Jäsenyys ja maksut|Tarkista jäsenyytesi. Hallitse tai palauta ostokset alkuperäisen tarjoajan kautta. Ota yhteyttä tukeen, jos tiedot eroavat.",
    "Arvostelut|Pääsy riippuu tilin tyypistä, jäsenyydestä ja kelpoisuudesta. Fanit eivät voi kirjoittaa pelaaja-arvosteluja.",
    "Otteluohjelma|Avaa otteluohjelma tai joukkueen tai liigan sivu. Ajat riippuvat tietojen kattavuudesta ja voivat muuttua.",
    "Huijaus ja ilmoitus|Lähetä yksityinen tukipyyntö. Älä jaa salasanoja, maksutietoja, tunnistuskoodeja tai yksityisiä asiakirjoja.",
    "Tietosuoja ja tietojen poisto|Avaa tiliasetusten tietosuojapyyntökeskus tietojen vientiä tai poistamista varten."
  ],
  "he": [
    "מרכז העזרה|תשובות מספריית העזרה, ללא גישה לחשבון הפרטי שלך.|שאלו את HoopBot|מינוי, אימות, ביקורות…|לא נמצא מאמר מתאים. השתמשו בפנייה הפרטית למטה.|שאלות נפוצות|העמוד הרשמי של HoopCheck",
    "עריכת פרופיל|בחשבון בחרו עריכת פרופיל ושמרו שינויים מותרים. שינוי זהות מאומתת מחייב בדיקה.",
    "אימות|שחקנים ומאמנים זכאים יכולים להגיש ראיות במרכז האימות. רכישת מינוי אינה מבטיחה תג.",
    "מינוי ותשלום|בדקו את התוכנית במינוי. נהלו או שחזרו רכישות דרך הספק המקורי. במקרה של אי התאמה פנו לתמיכה.",
    "ביקורות|הגישה תלויה בסוג החשבון, במינוי ובזכאות. אוהדים אינם יכולים לכתוב ביקורות שחקנים.",
    "לוח משחקים|פתחו את לוח המשחקים או את עמוד הקבוצה או הליגה. המועדים תלויים בכיסוי הנתונים ועשויים להשתנות.",
    "הונאה ודיווח|שלחו פנייה פרטית לתמיכה. אין לשתף סיסמאות, פרטי תשלום, קודי אימות או מסמכים פרטיים.",
    "פרטיות ומחיקת נתונים|בהגדרות החשבון פתחו את מרכז בקשות הפרטיות לייצוא או למחיקת נתונים."
  ],
  "lt": [
    "Pagalbos centras|Atsakymai iš pagalbos bibliotekos be prieigos prie privačios paskyros.|Klauskite HoopBot|Narystė, patvirtinimas, atsiliepimai…|Nėra tinkamo straipsnio. Naudokite privačią užklausą žemiau.|Dažniausi klausimai|Oficialus HoopCheck puslapis",
    "Profilio redagavimas|Paskyroje pasirinkite redaguoti profilį ir išsaugokite leidžiamus pakeitimus. Patvirtintos tapatybės pakeitimai turi būti patikrinti.",
    "Patvirtinimas|Reikalavimus atitinkantys žaidėjai ir treneriai gali pateikti įrodymus patvirtinimo centre. Narystė negarantuoja ženklelio.",
    "Narystė ir mokėjimai|Peržiūrėkite narystės planą. Tvarkykite arba atkurkite pirkinius per pradinį tiekėją. Dėl neatitikimų kreipkitės į pagalbą.",
    "Atsiliepimai|Prieiga priklauso nuo paskyros tipo, narystės ir tinkamumo. Sirgaliai negali rašyti žaidėjų atsiliepimų.",
    "Rungtynių tvarkaraštis|Atidarykite tvarkaraštį arba komandos ar lygos puslapį. Datos priklauso nuo duomenų aprėpties ir gali keistis.",
    "Sukčiavimas ir pranešimai|Pateikite privačią pagalbos užklausą. Nesidalykite slaptažodžiais, mokėjimo duomenimis, autentifikavimo kodais ar privačiais dokumentais.",
    "Privatumas ir duomenų ištrynimas|Paskyros nustatymuose atidarykite privatumo užklausų centrą duomenims eksportuoti arba ištrinti."
  ],
  "uk": [
    "Центр допомоги|Відповіді з бібліотеки допомоги без доступу до приватного облікового запису.|Запитайте HoopBot|Підписка, верифікація, відгуки…|Відповідної статті немає. Скористайтеся приватним зверненням нижче.|Поширені запитання|Офіційна сторінка HoopCheck",
    "Редагування профілю|В обліковому записі відкрийте редагування профілю та збережіть дозволені зміни. Зміна підтвердженої особи потребує перевірки.",
    "Верифікація|Гравці й тренери, які відповідають вимогам, можуть подати докази в центрі верифікації. Підписка не гарантує значок.",
    "Підписка й оплата|Перегляньте план у розділі підписки. Керуйте покупками або відновлюйте їх через початкового постачальника. За розбіжностей зверніться до підтримки.",
    "Відгуки|Доступ залежить від типу облікового запису, підписки та права доступу. Уболівальники не можуть писати відгуки гравців.",
    "Розклад матчів|Відкрийте розклад або сторінку команди чи ліги. Дати залежать від покриття даних і можуть змінюватися.",
    "Шахрайство та скарги|Надішліть приватне звернення. Не поширюйте паролі, платіжні дані, коди автентифікації або приватні документи.",
    "Конфіденційність і видалення даних|У налаштуваннях облікового запису відкрийте центр запитів щодо конфіденційності для експорту або видалення даних."
  ]
};
const englishUi="Help Center|Guided support · answers from the HoopCheck help library. No access to your private account.|Ask HoopBot|Membership, verification, reviews…|No matching help article. Use the private support ticket below.|Frequently asked questions|Official HoopCheck page";
export function localizedHelp(language:unknown){
 const locale=typeof language==="string"&&Object.hasOwn(translations,language)?language:"en";
 const row=translations[locale];
 const [heading,description,ask,placeholder,noMatch,faq,official]=(row?.[0]??englishUi).split("|");
 const articles:HelpArticle[]=row?helpAnswers.map((item,i)=>{const [question,answer]=row[i+1].split("|");return {id:item.id,question,answer};}):helpAnswers.map(item=>({...item}));
 return {locale,heading,description,ask,placeholder,noMatch,faq,official,articles};
}
export function localizedHelpMatches(query:string,language:unknown):HelpArticle[]{
 const help=localizedHelp(language);
 if(help.locale==="en")return matchingHelpAnswers(query);
 const normalize=(s:string)=>s.normalize("NFKC").toLocaleLowerCase().trim();
 const q=normalize(query.slice(0,160));
 if(q.length<2)return [];
 const terms=q.split(/[^\p{L}\p{N}]+/u).filter(v=>v.length>=3);
 return help.articles.map(item=>{
  const title=normalize(item.question);
  const score=title===q?100:title.includes(q)||q.includes(title)?20:terms.reduce((n,term)=>n+(title.includes(term)?2:0),0);
  return {item,score};
 }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(row=>row.item);
}
