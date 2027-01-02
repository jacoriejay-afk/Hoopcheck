import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("the shared instant pressable drives feedback from press-in shared values", () => {
  const source = read("../components/InstantPressable.tsx");
  assert.match(source, /onPressIn=\{event => \{/);
  assert.match(source, /pressScale\.set\(withTiming\(scale, \{ duration: motion\.pressFeedback/);
  assert.match(source, /pressScale\.set\(withSpring\(1, motion\.spring\)\)/);
  assert.match(source, /useMotionSetting\(\)/);
  assert.match(source,/if \(!reduced && !disabled\) \{/);
  assert.match(source, /pressOpacity\.set\(reduced \? pressedOpacity : withTiming\(pressedOpacity/);
  const feed=read("../app/feed.tsx");
  assert.match(feed, /<InstantPressable key=\{value\} testID=\{`feed-tab-\$\{value\}`\} hapticKind="tab"/);
  const down=source.slice(source.indexOf("onPressIn={event"),source.indexOf("onPressOut={event"));
  const up=source.slice(source.indexOf("onPress={onPress ?"),source.indexOf("} : undefined}"));
  assert.doesNotMatch(down,/\bonPress\s*\(|\bhaptic\s*\(/);
  assert.match(up,/if \(disabled\) return;\s*if \(hapticKind\) haptic\(hapticKind\);\s*onPress\(event\);/);
  // No artificial press delays may creep into the shared primitive.
  assert.doesNotMatch(source, /delayPressIn|delayPressOut/);
});

test("court press feedback no longer waits for a press-state re-render", () => {
  const source = read("../components/CourtPress.tsx");
  assert.match(source, /pressOpacity\.set\(reduced \? \.72 : withTiming\(\.72/);
  assert.match(source, /pressScale\.set\(withTiming\(motion\.tabIconPress/);
  assert.doesNotMatch(source, /\(\{pressed\}\)=>/);
  assert.doesNotMatch(source, /transitionProperty/);
  assert.match(source,/selectionHaptic=true/);
  assert.match(source,/onPress=\{onPress \? event=>\{if\(disabled\)return;if\(selectionHaptic\)haptic\("tab"\);onPress\(event\);\}/);
});

test("the check primitive paints optimistically before connectivity and commit", () => {
  const source = read("../components/CheckButton.tsx");
  const toggle = source.slice(source.indexOf("async function toggle()"));
  const paint = toggle.indexOf("setDisplay(next)");
  const online = toggle.indexOf("await requireOnline()");
  const commit = toggle.indexOf("await commit(next.checked)");
  assert.ok(paint >= 0 && online > paint && commit > online,
    "optimistic setDisplay must precede requireOnline and the commit");
  assert.match(source, /onPressIn=\{\(\) => \{ if \(!reduced\) pressScale\.set/);
  // The button must stay pressable while a commit is in flight; the pending
  // ref guard, not the disabled prop, owns re-entry.
  assert.doesNotMatch(source, /disabled=\{busy\}/);
});

test("feed save flips the bookmark in the tap frame and rolls back on failure", () => {
  const feed = read("../app/feed.tsx");
  const start = feed.indexOf("save:${post.id}");
  const segment = feed.slice(start, start + 900);
  const paint = segment.indexOf("setSaved(previous => ({ ...previous, [post.id]: value }))");
  const network = segment.indexOf("await feedAction(");
  const rollback = segment.indexOf("[post.id]: !value");
  assert.ok(paint >= 0 && network > paint && rollback > network,
    "setSaved must precede the bookmark request and a revert must follow it");
});

test("comment checks flip optimistically when the prior state is known", () => {
  const source = read("../src/native/commentActions.ts");
  assert.match(source, /total:Math\.max\(0,row\.total\+\(row\.checked\?-1:1\)\)/);
  assert.match(source, /\[comment\]:row\}\}\)\);setFailure\(comment\)/);
});

test("feed comment and share actions use instant press feedback", () => {
  const feed = read("../app/feed.tsx");
  assert.match(feed, /<InstantPressable accessibilityRole="button" accessibilityLabel=\{feedCopy\("comments"\)\}/);
  assert.match(feed, /<InstantPressable accessibilityRole="button" accessibilityLabel=\{ft\("Share"\)\}/);
});

test("iOS settles only the tab visuals while navigation remains synchronous", () => {
  const dock = read("../components/TabBar.tsx");
  assert.match(dock, /accessibilityRole="tab"/);
  assert.match(dock, /accessibilityState=\{\{selected:current(?:,busy:cameraBusy)?\}\}/);
  assert.match(dock, /router\.navigate\(mainDockRoutes\[item\.id\]\)/);
  assert.match(dock, /onPressIn=\{\(\)=>\{if\(animate\)scale.set\(withTiming/);
  assert.match(dock, /onPressOut=\{\(\)=>\{if\(animate\)scale.set\(withSpring/);
  assert.match(dock, /animate=\{Platform.OS==="ios"&&!reduced\}/);
  assert.match(dock, /if\(!animate\)\{cancelAnimation\(scale\);scale.set\(1\);\}/);
  assert.doesNotMatch(dock, /withSequence/);
});

test("notification rows get UI-thread opacity feedback and small actions get hit slop", () => {
  const notices = read("../app/notifications.tsx");
  assert.match(notices, /<InstantPressable accessibilityRole=\{path \? "link" : undefined\}/);
  assert.match(notices, /hitSlop=\{\{ top: 6, bottom: 6, left: 8, right: 8 \}\}/);
  const messages = read("../app/messages.tsx");
  assert.match(messages, /accessibilityLabel=\{ft\("Reply"\)\} disabled=\{sending\|\|offline\} onPress=\{\(\)=>replyTo\(item\)\} hitSlop=/);
});
