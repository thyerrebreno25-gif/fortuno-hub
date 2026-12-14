export function gmailReceivingStart(metadata:unknown):Date|null{
 if(!metadata||typeof metadata!=="object"||Array.isArray(metadata))return null;
 const value=(metadata as Record<string,unknown>).receivingStartsAt;
 if(typeof value!=="string")return null;
 const date=new Date(value);return Number.isFinite(+date)?date:null;
}
export function gmailReceivingQuery(metadata:unknown){
 const start=gmailReceivingStart(metadata);
 return "in:inbox"+(start?" after:"+String(Math.floor(+start/1000)-1):"");
}
export function gmailMessageAllowed(metadata:unknown,internalDate:unknown,now=new Date()){
 const start=gmailReceivingStart(metadata);if(!start)return true;
 const received=Number(internalDate);
 return now>=start&&typeof internalDate==="string"&&Number.isFinite(received)&&received>=+start;
}
