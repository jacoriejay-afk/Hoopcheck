// Bounded JSON reader for the isolated qualification runner. Error messages never include response data.
export class ResponseContractError extends Error {
 constructor(code){super(code);this.name="ResponseContractError";this.code=code;}
}

export async function readJsonResponse(response,maxBytes){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1) throw new ResponseContractError("response_limit");
 const reader=response.body?.getReader();
 if(!reader) throw new ResponseContractError("response_body_missing");
 const chunks=[];let bytes=0;
 try{
  while(true){
   const part=await reader.read();
   if(part.done)break;
   bytes+=part.value.byteLength;
   if(bytes>maxBytes)throw new ResponseContractError("response_too_large");
   chunks.push(Buffer.from(part.value));
  }
 }catch(error){
  if(error instanceof ResponseContractError)throw error;
  throw new ResponseContractError("response_read");
 }finally{
  await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
 if(!bytes)return null;
 try{return JSON.parse(Buffer.concat(chunks,bytes).toString("utf8"));}
 catch{throw new ResponseContractError("response_json");}
}
