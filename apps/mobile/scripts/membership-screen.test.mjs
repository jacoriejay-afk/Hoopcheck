import { ordinaryRawEffects, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import { VOLUME01_MEMBERSHIP_COPY } from "../../../lib/rewards/volume01-membership-copy.ts";
import {suspendForegroundHomeReset} from "../src/native/foregroundReturn.ts";
import {signupMembershipNext} from "../src/native/signup-membership.ts";
import {membershipAccessText} from "../../../lib/mobile-copy/membership-access-copy.ts";
import {accountStatusText} from "../../../lib/mobile-copy/account-status-copy.ts";
import {billingNoticeText} from "../../../lib/mobile-copy/billing-status-copy.ts";
import {playReceiptTier} from "../../../lib/billing/membership.ts";
import {APPLE_PRODUCTS, appleProduct} from "../../../lib/billing/apple-products.ts";
import {launchAccountText,launchPurchaseText} from "../../../lib/mobile-copy/launch-account-copy.ts";
import {billingDisclosure} from "../../../lib/billing/regional-display.ts";
import {nativeFeatureText} from "../src/native/featureCopy.ts";
import {nativeText,nativeDirection} from "../src/native/languageCopy.ts";
import {formatNativeDate} from "../src/native/languageFormat.ts";
import assert from 'node:assert/strict';import {test}from'node:test';import{readFileSync}from'node:fs';import{createRequire}from'node:module';import vm from'node:vm';import ts from'typescript';import React from'react';import{act,create}from'react-test-renderer';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;const require=createRequire(import.meta.url),owner='11111111-1111-4111-8111-111111111111';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const product={id:'hoopcheck.pro.monthly',title:'Pro',displayPrice:'5,99 €',price:'5.99',currency:'EUR',groupID:'8000',months:1,trialDays:0,appleIntroEligible:false};
const words=tree=>{const text=value=>value==null?"":typeof value==="string"?value:Array.isArray(value)?value.map(text).join(""):text(value.children);return text(tree.toJSON());};
function fixture({language='en',platform='ios',theme='light',role='player',eligibility='ineligible',restoreError=false,storeSupported=true,preparePending,purchasePending,catalogResponses,exitFeedback=false,dev=false,playDiagnostic=false,playPending,playRuntimeEnabled=false,playMode="signed_sandbox",membershipProvider="apple",playResults=[],playLaunch="launched",routeParams={},careerEnabled=false}={}){
 let background;const calls=[],catalogCalls=[];const state={security:{owner,phase:'ready'},account:{user:{id:owner,accountType:role},tier:'free',hasPaidMembership:false}};
 const subscription={plan:'pro',status:'active',access_status:'pro',provider:membershipProvider,current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,billing_interval:'month'};
 const store={supported:storeSupported,membership:async()=>{calls.push(['membership']);return subscription;},catalog:async()=>{catalogCalls.push('apple');return catalogResponses?.shift()??({products:role==='fan'?[]:[product],canPurchase:role!=='fan',reason:'No new fan products'});},prepare:async value=>preparePending?.promise??{product:value,hasTrial:eligibility==='eligible',trialEligibility:eligibility,owner},purchase:async value=>{calls.push(['purchase',value]);return purchasePending?.promise??'pending';},restore:async()=>{calls.push(['restore']);if(restoreError)throw Error('private-store-diagnostic: fixture only');return{restored:1,foreign:0,failed:0};},manage:async()=>{calls.push(['manage']);}};
 const color=theme==='dark'?'#101010':'#ffffff';const exports={};const code=ts.transpileModule(readFileSync(new URL('../app/membership.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const playRuntime={mode:playMode,available:()=>playRuntimeEnabled,invalidate(){},foreground:async()=>playResults.shift()??{verified:0,pending:0,failed:0},subscribe:()=>({remove(){}}),prepare:async row=>{calls.push(["playPrepare",row]);return true;},launch:async()=>{calls.push(["playLaunch"]);return playLaunch;}};
 const stubs={'../../../lib/rewards/volume01-membership-copy':{VOLUME01_MEMBERSHIP_COPY},'../components/RoleBundleWorkspace':{RoleBundleWorkspace:'RoleBundleWorkspace'},'../src/native/useForegroundHomeResetProtection':{useForegroundHomeResetProtection:protect=>React.useEffect(()=>protect?suspendForegroundHomeReset():undefined,[protect])},'../components/AppText':{AppText:'Text'},'../src/native/careerClaims':{nativeCareerClaimsEnabled:careerEnabled},'../src/native/signup-membership':{signupMembershipNext},'../../../lib/mobile-copy/membership-access-copy':{membershipAccessText},'../../../lib/mobile-copy/account-status-copy':{accountStatusText},'../../../lib/mobile-copy/billing-status-copy':{billingNoticeText},'../../../lib/billing/membership':{playReceiptTier},'../components/OrangeIdentityHeader':{orangeIdentity:{header:'#F54B0B',lightBackground:'#FCF6EF',headerInk:'#FFFFFF'}},'../components/CourtsideHeroLight':{CourtsideHeroLight:'CourtsideHeroLight'},'../../../lib/mobile-copy/launch-account-copy':{launchAccountText,launchPurchaseText},'../../../lib/billing/regional-display':{billingDisclosure},'../src/native/NativeLanguageProvider':{useNativeLanguage:()=>({language})},'../src/native/featureCopy':{nativeFeatureText},'../src/native/languageCopy':{nativeText,nativeDirection},'../src/native/languageFormat':{formatNativeDate},'../src/native/usePlayMembershipRuntime':{usePlayMembershipRuntime:()=>playRuntime},'../modules/hoopcheck-play-billing':{playReadOnlyNative:{queryCatalog:async()=>{catalogCalls.push('play');return playPending?.promise??[{productId:'hoopcheck.pro',basePlanId:'monthly',displayPrice:'5,99 €'},{productId:'hoopcheck.premium',basePlanId:'annual',displayPrice:'99,99 €'}];}}},'../../../lib/billing/play-catalog':{parsePlayCatalog:v=>v},'../../../lib/billing/play-products':{playProduct:(id,base)=>({plan:id==='hoopcheck.premium'?'premium':'pro',months:base==='annual'?12:1}),canPurchasePlayProduct:(role,p)=>role==='player'||p.plan==='premium'},'../components/MembershipExitFeedback':{MembershipExitFeedback:'MembershipExitFeedback'},'../components/MembershipPreview':{MembershipPreview:'MembershipPreview'},'../components/Motion':{Reveal:'Reveal'},'react-native':{Platform:{OS:platform},AppState:{addEventListener:(_,fn)=>{background=fn;return{remove(){}};}},Linking:{openURL:async()=>{}},ScrollView:'ScrollView',Text:'Text',View:'View',Pressable:'Pressable'},'expo-router':{useFocusEffect:callback=>React.useEffect(callback,[callback]),useLocalSearchParams:()=>routeParams,useRouter:()=>({push:target=>calls.push(['navigate',target]),replace:target=>calls.push(['replace',target])})},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'../src/primitives':{Button:'Button',GlassCard:'GlassCard'},'../src/theme':{useEntryTheme:()=>({dark:theme==='dark',background:color,foreground:theme==='dark'?'#ffffff':'#101010',muted:'#777777',button:'#FF5A1F',border:theme==='dark'?'#354354':'#D5D7D5',entityHero:{background:'#111827',ink:'#FFFFFF',muted:'#E5E7EB'},radius:{hero:16,card:17,control:22},spacing:{xs:4,sm:8,md:12,lg:16,xl:24,xxl:32},surface:color,accentSurface:'#FFEEE3',accent:'#AF4218',type:{display:{fontSize:36,lineHeight:38},section:{fontSize:17}}})},'../src/native/useNativeAccount':{useNativeAccount:()=>({account:state.account,retry:()=>calls.push(['refresh'])})},'../src/native/mfa':{useMfaSession:()=>state.security},'../src/native/storekit':{useStoreKit:()=>store},'../../../lib/billing/apple-products':{appleProduct}};
 vm.runInNewContext(code,{exports,Date,Error,__DEV__:dev,process:{env:{EXPO_PUBLIC_HOOPCHECK_PLAY_CATALOG_DIAGNOSTIC:playDiagnostic?'true':'false',EXPO_PUBLIC_HOOPCHECK_EXIT_FEEDBACK_ENABLED:exitFeedback?'true':'false'}},require:id=>isRawEffectModule(id)?ordinaryRawEffects:Object.hasOwn(stubs,id)?stubs[id]:require(id)});
 return{Screen:exports.default,state,calls,catalogCalls,background:value=>background(value),color};
}
async function render(f){let tree;await act(async()=>{tree=create(React.createElement(f.Screen));});return tree;}
async function click(tree,name){const button=tree.root.findAllByType('Button').find(v=>typeof v.props.children==='string'&&v.props.children===name);assert.ok(button,'Missing button '+name);await act(async()=>button.props.onPress());}
test('real membership screen renders localized prices, review controls and both themes without another modal',async()=>{
 for(const theme of ['light','dark']){const f=fixture({theme}),tree=await render(f);assert.match(words(tree),/5,99 €/);assert.match(words(tree),/Review Pro/);assert.match(words(tree),/No separate Volume 01 purchase/);assert.equal(tree.root.findByType('SafeAreaView').props.style.backgroundColor,f.color);assert.equal(tree.root.findAllByType('Modal').length,0);assert.equal(tree.root.findAllByType('Reveal').length,1);await click(tree,'Review Pro');assert.match(words(tree),/5,99 € every month\. No free trial\./);assert.ok(words(tree).includes(launchAccountText('en','appleRenewal')));assert.doesNotMatch(words(tree),/A trial is available only once per user|7 days free/);assert.equal(tree.root.findAllByType('Button').some(b=>b.props.children==='Start 7-day free trial'),false);await click(tree,'Subscribe for 5,99 € / month');assert.match(words(tree),/waiting for approval/);assert.equal(f.calls.filter(c=>c[0]==='purchase').length,1);await act(async()=>tree.unmount());}
});
test('unverified eligibility is an explicit full-price confirmation with no free-trial button',async()=>{
 const f=fixture({eligibility:'unverified'}),tree=await render(f);await click(tree,'Review Pro');assert.match(words(tree),/No free trial/);assert.match(words(tree),/regular price without a free trial/);assert.equal(tree.root.findAllByType('Button').some(b=>b.props.children==='Start 7-day free trial'),false);await click(tree,'Subscribe for 5,99 € / month');assert.equal(f.calls.filter(c=>c[0]==='purchase').length,1);await act(async()=>tree.unmount());
});
test('backgrounding clears a prepared quote and returning to the screen requires review again',async()=>{
 const f=fixture(),tree=await render(f);await click(tree,'Review Pro');await act(async()=>f.background('background'));assert.doesNotMatch(words(tree),/Confirm your membership/);assert.match(words(tree),/Review Pro/);await act(async()=>tree.unmount());
});
test('restore errors remain actionable and controls recover without granting access',async()=>{
 const f=fixture({restoreError:true}),tree=await render(f);await click(tree,'Restore purchases');assert.match(words(tree),/Restore could not be verified/);assert.doesNotMatch(words(tree),/private-store-diagnostic/);assert.equal(tree.root.findAllByType('Button').find(b=>b.props.children==='Restore purchases').props.disabled,false);assert.equal(f.calls.some(c=>c[0]==='refresh'),false);await act(async()=>tree.unmount());
});
test('Apple restore verifies and refreshes access without another storefront fetch',async()=>{
 const f=fixture({membershipProvider:"manual"}),tree=await render(f);
 assert.match(words(tree),/Your current access is granted by HoopCheck/);
 await click(tree,'Restore purchases');
 assert.match(words(tree),/Verified Apple purchases: 1/);
 assert.deepEqual(f.catalogCalls,['apple']);
 assert.equal(f.calls.filter(call=>call[0]==='membership').length,2);
 await act(async()=>tree.unmount());
});
test('fan accounts retain restore/manage controls without priced offers',async()=>{
 const f=fixture({role:'fan'}),tree=await render(f);assert.match(words(tree),/No paid fan products are offered/);assert.doesNotMatch(words(tree),/5,99 €/);await click(tree,'Restore purchases');assert.match(words(tree),/Verified Apple purchases: 1/);assert.equal(f.calls.filter(c=>c[0]==='refresh').length,0);await click(tree,'Manage Apple subscription');assert.ok(f.calls.some(c=>c[0]==='manage'));await act(async()=>tree.unmount());
});
test('an old account preparation cannot display a payment confirmation for the next account',async()=>{
 const pending=deferred(),f=fixture({preparePending:pending}),tree=await render(f);await click(tree,'Review Pro');f.state.security={owner:'22222222-2222-4222-8222-222222222222',phase:'ready'};f.state.account={...f.state.account,user:{...f.state.account.user,id:f.state.security.owner}};await act(async()=>tree.update(React.createElement(f.Screen)));await act(async()=>pending.resolve({product,hasTrial:true,trialEligibility:'eligible',owner}));assert.doesNotMatch(words(tree),/Confirm your membership/);await act(async()=>tree.unmount());
});

test('membership refresh clears a stale disabled notice in both themes',async()=>{
 for(const theme of ['light','dark']){
  const f=fixture({theme,catalogResponses:[{products:[],canPurchase:false,reason:'Purchases paused.'},{products:[product],canPurchase:true,reason:''}]}),tree=await render(f);
  assert.match(words(tree),/New membership offers are unavailable/);assert.doesNotMatch(words(tree),/Purchases paused/);
  await click(tree,'Refresh membership');
  assert.doesNotMatch(words(tree),/New membership offers are unavailable/);assert.match(words(tree),/Review Pro/);
  await act(async()=>tree.unmount());
 }
});

test('optional exit feedback cannot replace existing subscription controls',async()=>{
 for(const exitFeedback of [false,true]){
  const f=fixture({exitFeedback}),tree=await render(f);
  assert.equal(tree.root.findAllByType('MembershipExitFeedback').length,exitFeedback?1:0);
  assert.match(words(tree),/Manage Apple subscription/);assert.match(words(tree),/Restore purchases/);
  await click(tree,'Manage Apple subscription');assert.ok(f.calls.some(c=>c[0]==='manage'));
  await act(async()=>tree.unmount());
 }
});

test('membership policies open native screens without changing purchase state',async()=>{
 const f=fixture(),tree=await render(f);
 await click(tree,nativeText('en','terms'));await click(tree,nativeText('en','privacy'));
 assert.deepEqual(f.calls.filter(c=>c[0]==='navigate').map(c=>JSON.parse(JSON.stringify(c))),[['navigate',{pathname:'/legal',params:{document:'terms'}}],['navigate',{pathname:'/legal',params:{document:'privacy'}}]]);
 await act(async()=>tree.unmount());
});

test('Android shows existing access without Apple controls, external checkout, or unimplemented offers',async()=>{
 const f=fixture({platform:'android'}),tree=await render(f);assert.match(words(tree),/New Google Play purchases are not available/);assert.doesNotMatch(words(tree),/Review Pro|Manage Apple subscription|Restore purchases|5,99 €/);await click(tree,'Refresh membership');assert.equal(f.calls.filter(c=>c[0]==='purchase'||c[0]==='manage'||c[0]==='restore').length,0);await act(async()=>tree.unmount());
});

test('Android release never requests Apple or Google catalog even when diagnostic flag is supplied',async()=>{const f=fixture({platform:'android',playDiagnostic:true}),tree=await render(f);assert.deepEqual(f.catalogCalls,[]);assert.doesNotMatch(words(tree),/Check Google Play catalog/);await act(async()=>tree.unmount());});
test('development Android catalog is explicit, role filtered and read-only',async()=>{const f=fixture({platform:'android',dev:true,playDiagnostic:true,role:'coach'}),tree=await render(f);assert.deepEqual(f.catalogCalls,[]);await click(tree,'Check Google Play catalog');assert.deepEqual(f.catalogCalls,['play']);assert.match(words(tree),/99,99 €/);assert.doesNotMatch(words(tree),/5,99 €|Review Pro|Restore purchases/);await act(async()=>tree.unmount());});
test('late catalog response after background does not show stale prices',async()=>{const pending=deferred(),f=fixture({platform:'android',dev:true,playDiagnostic:true,playPending:pending}),tree=await render(f);await click(tree,'Check Google Play catalog');await act(async()=>f.background('background'));await act(async()=>pending.resolve([{productId:'hoopcheck.pro',basePlanId:'monthly',displayPrice:'5,99 €'}]));assert.doesNotMatch(words(tree),/5,99 €/);await act(async()=>tree.unmount());});

test('held sandbox UI contract: review, confirm, pending restoration and verified test only',async()=>{
 const f=fixture({platform:'android',dev:true,playRuntimeEnabled:true,playResults:[{verified:0,pending:0,failed:0},{verified:0,pending:1,failed:0},{verified:1,pending:0,failed:0}]}),tree=await render(f);
 await click(tree,'Check Google Play catalog');await click(tree,'Review Google Play Pro');assert.match(words(tree),/Confirm Google Play test purchase/);await click(tree,'Confirm test purchase');assert.match(words(tree),/Waiting for payment verification/);await click(tree,'Restore Google Play test purchases');assert.match(words(tree),/Payment pending/);await click(tree,'Restore Google Play test purchases');assert.match(words(tree),/Test purchase verified. Live membership unchanged/);assert.equal(f.calls.filter(c=>c[0]==='playLaunch').length,1);assert.equal(f.calls.filter(c=>c[0]==='refresh').length,0);await act(async()=>tree.unmount());
});
test('held sandbox UI contract: cancel confirmation and canceled purchase',async()=>{
 const f=fixture({platform:'android',dev:true,playRuntimeEnabled:true,playLaunch:'cancelled'}),tree=await render(f);await click(tree,'Check Google Play catalog');await click(tree,'Review Google Play Pro');await click(tree,'Cancel test purchase');assert.equal(f.calls.filter(c=>c[0]==='playLaunch').length,0);await click(tree,'Review Google Play Pro');await click(tree,'Confirm test purchase');assert.match(words(tree),/Test purchase cancelled/);await act(async()=>tree.unmount());
});


test('billing period selection shows only the selected localized store offer and retains purchase review',async()=>{
 const six={...product,id:'hoopcheck.pro.6month',months:6,displayPrice:'29,99 €',trialDays:0};
 const annual={...product,id:'hoopcheck.pro.annual',months:12,displayPrice:'49,99 €',trialDays:0};
 const f=fixture({eligibility:'unverified',catalogResponses:[{products:[product,six,annual],canPurchase:true,reason:''}]}),tree=await render(f);
 const select=async label=>{const control=tree.root.findAllByType('Pressable').find(node=>node.props.accessibilityRole==='radio'&&node.props.accessibilityLabel===label);assert.ok(control,'Missing billing period '+label);await act(async()=>control.props.onPress());};
 assert.match(words(tree),/5,99 €/);assert.doesNotMatch(words(tree),/29,99 €|49,99 €/);
 await select('6 months');assert.match(words(tree),/29,99 €/);assert.doesNotMatch(words(tree),/5,99 €|49,99 €/);
 await select('year');assert.match(words(tree),/49,99 €/);assert.doesNotMatch(words(tree),/5,99 €|29,99 €/);
 await click(tree,'Review Pro');assert.match(words(tree),/49,99 € every year/);assert.equal(f.calls.filter(c=>c[0]==='purchase').length,0);
 await act(async()=>tree.unmount());
});

test('billing period returns to monthly when verified account changes',async()=>{
 const annual={...product,id:'hoopcheck.pro.annual',months:12,displayPrice:'49,99 €',trialDays:0};
 const offers={products:[product,annual],canPurchase:true,reason:''};
 const f=fixture({catalogResponses:[offers,offers]}),tree=await render(f);
 const radio=label=>tree.root.findAllByType('Pressable').find(node=>node.props.accessibilityRole==='radio'&&node.props.accessibilityLabel===label);
 await act(async()=>radio('year').props.onPress());
 assert.equal(radio('year').props.accessibilityState.checked,true);
 f.state.security={owner:'22222222-2222-4222-8222-222222222222',phase:'ready'};
 f.state.account={...f.state.account,user:{...f.state.account.user,id:f.state.security.owner}};
 await act(async()=>tree.update(React.createElement(f.Screen)));
 assert.equal(radio('month').props.accessibilityState.checked,true);
 assert.match(words(tree),/5,99 €/);assert.doesNotMatch(words(tree),/49,99 €/);
 assert.equal(f.calls.filter(c=>c[0]==='purchase').length,0);
 await act(async()=>tree.unmount());
});

test('web and iOS without a native bridge can read existing membership and never try an Apple catalog',async()=>{
 for(const [platform,storeSupported] of [['web',false],['ios',false]]){
  const f=fixture({platform,storeSupported}),tree=await render(f);
  assert.match(words(tree),/Apple · active/);
  assert.doesNotMatch(words(tree),/Manage Apple subscription|Restore purchases|Review Pro/);
  assert.deepEqual(f.catalogCalls,[]);
  await click(tree,'Refresh membership');
  assert.equal(f.calls.filter(call=>call[0]==='membership').length,2);
  assert.deepEqual(f.catalogCalls,[]);
  await act(async()=>tree.unmount());
 }
});
test('an Apple quote which completes after backgrounding is not shown or submitted',async()=>{
 const pending=deferred(),f=fixture({preparePending:pending}),tree=await render(f);
 await click(tree,'Review Pro');await act(async()=>f.background('background'));await act(async()=>f.background('active'));
 await act(async()=>pending.resolve({product,hasTrial:true,trialEligibility:'eligible',owner}));
 assert.doesNotMatch(words(tree),/Confirm your membership|Start 7-day free trial/);
 assert.equal(f.calls.some(c=>c[0]==='purchase'),false);
 await act(async()=>tree.unmount());
});
test('successful Apple purchase keeps its confirmation while entitlement and prices refresh',async()=>{
 const pending=deferred(),f=fixture({purchasePending:pending}),tree=await render(f);
 await click(tree,'Review Pro');await click(tree,'Subscribe for 5,99 € / month');await act(async()=>pending.resolve('purchased'));
 assert.match(words(tree),/Apple purchase synchronized/);
 assert.equal(f.calls.filter(c=>c[0]==='purchase').length,1);
 assert.equal(f.calls.filter(c=>c[0]==='membership').length,2);
 assert.equal(f.calls.filter(c=>c[0]==='refresh').length,0);
 await act(async()=>tree.unmount());
});

test('an explicitly accepted Android production runtime displays real Play review and verifies status without sandbox wording',async()=>{
 const f=fixture({platform:'android',dev:false,playRuntimeEnabled:true,playMode:'production',membershipProvider:'google_play',playResults:[{verified:0,pending:0,failed:0},{verified:1,pending:0,failed:0}]}),tree=await render(f);
 assert.match(words(tree),/Google Play membership/);
 assert.match(words(tree),/Google Play · active/);
 assert.match(words(tree),/Manage Google Play subscription/);
 assert.doesNotMatch(words(tree),/signed sandbox|test purchase/i);
 await click(tree,'Check Google Play catalog');
 await click(tree,'Review Google Play Pro');
 assert.match(words(tree),/Confirm Google Play purchase/);
 await click(tree,'Continue to Google Play');
 await click(tree,'Restore Google Play purchases');
 assert.match(words(tree),/Google Play purchase verified/);
 assert.equal(f.calls.filter(c=>c[0]==='playLaunch').length,1);
 assert.ok(f.calls.filter(c=>c[0]==='membership').length>=2);
 await act(async()=>tree.unmount());
});

test('Arabic restore notice uses a localized count, RTL, and does not change membership', async () => {
  const f = fixture({language: 'ar', role: 'fan'}), tree = await render(f);
  assert.equal(tree.root.findByType('ScrollView').props.contentContainerStyle.direction, 'rtl');
  await click(tree, nativeFeatureText('ar', 'Restore purchases'));
  assert.ok(words(tree).includes(billingNoticeText('ar', {key:'appleRestored',count:1})));
  assert.ok(words(tree).includes('١'));
  assert.equal(f.calls.filter(c => c[0] === 'restore').length, 1);
  assert.equal(f.calls.filter(c => c[0] === 'refresh').length, 0);
  await act(async () => tree.unmount());
});

test('all supported billing locales have native checkout and restore notices, while provider errors pass through', () => {
  const langs = ['es','fr','de','tr','pt','it','el','ar','ru','az','pl','zh','ja','sr','fi','he','lt','uk'];
  const keys = ['checkoutCancelled','checkoutVerifying','checkoutRefresh','purchaseCancelled','paymentPending','restorePartial','restoreUnavailable','restoreEmpty','preparePrice','waitingForVerification','appleSync','appleRestored'];
  for (const language of langs) for (const key of keys) {
    const notice = {key,count:1234};
    assert.ok(billingNoticeText(language, notice).trim());
    assert.doesNotMatch(billingNoticeText(language, notice), /\{count\}/);
    assert.notEqual(billingNoticeText(language, notice), billingNoticeText('en', notice));
  }
  assert.equal(billingNoticeText('__proto__', {key:'restoreUnavailable'}), billingNoticeText('en', {key:'restoreUnavailable'}));
  assert.equal(billingNoticeText('ar', 'StoreKit provider diagnostic'), 'StoreKit provider diagnostic');
});

test("signup membership can be skipped without checkout and takes only an eligible career route",async()=>{
 const playerSetup={pathname:"/account/career-history",params:{setup:"1"}};
 for(const [role,next,careerEnabled,destination] of [["player","career",false,playerSetup],["player","career",true,playerSetup],["coach","career",true,"/dashboard"],["player","https://other.test",true,"/dashboard"]]){
  const f=fixture({role,routeParams:{offer:"signup",next},careerEnabled}),tree=await render(f);
  assert.match(words(tree),/Choose a membership/);
  await click(tree,"Continue without subscribing");
  assert.deepEqual(f.calls.filter(c=>c[0]==="replace"),[["replace",destination]]);
  assert.equal(f.calls.some(c=>["prepare","purchase","manage","restore"].includes(c[0])),false);
  await act(async()=>tree.unmount());
 }
});
test("normal membership shows provider controls without the signup offer",async()=>{
 const f=fixture(),tree=await render(f);
 const management=tree.root.find(node=>node.type==="GlassCard"&&node.props.testID==="membership-management");
 assert.ok(management.findAllByType("Button").some(node=>node.props.children==="Manage Apple subscription"));
 assert.ok(management.findAllByType("Button").some(node=>node.props.children==="Restore purchases"));
 assert.doesNotMatch(words(tree),/Continue without subscribing/);
 await act(async()=>tree.unmount());
});

test('Apple paid-only renewal and cancellation terms use the real Spanish copy',async()=>{
 const f=fixture({language:'es'}),tree=await render(f);
 await click(tree,'Review Pro');
 assert.ok(words(tree).includes(launchAccountText('es','appleRenewal')));
 assert.ok(words(tree).includes('Sin prueba gratuita.'));
 assert.doesNotMatch(words(tree),/Payment is charged to your Apple account|A trial is available only once per user/);
 assert.equal(f.calls.filter(c=>c[0]==='purchase').length,0);
 await act(async()=>tree.unmount());
});


test('Apple confirmation identifies each selected catalog tier and period before purchase', async()=>{
 const offers=APPLE_PRODUCTS.map(rule=>({...product,id:rule.id,months:rule.months,title:rule.plan==='premium'?'Premium':'Pro',displayPrice:`${(rule.usdMinor/100).toFixed(2)} $`,trialDays:rule.trialDays}));
 const f=fixture({catalogResponses:[{products:offers,canPurchase:true,reason:''}]}),tree=await render(f);
 for(const [months,period] of [[1,'month'],[6,'6 months'],[12,'year']]){
  const radio=tree.root.findAllByType('Pressable').find(node=>node.props.accessibilityRole==='radio'&&node.props.accessibilityLabel===period);
  assert.ok(radio);
  await act(async()=>radio.props.onPress());
  for(const [plan,title] of [['pro','Pro'],['premium','Premium']]){
   const selected=offers.find(offer=>offer.months===months&&appleProduct(offer.id)?.plan===plan);
   await click(tree,`Review ${title}`);
   assert.match(words(tree),/Confirm your membership/);
   const label=tree.root.findByProps({testID:'apple-confirmation-plan'});
   assert.equal(label.props.children.join(''),`${title} · ${period}`);
   assert.ok(words(tree).includes(selected.displayPrice));
   assert.equal(f.calls.filter(call=>call[0]==='purchase').length,0);
   await click(tree,'Cancel');
   assert.equal(tree.root.findAllByProps({testID:'apple-confirmation-plan'}).length,0);
  }
 }
 await act(async()=>tree.unmount());
});
