// Local, non-deploying assembler. An unarmed template cannot serve requests.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {createHash} from "node:crypto";
import {validPermit} from "./oidc.mjs";
export async function materialize(root,permit=null){
 if(permit!==null&&!validPermit(permit))throw Error("Invalid exact isolated permit");
 const dest=resolve(root);
 const pinned=async(path,blob)=>{
 const bytes=await readFile(new URL(path,import.meta.url));
 const h=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 if(h!==blob)throw Error("Reviewed production helper changed: reconcile first");
 return bytes.toString("utf8");};
 const projectBinding=await pinned("../../lib/server/isolated-worker-project.mjs","173c2e11b10d07a211860e7fed58412467a4ca83");
 const header=await pinned("../../lib/server/apple-step6-machine-header.mjs","e2adb0096ded19dcc85d9c8b89d0a75bf677556b");
 await pinned("../../lib/server/apple-step6-machine.mjs","57c9a01efad0b55ddb793ca016178c46bf2f90e2");
 const crypto=await pinned("../../lib/server/apple-sign-in-authorization.ts","976899fd4ba5238a45475c0a31bc58ffef84ca73");
 const noNetwork=crypto.replaceAll("request: typeof fetch = fetch","request: typeof fetch = denyProviderNetwork");
 if(noNetwork===crypto||noNetwork.includes("request: typeof fetch = fetch"))throw Error("Provider default needed exact review");
 const isolatedCrypto="function denyProviderNetwork(): never {throw Error('Provider network prohibited in isolated qualification');}\n"+noNetwork;
 const files={
 "package.json":JSON.stringify({name:"hoopcheck-apple-step6-qualification-only",private:true,type:"module",engines:{node:"24.x"}},null,2)+"\n",
 "vercel.json":JSON.stringify({framework:null,functions:{"api/internal/account-deletion-apple-step6.mjs":{maxDuration:45}}},null,2)+"\n",
 "permit.mjs":"export default Object.freeze("+JSON.stringify(permit)+");\n",
 "api/internal/account-deletion-apple-step6.mjs":"import {handleQualification} from '../../handler.mjs';import permit from '../../permit.mjs';export default {fetch(request){return handleQualification(request,process.env,permit);}};\n",
 "oidc.mjs":(await readFile(new URL("./oidc.mjs",import.meta.url),"utf8")).replace("../../lib/server/apple-step6-machine-header.mjs","./apple-step6-machine-header.mjs").replace("../../lib/server/isolated-worker-project.mjs","./isolated-worker-project.mjs"),
 "apple-step6-machine-header.mjs":header,
 "isolated-worker-project.mjs":projectBinding,
 "handler.mjs":(await readFile(new URL("./handler.mjs",import.meta.url),"utf8")).replace("../../lib/server/apple-sign-in-authorization.ts","./apple-sign-in-authorization.mjs"),
 "apple-sign-in-authorization.mjs":stripTypeScriptTypes(isolatedCrypto)
 };
 for(const [name,content] of Object.entries(files)){const p=resolve(dest,name);await mkdir(dirname(p),{recursive:true});await writeFile(p,content,{flag:"wx"});}
 return Object.keys(files).sort();
}
