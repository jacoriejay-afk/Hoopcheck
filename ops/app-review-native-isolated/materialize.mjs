// Source-only overlay for a separately reviewed isolated iPhone build.
// Never run on the production checkout. This script does not build or dispatch.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,realpathSync,lstatSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const B={"configurationEvidenceSha256":"6c52e141ccd1ff14bad7f34ee5c050165499b0aa7b97cd1026f1e05ea4290e44","configurationReviewed":true,"deploymentHost":"hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app","deploymentId":"dpl_CkkskzKABgjUdDpSyerZBtY2ZDZ3","immutableHostReviewed":true,"origin":"https://hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app","preapprovalSha256":"ca421330237b9a742b13ec1268976cbe52877e2eac96e033b38ce6d7ea1e2f20","publishableKeySha256":"6bddc368ee10eab0e1effc80aeafd4762b1385a9684276a68ef3d90c5da9de2b","readOnlyCredentialReviewed":true,"readOnlyCredentialSha256":"3065dd5d96fedfe8846e7b8ec55f316f07a043584d95dfd1b62ffa3b287b9cff","runtimePreapprovalSha256":"ca421330237b9a742b13ec1268976cbe52877e2eac96e033b38ce6d7ea1e2f20","serviceKeySha256":"873d80223dfc71a5849efbf8d8c0ff8653cc63db52e6d52af55cc9c3c9c3632c","sourceManifestSha256":"9dddf9d310a03dc1e79d5eb9ffd1e3628d33dcf6ab3234e2e5d17e2e89a30dc3","version":2};
const B_SHA256='64abce8fd0593aa9725f011bdc92afda44f6dfbfabb2cec633dee47ce4476d77';
const PUBLIC_TEST_KEY="sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz"; // Supabase publishable key, never a service key.
const BASE_BLOBS={
  "apps/mobile/package.json": "94f7a0562791c60382189a01c5e6b7dbf72754c1",
  "apps/mobile/eas.json": "957f3b4c54d9dc5545356430f3006f4a40bc97ab",
  "apps/mobile/app.config.js": "1e6105010e4407706ff410d50659e0228f9f194d",
  "apps/mobile/app.json": "705b2005e7583702dd74950f4e59c26615250109",
  "apps/mobile/src/lib/runtimeEnvironment.ts": "fee39ee1a50e39cf0548cc6fcbacf2b764220898",
  "apps/mobile/src/lib/runtimeEnvironmentCore.ts": "c92dcfa44239676b327434b5580d42674f6aa705"
};
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const check=(v)=>{if(!v)throw Error('Isolated native overlay held');};
const hash=(alg,s)=>createHash(alg).update(s).digest('hex');
const blob=s=>{const bytes=Buffer.from(s);return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');};
const canonical=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const json=v=>JSON.stringify(v,null,2)+'\n';
const marker='return null; // REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED';
const entryPath='apps/mobile/review-isolated-entry.js';
const signInPath='apps/mobile/review-isolated-sign-in.tsx';
// Dedicated Expo project; this exact pin requires independent source review.
const REVIEW_EAS_PROJECT_ID='34dd928a-c4df-4d01-ba47-e7614814b4ad';
const TEMPLATE_PATH='ops/app-review-native-isolated/sign-in.template.txt';
const SIGN_IN_BLOB='23c334e65e9513e295a4d6c3b66ec61c0a242a91';
export function verifyAttestation(attestation=B,publicKey=PUBLIC_TEST_KEY){
 check(hash('sha256',canonical(attestation))===B_SHA256&&attestation.version===2&&
  attestation.configurationReviewed===true&&attestation.immutableHostReviewed===true&&attestation.readOnlyCredentialReviewed===true&&
  attestation.deploymentId==='dpl_CkkskzKABgjUdDpSyerZBtY2ZDZ3'&&
  attestation.origin==='https://'+attestation.deploymentHost&&
  attestation.deploymentHost==='hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app'&&
  attestation.preapprovalSha256===attestation.runtimePreapprovalSha256&&
  typeof publicKey==='string'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey)&&
  hash('sha256',publicKey)===attestation.publishableKeySha256);
}
// All inputs must be the reviewed source preimages. Returns text only.
export function planOverlay(files,revision,signInSource){
 check(/^[a-f0-9]{40}$/.test(revision??'')&&typeof signInSource==='string'&&blob(signInSource)===SIGN_IN_BLOB);verifyAttestation();
 for(const [path,sha] of Object.entries(BASE_BLOBS))check(typeof files[path]==='string'&&blob(files[path])===sha);
 const corePath='apps/mobile/src/lib/runtimeEnvironmentCore.ts';
 const core=files[corePath];check(core.split(marker).length===2);
 const pin={version:2,database:'https://oibsppyngtbfaitlxlvl.supabase.co',origin:B.origin,
  deploymentId:B.deploymentId,finalAttestationSha256:B_SHA256,publishableKey:PUBLIC_TEST_KEY};
 const config={database:pin.database,api:pin.origin,approvedApi:pin.origin,publishableKey:PUBLIC_TEST_KEY,approvedPublishableKey:PUBLIC_TEST_KEY};
 const pkg=JSON.parse(files['apps/mobile/package.json']);check(pkg.main==='expo-router/entry');pkg.main='./review-isolated-entry.js';
 const app=JSON.parse(files['apps/mobile/app.json']);const e=app.expo;
 check(e.ios.bundleIdentifier==='online.hoopcheck.app'&&e.android.package==='online.hoopcheck.app'&&e.updates);
 e.name='HoopCheck Review';e.slug='hoopcheck-app-review-isolated';e.scheme='hoopcheck-review';
 e.ios.bundleIdentifier='online.hoopcheck.app.reviewisolated';delete e.ios.associatedDomains;
 delete e.ios.entitlements;delete e.ios.usesAppleSignIn;delete e.ios.infoPlist;
 e.android.package='online.hoopcheck.app.reviewisolated';delete e.android.intentFilters;
 delete e.owner;delete e.extra;
 e.plugins=e.plugins.filter(p=>['expo-build-properties','expo-secure-store','expo-splash-screen'].includes(Array.isArray(p)?p[0]:p));
 e.updates={enabled:false};
 // No production EAS project, profiles, submit settings or Sentry integration.
 check(REVIEW_EAS_PROJECT_ID===null||(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(REVIEW_EAS_PROJECT_ID)&&
  REVIEW_EAS_PROJECT_ID!=='62f822cb-ab9a-42ba-8456-007d2822ef70'));
 if(REVIEW_EAS_PROJECT_ID)e.extra={eas:{projectId:REVIEW_EAS_PROJECT_ID}};
 const originalEas=JSON.parse(files['apps/mobile/eas.json']);
 const eas={cli:{version:originalEas.cli.version,appVersionSource:'local',requireCommit:true},
  build:{'app-review-isolated':{distribution:'internal',node:'22.23.5',autoIncrement:false,env:{
   EXPO_PUBLIC_SUPABASE_URL:pin.database,EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:PUBLIC_TEST_KEY,
   EXPO_PUBLIC_HOOPCHECK_API_URL:pin.origin}}}};
 const appConfig='// Isolated app configuration. No production integrations.\n'+
  'const isolatedProjectId = '+JSON.stringify(REVIEW_EAS_PROJECT_ID)+';\n'+
  'module.exports = ({config}) => {\n'+
  ' const profile=process.env.EAS_BUILD_PROFILE;\n'+
  ' if ((profile && profile!=="app-review-isolated") || ((process.env.EAS_BUILD || profile) && '+
  '(!isolatedProjectId || config.extra?.eas?.projectId!==isolatedProjectId))) throw Error("Isolated EAS project approval required");\n'+
  ' return config;\n};\n';
 const runtime='import { createNativeRuntimeLatch } from "./runtimeEnvironmentCore";\n'+
  'const runtime = createNativeRuntimeLatch({}, '+JSON.stringify(config)+');\n'+
  'runtime.selectReviewBeforeImport();\nexport const nativeEnvironment = runtime.read;\n';
 const entry='// Isolated auth only. Resolve the pinned context before loading UI.\n'+
  'require("react-native-url-polyfill/auto");\n'+
  'const { nativeEnvironment } = require("./src/lib/runtimeEnvironment");\n'+
  'if (nativeEnvironment().mode !== "apple-review") throw Error("Isolated review unavailable");\n'+
  'const { registerRootComponent } = require("expo");\n'+
  'registerRootComponent(require("./review-isolated-sign-in").default);\n';
 return Object.freeze({
  'apps/mobile/package.json':json(pkg),'apps/mobile/app.json':json(app),'apps/mobile/eas.json':json(eas),
  'apps/mobile/app.config.js':appConfig,
  [corePath]:core.replace(marker,'return Object.freeze('+JSON.stringify(pin)+');'),
  'apps/mobile/src/lib/runtimeEnvironment.ts':runtime,[entryPath]:entry,[signInPath]:signInSource
 });
}
function main(){
 const [flag,target,revision,...extra]=process.argv.slice(2);
 check(flag==='--create-isolated-checkout'&&target&&extra.length===0&&/^[a-f0-9]{40}$/.test(revision??''));
 const git=(...args)=>execFileSync('git',['-C',ROOT,...args],{encoding:'utf8'}).trim();
 check(realpathSync(git('rev-parse','--show-toplevel'))===ROOT&&git('rev-parse','HEAD')===revision&&
  git('status','--porcelain','--untracked-files=all')==='');
 // Create a new directory only. Never write to a caller-provided existing
 // checkout, including another production checkout or a symlink.
 const dest=resolve(target),parent=dirname(dest);
 check(realpathSync(parent)===parent&&!lstatSync(dest,{throwIfNoEntry:false}));
 for(let p=parent;;p=dirname(p)){
  check(!lstatSync(resolve(p,'.git'),{throwIfNoEntry:false}));
  if(p===dirname(p))break;
 }
 const outside=(a,b)=>{const r=relative(a,b);return r!==''&&(r==='..'||r.startsWith('..'+sep)||isAbsolute(r));};
 check(outside(ROOT,dest)&&outside(dest,ROOT));
 const files={};
 for(const p of Object.keys(BASE_BLOBS))files[p]=execFileSync('git',['-C',ROOT,'show',revision+':'+p],{encoding:'utf8',maxBuffer:8*1024*1024});
 const readGitFile=(p)=>execFileSync('git',['-C',ROOT,'show',revision+':'+p],{encoding:'utf8',maxBuffer:8*1024*1024});
 check(readGitFile('ops/app-review-native-isolated/materialize.mjs')===readFileSync(fileURLToPath(import.meta.url),'utf8'));
 const output=planOverlay(files,revision,readGitFile(TEMPLATE_PATH));
 const tmp=mkdtempSync(resolve(tmpdir(),'hc-review-archive-'));
 try{
  const archive=resolve(tmp,'source.tar');
  execFileSync('git',['-C',ROOT,'archive','--format=tar','--output='+archive,revision]);
  mkdirSync(dest,{mode:0o700});
  execFileSync('tar',['-xf',archive,'-C',dest]);
  for(const p of Object.keys(output)){
   const full=resolve(dest,p),dir=dirname(full);
   check(realpathSync(dir)===dir);
   if(p===entryPath||p===signInPath)check(!lstatSync(full,{throwIfNoEntry:false}));
   else check(realpathSync(full)===full&&lstatSync(full).isFile());
  }
  for(const [p,body] of Object.entries(output)){
   writeFileSync(resolve(dest,p),body,p===entryPath||p===signInPath?{flag:'wx'}:undefined);
  }
  console.log(JSON.stringify({sourceRevision:revision,attestationSha256:B_SHA256,
   files:Object.fromEntries(Object.entries(output).map(([p,body])=>[p,hash('sha256',body)]))},null,2));
 }finally{rmSync(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{main();}catch{console.error('Isolated native overlay held; use a clean exact source revision and a new destination.');process.exitCode=1;}
}
