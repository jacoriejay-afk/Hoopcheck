import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("production exposes existing community and private cover clients",()=>{
 const env=JSON.parse(read("../eas.json")).build.production.env;
 for(const key of ["EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED","EXPO_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED","EXPO_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED","EXPO_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED"])assert.equal(env[key],"true");
});
test("profile cover shortcut is unconditional and reads owner scoped state",()=>{
 assert.match(read("../app/account.tsx"),/accessibilityLabel="Edit cover photo and appearance"/);
 assert.match(read("../app/account/edit.tsx"),/requestedSection==="cover"/);
 assert.match(read("../components/PrivateCoverPhoto.tsx"),/previous\?\.owner===owner\?previous:null/);
 assert.match(read("../components/PrivateCoverPhoto.tsx"),/event==="SIGNED_OUT"\|\|session\?\.user.id!==owner/);
});
