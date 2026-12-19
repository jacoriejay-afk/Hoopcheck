import assert from "node:assert/strict";
import { test } from "node:test";
import {clubCommentTarget,clubCommentUrl,exactClubComment} from "../lib/social/club-comment-link.ts";

const team="11111111-1111-1111-1111-111111111111";
const post="22222222-2222-2222-2222-222222222222";
const comment="33333333-3333-3333-3333-333333333333";

test("club comment sharing sends only validated resource IDs to first-party route",()=>{
  assert.equal(clubCommentUrl(team,post,comment),`https://hoopcheck.online/team-hub/groups/${team}?post=${post}&comment=${comment}`);
  assert.equal(clubCommentUrl("../secret",post,comment),null);
  assert.equal(clubCommentTarget([post],comment),null);
  assert.equal(clubCommentTarget(post,comment+"#payload"),null);
});
test("exact receipt rejects different posts, comments and duplicate rows",()=>{
  const privateRow={id:comment,post_id:post,body:"Membership-only text"};
  assert.equal(exactClubComment([privateRow],team,comment),null);
  assert.equal(exactClubComment([privateRow],post,team),null);
  assert.equal(exactClubComment([privateRow,privateRow],post,comment),null);
  assert.equal(exactClubComment([privateRow],post,comment)?.body,privateRow.body);
});
