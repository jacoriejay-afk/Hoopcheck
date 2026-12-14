const copy = {
  en: ["Directory record · Details may change", "Rating not listed", "{rating} out of {max} stars"],
  es: ["Ficha del directorio · Los datos pueden cambiar", "Sin valoración", "{rating} de {max} estrellas"],
  fr: ["Fiche de l’annuaire · Les informations peuvent changer", "Note non renseignée", "{rating} étoiles sur {max}"],
  de: ["Verzeichniseintrag · Angaben können sich ändern", "Keine Bewertung angegeben", "{rating} von {max} Sternen"],
  tr: ["Dizin kaydı · Bilgiler değişebilir", "Puan belirtilmemiş", "{max} üzerinden {rating} yıldız"],
  pt: ["Ficha do diretório · Os dados podem mudar", "Sem classificação", "{rating} de {max} estrelas"],
  it: ["Scheda del direttorio · I dati possono cambiare", "Valutazione non indicata", "{rating} stelle su {max}"],
  el: ["Εγγραφή καταλόγου · Τα στοιχεία μπορεί να αλλάξουν", "Δεν αναφέρεται βαθμολογία", "{rating} από {max} αστέρια"],
  ar: ["سجل الدليل · قد تتغير التفاصيل", "لا يوجد تقييم مدرج", "{rating} من أصل {max} نجوم"],
  ru: ["Запись справочника · Данные могут измениться", "Оценка не указана", "{rating} из {max} звёзд"],
  az: ["Kataloq qeydi · Məlumatlar dəyişə bilər", "Qiymət göstərilməyib", "{max} ulduzdan {rating}"],
  pl: ["Wpis w katalogu · Dane mogą się zmienić", "Brak oceny", "{rating} z {max} gwiazdek"],
  zh: ["目录条目 · 详情可能变更", "未提供评分", "{rating} 星，满分 {max} 星"],
  ja: ["ディレクトリ情報 · 内容は変更される場合があります", "評価は掲載されていません", "{max}つ星中{rating}つ星"],
  sr: ["Запис у именику · Подаци се могу променити", "Оцена није наведена", "{rating} од {max} звездица"],
  fi: ["Hakemistotieto · Tiedot voivat muuttua", "Arviota ei ole ilmoitettu", "{rating}/{max} tähteä"],
  he: ["רשומה במדריך · הפרטים עשויים להשתנות", "לא צוין דירוג", "{rating} מתוך {max} כוכבים"],
  lt: ["Katalogo įrašas · Informacija gali keistis", "Įvertinimas nenurodytas", "{rating} iš {max} žvaigždučių"],
  uk: ["Запис довідника · Дані можуть змінитися", "Оцінку не вказано", "{rating} із {max} зірок"],
} as const satisfies Record<string, readonly [string, string, string]>;

export function teamDetailText(language: string) {
  const [disclaimer, missingRating, stars] = Object.hasOwn(copy, language) ? copy[language as keyof typeof copy] : copy.en;
  return { disclaimer, missingRating, stars: (rating: string, max: string) =>
    stars.replace(/\{rating\}|\{max\}/g, key => key === "{rating}" ? rating : max) };
}
