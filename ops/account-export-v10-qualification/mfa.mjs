import {createHmac} from "node:crypto";

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const base32=/^[A-Z2-7]{16,128}$/i;

function decodeSecret(secret){
 if(typeof secret!=="string"||!base32.test(secret)) throw Error("MFA factor held");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",bytes=[];let acc=0,bits=0;
 for(const c of secret.toUpperCase()){
  acc=(acc<<5)|alphabet.indexOf(c);bits+=5;
  if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);acc&=(1<<bits)-1;}
 }
 if(bits!==0&&(acc&((1<<bits)-1))!==0) throw Error("MFA factor held");
 return Buffer.from(bytes);
}

export function factorCredentials(value){
 const factor=value?.data?.factor??value?.factor??value?.data??value;
 const id=factor?.id??factor?.factor_id;
 const secret=factor?.totp?.secret??factor?.factor?.totp?.secret;
 if(!uuid.test(id??"")||typeof secret!=="string"||!base32.test(secret)) throw Error("MFA factor held");
 return {id,secret};
}

export function totp(secret,nowMs=Date.now()){
 const key=decodeSecret(secret),counter=Buffer.alloc(8);
 if(!Number.isFinite(nowMs)||nowMs<0) throw Error("MFA clock held");
 counter.writeBigUInt64BE(BigInt(Math.floor(nowMs/30000)));
 const h=createHmac("sha1",key).update(counter).digest(),offset=h[19]&15;
 return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,"0");
}

export function totpWaitMs(nowMs=Date.now(),minimumRemainingMs=8000){
 if(!Number.isFinite(nowMs)||nowMs<0||!Number.isInteger(minimumRemainingMs)||minimumRemainingMs<1||minimumRemainingMs>30000) throw Error("MFA clock held");
 const remaining=30000-(nowMs%30000);
 return remaining>=minimumRemainingMs?0:remaining+100;
}
