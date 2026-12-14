const keys=["menu","navigation","directories","company","more","signIn"] as const;
type Row=readonly [string,string,string,string,string,string];
const copy={
  en:["Menu","Primary navigation","Basketball directories","Company & partnerships","More","Sign in"],
  es:["Menú","Navegación principal","Directorios de baloncesto","Empresa y colaboraciones","Más","Iniciar sesión"],
  fr:["Menu","Navigation principale","Annuaires du basket","Entreprise et partenariats","Plus","Se connecter"],
  de:["Menü","Hauptnavigation","Basketballverzeichnisse","Unternehmen und Partner","Mehr","Anmelden"],
  tr:["Menü","Ana gezinme","Basketbol dizinleri","Şirket ve ortaklıklar","Diğer","Giriş yap"],
  pt:["Menu","Navegação principal","Diretórios de basquetebol","Empresa e parcerias","Mais","Entrar"],
  it:["Menu","Navigazione principale","Elenchi del basket","Azienda e collaborazioni","Altro","Accedi"],
  el:["Μενού","Κύρια πλοήγηση","Κατάλογοι μπάσκετ","Εταιρεία και συνεργασίες","Περισσότερα","Σύνδεση"],
  ar:["القائمة","التنقل الرئيسي","أدلة كرة السلة","الشركة والشراكات","المزيد","تسجيل الدخول"],
  ru:["Меню","Основная навигация","Баскетбольные справочники","Компания и партнёры","Ещё","Войти"],
  az:["Menyu","Əsas naviqasiya","Basketbol kataloqları","Şirkət və tərəfdaşlıqlar","Daha çox","Daxil ol"],
  pl:["Menu","Nawigacja główna","Katalogi koszykarskie","Firma i partnerstwa","Więcej","Zaloguj się"],
  zh:["菜单","主导航","篮球名录","公司与合作伙伴","更多","登录"],
  ja:["メニュー","メインナビゲーション","バスケットボール名鑑","会社とパートナーシップ","その他","ログイン"],
  sr:["Мени","Главна навигација","Кошаркашки именици","Компанија и партнерства","Више","Пријава"],
  fi:["Valikko","Päävalikko","Koripallohakemistot","Yritys ja kumppanuudet","Lisää","Kirjaudu"],
  he:["תפריט","ניווט ראשי","מדריכי כדורסל","החברה ושותפויות","עוד","כניסה"],
  lt:["Meniu","Pagrindinė navigacija","Krepšinio katalogai","Įmonė ir partnerystės","Daugiau","Prisijungti"],
  uk:["Меню","Основна навігація","Баскетбольні довідники","Компанія та партнерства","Більше","Увійти"],
} as const satisfies Record<string,Row>;
export function navigationDrawerText(language:string,key:typeof keys[number]):string{
  const row=Object.hasOwn(copy,language)?copy[language as keyof typeof copy]:copy.en;
  return row[keys.indexOf(key)];
}
