import assert from "node:assert/strict";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4HyX/P0qeAUIBACyuBeFeYT62AAAAAElFTkSuQmCC", "base64");
const validId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const commentAttachment = "/api/hoopfeed/comment-attachment";

/** Only used by the localhost browser fixture. Ambiguous acknowledgements must
 * never create a duplicate comment or an authorized image before confirmation. */
export function createCommentMediaReplay({baseURL, ownerToken, postId, parentId, commentId, onCommitted}) {
  if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) throw Error("Loopback only");
  for (const id of [postId,parentId,commentId]) assert.match(id,validId);
  let firstAttempt = null;
  let committed = false;
  const calls = {submit:0,presence:0,read:0,receipt:0};
  const caption = "Fixture attachment caption";

  async function intercept(route, url) {
    if (url.origin !== baseURL || ![commentAttachment,`${commentAttachment}/presence`,`${commentAttachment}/read`,`${commentAttachment}/receipt`].includes(url.pathname)) return false;
    const request = route.request();
    assert.equal(url.search,"");
    assert.equal(request.method(),"POST");
    assert.equal(request.headers().authorization,`Bearer ${ownerToken}`);
    if (url.pathname === commentAttachment) {
      const body=request.postDataBuffer();
      const type=request.headers()["content-type"]??"";
      assert.match(type,/^multipart\/form-data;.*boundary=/i);
      assert.ok(body && body.length <= 2 * 1024 * 1024 + 32768);
      const fields=await new Response(body,{headers:{"content-type":type}}).formData();
      assert.deepEqual([...fields.keys()].sort(),["file","kind","parentId","postId","requestId","text"].sort());
      const attempt = fields.get("requestId");
      assert.match(attempt,validId);
      assert.equal(fields.get("postId"),postId);
      assert.equal(fields.get("parentId"),parentId);
      assert.equal(fields.get("kind"),"photo");
      assert.equal(fields.get("text"),caption);
      const file=fields.get("file");
      assert.equal(file.type,"image/png");
      assert.deepEqual(Buffer.from(await file.arrayBuffer()),png);
      calls.submit++;
      if (calls.submit===1) {
        firstAttempt = attempt;
        await route.fulfill({status:409,json:{status:"pending"}});
      } else {
        assert.equal(calls.submit,2,"No third publication request");
        assert.equal(attempt,firstAttempt,"Retry must reuse the exact request ID");
        committed = true;
        onCommitted();
        await route.fulfill({status:200,json:{status:"committed",commentId}});
      }
      return true;
    }
    const data=request.postDataJSON();
    if(url.pathname.endsWith("/receipt")){
      assert.deepEqual(data,{postId,parentId,requestId:firstAttempt});
      calls.receipt++;
      if(calls.receipt===1){await route.fulfill({json:{status:"pending"}});}
      else{
        assert.equal(calls.receipt,2);
        committed=true;onCommitted();
        await route.fulfill({json:{status:"committed",commentId}});
      }
      return true;
    }
    if (url.pathname.endsWith("/presence")) {
      calls.presence++;
      assert.deepEqual(Object.keys(data).sort(),["commentIds","postId"]);
      assert.equal(data.postId,postId);
      assert.ok(Array.isArray(data.commentIds)&&data.commentIds.length<=100&&data.commentIds.every(v=>v===parentId||committed&&v===commentId));
      await route.fulfill({json:{commentIds:committed&&data.commentIds.includes(commentId)?[commentId]:[]}});
      return true;
    }
    calls.read++;
    assert.ok(committed,"No protected image read until the comment has an accepted binding");
    assert.deepEqual(data,{postId,commentId});
    await route.fulfill({status:200,contentType:"image/png",headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","content-length":String(png.length)},body:png});
    return true;
  }

  async function checkReplay(page) {
    const picker=page.getByLabel("Comment attachment",{exact:true});
    await picker.selectOption("photo");
    await page.locator('.hc-feed-comment-form input[type="file"]').setInputFiles({name:"fixture-photo.png",mimeType:"image/png",buffer:png});
    const text=page.getByRole("textbox",{name:"Write a comment with attachment",exact:true});
    await text.fill(caption);
    await page.getByRole("button",{name:"Send with attachment",exact:true}).click();
    const retry=page.getByRole("button",{name:"Check again",exact:true});
    await retry.waitFor();
    assert.equal(await text.inputValue(),caption,"Ambiguous result keeps the exact draft");
    assert.deepEqual([calls.submit,calls.read],[1,0],"Pending media creates no public read");
    const dialog=page.getByRole("dialog",{name:"Comments",exact:true});
    await dialog.getByRole("button",{name:"Close",exact:true}).click();
    await dialog.waitFor({state:"hidden"});
    await page.getByRole("button",{name:/^View (?:[0-9]+ )?comments$/}).click();
    await retry.waitFor();
    assert.equal(await text.inputValue(),caption,"Closing comments must retain the exact pending caption");
    assert.deepEqual([calls.submit,calls.read],[1,0],"Restoring must not send or read anything");
    await page.reload();
    await page.getByRole("button",{name:/^View (?:[0-9]+ )?comments$/}).click();
    const check=dialog.getByRole("button",{name:"Check attachment status",exact:true});
    await check.waitFor();
    assert.deepEqual([calls.submit,calls.read,calls.receipt],[1,0,0],"Restart restores only an opaque ID and sends no request");
    await check.click();
    await page.waitForFunction(()=>!!Array.from(document.querySelectorAll("button")).find(button=>button.textContent==="Check attachment status"&&!button.disabled));
    assert.deepEqual([calls.submit,calls.read,calls.receipt],[1,0,1]);
    await check.click();
    await page.getByText(caption,{exact:true}).first().waitFor();
    assert.equal(calls.submit,1,"Restart recovery does not upload again");
    assert.equal(calls.receipt,2,"Only two manual status checks");
    assert.ok(committed);
    assert.equal(calls.read,0,"Published media still requires an explicit request");
    await page.getByRole("button",{name:"View attachment",exact:true}).click();
    const attachment=page.getByRole("img",{name:"Comment attachment",exact:true});
    await attachment.waitFor();
    await attachment.evaluate(image=>image.decode());
    assert.equal(await attachment.evaluate(image=>image.naturalWidth),2);
    assert.equal(await attachment.getAttribute("src"),"data:image/png;base64,"+png.toString("base64"),"Display only the bounded authorized bytes, never a provider URL");
    assert.equal(calls.read,1,"Exactly one caller-scoped read");
    await page.getByRole("button",{name:"Close attachment",exact:true}).click();
    await attachment.waitFor({state:"hidden"});
  }

  return {intercept,checkReplay,calls,caption};
}
