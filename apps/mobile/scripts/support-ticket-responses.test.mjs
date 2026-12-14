import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const React = require("react");
const { create, act } = require("react-test-renderer");
const ts = require("typescript");
const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
function load(path, imports = {}) {
  const exports = {};
  const compiled = ts.transpileModule(source(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX
  }}).outputText;
  new Function("require", "exports", compiled)(name => {
    if (name in imports) return imports[name];
    return require(name);
  }, exports);
  return exports;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const uuid = number => "11111111-1111-4111-8111-" + String(number).padStart(12, "0");
const owner = uuid(1), staff = uuid(2), ticket = uuid(3), other = uuid(4);
const helpers = load("../../../lib/support-ticket-messages.ts");
const abortable = load("../src/native/awaitAbortable.ts");

test("Support opens one requester response thread inside existing ticket list", () => {
  assert.match(source("../app/account/support.tsx"), /openedTicket===ticket.id\?<SupportTicketResponses key=\{ticket.id\} ticketId=\{ticket.id\} uid=\{uid\}/);
});

test("requester reads exact bounded ticket and sees no wrong-ticket or stale replies", async () => {
  let person = owner, token = "fixture-a", onAuth, readCount = 0, unsubscribeCount = 0;
  const session = () => ({ user: { id: person }, access_token: token });
  const first = { id:uuid(5), ticket_id:ticket, author_id:staff, body:"Staff response", created_at:"2026-12-14T12:00:00Z" };
  let reply = [first], drift = false;
  const supabase = {
    auth: {
      getSession: async () => ({data:{session:session()},error:null}),
      onAuthStateChange(callback) { onAuth = callback; return {data:{subscription:{unsubscribe(){unsubscribeCount++;}}}}; }
    },
    from(table) {
      assert.equal(table,"support_ticket_messages");
      const chain = {
        select(columns){assert.equal(columns,"id,ticket_id,author_id,body,created_at");return chain;},
        eq(key,value){assert.equal(key,"ticket_id");assert.equal(value,ticket);return chain;},
        order(){return chain;},
        limit(limit){assert.equal(limit,31);return chain;},
        setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer "+token);return chain;},
        abortSignal(signal){assert.ok(signal instanceof AbortSignal);return chain;},
        then(resolve,reject) { readCount++; if (drift) token = "fixture-b"; return Promise.resolve({data:reply,error:null}).then(resolve,reject); }
      };
      return chain;
    }
  };
  const { SupportTicketResponses } = load("../components/SupportTicketResponses.tsx",{
    "react-native":{Text:"Text",View:"View"},
    "../../../lib/support-ticket-messages":helpers,
    "../src/lib/supabase":{supabase},
    "../src/native/awaitAbortable":abortable,
    "../src/primitives":{Button:"Button"},
    "../src/theme":{useEntryTheme:()=>({foreground:"#fff",muted:"#aaa"})}
  });
  let view;
  const contains = text => view.root.findAllByType("Text").some(node => node.props.children === text);
  const click = async label => {
    const button = view.root.findAllByType("Button").find(node => node.props.children === label);
    assert.ok(button,label);
    await act(async () => button.props.onPress());
  };
  await act(async () => { view = create(React.createElement(SupportTicketResponses,{ticketId:ticket,uid:owner})); });
  assert.ok(contains("Staff response"));
  assert.ok(contains("HoopCheck support"));
  reply = [{...first,ticket_id:other,body:"Different ticket"}];
  await click("Refresh responses");
  assert.ok(contains("Responses could not load. Try again."));
  assert.equal(contains("Staff response"),false);
  assert.equal(contains("Different ticket"),false);
  reply = [first]; drift = true;
  await click("Retry responses");
  assert.equal(contains("Staff response"),false);
  drift = false;
  await click("Retry responses");
  assert.ok(contains("Staff response"));
  assert.equal(readCount,4);
  await act(async () => { person=other; onAuth("SIGNED_IN",session()); });
  assert.ok(contains("Your session changed. Reopen Support."));
  assert.equal(contains("Staff response"),false);
  await act(async () => view.unmount());
  assert.equal(unsubscribeCount,4);
});
