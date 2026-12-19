// Independent scheduler candidate; no default activation or real provider calls in tests.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { externalWebCheck } from './admin-external-web-probe.mjs';
const states = new Set(['reachable','maintenance_announced','repeated_check_failure','unconfirmed']);
const eventTypes = new Set(['web_check_failed','web_check_recovered']);
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const initialIncidentState = () => ({version:1, open:null, pending:[]});
export function validateIncidentState(s) {
  if (!s || s.version!==1 || !(s.open===null || typeof s.open==='string' && idPattern.test(s.open)) || !Array.isArray(s.pending) || s.pending.length>100 || !s.pending.every(e=>e && idPattern.test(e.incidentId) && eventTypes.has(e.type) && typeof e.observedAt==='string' && Number.isFinite(Date.parse(e.observedAt)) && e.id===`${e.incidentId}:${e.type}`)) throw Error('Invalid incident state; inspect before restarting');
  if(new Set(s.pending.map(e=>e.id)).size!==s.pending.length) throw Error('Duplicate incident state');
  return s;
}
export function advanceIncident(previous, observation, now = new Date(), newId = randomUUID) {
  validateIncidentState(previous);
  if(!states.has(observation) || !Number.isFinite(now.getTime())) throw Error('Invalid observation');
  const next={...previous,pending:[...previous.pending]};
  let type=null, incidentId=next.open;
  if(observation==='repeated_check_failure' && !next.open){incidentId=newId();next.open=incidentId;type='web_check_failed';}
  // Maintenance and unconfirmed responses do not prove recovery.
  if(observation==='reachable' && next.open){next.open=null;type='web_check_recovered';}
  if(type) next.pending.push({id:`${incidentId}:${type}`,incidentId,type,observedAt:now.toISOString()});
  return validateIncidentState(next);
}
export function webhookConfig(env) {
  if(env.HOOPCHECK_INCIDENT_MONITOR_ENABLED!=='true') return null;
  const url=new URL(env.HOOPCHECK_INCIDENT_WEBHOOK_URL ?? '');
  const token=env.HOOPCHECK_INCIDENT_WEBHOOK_SECRET;
  if(url.protocol!=='https:' || url.username || url.password || url.hash || url.search || url.hostname==='hoopcheck.online' || url.hostname.endsWith('.hoopcheck.online') || !token || token.length<32 || /\s/.test(token)) throw Error('Configure an independent HTTPS incident receiver and strong secret');
  return {url:url.href,token};
}
export async function notifyIncident(event, config, transport=fetch) {
  // The independent receiver must persist the Idempotency-Key before acknowledging.
  // No reports, tokens, user IDs or error bodies are included in the payload.
  const payload={version:1,service:'hoopcheck-web-api',incidentId:event.incidentId,type:event.type,observedAt:event.observedAt};
  const r=await transport(config.url,{method:'POST',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:`Bearer ${config.token}`,'Idempotency-Key':event.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
  if(!r.ok) throw Error('Incident receiver did not acknowledge');
}
export async function monitorTick({stateFile,config,probe=externalWebCheck,transport=fetch,now=()=>new Date(),newId=randomUUID}) {
  if(!config) return {state:'disabled',pending:0};
  if(!isAbsolute(stateFile)) throw Error('Persistent absolute state file required');
  await mkdir(dirname(stateFile),{recursive:true,mode:0o700});
  const lock=stateFile+'.lock';
  try{await mkdir(lock,{mode:0o700});}catch(e){if(e.code==='EEXIST')throw Error('Incident monitor already running or lock requires inspection');throw e;}
  const tmp=stateFile+'.'+randomUUID()+'.tmp';
  async function persist(s){await writeFile(tmp,JSON.stringify(s),{mode:0o600,flag:'wx'});await rename(tmp,stateFile);}
  try {
    let previous;
    try{previous=validateIncidentState(JSON.parse(await readFile(stateFile,'utf8')));}catch(e){if(e.code==='ENOENT')previous=initialIncidentState();else throw e;}
    const observation=await probe();
    let next=advanceIncident(previous,observation.state,now(),newId);
    // Commit observation before sending, so restarts retry the same event ID.
    await persist(next);
    let delivered=0;
    for(const event of [...next.pending]){
      try{await notifyIncident(event,config,transport);}catch{break;}
      next={...next,pending:next.pending.slice(1)};await persist(next);delivered++;
    }
    return {state:observation.state,pending:next.pending.length,acknowledged:delivered};
  }finally{await rm(tmp,{force:true});await rm(lock,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const config=webhookConfig(process.env);const result=await monitorTick({stateFile:process.env.HOOPCHECK_INCIDENT_STATE_FILE??'',config});console.log(JSON.stringify(result));process.exitCode=result.pending>0?2:0;}
  catch{console.error('Incident monitor failed; inspect configuration, state and scheduler.');process.exitCode=2;}
}
