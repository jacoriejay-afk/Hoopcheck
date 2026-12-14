import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { startSplashHandoff } from "../src/native/startupSplash.ts";

const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

test("first root layout hides immediately without waiting for hold or watchdog", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const firstLayout = startSplashHandoff(true, {
    hold: () => { calls.push("hold"); return new Promise(() => {}); },
    hide: async () => { calls.push("hide"); },
  }, 20);
  assert.deepEqual(calls, ["hold"]);
  firstLayout();
  assert.deepEqual(calls, ["hold", "hide"]);
  await tick();
  firstLayout();
  t.mock.timers.tick(20);
  assert.deepEqual(calls, ["hold", "hide"]);
});

test("the watchdog retries a rejected or stalled first-layout bridge call", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const reject of [false, true]) {
    let attempts = 0;
    const firstLayout = startSplashHandoff(true, {
      hold: async () => {},
      hide: () => ++attempts === 1
        ? reject ? Promise.reject(new Error("bridge not yet ready")) : new Promise(() => {})
        : Promise.resolve(),
    }, 20);
    firstLayout();
    firstLayout();
    assert.equal(attempts, 1);
    await tick();
    t.mock.timers.tick(20);
    assert.equal(attempts, 2);
    await tick();
    t.mock.timers.tick(50);
    assert.equal(attempts, 2);
  }
});

test("late first layout retries a failed watchdog and web never touches the native bridge", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const bridge = {
    hold: async () => { calls.push("hold"); },
    hide: () => {
      calls.push("hide");
      if (calls.length === 2) throw new Error("bridge unavailable");
      return Promise.resolve();
    },
  };
  startSplashHandoff(false, bridge, 20)();
  t.mock.timers.tick(20);
  assert.deepEqual(calls, []);
  const firstLayout = startSplashHandoff(true, bridge, 20);
  t.mock.timers.tick(20);
  firstLayout();
  await tick();
  assert.deepEqual(calls, ["hold", "hide", "hide"]);
});

test("Expo retains New Architecture and the SDK54 Hermes default on both native platforms", () => {
  const config = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8")).expo;
  assert.equal(config.newArchEnabled, true);
  for (const choice of [config, config.ios, config.android]) {
    assert.ok(choice?.newArchEnabled === undefined || choice.newArchEnabled);
    assert.ok(choice?.jsEngine === undefined || choice.jsEngine === "hermes");
  }
});
