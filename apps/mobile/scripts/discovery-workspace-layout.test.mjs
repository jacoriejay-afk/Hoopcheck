import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read=(path)=>readFileSync(new URL("../"+path, import.meta.url), "utf8");

test("team profiles share wrapping identity and 2-column accessible tabs at compact widths and large type", () => {
  const tabs=read("components/team-reference.tsx");
  assert.match(tabs,/width<345\|\|fontScale>1\.4/);
  assert.match(tabs,/const twoColumns=width<350\|\|fontScale>1\.24/);
  assert.match(tabs,/flexBasis:twoColumns\?"50%"/);
  assert.match(tabs,/accessibilityState=\{\{ selected: value === label \}\}/);
  for(const path of ["app/teams/[id].tsx","app/womens/[id].tsx"]) assert.match(read(path),/<TeamReferenceTabs/);
});

test("league pages stay centered; discovery respects RTL and doesn't clip long active filters", () => {
  for(const path of ["app/leagues/[id].tsx","app/womens/leagues/[id].tsx"]) assert.match(read(path),/maxWidth:680,alignSelf:"center"/);
  for(const path of ["app/players.tsx","components/LeagueDirectoryScreen.tsx"]) assert.match(read(path),/textAlign:direction==="rtl"\?"right":"left"/);
  assert.match(read("app/search.tsx"),/accessibilityState=\{\{expanded:filtersOpen\}\}/);
  assert.match(read("components/HoopWorld.tsx"),/accessibilityState=\{\{expanded:mapOpen\}\}/);
  assert.doesNotMatch(read("components/TeamDirectoryScreen.tsx").split('accessibilityLabel={copy("filters")')[1].split("</Pressable>")[0],/numberOfLines/);
});

test("private workspace layout keeps local alert expansion separate from existing verified writes", () => {
  const watch=read("app/account/watchlist.tsx"),staff=read("app/account/team-hq-staff.tsx");
  for(const page of [watch,staff]) {
    assert.match(page,/maxWidth:720,alignSelf:"center",direction/);
    assert.match(page,/<CourtWorkspaceIntro/);
  }
  assert.match(watch,/aria-expanded=\{expanded===entry.id\}/);
  assert.match(watch,/expanded===entry.id\?<View/);
  assert.match(watch,/confirmWatchlistReadback\(action,entry,result,readback\)/);
  assert.match(staff,/<\/GlassCard>\s*\{scope\?<GlassCard/);
  assert.match(staff,/requestStaffConfirmed\(\{enabled:ENABLED,scoped:SCOPED,ownerId:owner/);
  assert.doesNotMatch(read("components/CourtWorkspaceIntro.tsx"),/\b(?:GlassView|BlurView)\b/);
});
