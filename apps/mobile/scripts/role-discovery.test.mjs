import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discoveryPriority, orderDiscoveryLinks } from "../src/native/roleDiscovery.ts";
const links = ["/teams","/womens","/coaches","/leagues","/players","/hoopgroups","/fan-live","/feed"].map(href=>({href}));
test("each verified role receives relevant directory priorities and preserves every existing link", () => {
  for (const role of ["player","fan","coach","agent","scout","manager","club_admin"]) {
    const ordered = orderDiscoveryLinks(links,role);
    assert.deepEqual(ordered.slice(0,3).map(x=>x.href),discoveryPriority(role));
    assert.deepEqual(new Set(ordered),new Set(links));
    assert.equal(ordered.length,links.length);
  }
  assert.equal(orderDiscoveryLinks(links,"fan")[0].href,"/fan-live");
  assert.equal(orderDiscoveryLinks(links,"coach")[0].href,"/players");
});
test("unknown or unverified roles keep stable default order", () => {
  for(const role of [undefined,"unknown","constructor","__proto__","PLAYER","owner","ambassador"]) {
    assert.deepEqual(discoveryPriority(role),[]);
    assert.deepEqual(orderDiscoveryLinks(links,role),links);
  }
});
test("ordering never inserts missing or held routes and never mutates inputs", () => {
  const only = Object.freeze(links.slice(0,2));
  assert.deepEqual(orderDiscoveryLinks(only,"fan"),only);
  assert.equal(orderDiscoveryLinks(links,"agent").some(x=>x.href.includes("market")),false);
  assert.equal(links[0].href,"/teams");
});
test("only compact signed-in discovery changes ordering, using verified account context", () => {
  const source=readFileSync(new URL("../components/ExploreLinks.tsx",import.meta.url),"utf8");
  assert.match(source,/const \{ account \} = useNativeAccount\(\)/);
  assert.match(source,/compact && !publicOnly \? account\?\.user\.accountType : undefined/);
  assert.match(source,/orderDiscoveryLinks\(links\.filter/);
  assert.doesNotMatch(source,/supabase|fetch\(|\.rpc\(/);
});
