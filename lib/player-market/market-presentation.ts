export function marketHeadline(canPlay: boolean, canRecruit: boolean) {
  if (canPlay) return { lane: "PLAYER WORKSPACE", detail: "Find your next club, track applications, or tell recruiters when you’re open to offers." };
  if (canRecruit) return { lane: "RECRUITING WORKSPACE", detail: "Scout available talent and review verified basketball opportunities." };
  return { lane: "BASKETBALL RECRUITMENT", detail: "Discover available players and verified basketball opportunities." };
}

/** Fallback only: never imply that a monogram is an official crest or photo. */
export function marketInitials(name:string|null|undefined,fallback="HC"):string {
 const words=(name??"").trim().split(/\s+/u).filter(Boolean);
 return words.length?words.slice(0,2).map(word=>Array.from(word)[0]).join("").toLocaleUpperCase():fallback;
}
