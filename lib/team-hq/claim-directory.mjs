export function claimDirectory(type,directory,accepted){
 if(type==="coach")return directory==null?null:undefined;
 if(type!=="team")return undefined;
 if(directory==="men"||directory==null)return accepted===true?"men":null;
 return directory==="women"&&accepted===true?"women":undefined;
}
export function claimKey(type,id,directory,accepted){
 if(typeof id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return null;
 if(type==="coach")return directory==null?"coach:"+id:null;
 if(type!=="team")return null;
 if(accepted!==true)return directory==null?"men:"+id:null;
 return directory==="men"||directory==="women"?directory+":"+id:null;
}
export function claimProfilePath(type,id,directory,accepted){
 const key=claimKey(type,id,directory,accepted);
 return key?"/"+(key.startsWith("coach:")?"coaches":key.startsWith("women:")?"womens":"teams")+"/"+id:null;
}
export function mayApproveClaim(claim,accepted){
 if(!claim||claim.status!=="pending"||!claimKey(claim.entity_type,claim.entity_id,claim.team_directory,accepted))return false;
 return claim.entity_type==="coach"||(accepted!==true?claim.team_directory==null:claim.team_directory==="men");
}

// Women’s claim approval remains held even when scoped intake is enabled.
export function mayUseClaimedLogoEditor(teamTable){return teamTable==="teams";}
