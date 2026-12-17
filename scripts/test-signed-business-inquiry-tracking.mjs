import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("existing native and web business screens use owner input and display authoritative status",()=>{
 const web=source("app/partners/page.tsx");
 const mobile=source("apps/mobile/app/account/business-opportunities.tsx");
 const component=source("components/SignedBusinessInquiryStatus.tsx");
 assert.match(web,/<SignedBusinessInquiryStatus revision=\{revision\}/);
 assert.match(mobile,/rpc\("my_business_inquiries"\).+abortSignal\(request.signal\)/);
 assert.match(mobile,/sameReviewSession\(session,after.data.session\)/);
 assert.match(component,/verified\(\)[\s\S]+rpc\("my_business_inquiries"\)[\s\S]+assertCurrentScope\(scope\)/);
 assert.doesNotMatch(web,/sponsor_inquiries"\).insert\([\s\S]+?\.select\(/);
});
test("admin status uses exact version receipt and does not send email",()=>{
 const component=source("components/SignedBusinessInquiryStatus.tsx");
 assert.match(source("app/admin/business-inquiries/page.tsx"),/<SignedBusinessInquiryStatus staff\s*\/>/);
 assert.match(component,/p_id:row.id,p_expected_updated_at:row.updated_at,p_status:next/);
 assert.match(component,/result\?\.id!==row.id\|\|result.inbox_status!==next/);
 assert.doesNotMatch(component,/sendEmail|mailto:/);
});
