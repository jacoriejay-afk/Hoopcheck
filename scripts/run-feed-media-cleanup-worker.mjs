import {pathToFileURL} from 'node:url';
import {runFeedMediaCleanup} from '../lib/server/hoopfeed-media-cleanup-provider.mjs';
// Run only from the reviewed, project-bound protected scheduler.
export async function runBatch({env=process.env,run=runFeedMediaCleanup,maxJobs=25}={}){
 if(!Number.isSafeInteger(maxJobs)||maxJobs<1||maxJobs>25)throw Error('Invalid cleanup batch bound');
 if(env.HOOPCHECK_FEED_MEDIA_CLEANUP_ACCEPTED!=='true')return {status:'disabled',confirmed:0,held:0};
 const deadline=Date.now()+180000;
 let confirmed=0,held=0;
 for(let i=0;i<maxJobs&&Date.now()<deadline;i++){
  const result=await run({env});
  if(result==='idle')break;
  if(result==='confirmed')confirmed++;
  else if(result==='reconciliation_required')held++;
  else throw Error('Unconfirmed cleanup worker state');
 }
 return {status:held?'reconciliation_required':'complete',confirmed,held};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const result=await runBatch();
  console.log('feed_media_cleanup:',result.status,'confirmed:',result.confirmed,'held:',result.held);
  if(result.held)process.exitCode=2;
 }catch{console.error('Feed media cleanup requires reconciliation');process.exitCode=2;}
}
