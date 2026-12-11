import {POST as runtimePOST} from "../../../../../../lib/server/play/production-registration";
export const dynamic="force-dynamic";
export const runtime="nodejs";
// ER-2 production Play runtime endpoint. All logic lives in
// lib/server/play/production-registration.ts -> production-runtime.ts;
// the handler re-checks the exact path, so this route only ever serves
// its own action. Fail-closed: 503 while any production gate is off.
export async function POST(request:Request){return runtimePOST(request);}
