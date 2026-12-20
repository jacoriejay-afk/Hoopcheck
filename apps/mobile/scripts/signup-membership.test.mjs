import { test } from "node:test";
import assert from "node:assert/strict";
import { consumeSignupMembership, rememberSignupMembership, signupMembershipNext, signupMembershipRoute } from "../src/native/signup-membership.ts";

const one = "11111111-1111-4111-8111-111111111111";
const two = "22222222-2222-4222-8222-222222222222";
const at = Date.parse("2026-12-17T06:45:00Z");
function fixture() {
  const map = new Map();
  return {getItem: async key=>map.get(key) ?? null,setItem:async (key,value)=>{map.set(key,value);},removeItem:async key=>{map.delete(key);}};
}
test("email signup offer is owner-scoped, single-use and not offered to regular sign-ins", async()=>{
  const store=fixture();
  assert.equal(await consumeSignupMembership(store,one,at),false);
  await rememberSignupMembership(store,one,at);
  assert.equal(await consumeSignupMembership(store,two,at),false);
  assert.deepEqual(await Promise.all([consumeSignupMembership(store,one,at),consumeSignupMembership(store,one,at)]),[true,false]);
  assert.equal(await consumeSignupMembership(store,one,at),false);
});
test("expired and invalid signup hints fail closed, and a skip cannot route to any arbitrary URL", async()=>{
  const store=fixture();
  await rememberSignupMembership(store,one,at);
  assert.equal(await consumeSignupMembership(store,one,at+8*86400000),false);
  assert.equal(await consumeSignupMembership(store,"not-an-owner",at),false);
  assert.deepEqual(signupMembershipRoute(true),{pathname:"/membership",params:{offer:"signup",next:"career"}});
  assert.deepEqual(signupMembershipNext("career",true),{pathname:"/account/career-history",params:{setup:"1"}});
  assert.equal(signupMembershipNext("career",false),"/dashboard");
  assert.equal(signupMembershipNext("https://other.test",true),"/dashboard");
});
