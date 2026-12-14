/** Guest Welcome materials: warm paper in light mode, burnt wood in dark.
 * The code-native half-court is decorative and never behind body text. */
export const welcomeGlass = {
  light: {
    background: "#FFF1E4",
    ink: "#25150E",
    label: "#873519",
    edge: "#E7C3AC",
    court: "#B76639",
    mark: "#784224",
  },
  dark: {
    background: "#211611",
    ink: "#FFF6ED",
    label: "#FFB485",
    edge: "#65402F",
    court: "#D78456",
    mark: "#F5A773",
  },
} as const;

const basketballLabel = {
  en: "Global basketball",
  es: "Baloncesto mundial",
  fr: "Basket mondial",
  de: "Basketball weltweit",
  tr: "Dünya basketbolu",
  pt: "Basquete mundial",
  it: "Basket mondiale",
  el: "Παγκόσμιο μπάσκετ",
  ar: "كرة السلة العالمية",
  ru: "Мировой баскетбол",
  az: "Dünya basketbolu",
  pl: "Koszykówka na świecie",
  zh: "全球篮球",
  ja: "世界のバスケットボール",
  sr: "Svetska košarka",
  fi: "Maailman koripallo",
  he: "כדורסל עולמי",
  lt: "Pasaulio krepšinis",
  uk: "Світовий баскетбол",
} as const;

export function welcomeBasketballLabel(language: string): string {
  return basketballLabel[language as keyof typeof basketballLabel] ?? basketballLabel.en;
}

export function welcomeEditorialLayout(width: number, fontScale: number) {
  const safeWidth = Number.isFinite(width) && width > 0 ? Math.min(width, 640) : 320;
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? Math.max(1, fontScale) : 1;
  const roomy = safeWidth >= 440;
  return {
    roomy,
    // Give larger text the whole column, rather than squeezing it past art.
    showCourt: (safeWidth - 26) / scale >= 270 && scale <= 1.30,
    courtSize: roomy ? 156 : 106,
  };
}
