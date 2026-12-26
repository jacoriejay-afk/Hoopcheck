import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Build 11 Home hamburger opens a real owner menu in an isolated header island", () => {
  const dashboard=read("../app/dashboard.tsx");
  assert.match(dashboard,/accessibilityLabel="Open account menu"/);
  assert.match(dashboard,/accessibilityState=\{\{expanded:menuOpen\}\}/);
  assert.match(dashboard,/setMenuOpen\(open=>!open\)/);
  assert.match(dashboard,/menuOpen && !searchOpen \? <Animated\.View entering=\{reduced \? undefined : menuEntering\}/);
  assert.match(dashboard, /<HomeBrandLockup size=\{width<360\?28:width<400\?34:37\} \/>/, 'Header logo must remain legible in light and dark glass');
  for (const route of ["/account","/messages","/hoopgroups","/settings","/about"]) {
    assert.ok(dashboard.includes(`path:"${route}"`), "Menu route "+route);
  }
  assert.match(dashboard,/<SafeAreaView edges=\{\["top"\]\} pointerEvents="box-none" style=\{\[styles\.pinnedHeader,floatingHeader\?styles\.floatingHeader:\{backgroundColor:theme\.background\}\]\}/);
  assert.match(dashboard,/onScrollBeginDrag=\{\(\)=>setMenuOpen\(false\)\}/);
  assert.doesNotMatch(dashboard,/pathname:"\/web"/);
});

test("Build 11 HoopFeed is compact, keeps Posts/Reels and owner-only confirmed deletion", () => {
  const feed=read("../app/feed.tsx");
  assert.doesNotMatch(feed,/CourtsideBanner/);
  assert.match(feed,/accessibilityLabel=\{value==="all"\?"HoopFeed":value==="following"\?followingLabel:value==="saved"\?feedCopy\("saved"\):value==="explore"\?ft\("Explore"\):"Reels"\}/);
  assert.match(feed,/\{value==="all"\?feedCopy\("posts"\):value==="following"\?followingLabel:value==="saved"\?feedCopy\("saved"\):value==="explore"\?ft\("Explore"\):"Reels"\}/);
  assert.match(feed,/accessibilityLabel=\{feedLabel\("deletePost"\)\}/);
  assert.match(feed,/if \(!uid \|\| post\.author_id !== uid\) return/);
  assert.match(feed,/<DestructiveActionSheet open=\{[^}]+deleteIntent\.scope===scope&&focused&&canRead\}/);
  assert.match(feed,/onConfirm=\{\(\)=>void commitDeletion\(\)\}/);
  assert.match(feed,/await deleteOwnedFeedPost\(supabase,uid,postId\)/);
  assert.match(feed,/previous\.posts\.filter\(item=>item\.id!==postId\)/);
  assert.match(feed,/if\(!current\(\)\)return;\s+if\(commentId\) await deleteOwnedFeedComment/);
  assert.match(feed,/features\.canWriteHoopFeed/);
  assert.match(feed,/features\.canReadHoopFeed/);
  assert.match(feed,/HoopCheckLoading/);
  assert.match(feed,/<FeedMedia[^>]+video enabled=\{inView&&\(Platform\.OS==="web"\|\|activeFeedVideoId===post\.id\)\}[^>]+height=\{feedVideoHeight\} immersive/);
  const media=read("../components/FeedMedia.tsx");
  assert.match(media,/aspectRatio:4\/3,maxHeight:260,minHeight:120/);
});

test("Build 11 Account owns its header and keeps private membership and safety tools in Settings", () => {
  const account=read("../app/account.tsx"),layout=read("../app/_layout.tsx"),settings=read("../app/settings.tsx");
  assert.match(account,/<BrandHeading size="hero" accessibilityRole="header">\{name\}/);
  assert.match(account,/testID="account-member-card"/);
  assert.match(account,/ownIdentity\?\.username/);
  assert.match(account,/ProfileAvatar/);
  assert.match(settings,/MembershipPreview/);
  assert.match(settings,/Manage membership/);
  assert.match(account,/title="HoopChat"/);
  assert.match(settings,/Two-factor authentication/);
  assert.doesNotMatch(account,/pathname:"\/web"/);
  assert.match(account,/HoopJourney · Career Passport/);
  assert.match(settings,/signOut\(\{scope:"local"\}\)/);
  assert.match(layout,/name="account" options=\{\{ headerShown: false \}\}/);
  assert.match(account,/<Skeleton profile compact/);
});

test("Build 11 keeps nav tabs accessible and preserves iOS split glass and an in-flow Android dock",()=>{
  const nav=read("../components/TabBar.tsx");
  const glass=read("../components/GlassSurface.tsx");
  assert.match(nav,/<GlassSurface navigation branded/);
  assert.match(glass,/isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(nav,/paddingHorizontal:android\?Math\.max\(insets\.left,insets\.right\):iosChromeGutter\(insets\.left,insets\.right\)/);
  assert.match(nav,/<GlassSurface navigation branded fixedBackdrop clearChrome testID="court-bottom-chrome"/);
  assert.match(nav,/pointerEvents="none"/);
  assert.match(nav,/current\?theme.chrome.selected/);
  assert.match(nav,/tip-off-profile-glass/);
  assert.match(nav,/mainDockSelection\(path,dockLayout==="feed"\|\|dockLayout==="chat-feed"\)/);
  assert.match(nav,/accessibilityRole="tablist"/);
  assert.match(nav,/accessibilityState=\{\{selected:current(?:,busy:cameraBusy)?\}\}/);
  assert.doesNotMatch(nav,/backgroundColor: theme\.dark \? "rgba\(255,112,39,\.22\)"/);
});

test("Build 11 HoopGroups are independently created and joined, never routed to club fan groups",()=>{
  const groups=read("../app/hoopgroups.tsx");
  const channels=read("../components/HoopGroupsChannels.tsx");
  const links=read("../components/ExploreLinks.tsx");
  assert.match(groups,/independent communities/);
  assert.doesNotMatch(groups,/Browse official Team Fan Groups/);
  assert.match(groups,/EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true"/);
  assert.match(channels,/Search HoopGroups/);
  assert.match(channels,/Create group/);
  assert.match(channels,/hoop_group_spaces/);
  assert.match(channels,/hoop_group_members/);
  assert.match(channels,/hoop_group_channels/);
  assert.match(channels,/hoop_group_reports/);
  assert.match(channels,/hoop_group_blocks/);
  assert.match(channels,/eq\("user_id",userId\)/);
  assert.match(links,/href: "\/hoopgroups", title: "HoopGroups"/);
  assert.doesNotMatch(links,/Find your club’s fan community/);
});

test("Build 11 shows stored approved team logos on Home and Live game scores with authored fallback",()=>{
  const home=read("../components/HomeCourtside.tsx");
  const games=read("../src/native/liveGames.ts");
  const scoreboard=read("../components/Scoreboard.tsx");
  const artwork=read("../components/EntityArtwork.tsx");
  assert.match(home,/select\("id,logo_url,logo_bg"\)/);
  assert.match(home,/logoUrl=\{data\?\.logos\[team\.target_id\]\?\.url\}/);
  assert.match(games,/select\("id,name,logo_url,logo_bg"\)/);
  assert.match(scoreboard,/logoUrl=\{team\.logo\}/);
  assert.match(artwork,/DirectoryCrest/);
  assert.match(artwork,/value\.protocol === "https:"/);
});

test("Build 11 does not flash Account loading on harmless token refresh",()=>{
  const provider=read("../src/native/useNativeAccount.ts");
  assert.match(provider, /event === "SIGNED_OUT"/);
  assert.match(provider, /event === "USER_UPDATED"/);
  assert.match(provider, /event === "SIGNED_IN" && nextId !== security\.owner/);
  assert.doesNotMatch(provider, /onAuthStateChange\(retry\)/);
  assert.match(provider, /loadNativeAccountForSession/);
  const accountClient=read("../src/native/accountClient.ts");
  assert.ok(accountClient.includes("result.user.id !== owner"));
  assert.ok(accountClient.includes("refreshSession: () => Promise<BootstrapSessionRead>"));
  assert.ok(accountClient.includes("refreshedSession.access_token === initialSession.access_token"));
  assert.match(accountClient, /latest\.data\.session\?\.user\.id !== owner/);
  assert.match(accountClient, /sameAuthSessionToken\(initialSession\.access_token, latest\.data\.session\.access_token\)/);
  assert.match(provider, /!sameAuthSessionToken\(previousToken, nextToken\)/);
  assert.match(provider, /security\.phase !== "ready"/);
});

test("Agents HQ recovers one expired browser token without changing account identity",()=>{
  const page=read("../../../app/agents-hq/page.tsx");
  assert.match(page,/supabase\.auth\.getSession\(\)/);
  assert.match(page,/supabase\.auth\.getUser\(initialSession\.access_token\)/);
  assert.match(page,/supabase\.auth\.refreshSession\(\)/);
  assert.match(page,/refreshedSession\.user\.id !== owner/);
  assert.match(page,/refreshedSession\.access_token === initialSession\.access_token/);
  assert.match(page,/supabase\.auth\.getUser\(refreshedSession\.access_token\)/);
  assert.match(page,/auth\.user\.id !== owner/);
});

test("Build 11 loading animations resolve statically with reduced motion enabled",()=>{
  const loading=read("../components/HoopCheckLoading.tsx");
  assert.match(loading,/useMotionSetting\(\)/);
  assert.match(loading,/cancelAnimation\(phase\);\s*phase\.set\(0\);\s*if \(!reduced && foreground\) phase\.set\(withRepeat/);
  assert.match(loading,/translateX: reduced \|\| !foreground \? \(t\.loading\.trackWidth - t\.loading\.trackThumb\) \/ 2 :/);
  assert.match(loading,/return \(\) => cancelAnimation\(phase\)/);
  assert.match(loading,/withRepeat\(withTiming\(1,/);
  assert.match(loading,/accessibilityRole="progressbar"/);
});

test("native Pre-Sign research steps open supported directory routes",async()=>{
 const screen=read("../app/pre-sign.tsx");
 const {preSignChecks,preSignNativeResearch,preSignTeam}=await import("../../../lib/pre-sign/checks.ts");
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const find=id=>preSignChecks.find(check=>check.id===id);
 const men=preSignTeam("men",id),women=preSignTeam("women",id);
 assert.equal(preSignNativeResearch(find("reviews"),null).label,"Find club reviews");
 assert.equal(preSignNativeResearch(find("reviews"),null).destination,"/teams");
 assert.equal(preSignNativeResearch(find("references"),women).destination,"/players");
 assert.equal(preSignNativeResearch(find("contract"),men).destination,"/search");
 assert.deepEqual(preSignNativeResearch(find("reviews"),women).destination,{pathname:"/womens/[id]",params:{id}});
 assert.deepEqual(preSignNativeResearch(find("roster"),men).destination,{pathname:"/teams/[id]",params:{id}});
 assert.deepEqual(preSignNativeResearch(find("pay"),men),{kind:"web",url:"https://hoopcheck.online/teams/"+id+"#pay-transparency",label:"Research payment reports on website"});
 assert.deepEqual(preSignNativeResearch(find("roster"),women).destination,{pathname:"/womens/[id]",params:{id}});
 assert.equal(preSignNativeResearch(find("pay"),women).label,"Research available club reviews");
 assert.deepEqual(preSignNativeResearch(find("roster"),women,true).destination,{pathname:"/womens/[id]",params:{id}});
 assert.match(screen,/preSignNativeResearch\(check,team,courtsideFeatures\.teamRosterHistory,process\.env\.EXPO_PUBLIC_HOOPCHECK_API_URL\?\?""\)/);
 assert.match(screen,/accessibilityRole="link"\s+accessibilityLabel=\{label\}/);
 assert.match(screen,/guardNativeExternalAction\(\(\)=>Linking.openURL\(research.url\)\).catch/);
 assert.match(screen,/router.push\(research.destination\)/);
 assert.match(screen,/not verification or a guarantee of a safe contract/);
});
