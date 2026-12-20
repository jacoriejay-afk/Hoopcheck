type LocalFile={uri:string;exists:boolean;size:number|null};
type CopyFile=(options:{from:string;to:string})=>Promise<void>;

/** The caller owns the temporary target and must retain it only after true,
 * or delete it after this write has fully settled. Do not wrap the write in
 * a read deadline: a late native copy could recreate a discarded private file.
 * No materialized JS bytes or new authorization assumptions. */
export async function copyGalleryVideoForReview(
 source:LocalFile,target:LocalFile,bytes:number,copy:CopyFile,
 active:()=>boolean,verify:()=>Promise<unknown>,
):Promise<boolean>{
 if(!active())return false;
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>50*1024*1024||
    !source.uri.startsWith("file://")||!target.uri.startsWith("file://")||
    source.uri===target.uri||!source.exists||source.size!==bytes||target.exists)throw Error("Clip changed");
 await copy({from:source.uri,to:target.uri});
 if(!active())return false;
 if(!target.exists||target.size!==bytes)throw Error("Clip copy changed");
 await verify();
 return active();
}
