import {expect,it} from "vitest";
import {gmailReceivingStart,gmailReceivingQuery,gmailMessageAllowed} from "./receiving-policy";
const metadata={receivingStartsAt:"2026-12-14T02:59:00.000Z"},start=new Date(metadata.receivingStartsAt);
it("uses the precise Brasília cutoff and a broad Gmail search followed by exact filtering",()=>{
 expect(gmailReceivingStart(metadata)?.toISOString()).toBe("2026-12-14T02:59:00.000Z");
 expect(gmailReceivingQuery(metadata)).toBe("in:inbox after:"+String(+start/1000-1));
 expect(gmailMessageAllowed(metadata,String(+start-1),start)).toBe(false);
 expect(gmailMessageAllowed(metadata,String(+start),start)).toBe(true);
 expect(gmailMessageAllowed(metadata,String(+start+1),new Date(+start-1))).toBe(false);
});
it.each([null,undefined,"invalid","",0])("rejects mail with an unconfirmed receipt time when a cutoff exists (%s)",value=>{
 expect(gmailMessageAllowed(metadata,value,new Date(+start+60000))).toBe(false);
});
it("keeps ordinary existing connections unchanged",()=>{
 expect(gmailReceivingStart({})).toBeNull();expect(gmailReceivingQuery({})).toBe("in:inbox");expect(gmailMessageAllowed({},undefined)).toBe(true);
});
