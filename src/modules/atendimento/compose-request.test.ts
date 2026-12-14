import {afterEach,expect,it,vi} from "vitest";
import {composeRequest} from "./compose-request";
afterEach(()=>vi.unstubAllGlobals());
it.each([null,"invalid-json"])("never claims success or permits automatic resend for an invalid send acknowledgement (%s)",async body=>{
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(body===null?new Response("{}"):new Response("html")));
 await expect(composeRequest({action:"send"})).rejects.toMatchObject({code:"EMAIL_SEND_UNCONFIRMED"});
});
it("preserves an uncertain send on a network failure",async()=>{vi.stubGlobal("fetch",vi.fn().mockRejectedValue(Error("offline")));await expect(composeRequest({action:"send"})).rejects.toMatchObject({code:"EMAIL_SEND_UNCONFIRMED"});});
it("keeps validation errors editable and only confirms a provider-acknowledged send",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:"Destinatário inválido."}),{status:400})).mockResolvedValueOnce(new Response(JSON.stringify({sent:true,ticketId:"t"})));
 vi.stubGlobal("fetch",fetch);await expect(composeRequest({action:"send"})).rejects.toMatchObject({message:"Destinatário inválido.",code:undefined});expect(await composeRequest({action:"send"})).toMatchObject({sent:true});
});
