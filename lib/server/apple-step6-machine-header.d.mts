export const APPLE_STEP6_PATH:string;
export const APPLE_STEP6_HEADER:string;
export function classifyAppleStep6(request:Request & {cookies?:{getAll():unknown[]}},path:string):{state:"absent"|"reject"}|{state:"candidate";token:string};
