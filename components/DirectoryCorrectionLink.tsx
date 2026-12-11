"use client";
import Link from "next/link";
import {correctionRecord,correctionSupportPath,type CorrectionKind} from "../apps/mobile/src/native/dataCorrection";
export default function DirectoryCorrectionLink({kind,id}:{kind:CorrectionKind;id:string}){
 if(process.env.NEXT_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED!=="true")return null;
 const record=correctionRecord(kind,id),href=record?correctionSupportPath(record):null;
 return href?<Link className="btn dark" href={href}>Suggest a directory correction</Link>:null;
}
