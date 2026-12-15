import { confirmSupportReviewReadback,type SupportReviewStatus } from "../apps/mobile/src/native/dataCorrection";
type Dependencies={
 verify:()=>Promise<void>;
 write:()=>Promise<{data:unknown;error:unknown}>;
 read:()=>Promise<{data:unknown;error:unknown}>;
};
/** A successful transport is not a persisted status change. */
export async function confirmStaffSupportTransition(id:string,status:SupportReviewStatus,deps:Dependencies){
 await deps.verify();
 const write=await deps.write();
 await deps.verify();
 if(write.error||write.data!==true)throw Error("Ticket transition receipt unavailable");
 const read=await deps.read();
 await deps.verify();
 if(read.error||!confirmSupportReviewReadback(read.data,id,status))throw Error("Ticket state unconfirmed");
 const value=read.data as {updated_at?:unknown;resolved_at?:unknown};
 const validDate=(date:unknown)=>typeof date==="string"&&Number.isFinite(Date.parse(date));
 if(!validDate(value.updated_at)||((status==="resolved"||status==="closed")?!validDate(value.resolved_at):value.resolved_at!==null))throw Error("Ticket resolution timestamp unconfirmed");
}
