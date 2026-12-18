// Route ownership mirrors native TabBar without altering access or redirects.
export function getWebTabOwner(path) {
  if (/^\/(reels|fan-feed|feed|feed-welcome|hoopgroups)(\/|$)/.test(path) || /^\/team-hub\/groups(\/|$)/.test(path)) return "HoopFeed";
  if (/^\/messages(\/|$)/.test(path)) return "HoopChat";
  if (/^\/notifications(\/|$)/.test(path)) return "Alerts";
  if (/^\/(account|profile|settings|membership|connections|about|creator-studio|watchlist|privacy-center)(\/|$)/.test(path)) return "Account";
  if (/^\/(search|directory|teams|players|coaches|leagues|womens|agents|creators|fans|reviews|player-market|pre-sign|travel-mode)(\/|$)/.test(path)) return "Search";
  if (path === "/" || /^\/(dashboard|team-hub|agents-hq|team-dashboard|fan-live|live-games)(\/|$)/.test(path)) return "Home";
  return null;
}
