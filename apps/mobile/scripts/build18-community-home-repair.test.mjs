import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read = path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Home offers quick access and keeps Search directories and collapses duplicate account support links",()=>{
 const home=read("../app/dashboard.tsx");
 assert.doesNotMatch(home,/<ExploreLinks/);
 assert.match(home,/<ReferenceCategories grid \/>/);
 assert.match(read("../app/search.tsx"),/<ReferenceCategories directory \/>/);
 assert.match(home,/accessibilityLabel="Explore basketball directories"/);
 assert.match(home,/\[supportExpanded, setSupportExpanded\] = useState\(false\)/);
 assert.match(home,/supportExpanded \? <><View/);
 assert.match(read("../app/search.tsx"),/<ExploreLinks compact hideCoreDirectories \/>/);
});
test("Share is a single scoped modal outside the virtualized list",()=>{
 const feed=read("../app/feed.tsx");
 assert.equal((feed.match(/<FeedSharePanel /g)||[]).length,1);
 assert.ok(feed.indexOf("<FeedSharePanel ")>feed.indexOf("ListFooterComponent="));
 assert.match(feed,/sharePanel\?\.scope === scope \? displayPosts\.find/);
 assert.match(feed,/focused && canRead && blocksVerified/);
 assert.match(feed,/shareAccess\.current\?\.scope===scope/);
 assert.match(feed,/setSharePanel\(null\); setPostMenu\(null\)/);
 assert.match(feed,/onRequestClose=\{\(\)=>setSharePanel\(null\)\}/);
});
test("Only confirmed publication closes the composer, preserving a newer draft",()=>{
 const feed=read("../app/feed.tsx");
 assert.match(feed,/draftSnapshot\.current\.draft !== text/);
 assert.match(feed,/draftSnapshot\.current\.location !== postedLocation/);
 assert.match(feed,/closePublishedComposer\(text, location\);\s*setDraft\(current => current === text \? "" : current\)/);
 assert.match(feed,/onPublished=\{async postId => \{ closePublishedComposer\(draft, location\)/);
});

test("the directory uses a single flat index and preserves actionable result rows",()=>{
 const search=read("../app/search.tsx");
 const reference=read("../components/ReferenceCourt.tsx");
 assert.match(reference,/testID=\{directory \? "search-directory-index"/);
 assert.match(reference,/<DirectoryJerseyBadge icon=\{item.icon\}/);
 assert.match(reference,/pathname: "\/teams", params: \{ view: "reviews" \}/);
 assert.match(search,/testID="directory-search-result"/);
 assert.match(search,/searchResultPath\(group.kind, row.id\)/);
 assert.match(search,/accessibilityState=\{\{disabled:!path\}\}/);
 assert.doesNotMatch(search,/<GlassCard/);
});
