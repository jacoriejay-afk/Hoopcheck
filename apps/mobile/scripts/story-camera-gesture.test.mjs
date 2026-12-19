import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {isGallerySwipe} from '../src/native/hoopCamGestures.ts';
const source=(name)=>readFileSync(new URL(name,import.meta.url),'utf8');
test('gallery opens only for a deliberate upward gesture and uses the guarded picker',()=>{
 assert.equal(isGallerySwipe(22,-82),true);
 for(const [x,y] of [[60,-80],[1,-71],[0,84],[NaN,-100],[0,-Infinity]])assert.equal(isGallerySwipe(x,y),false);
 const camera=source('../components/HoopCheckCamera.native.tsx');
 assert.match(camera,/if\(galleryEnabled&&isGallerySwipe\(dx,dy\)\).*(!busy&&!pendingVideo&&!audioPending).*pickFromGallery/);
 assert.match(camera,/galleryEnabled=!!onOpenGallery&&!verification&&!photoOnly&&!videoOnly/);
});
test('photo replay cannot advance the old timer and a drag keeps its initial direction',()=>{
 const viewer=source('../components/HoopStoryViewer.tsx');
 assert.match(viewer,/if\(video\|\|!ready\|\|!mayNavigate\(\)\)return;/);
 assert.match(viewer,/if\(replay===replayGeneration.current\)finish/);
 assert.match(viewer,/if\(replay!==replayGeneration.current\)return/);
 assert.match(viewer,/axis==="vertical"&&intent==="close"/);
 assert.match(viewer,/axis==="horizontal"&&\(intent==="next"\|\|intent==="previous"\)/);
 assert.match(viewer,/onPanResponderTerminate:\(\)=>\{lockedAxis.current=null;resetDrag/);
});

test('the signed profile plus opens HoopCam directly without adding a second Stories rail',()=>{
 const profile=source('../app/account.tsx');
 assert.match(profile,/photoStoriesEnabled&&activeScreen&&!offline&&account.features.canReadHoopFeed&&account.features.canWriteHoopFeed/);
 assert.match(profile,/testID="profile-create-story"[^\n]*pathname:"\/account\/highlight-camera",params:\{capture:"1",story:"1"\}/);
 assert.doesNotMatch(profile,/<HoopStoriesRail/);
});
