// Diagnostic only; no SDK, no fetch, no database connection, no mutation.
import {admission} from "./admission.mjs";
const result=admission(process.env,{diagnostic:true});
console.log("V5 diagnostic "+JSON.stringify(result));
if(Object.values(result).some(x=>x!=="pass"))process.exitCode=1;
