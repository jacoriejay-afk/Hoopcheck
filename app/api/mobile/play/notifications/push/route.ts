import {handleProductionPlayNotice} from "../../../../../../lib/server/play/production-notification-registration";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return handleProductionPlayNotice(request,"push");}
