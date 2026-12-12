import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameEvidenceSession, safeExternalEvidenceUrl, evidenceDownloadName } from '../../../lib/security/evidence-download.ts';

const owner = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const sid = '55555555-5555-4555-8555-555555555555', otherSid = '66666666-6666-4666-8666-666666666666';
const jwt = (session_id, serial = 0) => 'header.' + Buffer.from(JSON.stringify({ session_id, serial })).toString('base64url') + '.fixture';
const session = (token, id = owner) => ({ access_token: token, user: { id } });

test('staff evidence downloads stay bound to the initiating session across token rotation', () => {
  const before = session(jwt(sid, 0));
  assert.equal(sameEvidenceSession(before, session(jwt(sid, 0))), true);
  assert.equal(sameEvidenceSession(before, session(jwt(sid, 1))), true);
});

test('staff evidence downloads reject replacement sessions, foreign accounts and unprovable rotation', () => {
  const before = session(jwt(sid, 0));
  assert.equal(sameEvidenceSession(before, session(jwt(otherSid, 1))), false);
  assert.equal(sameEvidenceSession(before, session(jwt(sid, 1), other)), false);
  assert.equal(sameEvidenceSession(session('legacy-a'), session('legacy-b')), false);
  assert.equal(sameEvidenceSession(before, null), false);
  assert.equal(sameEvidenceSession(null, session(jwt(sid, 0))), false);
});

test('evidence URL and download-name guards keep their existing shape', () => {
  assert.equal(safeExternalEvidenceUrl('https://files.example/evidence.pdf'), 'https://files.example/evidence.pdf');
  assert.equal(safeExternalEvidenceUrl('http://files.example/evidence.pdf'), null);
  assert.equal(safeExternalEvidenceUrl('https://user:pass@files.example/evidence.pdf'), null);
  assert.equal(safeExternalEvidenceUrl(null), null);
  assert.equal(evidenceDownloadName('folder/report.PDF'), 'hoopcheck-evidence.pdf');
  assert.equal(evidenceDownloadName('folder/photo.jpeg'), 'hoopcheck-evidence.jpg');
  assert.equal(evidenceDownloadName('folder/unknown.bin'), 'hoopcheck-evidence.bin');
});
