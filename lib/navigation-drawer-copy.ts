const keys=["menu","navigation","directories","company","more","signIn","back","backInbox"] as const;
type Row=readonly [string,string,string,string,string,string,string,string];
const copy={
  en:["Menu","Primary navigation","Basketball directories","Company & partnerships","More","Sign in","Back","Back to inbox"],
  es:["Menú","Navegación principal","Directorios de baloncesto","Empresa y colaboraciones","Más","Iniciar sesión","Volver","Volver a la bandeja de entrada"],
  fr:["Menu","Navigation principale","Annuaires du basket","Entreprise et partenariats","Plus","Se connecter","Retour","Retour à la boîte de réception"],
  de:["Menü","Hauptnavigation","Basketballverzeichnisse","Unternehmen und Partner","Mehr","Anmelden","Zurück","Zurück zum Posteingang"],
  tr:["Menü","Ana gezinme","Basketbol dizinleri","Şirket ve ortaklıklar","Diğer","Giriş yap","Geri","Gelen kutusuna dön"],
  pt:["Menu","Navegação principal","Diretórios de basquetebol","Empresa e parcerias","Mais","Entrar","Voltar","Voltar à caixa de entrada"],
  it:["Menu","Navigazione principale","Elenchi del basket","Azienda e collaborazioni","Altro","Accedi","Indietro","Torna alla posta in arrivo"],
  el:["Μενού","Κύρια πλοήγηση","Κατάλογοι μπάσκετ","Εταιρεία και συνεργασίες","Περισσότερα","Σύνδεση","Πίσω","Επιστροφή στα εισερχόμενα"],
  ar:["القائمة","التنقل الرئيسي","أدلة كرة السلة","الشركة والشراكات","المزيد","تسجيل الدخول","رجوع","العودة إلى صندوق الوارد"],
  ru:["Меню","Основная навигация","Баскетбольные справочники","Компания и партнёры","Ещё","Войти","Назад","Вернуться во входящие"],
  az:["Menyu","Əsas naviqasiya","Basketbol kataloqları","Şirkət və tərəfdaşlıqlar","Daha çox","Daxil ol","Geri","Gələnlər qutusuna qayıt"],
  pl:["Menu","Nawigacja główna","Katalogi koszykarskie","Firma i partnerstwa","Więcej","Zaloguj się","Wstecz","Wróć do skrzynki odbiorczej"],
  zh:["菜单","主导航","篮球名录","公司与合作伙伴","更多","登录","返回","返回收件箱"],
  ja:["メニュー","メインナビゲーション","バスケットボール名鑑","会社とパートナーシップ","その他","ログイン","戻る","受信トレイに戻る"],
  sr:["Мени","Главна навигација","Кошаркашки именици","Компанија и партнерства","Више","Пријава","Назад","Назад у пријемно сандуче"],
  fi:["Valikko","Päävalikko","Koripallohakemistot","Yritys ja kumppanuudet","Lisää","Kirjaudu","Takaisin","Takaisin saapuneisiin"],
  he:["תפריט","ניווט ראשי","מדריכי כדורסל","החברה ושותפויות","עוד","כניסה","חזרה","חזרה לתיבת הדואר הנכנס"],
  lt:["Meniu","Pagrindinė navigacija","Krepšinio katalogai","Įmonė ir partnerystės","Daugiau","Prisijungti","Atgal","Grįžti į gautuosius"],
  uk:["Меню","Основна навігація","Баскетбольні довідники","Компанія та партнерства","Більше","Увійти","Назад","Повернутися до вхідних"],
} as const satisfies Record<string,Row>;
export function navigationDrawerText(language:string,key:typeof keys[number]):string{
  const row=Object.hasOwn(copy,language)?copy[language as keyof typeof copy]:copy.en;
  return row[keys.indexOf(key)];
}
