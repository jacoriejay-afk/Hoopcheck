import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

for (const target of ["teams", "coaches", "leagues"]) {
  const source = readFileSync(new URL(`../app/${target}/[id]/review/page.tsx`, import.meta.url), "utf8");
  const start = source.indexOf("  async function handleSubmit(");
  const end = source.indexOf("\n  if (loading)", start);
  const handler = source.slice(start, end).replace("event: FormEvent<HTMLFormElement>", "event");
  function form({ network = true, preflightError = false, post, sessionUser = "me" } = {}) {
    const state = { messages: [], posting: false, unknown: false, fetches: 0, route: null };
    const input = "I am an eligible player writing a complete review.";
    // Run the actual per-route submit handler with synthetic membership and API boundaries.
    const create = new Function("state", "input", "network", "preflightError", "post", "sessionUser", `
      let submitting = false, submissionUnconfirmed = false;
      const reviewCheckUnavailable = false, loading = false, alreadyReviewed = false;
      const webExactSeasonReviewsEnabled = false, verifiedScope = null, verifiedSeasons = [], playerSeason = "2025-26";
      const id = "target", title = "Season review", body = input, anonymous = true;
      const categoryValues = [5], overall = 5, communication = 5, professionalism = 5,
        development = 5, payment = 5, housing = 5, medicalSupport = 5, coachingQuality = 5, facilities = 5, playingTimeHonesty = 5;
      const submissionInFlight = { current:false }, navigator = { onLine:network };
      const setMessage = x => state.messages.push(x),
        setSubmitting = x => { state.posting = x; submitting = x; },
        setSubmissionUnconfirmed = x => { state.unknown = x; submissionUnconfirmed = x; };
      const supabase = { auth: {
        getUser: async () => { if (preflightError) throw Error("offline"); return {data:{user:{id:"me"}}}; },
        getSession: async () => ({data:{session:{access_token:"token",user:{id:sessionUser}}}})
      } };
      const fetch = async (url, init) => { state.fetches++; state.body = JSON.parse(init.body).body; return post(url,init); };
      const window = { location: { set href(x) { state.route = x; } } };
      const setTimeout = callback => callback();
      ${handler}
      return () => handleSubmit({preventDefault(){}});
    `);
    return { state, input, submit:create(state,input,network,preflightError,post,sessionUser) };
  }

  test(target + " keeps offline drafts and does not POST", async () => {
    const f = form({ network: false });
    await f.submit();
    assert.equal(f.state.fetches,0);
    assert.equal(f.state.posting,false);
    assert.match(f.state.messages.at(-1), /offline/);
  });
  test(target + " recovers preflight errors and denies mismatched accounts", async () => {
    const failed = form({preflightError:true});
    await failed.submit();
    assert.equal(failed.state.posting,false);
    assert.equal(failed.state.fetches,0);
    assert.match(failed.state.messages.at(-1), /sign-in/);
    const changed = form({sessionUser:"elsewhere"});
    await changed.submit();
    assert.equal(changed.state.fetches,0);
    assert.equal(changed.state.posting,false);
  });
  test(target + " does not resend an ambiguous submission or clear its text", async () => {
    for (const post of [async()=>{throw Error("connection lost")}, async()=>({status:502,ok:false,json:async()=>null}), async()=>({status:200,ok:true,json:async()=>({})})]) {
      const f = form({post});
      await f.submit();
      await f.submit();
      assert.equal(f.state.fetches,1);
      assert.equal(f.state.body,f.input);
      assert.equal(f.state.posting,false);
      assert.equal(f.state.unknown,true);
      assert.equal(f.state.route,null);
      assert.match(f.state.messages.at(-1), /couldn’t confirm/);
    }
  });
  test(target + " redirects only on a real review receipt and serializes rapid taps", async () => {
    const f = form({post:async()=>({status:201,ok:true,json:async()=>({id:"receipt",status:"pending"})})});
    await Promise.all([f.submit(),f.submit()]);
    assert.equal(f.state.fetches,1);
    assert.equal(f.state.route,`/${target}/target`);
  });
}
