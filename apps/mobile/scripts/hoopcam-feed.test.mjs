import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("HoopCam feed composer explicitly uses only the verified branded receipt and existing moderated publication",()=>{
 const ui=read("../components/PrivateVideoCapture.tsx"),publisher=read("../components/HoopCamFeedPublisher.tsx"),bridge=read("../src/native/highlightExport.ts");
 assert.match(ui,/canWriteFeed&&publicationReceiptsEnabled/);
 assert.match(ui,/receipt!==brandedRef.current/);
 assert.match(ui,/await privateHighlightPublicationVideo/);
 assert.match(publisher,/auth.video.uri===receipt.sourceUri/);
 assert.match(publisher,/sendWithPublicationReceipt\(owner/);
 assert.match(publisher,/publishMediaPost\(origin/);
 assert.match(publisher,/await verified\(\)/);
 assert.doesNotMatch(publisher,/chooseVideo|captureVideo|ImagePicker/);
 assert.match(bridge,/trustedReceipts.get\(receipt\)!==owner/);
});
