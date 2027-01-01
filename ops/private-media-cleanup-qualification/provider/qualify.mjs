import {protectedContext} from "./context.mjs";
import {createPrivateMediaAdapter} from "./adapter.mjs";
import {qualify} from "../runner.mjs";
try {
 const result=await qualify(createPrivateMediaAdapter(protectedContext()));
 if(result.qualified!==true)throw Error();
 process.stdout.write("Private media qualification verified. Grant closure pending.\n");
}catch{
 process.stderr.write("Private media qualification held. Inspect the protected recovery record.\n");
 process.exitCode=1;
}
