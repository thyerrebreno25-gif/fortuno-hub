import {expect,it} from "vitest";
import {attachmentSelectionProblem,canSubmitAttachments} from "./attachment-access";
const owned={canSend:true,sendingText:false,sendingAttachments:false};
it("lets an assigned operator prepare the next attachment during a text send but prevents concurrent submission",()=>{
 const access={...owned,sendingText:true};expect(attachmentSelectionProblem(access)).toBeNull();expect(canSubmitAttachments(access)).toBe(false);
 expect(canSubmitAttachments(owned)).toBe(true);
});
it("distinguishes assignment permission from an attachment already uploading",()=>{
 expect(attachmentSelectionProblem({...owned,sendingAttachments:true})).toContain("conclusão do envio");
 expect(attachmentSelectionProblem({...owned,canSend:false})).toContain("Assuma");
 expect(attachmentSelectionProblem({...owned,canSend:false,reason:"Volte para responder"})).toBe("Volte para responder");
 expect(canSubmitAttachments({...owned,canSend:false})).toBe(false);
});
