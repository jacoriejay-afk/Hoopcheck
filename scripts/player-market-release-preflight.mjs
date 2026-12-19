#!/usr/bin/env node
/** Offline integrity and checked-in gate report. Never connects or authorizes activation. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const pins = Object.freeze({
 "docs/player-market-security/sb1-v33-live-catalog-roundtrip-rehearsal-only.sql": "9df4a481bc803330379a6f529aef16cb9e2589d8110abce613d4fd884b77a43c",
 "docs/player-market-v33/player_market_v33_live_catalog_roundtrip_rehearsal_only.sql": "1b6973cf62e80eb2391810b5bc63955db0477d9b96547b5a2957950776dbfe38",
 "scripts/player-market-signed-http-probe.mjs": "18a00ae8f2f1c09a964a049f1b49033564b05d081a9562eeb160fc376b492b71",
});

export function checkedMarketRelease(read = path => readFileSync(fileURLToPath(new URL("../" + path, import.meta.url)))) {
 const integrity = Object.entries(pins).map(([path, sha256]) => {
  const actual = createHash("sha256").update(read(path)).digest("hex");
  if (actual !== sha256) throw Error("Reviewed file changed: " + path);
  return {path, sha256};
 });
 function gate(path,name) {
  const match = [...String(read(path)).matchAll(new RegExp(`^\\s*(?:export\\s+)?const\\s+${name}\\s*:\\s*boolean\\s*=\\s*(true|false)\\s*;`, "gm"))];
  if (match.length !== 1) throw Error("Cannot attest checked-in gate: " + name);
  return match[0][1] === "true";
 }
 const route = "app/api/player-market/route.ts";
 if (!/process\.env\.PLAYER_MARKET_ENABLED\s*===\s*["']true["']/.test(String(read(route)))) {
  throw Error("Cannot attest checked-in server configuration requirement");
 }
 return {
  status: "HOLD",
  evidenceScope: "Source and exact rehearsal/probe artifacts only; no live schema, environment, or signed-device receipt.",
  sourceGates: {
   navigation:gate("lib/player-market/player-market-release.ts","PLAYER_MARKET_NAVIGATION_ACCEPTED"),
   web:gate("lib/player-market-web-transport.ts","MARKET_CLIENT_ACCEPTED"),
   native:gate("apps/mobile/src/native/playerMarketTransport.ts","MARKET_CLIENT_ACCEPTED"),
   databaseCode:gate(route,"MARKET_DATABASE_ACCEPTED"),
   serverEnvironment:"Not checked",
   webEnvironment:"Not checked",
  },
  integrity,
 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 try { console.log(JSON.stringify(checkedMarketRelease(),null,2)); }
 catch (error) { console.error("HOLD: " + error.message); process.exitCode = 1; }
}
