import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("Account refreshes verified own appearance on return from edit and manual refresh", () => {
  const account = read("../app/account.tsx");
  assert.match(account, /const activeScreen=useActiveScreen\(\)/);
  assert.match(account, /if \(!activeScreen\) return/);
  assert.match(account, /readOwnAppearance\(supabase, uid\)/);
  assert.match(account, /if \(active\) setAppearance\(\{ owner: uid, value \}\)/);
  assert.match(account, /\[account\?\.user\.id, activeScreen, appearanceRevision\]/);
  assert.match(account, /retry\(\);setAppearanceRevision\(value=>value\+1\)/);
  assert.match(account, /appearance\?\.owner===account\?\.user\.id\?appearance\?\.value/);
  assert.match(account, /identity\?\.owner === account\?\.user\.id/);
  assert.match(account, /ownIdentity\?\.avatarUrl/);
  assert.match(account, /profile.data.avatar_moderation_status === "approved"/);
  assert.match(account, /controller\.abort\(\)/);
});
test("Preset cover stays private to verified owner and is not added to public RPC", () => {
  const editor = read("../app/account/edit.tsx");
  const client = read("../src/native/profileEditor.ts");
  const publicReader = read("../src/native/playerProfiles.ts");
  assert.match(editor, /Member appearance only. This doesn’t change your public player profile/);
  assert.match(editor, /Edit member cover and style/); assert.match(read("../app/_layout.tsx"), /name="account\/edit" options=\{\{ title: "Edit profile"/);
  assert.match(client, /data\.user\?\.id !== userId/);
  assert.match(client, /return profileCover\(data\.user\.user_metadata\?\.hoopcheck_profile_cover\)/);
  assert.doesNotMatch(publicReader, /hoopcheck_profile_cover|user_metadata/);
});

test("Primary profile actions stay ahead of asynchronously loaded appearance and activity rows", () => {
  const account = read("../app/account.tsx");
  const edit = account.indexOf('accessibilityLabel={nativeNavigationText(language,"Edit profile")}');
  const view = account.indexOf('accessibilityLabel="View my profile"');
  assert.ok(edit >= 0 && view > edit);
  // The approved profile hero puts the cover and avatar above its actions.
  for (const marker of ['accessibilityLabel="Edit cover photo and appearance"', '<ProfileAvatar deferFallback size={ownAppearance?.layout===', '<FoundingMemberBadge key=']) {
    assert.ok(account.indexOf(marker)>=0 && account.indexOf(marker)<edit, marker+" belongs in the profile hero");
  }
  for (const marker of ['{stats?.owner===account.user.id&&activeScreen', '{ownIdentity?.available && !ownIdentity.username ?']) {
    assert.ok(account.indexOf(marker) > view, marker + " must not move the primary action row");
  }
  assert.match(account, /accessibilityLabel=\{nativeNavigationText\(language,"Edit profile"\)\} onPress=\{\(\)=>router\.push\("\/account\/edit"\)\}/);
});


test("Profile editor organizes role-scoped fields without exposing private visibility controls", () => {
  const editor = read("../app/account/edit.tsx");
  const markers = ['>Profile details</Text>', 'fold("Who can see your profile?"', 'fold("Basketball career"', 'fold("Basketball interests"'];
  let previous = -1;
  for (const marker of markers) {
    const next = editor.indexOf(marker);
    assert.ok(next > previous, marker + " must appear in the organized editor");
    previous = next;
  }
  assert.match(editor, /profile\.account_type==="player"\?fold\("Basketball career"/);
  assert.match(editor, /profile\.account_type==="coach"\?fold\("Coaching career"/);
  assert.match(editor, /fold\("Who can see your profile\?",<>/);
  assert.match(editor, /privateProfileRole\(profile\.account_type\).*?Your account uses a private profile/);
  assert.match(editor, /ProfilePhotoEditor[^\n]+userId=\{uid\} enabled=\{!pending&&!coverBusy\}/);
});
