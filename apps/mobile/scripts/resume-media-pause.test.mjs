import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Owner spec (Dec 25, 2026): Reels and Stories resume PAUSED on the same item
// after a real background episode; playback restarts only from the viewer's
// own controls. These pins keep the play branch suppressed on the
// background -> active transition in both viewers.
test("the Reel player latches a background episode and returns paused",()=>{
  const reels=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
  assert.match(reels,/const backgroundedRef=useRef\(false\);/);
  assert.match(reels,/if \(state === "background"\) \{ backgroundedRef\.current = true; synchronize\(\); return; \}/);
  assert.match(reels,/if \(state === "active" && backgroundedRef\.current\) \{\s*backgroundedRef\.current = false;[\s\S]*?if \(playing\) setPlaying\(false\); else silence\(\);/);
});

test("the Story viewer latches a background episode and returns paused",()=>{
  const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
  assert.match(viewer,/backgrounded=useRef\(false\)/);
  assert.match(viewer,/if\(state==="background"\)backgrounded\.current=true;/);
  assert.match(viewer,/backgrounded\.current=false;setPaused\(true\);/);
});
