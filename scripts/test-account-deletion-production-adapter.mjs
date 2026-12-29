import test from "node:test";
import assert from "node:assert/strict";
import {createProductionDeletionTick, productionDeletionScopeComplete, resolveProductionDeletionPolicy, resolveOrdinaryCatalogRevocation} from "../lib/server/account-deletion-production-adapter.ts";
import {productionDeletionScope} from "../lib/server/account-deletion-production-scope.ts";

const policy = "reviewed-fixture-v1";
const switchesOn = {
  ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED: "true",
  ACCOUNT_DELETION_WORKER_ENABLED: "true",
  ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED: "true",
};
const never = async () => { throw Error("unexpected effect"); };
const completeScope = () => ({
  policyVersion: policy,
  approveScope: never, freezeAllWrites: never, preserveBilling: never,
  removeProviderMedia: never, removeRemainingRows: never, verifyFullErasure: never,
  readUser: never,
  guards: {assertLease: never, assertFrozen: never, assertReadyForAuthDeletion: never},
  apple: {encryptionKey: Buffer.alloc(32).toString("base64"), config: {}},
  completion: {key: Buffer.alloc(32), apiKey: "fixture", from: "privacy@hoopcheck.online"},
});

test("the reviewed production scope is registered and complete", () => {
  // The reviewed scope (account-deletion-production-scope.ts) binds the
  // owner-approved policy; registering it in code does not enable the
  // worker, which still fails closed without every switch and binding.
  assert.notEqual(productionDeletionScope, null);
  assert.equal(productionDeletionScope.policyVersion, "hoopcheck-deletion-v1-owner-approved");
  assert.equal(productionDeletionScopeComplete(productionDeletionScope), true);
});

test("worker stays disabled unless every production switch is on", async () => {
  const tick = createProductionDeletionTick(completeScope(), () => ({}));
  assert.deepEqual(await tick(), {status: "disabled", completed: 0});
  assert.equal(resolveProductionDeletionPolicy({}), null);
  const partial = createProductionDeletionTick(completeScope(), () => ({
    ACCOUNT_DELETION_WORKER_ENABLED: "true",
    ACCOUNT_DELETION_APPROVED_POLICY_VERSION: policy,
  }));
  assert.deepEqual(await partial(), {status: "disabled", completed: 0});
});

test("switched on without an approved policy binding fails closed", async () => {
  const tick = createProductionDeletionTick(completeScope(), () => ({...switchesOn}));
  assert.deepEqual(await tick(), {status: "error", completed: 0});
  const malformed = createProductionDeletionTick(completeScope(), () => ({
    ...switchesOn, ACCOUNT_DELETION_APPROVED_POLICY_VERSION: "bad policy!",
  }));
  assert.deepEqual(await malformed(), {status: "error", completed: 0});
});

test("switched on without a complete reviewed scope fails closed", async () => {
  const env = () => ({...switchesOn, ACCOUNT_DELETION_APPROVED_POLICY_VERSION: policy});
  assert.deepEqual(await createProductionDeletionTick(null, env)(), {status: "error", completed: 0});
  const incomplete = completeScope();
  delete incomplete.verifyFullErasure;
  assert.equal(productionDeletionScopeComplete(incomplete), false);
  assert.deepEqual(await createProductionDeletionTick(incomplete, env)(), {status: "error", completed: 0});
  const noGuard = completeScope();
  delete noGuard.guards.assertReadyForAuthDeletion;
  assert.deepEqual(await createProductionDeletionTick(noGuard, env)(), {status: "error", completed: 0});
});

test("scope policy must match the environment policy binding", async () => {
  const env = () => ({...switchesOn, ACCOUNT_DELETION_APPROVED_POLICY_VERSION: "other-policy-v2"});
  assert.deepEqual(await createProductionDeletionTick(completeScope(), env)(), {status: "error", completed: 0});
});

test("complete matching registration still fails closed without a bound project", async () => {
  // The private scheduler re-reads the real environment itself and refuses
  // registration without the expected project ref, service key and URL
  // binding, so a fully switched-on tick in an unbound environment reports
  // an error and makes no database call.
  const names = [...Object.keys(switchesOn), "ACCOUNT_DELETION_APPROVED_POLICY_VERSION",
    "ACCOUNT_DELETION_EXPECTED_PROJECT_REF", "ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL"];
  const prior = names.map(k => process.env[k]);
  try {
    for (const k of names) delete process.env[k];
    Object.assign(process.env, switchesOn, {ACCOUNT_DELETION_APPROVED_POLICY_VERSION: policy});
    assert.deepEqual(await createProductionDeletionTick(completeScope())(), {status: "error", completed: 0});
  } finally {
    names.forEach((k, i) => prior[i] === undefined ? delete process.env[k] : process.env[k] = prior[i]);
  }
});

test("catalog revocation is default dark and exclusive to exact ordinary scope", () => {
  assert.equal(resolveOrdinaryCatalogRevocation({}),false);
  assert.equal(resolveOrdinaryCatalogRevocation({ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"false"}),false);
  assert.equal(resolveOrdinaryCatalogRevocation({ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"yes"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"true"}),null);
  const exact={
    ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"true",
    ACCOUNT_DELETION_EXPECTED_PROJECT_REF:"ucbdceaieyenljcwlhnj",
    NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",
    ACCOUNT_DELETION_APPROVED_POLICY_VERSION:"hoopcheck-deletion-v1-owner-approved",
    ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED:"true",
    ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED:"true",
    ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED:"true",
  };
  assert.equal(resolveOrdinaryCatalogRevocation(exact),true);
  for(const k of ["ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED"])
    assert.equal(resolveOrdinaryCatalogRevocation({...exact,[k]:"false"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_ARENA_ERASURE_ENABLED:"true"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false"}),true);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"false",ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"yes"}),null);
  assert.equal(resolveOrdinaryCatalogRevocation({...exact,NEXT_PUBLIC_SUPABASE_URL:"https://wrong.example"}),null);
});

test("dormant Apple remote settings never initialize remote or legacy credentials in ordinary mode", async () => {
  const exact={
    ...switchesOn,
    ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"true",
    ACCOUNT_DELETION_EXPECTED_PROJECT_REF:"ucbdceaieyenljcwlhnj",
    NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",
    ACCOUNT_DELETION_APPROVED_POLICY_VERSION:"hoopcheck-deletion-v1-owner-approved",
    ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED:"true",
    ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED:"true",
    ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED:"true",
    ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",
    ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false",
  };
  let credentialReads=0;
  const scope={...completeScope(),policyVersion:exact.ACCOUNT_DELETION_APPROVED_POLICY_VERSION,
    apple:{get encryptionKey(){credentialReads++;throw Error("credential read");},get config(){credentialReads++;throw Error("credential read");}}};
  // Deliberately leave the actual private scheduler's process binding absent.
  // The adapter must not throw/read credentials before that legitimate hold.
  const names=Object.keys(exact), prior=names.map(k=>process.env[k]);
  try{
    names.forEach(k=>delete process.env[k]);
    const tick=createProductionDeletionTick(scope,()=>exact);
    assert.deepEqual(await tick(),{status:"disabled",completed:0});
    assert.equal(credentialReads,0);
    assert.deepEqual(await createProductionDeletionTick({...scope,appleRemote:{}},()=>exact)(),{status:"error",completed:0});
    assert.equal(credentialReads,0);
  }finally{names.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]);}
});
