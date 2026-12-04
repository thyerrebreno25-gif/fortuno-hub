import {expect,it,vi} from "vitest";
import {surveyAudience} from "./survey-audience";
it("includes invitations issued before a group's client link changed without crossing organizations",async()=>{
 const findMany=vi.fn().mockResolvedValueOnce([{senderEmail:"wa-group:operational@g.us"}]).mockResolvedValueOnce([{clientId:"digital"},{clientId:"marketing"}]);
 const audience=await surveyAudience({serviceTicket:{findMany}} as never,"org","digital");
 expect(audience).toEqual({OR:[{clientId:{in:["digital","marketing"]}},{destination:{in:["wa-group:operational@g.us"]}}]});
 expect(findMany.mock.calls[1][0].where).toMatchObject({organizationId:"org",source:"WHATSAPP_API",senderEmail:{in:["wa-group:operational@g.us"]}});
});
it("does not widen the audience when a client has no group history",async()=>{
 const findMany=vi.fn().mockResolvedValue([]);expect(await surveyAudience({serviceTicket:{findMany}} as never,"org","client")).toEqual({clientId:"client"});expect(findMany).toHaveBeenCalledOnce();
});
