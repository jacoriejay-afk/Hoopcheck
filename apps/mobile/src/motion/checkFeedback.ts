/** Only a newly acknowledged addition gets feedback. No provisional count,
 * polled total, recycled row, or rejected mutation is a confirmation. */
export function shouldConfirmFeedCheck(previous:number,current:number,checked:boolean|undefined,count:number|undefined,reduced:boolean):boolean{
 return !reduced&&checked===true&&Number.isSafeInteger(count)&&
   count!==undefined&&count>0&&Number.isSafeInteger(previous)&&Number.isSafeInteger(current)&&current>previous;
}
