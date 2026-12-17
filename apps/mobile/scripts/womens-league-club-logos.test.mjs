import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { womensLeagueClubPage, womensLeagueClubPageKey } from "../src/native/womensLeagueClubs.ts";

test("first and later pages request the same existing club logos within the active women's league", async () => {
  const urls = [];
  const id = "11111111-1111-4111-8111-111111111111";
  const club = { id: "team", name: "Club", city: null, country: "Spain", logo_url: "https://example.test/club.png", logo_bg: "light" };
  const client = createClient("https://fixture.example", "key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async input => { urls.push(new URL(String(input))); return Response.json([club]); } },
  });
  for (const offset of [0, 40, 80]) {
    assert.deepEqual((await womensLeagueClubPage(client, id, offset)).data, [club]);
    const url = urls.at(-1);
    assert.equal(url.pathname, "/rest/v1/womens_teams");
    assert.equal(url.searchParams.get("select"), "id,name,city,country,logo_url,logo_bg");
    assert.equal(url.searchParams.get("league_id"), "eq." + id);
    assert.equal(url.searchParams.get("active"), "eq.true");
    assert.equal(url.searchParams.get("order"), "name.asc,id.asc");
    assert.equal(url.searchParams.get("limit"), "41");
    assert.equal(url.searchParams.get("offset"), String(offset));
    assert.equal(womensLeagueClubPageKey(id, offset), `womens-leagues:teams:crest-v2:${id}:${offset}`);
  }
});

test("native and website display the stored crest and its contrast background", () => {
  const native = readFileSync(new URL("../app/womens/leagues/[id].tsx", import.meta.url), "utf8");
  const web = readFileSync(new URL("../../../app/womens/leagues/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(native, /womensLeagueClubPage\(supabase, id, 0\)/);
  assert.match(native, /womensLeagueClubPage\(supabase, id, offset\)/);
  assert.match(native, /logoUrl=\{item.logo_url\} logoBg=\{item.logo_bg\}/);
  assert.match(web, /id,name,city,country,logo_url,logo_bg/);
  assert.match(web, /logoUrl=\{club.logo_url\} logoBg=\{club.logo_bg\}/);
});
