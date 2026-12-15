import { createHash, createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
const id = process.env.MUX_TOKEN_ID?.trim();
const secret = process.env.MUX_TOKEN_SECRET?.trim();
const fail = message => { throw new Error(message); };
if (!id || !secret) fail('Missing isolated credentials.');
const kid = process.env.MUX_SIGNING_KEY_ID?.trim();
const pem = process.env.MUX_SIGNING_PRIVATE_KEY?.trim();
if (!kid || !/^[A-Za-z0-9_-]{8,120}$/.test(kid) || !pem) fail('Missing Mux Test signing credentials; no upload attempted.');
let signingKey;
try {
  signingKey = createPrivateKey(pem.includes('-----BEGIN') ? pem.replaceAll('\\n', '\n') : Buffer.from(pem, 'base64'));
} catch {
  fail('Invalid Mux Test signing key format; no upload attempted.');
}
if (signingKey.asymmetricKeyType !== 'rsa' || (signingKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) fail('Unsupported Mux signing key; no upload attempted.');
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
function playbackToken(id, exp) {
  const payload = encode({ alg: 'RS256', typ: 'JWT', kid }) + '.' + encode({ sub: id, aud: 'v', exp, kid });
  return payload + '.' + sign('RSA-SHA256', Buffer.from(payload), signingKey).toString('base64url');
}
const bytes = readFileSync(new URL('./spoken-fixture.mp4', import.meta.url));
if (bytes.length !== 80989 || createHash('sha256').update(bytes).digest('hex') !== 'd50f5be2c7a4c72a5f5cb51e44294b46476b11782f71f8d6cab653542b620b51') fail('Unexpected spoken fixture.');
const auth = 'Basic ' + Buffer.from(id + ':' + secret).toString('base64');
const request = (url, opts = {}) => fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(10000) });
async function mux(path, opts = {}, expected = 200) {
  const r = await request('https://api.mux.com/' + path, { ...opts, headers: { Authorization: auth, 'Content-Type': 'application/json' } });
  if (r.status !== expected) fail('Mux returned HTTP ' + r.status + '; no write retry.');
  return expected === 204 || expected === 404 ? null : (await r.json()).data;
}
const validID = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,255}$/.test(value);
const me = await mux('system/v1/whoami').catch(error => {
  fail('Read-only Mux identity check failed (no upload attempted): ' + error.message);
});
if (me.organization_name !== 'HoopCheck' || me.environment_name !== 'HoopCheck Test' || me.environment_type !== 'development') fail('Wrong environment: no writes attempted.');
const upload = await mux('video/v1/uploads', { method: 'POST', body: JSON.stringify({
  test: true, timeout: 120, new_asset_settings: {
    test: true, video_quality: 'basic', playback_policies: ['signed'],
    inputs: [{ generated_subtitles: [{ language_code: 'en', passthrough: 'hoopcheck-spoken-smoke' }] }],
  },
}) }, 201);
if (upload.test !== true || !validID(upload.id)) fail('No explicit test receipt: no file transferred.');
const url = new URL(upload.url);
const safePath = /^\/(?:video-storage-[a-z0-9-]+-uploads|mux-direct-upload[a-z0-9-]*)\//;
// Mux documents both its own transport domains and a legacy Google Storage endpoint.
const providerHTTPSHost = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+mux\.com$/;
const allowedTransport = providerHTTPSHost.test(url.hostname) ||
  (url.hostname === 'storage.googleapis.com' && safePath.test(url.pathname));
if (url.protocol !== 'https:' || !allowedTransport || url.port || url.username || url.password || url.hash || url.pathname === '/') fail('Unrecognized Mux storage URL: no file transferred.');
const sent = await request(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: bytes });
if (!sent.ok) fail('Direct transfer did not acknowledge success. No retry.');
let assetID;
for (let i = 0; i < 12; i++) {
  const receipt = await mux('video/v1/uploads/' + upload.id);
  if (receipt.id !== upload.id || receipt.test !== true) fail('Mismatched upload receipt.');
  if (receipt.status === 'asset_created' && validID(receipt.asset_id)) { assetID = receipt.asset_id; break; }
  if (receipt.status !== 'waiting') fail('Unexpected upload state; no retry.');
  await wait(3500);
}
if (!assetID) fail('No asset receipt yet. A test asset, if created, expires automatically.');
let exactTestAsset = false;
try {
  let asset;
  for (let i = 0; i < 15; i++) {
    asset = await mux('video/v1/assets/' + assetID);
    if (asset.id !== assetID || asset.test !== true) {
      exactTestAsset = false;
      fail('Mismatched asset receipt: deletion blocked.');
    }
    exactTestAsset = true;
    if (asset.status === 'ready') break;
    if (asset.status !== 'preparing') fail('Unexpected test asset processing state.');
    await wait(3500);
  }
  if (asset.status !== 'ready' || asset.playback_ids?.length !== 1 || asset.playback_ids[0].policy !== 'signed' || !validID(asset.playback_ids[0].id)) fail('Ready signed test asset not confirmed.');
  const unauth = await request('https://stream.mux.com/' + asset.playback_ids[0].id + '.m3u8');
  if (![401, 403].includes(unauth.status)) fail('Unsigned playback denial not proved (HTTP ' + unauth.status + ').');
  const playbackId = asset.playback_ids[0].id;
  const playback = 'https://stream.mux.com/' + playbackId + '.m3u8';
  const now = Math.floor(Date.now() / 1000);
  const allowed = await request(playback + '?token=' + playbackToken(playbackId, now + 90));
  if (!allowed.ok || !(await allowed.text()).trimStart().startsWith('#EXTM3U')) fail('Valid signed HLS playlist not verified (HTTP ' + allowed.status + ').');
  const expired = await request(playback + '?token=' + playbackToken(playbackId, now - 3600));
  if (![401,403].includes(expired.status)) fail('Expired signed playback denial not verified (HTTP ' + expired.status + ').');
  console.log('HoopCheck Test: valid signed HLS playlist retrieved; unsigned and expired access denied.');
  for (let i = 0; i < 16; i++) {
    asset = await mux('video/v1/assets/' + assetID);
    if (asset.id !== assetID || asset.test !== true) {
      exactTestAsset = false;
      fail('Mismatched caption asset receipt: no further operation.');
    }
    const track = asset.tracks?.find(t => t.type === 'text' && t.text_type === 'subtitles' &&
      t.text_source === 'generated_vod' && t.passthrough === 'hoopcheck-spoken-smoke');
    if (track?.status === 'ready' && validID(track.id)) {
      const signed = await request('https://stream.mux.com/' + playbackId + '/text/' + track.id + '.txt?token=' +
        playbackToken(playbackId, Math.floor(Date.now()/1000)+90)).catch(() => fail('Signed transcript transport failed.'));
      if (!signed.ok || !/basketball/i.test(await signed.text())) fail('Expected speech was not confirmed.');
      console.log('HoopCheck Test: generated caption track and expected spoken words verified.');
      break;
    }
    if (i === 15 || ['errored','skipped','deleted'].includes(track?.status)) fail('Generated captions did not become ready.');
    await wait(3500);
  }
} finally {
  if (exactTestAsset) {
    await mux('video/v1/assets/' + assetID, { method: 'DELETE' }, 204);
    await mux('video/v1/assets/' + assetID, {}, 404);
    console.log('Test asset deletion confirmed.');
  }
}
