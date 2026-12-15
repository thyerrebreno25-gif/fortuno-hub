import {expect,it} from "vitest";
import {presentPrivateNotion,privateSafeHistory} from "./private-reading";
it("mostra o conteúdo privado no Hub sem enviá-lo ao modelo nem no histórico",()=>{
 const data={client:{name:"Cliente exemplo"},sections:[{title:"Título SENHA_PRIVADA",text:"Senha: SEGREDO_PRIVADO; conta 1234",url:"https://notion.so/example"}],queriedAt:"agora"};
 const result=presentPrivateNotion(data);expect(result.text).toContain("SEGREDO_PRIVADO");expect(JSON.stringify(result.modelResult)).not.toContain("SEGREDO_PRIVADO");expect(JSON.stringify(result.modelResult)).not.toContain("SENHA_PRIVADA");
 const safe=privateSafeHistory([{role:"USER",content:"Quais acessos?"},{role:"ASSISTANT",content:result.text,metadata:{toolEvents:[{name:"get_client_notion_access",ok:true}]}},{role:"USER",content:"E minhas tarefas?"}]);
 expect(safe[1].content).not.toContain("SEGREDO_PRIVADO");expect(safe[2].content).toBe("E minhas tarefas?");
});
