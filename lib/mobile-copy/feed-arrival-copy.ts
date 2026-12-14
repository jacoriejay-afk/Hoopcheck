const labels={
  en:"New posts",es:"Nuevas publicaciones",fr:"Nouvelles publications",de:"Neue Beiträge",
  tr:"Yeni gönderiler",pt:"Novas publicações",it:"Nuovi post",el:"Νέες δημοσιεύσεις",
  ar:"منشورات جديدة",ru:"Новые публикации",az:"Yeni paylaşımlar",pl:"Nowe posty",
  zh:"新帖子",ja:"新しい投稿",fi:"Uusia julkaisuja",sr:"Nove objave",
  lt:"Nauji įrašai",he:"פוסטים חדשים",uk:"Нові дописи",
} as const;

export function feedArrivalLabel(language:string) {
  const key=language.toLowerCase().split("-")[0];
  return Object.hasOwn(labels,key) ? labels[key as keyof typeof labels] : labels.en;
}
