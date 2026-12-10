import {test} from "node:test";
import assert from "node:assert/strict";
import {arenaPublicLogo} from "../src/native/arenaLogo.ts";
const project="https://fixture.invalid";
const good=project+"/storage/v1/object/public/team-logos/team.png";
test("only same-origin public raster artwork is accepted",()=>{
 assert.equal(arenaPublicLogo(good,project),good);
 for(const value of [null,"https://other.invalid/storage/v1/object/public/team-logos/team.png",good+"?token=secret",good+"#fragment",good.replace(".png",".svg"),good.replace("/public/","/sign/"),good.replace("https:","http:"),"https://user:pass@fixture.invalid/storage/v1/object/public/team-logos/team.png",project+"/storage/v1/object/public/../private/team.png"])assert.equal(arenaPublicLogo(value,project),null);
 assert.equal(arenaPublicLogo(good,undefined),null);
});
test("malformed and oversized values are discarded",()=>{
 for(const value of [12,{},"not-a-url","https://"+ "x".repeat(2100)])assert.equal(arenaPublicLogo(value,project),null);
});
