import type { NativeLanguage } from "./languageCopy";

type Labels = readonly [title: string, native: string, blur: string, solid: string];
const labels = {
  en: ["Navigation finish", "Native Liquid Glass supported", "Blur fallback · Native Liquid Glass unavailable", "Solid finish · No live blur"],
  es: ["Acabado de navegación", "Liquid Glass nativo disponible", "Desenfoque alternativo · Sin Liquid Glass nativo", "Acabado sólido · Sin desenfoque en vivo"],
  fr: ["Style de navigation", "Liquid Glass natif disponible", "Flou de remplacement · Liquid Glass natif indisponible", "Style opaque · Sans flou en direct"],
  de: ["Navigationsstil", "Natives Liquid Glass verfügbar", "Ersatz mit Unschärfe · Kein natives Liquid Glass", "Deckender Stil · Keine Live-Unschärfe"],
  tr: ["Gezinme görünümü", "Yerel Liquid Glass destekleniyor", "Alternatif bulanıklık · Yerel Liquid Glass yok", "Opak görünüm · Canlı bulanıklık yok"],
  pt: ["Acabamento da navegação", "Liquid Glass nativo disponível", "Desfoque alternativo · Sem Liquid Glass nativo", "Acabamento opaco · Sem desfoque em tempo real"],
  it: ["Stile di navigazione", "Liquid Glass nativo disponibile", "Sfocatura alternativa · Liquid Glass nativo non disponibile", "Stile opaco · Nessuna sfocatura in tempo reale"],
  el: ["Εμφάνιση πλοήγησης", "Υποστηρίζεται το εγγενές Liquid Glass", "Εναλλακτική θόλωση · Χωρίς εγγενές Liquid Glass", "Αδιαφανής εμφάνιση · Χωρίς δυναμική θόλωση"],
  ar: ["مظهر التنقل", "يدعم الجهاز Liquid Glass الأصلي", "تمويه بديل · Liquid Glass الأصلي غير متاح", "مظهر معتم · بدون تمويه مباشر"],
  ru: ["Оформление навигации", "Поддерживается нативное Liquid Glass", "Альтернативное размытие · Без нативного Liquid Glass", "Непрозрачное оформление · Без динамического размытия"],
  az: ["Naviqasiya görünüşü", "Yerli Liquid Glass dəstəklənir", "Alternativ bulanıqlıq · Yerli Liquid Glass yoxdur", "Tutqun görünüş · Canlı bulanıqlıq yoxdur"],
  pl: ["Wygląd nawigacji", "Natywne Liquid Glass dostępne", "Zastępcze rozmycie · Brak natywnego Liquid Glass", "Nieprzezroczysty styl · Bez dynamicznego rozmycia"],
  zh: ["导航外观", "支持原生 Liquid Glass", "备用模糊效果 · 不支持原生 Liquid Glass", "不透明外观 · 无实时模糊"],
  ja: ["ナビゲーションの外観", "ネイティブのLiquid Glassに対応", "代替のぼかし · ネイティブのLiquid Glassは非対応", "不透明な外観 · リアルタイムのぼかしなし"],
  sr: ["Izgled navigacije", "Podržan je nativni Liquid Glass", "Zamensko zamućenje · Bez nativnog Liquid Glass efekta", "Neproziran izgled · Bez dinamičkog zamućenja"],
  fi: ["Navigoinnin ulkoasu", "Natiivi Liquid Glass on tuettu", "Korvaava sumennus · Ei natiivia Liquid Glassia", "Peittävä ulkoasu · Ei reaaliaikaista sumennusta"],
  he: ["מראה הניווט", "יש תמיכה ב־Liquid Glass מקורי", "טשטוש חלופי · ללא Liquid Glass מקורי", "מראה אטום · ללא טשטוש בזמן אמת"],
  lt: ["Naršymo išvaizda", "Palaikoma savoji „Liquid Glass“ funkcija", "Pakaitinis suliejimas · Savoji „Liquid Glass“ funkcija nepasiekiama", "Nepermatoma išvaizda · Be dinaminio suliejimo"],
  uk: ["Оформлення навігації", "Підтримується вбудоване Liquid Glass", "Альтернативне розмиття · Вбудоване Liquid Glass недоступне", "Непрозоре оформлення · Без динамічного розмиття"],
} satisfies Record<NativeLanguage, Labels>;

export function glassAppearanceCopy(language: NativeLanguage, platform: string, native: boolean) {
  const [title, supported, blur, solid] = labels[language];
  return { title, capability: native ? supported : platform === "ios" ? blur : solid };
}
