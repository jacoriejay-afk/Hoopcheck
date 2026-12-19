import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Market player card reads only the existing signed discover+approved identity projection",()=>{
 const card=read("../components/MarketPlayerTradingCard.tsx"),panel=read("../components/PlayerMarketPanel.tsx");
 assert.match(card,/player:MarketPlayer;identity\?:MarketIdentity/);
 assert.match(card,/identity\?\.avatar\?<ProfileAvatar url=\{identity\.avatar\} name=\{name\} size=\{144\}/);
 assert.match(card,/Player photo unavailable/);
 assert.match(card,/Self-reported/);
 assert.doesNotMatch(card,/supabase|\.rpc\(|fetch\(|verified|passport|watch film|player\.height|player\.weight/i);
 assert.match(panel,/useMarketPlayerIdentity\(supabase,ownerId,players,process\.env\.EXPO_PUBLIC_HOOPCHECK_MARKET_PLAYER_IDENTITY_ACCEPTED==="true"/);
 assert.match(panel,/\{!loading&&!error&&tab==="players"[\s\S]*?<MarketPlayerTradingCard key=\{p\.player_id\} player=\{p\} identity=\{identities\[p\.player_id\]\}/);
 assert.match(panel,/\{canRecruit&&<Button secondary disabled=\{busy\|\|!validMarketId\(p\.player_id\)\} onPress=\{\(\)=>void mutate\(\{action:"save_player"/);
});


test("web board stays inside signed results and does not claim contract or verification status",()=>{
 const panel=read("../../../components/PlayerMarketPanel.tsx"),card=read("../../../components/MarketPlayerTradingCard.tsx"),css=read("../../../components/MarketPlayerTradingCard.module.css");
 assert.match(panel,/<div className=\{playerCardStyles.board\} aria-label="Player cards">\{players.map/);
 assert.match(panel,/useMarketPlayerIdentity\(supabase,ownerId,players,process.env.NEXT_PUBLIC_HOOPCHECK_MARKET_PLAYER_IDENTITY_ACCEPTED==="true"/);
 assert.match(panel,/canRecruit&&<button[^\n]*action:"save_player"/);
 assert.match(card,/identity\?\.avatar\?<ProfileAvatar name=\{name\} src=\{identity.avatar\}/);
 assert.match(card,/marketInitials\(name,"PL"\)/);
 assert.match(card,/Self-reported availability/);
 assert.doesNotMatch(card,/available now|free agent|verified|watch the film|passport|\.height/i);
 assert.match(css,/repeat\(auto-fit, minmax\(min\(100%, 247px\), 1fr\)\)/);
});
