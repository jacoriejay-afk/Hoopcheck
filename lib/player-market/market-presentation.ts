export function marketHeadline(canPlay: boolean, canRecruit: boolean) {
  if (canPlay) return { lane: "PLAYER WORKSPACE", detail: "Find your next club, track applications, or tell recruiters when you’re open to offers." };
  if (canRecruit) return { lane: "RECRUITING WORKSPACE", detail: "Scout available talent and review verified basketball opportunities." };
  return { lane: "BASKETBALL RECRUITMENT", detail: "Discover available players and verified basketball opportunities." };
}
