// Only an explicitly configured release revision can be dismissed. Regular
// maintenance notices and subsequent revisions must not inherit dismissal.
export function releaseNoticeKey(configured: string | undefined, current: number | undefined): string | null {
  if (!configured || !/^[1-9][0-9]{0,9}$/.test(configured)) return null;
  const target = Number(configured);
  if (target >= 2147483647 || current !== target) return null;
  return `hoopcheck:release-notice:v1:${target}`;
}

const dismissLabels: Readonly<Record<string, string>> = {
  en: "Dismiss update", es: "Cerrar novedades", fr: "Fermer les nouveautés",
  de: "Neuerungen schließen", tr: "Yenilikleri kapat", pt: "Fechar novidades",
  it: "Chiudi le novità", el: "Κλείσιμο ενημέρωσης", ar: "إغلاق معلومات التحديث",
  ru: "Закрыть новости обновления", az: "Yenilikləri bağla", pl: "Zamknij informacje o aktualizacji",
  zh: "关闭更新说明", ja: "更新情報を閉じる", sr: "Zatvori novosti",
  fi: "Sulje päivitystiedot", he: "סגירת פרטי העדכון", lt: "Uždaryti naujinimo informaciją",
  uk: "Закрити інформацію про оновлення",
};

export function releaseNoticeDismissLabel(language: string): string {
  return Object.prototype.hasOwnProperty.call(dismissLabels, language) ? (dismissLabels[language] ?? "Dismiss update") : "Dismiss update";
}
