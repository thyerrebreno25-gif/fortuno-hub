import {expect,it} from "vitest";
import {socialReply,notionFollowUp} from "./conversation";
it.each(["oi","Olá","Oi, tudo bem?","Bom dia!","Boa tarde, assistente!"])("responde %s de forma breve",prompt=>{
 expect(socialReply(prompt,"Breno Lopes")).toMatch(/Breno/);
 expect(socialReply(prompt)).not.toContain("OpenAI");
});
it("responde agradecimento e ajuda sem confundir uma pergunta real",()=>{
 expect(socialReply("Obrigado")).toContain("Por nada");
 expect(socialReply("Pode me ajudar?")).toContain("Me conta");
 expect(socialReply("Bom dia, qual o acesso Bradesco da Jadlog?")).toBeNull();
});
it("mantém somente o contexto do Notion do mesmo cliente",()=>{
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"get_client_notion_access",arguments:{client_id:"jad"},ok:true}]}}];
 expect(notionFollowUp("E o Itaú?",history,"jad")).toContain("Notion");
 expect(notionFollowUp("E o Itaú?",history,"conta")).toBe("E o Itaú?");
 expect(notionFollowUp("Qual o saldo?",history,"jad")).toBe("Qual o saldo?");
});
