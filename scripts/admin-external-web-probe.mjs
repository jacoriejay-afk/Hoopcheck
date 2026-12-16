// Run from an independent host. No provider calls, credentials, or scheduling.
import { probeWebApi } from '../lib/admin-health/core.ts';
import { pathToFileURL } from 'node:url';
export async function externalWebCheck(transport=fetch, delay=()=>new Promise(resolve=>setTimeout(resolve,2000))) {
  const check=async()=>{const signal=AbortSignal.timeout(10000);const result=await probeWebApi('https://hoopcheck.online',signal,transport);return signal.aborted?{...result,state:'unavailable'}:result;};
  const first=await check();
  if(first.state==='reachable'||first.state==='maintenance_announced')return {state:first.state,checks:1};
  await delay();
  const second=await check();
  return {state:second.state==='reachable'||second.state==='maintenance_announced'?second.state:first.state==='unavailable'&&second.state==='unavailable'?'repeated_check_failure':'unconfirmed',checks:2};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=await externalWebCheck();console.log(JSON.stringify(result));
  process.exitCode=result.state==='repeated_check_failure'?1:result.state==='unconfirmed'?2:0;
}
