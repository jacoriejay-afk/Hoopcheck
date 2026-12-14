import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = file => readFileSync(file,"utf8");
const css=read("app/hc-ios-glass-refinement.css");
const layout=read("app/layout.tsx");
const feed=read("app/feed/page.tsx");
const account=read("app/account/page.tsx");
const connections=read("app/connections/page.tsx");
const messages=read("app/messages/page.tsx");
const notice=read("app/notifications/page.tsx");
const chat=read("components/HoopChatCourtside.tsx");
assert.ok(layout.indexOf('import "./hc-ios-glass-refinement.css";')>layout.indexOf('import "./hc-site-rhythm-20261122.css";'),"New iOS refinements must be loaded last");
for(const text of ["hc-feed-editor-surface","hc-feed-extra-options","hc-feed-media-picker","hc-feed-post-more","hc-account-minimal-header","hc-simple-page-heading","hc-people-search-bar","prefers-reduced-motion","forced-colors:active","hc-courtside-top"]){
 assert.ok(css.includes(text),"Missing UI contract: "+text);
}
assert.match(feed,/\<details className="hc-feed-extra-options"/);
assert.match(feed,/className="hc-feed-post-more"/);
assert.match(feed,/scrollIntoView\(\{ block: "start" \}\)/);
assert.match(feed,/Media<\/button>/);
assert.match(feed,/toggleCheck\(p\)/);
assert.match(feed,/toggleSave\(p\)/);
assert.match(feed,/sharePost\(p\)/);
assert.match(feed,/HoopFeedCommentsDialog/);
assert.match(feed,/HoopFeedEntityTag value=\{tag\}/);
assert.match(account,/className="hc-account-minimal-header"/);
assert.match(account,/href="\/messages"/);
assert.match(account,/<AccountWorkspaces key=\{userId\}/);
assert.match(account,/<RoleQuickLinks role=\{profile.account_type\}/);
assert.match(account,/<ProfileAppearance key=\{userId\}/);
assert.match(account,/id="profile-editor"/);
assert.match(account,/getHoopCheckEntitlements/);
assert.match(connections,/search_public_players_page/);
assert.match(connections,/get_public_follow_list/);
assert.match(connections,/accountType==="fan"/);
assert.match(connections,/href="\/messages"/);
assert.match(messages,/HoopChatCourtside/);
assert.match(notice,/HoopChatInbox/);
assert.match(chat,/selected.status!=="accepted"/);
let level=0;
for(const char of css){if(char==="{")level++;if(char==="}")level--;assert.ok(level>=0,"Unmatched CSS brace");}
assert.equal(level,0,"Unclosed CSS block");
assert.ok(!/border-radius\s*:\s*[23]px\b/.test(css),"Disallowed tiny card radius");
console.log("PASS: compact iOS HoopFeed, account, user search, shared HoopChat and simple page-header contracts");

// App-aligned presentation must retain membership purchase gates and the Reels rollout guard.
const membership = read("app/membership/page.tsx");
const reelsPage = read("app/reels/page.tsx");
const reelsViewer = read("app/reels/ReelsViewer.tsx");
assert.match(membership, /disabled=\{!canBuy \|\| Boolean\(busy\)\}/);
assert.match(membership, /PLAN_PRICES\.pro\[billingInterval\]/);
assert.match(membership, /PLAN_PRICES\.premium\[billingInterval\]/);
assert.match(reelsPage, /NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED !== "true"/);
assert.match(reelsPage, /HoopReels<span>/);
assert.match(reelsViewer, /HoopReels<span>/);
for (const selector of [".hc-feed-reels-tab", ".hc-hoopgroups-discovery-tabs", ".hc-team-profile-facts dd", ".hc-player-profile-detail", ".hc-billing-options", ".subscription-legal"]) assert.ok(css.includes(selector), selector);

// Courtside remodel retains existing access and interactive controls.
const remodel = read("app/hc-courtside-remodel.css");
assert.ok(layout.indexOf('import "./hc-courtside-remodel.css";') > layout.indexOf('import "./hc-ios-glass-refinement.css";'));
assert.match(feed, /hc-remodel-feed-controls/);
assert.match(feed, /if\(!access\)return/);
assert.match(chat, /hc-remodel-inbox-label/);
assert.match(read("app/hoopgroups/page.tsx"), /ready && userId && backendReady/);
assert.match(read("app/live-games/page.tsx"), /if \(!allowed\) return/);
assert.match(read("app/live-games/page.tsx"), /aria-pressed=\{filter===option.value\}/);
assert.match(reelsViewer, /hc-remodel-reel-creator/);
for (const selector of [".hc-remodel-feed-top", ".hc-remodel-chat-banner", ".hc-remodel-groups-banner", ".hc-remodel-reels-banner", ".hc-remodel-game-banner"]) assert.ok(remodel.includes(selector), selector);

// Remodel identity artwork must remain decorative, and account controls must remain reachable.
assert.match(read("components/SocialProfileHeader.tsx"), /hc-remodel-profile-court/);
assert.match(read("components/TeamProfileHero.tsx"), /hc-remodel-team-court/);
assert.match(read("components/DirectoryLayout.tsx"), /item.key !== "players" \|\| showPlayers/);
assert.match(account, /href="#account-settings"/);
assert.match(account, /href="#profile-editor"/);
assert.match(membership, /hc-remodel-plan-premium/);
assert.match(membership, /accountType !== "fan"/);
for (const selector of [".hc-remodel-directory-banner", ".hc-remodel-search-banner", ".hc-remodel-profile-court", ".hc-remodel-coach-emblem", ".hc-remodel-plan-symbol"]) assert.ok(remodel.includes(selector), selector);
