import test from "node:test";
import assert from "node:assert/strict";
import { arenaApiEndpoint } from "../src/native/arenaApiEndpoint.ts";

test("all native Arena operations use the configured isolated API origin", () => {
  const saved = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
  try {
    process.env.EXPO_PUBLIC_HOOPCHECK_API_URL = " https://private-preview.example.test ";
    for (const route of [
      "arena-checkin", "arena-club-status", "arena-personal-checkin",
      "arena-personal-privacy", "arena-self-checkin", "arena-self-privacy",
    ]) {
      assert.equal(arenaApiEndpoint(route), "https://private-preview.example.test/api/native2/" + route);
    }
    delete process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
    assert.equal(arenaApiEndpoint("arena-checkin"), "https://hoopcheck.online/api/native2/arena-checkin");
  } finally {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
    else process.env.EXPO_PUBLIC_HOOPCHECK_API_URL = saved;
  }
});

test("a malformed Arena origin is rejected instead of falling back to production", () => {
  for (const origin of [
    "http://preview.example.test", "https://preview.example.test:8443", "https://user:pass@preview.example.test",
    "https://preview.example.test/path", "https://preview.example.test/?param=1", "https://preview.example.test/#hash",
  ]) assert.throws(() => arenaApiEndpoint("arena-checkin", origin), /configuration is invalid/);
});

test("club status uses an exact private host and rejects unrelated receipts", async () => {
  const {readArenaClubSetup}=await import("../src/native/arenaClubSetup.ts");
  const saved=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
  const teamId="11111111-1111-4111-8111-111111111111";
  const otherTeam="22222222-2222-4222-8222-222222222222";
  const endpoint="https://private-preview.example.test/api/native2/arena-club-status";
  const signal=new AbortController().signal;
  try{
    process.env.EXPO_PUBLIC_HOOPCHECK_API_URL="https://private-preview.example.test";
    const valid={ok:true,status:200,url:endpoint,redirected:false,json:async()=>({teamId,games:[],limited:false})};
    const res=await readArenaClubSetup(teamId,"fixture-token",signal,async(url,init)=>{
      assert.equal(url,endpoint);assert.equal(init.signal,signal);
      assert.equal(init.cache,"no-store");assert.equal(init.redirect,"error");
      assert.equal(init.headers.Authorization,"Bearer fixture-token");
      assert.deepEqual(JSON.parse(init.body),{teamId});return valid;
    });
    assert.deepEqual(res,{games:[],limited:false});
    for(const response of [{...valid,url:"https://hoopcheck.online/api/native2/arena-club-status"},{...valid,redirected:true},{...valid,json:async()=>({teamId:otherTeam,games:[],limited:false})}]){
      await assert.rejects(readArenaClubSetup(teamId,"fixture-token",signal,async()=>response));
    }
  }finally{
    if(saved===undefined)delete process.env.EXPO_PUBLIC_HOOPCHECK_API_URL;
    else process.env.EXPO_PUBLIC_HOOPCHECK_API_URL=saved;
  }
});
