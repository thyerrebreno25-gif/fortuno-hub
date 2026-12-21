import {expect,it} from "vitest";
import {auditFindingSuggestion} from "./finding-suggestions";
it("preserves the concrete AI suggestion through saved finding evidence",()=>{
 expect(auditFindingSuggestion({title:"Competência",evidence:[{label:"Sugestão de ajuste",value:"Alterar a competência para 11/2026 após conferir a guia."}]})).toBe("Alterar a competência para 11/2026 após conferir a guia.");
});
it("only proposes an exact month when an explicit suggested competence supports it",()=>{
 expect(auditFindingSuggestion({title:"Competência incorreta",ruleCode:"CA_COMPETENCE",evidence:[{label:"Competência sugerida",value:"2026-11"}]})).toContain("11/2026");
 expect(auditFindingSuggestion({title:"Competência incorreta",ruleCode:"CA_COMPETENCE",evidence:[{label:"Competência",value:"2026-11"}]})).not.toContain("11/2026");
});
it("never tells operators to create an unsupported balancing entry or remove a possible duplicate",()=>{
 expect(auditFindingSuggestion({title:"Saldo Cielo",ruleCode:"CA_TRANSITORY_NONZERO"})).toContain("não criar ajuste apenas para zerar");
 expect(auditFindingSuggestion({title:"Possível duplicidade",ruleCode:"DIRECTOR_DUPLICATE"})).toContain("Não excluir somente pela semelhança");
 expect(auditFindingSuggestion({title:"Revisão",evidence:{malformed:true}})).toContain("Conferir os registros");
});
