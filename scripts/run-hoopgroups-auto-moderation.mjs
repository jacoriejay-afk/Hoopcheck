import {runHoopGroupsTextModeration} from "../lib/server/hoopgroups-auto-moderation.mjs";
try{
 const receipt=await runHoopGroupsTextModeration();
 console.log(JSON.stringify(receipt));
 if(receipt.held>0)process.exitCode=1;
}catch{
 console.error("Isolated HoopGroups moderation could not be verified. No failure was treated as approval.");
 process.exitCode=1;
}
