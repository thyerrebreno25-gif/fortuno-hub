import {expect,it} from "vitest";
import {focusedNotionText} from "./notion-query";
it("responde regime tributário sem despejar o cadastro",()=>{
 expect(focusedNotionText("Cliente",{"Regime Tributário":"Lucro Presumido",Healthscore:"75","Nome Fantasia":"Empresa"},[{type:"paragraph",text:"Uma nota sem relação com o pedido"}],"qual o regime tributário no Notion?")).toBe("Regime Tributário: Lucro Presumido");
});
it("resume a ficha sem campos vazios e indicadores não pedidos",()=>{
 expect(focusedNotionText("Cliente",{"Nome Fantasia":"Empresa",CNPJ:"",Healthscore:"75",Supervisão:"Pedro"},[],"me manda as informações do Notion")).toBe("Nome Fantasia: Empresa\nSupervisão: Pedro");
});
