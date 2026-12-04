import { describe, expect, it } from "vitest";
import { evaluateEmailTriage } from "./triage-engine";
import { emptyTriagePolicy, triagePolicySchema, type EmailTriagePolicy } from "./triage-policy";
const client = { id: "a", name: "Empresa Aurora LTDA", document: "12345678000190", operationalEmail: "cliente@aurora.test", operationalEmailCc: null, serviceAliases: "Aurora Turismo", generalResponsibleId: "geral", operationLeaderId: "gestor", payableResponsibleId: "pagar", receivableResponsibleId: "receber", serviceSquad: "SQUAD_1" as const };
const other = { ...client, id: "b", name: "Empresa Horizonte LTDA", document: "99888777000166", operationalEmail: "cliente@horizonte.test", serviceAliases: null };
const message = { senderEmail: "fornecedor@cobranca.test", subject: "Documento", textBody: "Segue boleto" };
const rule = { id: "r", label: "Base revisada", kind: "CLIENT" as const, clientId: "a", approved: true, emails: [], domains: [], documents: [], names: [] };
const check = (patch = {}, clients: Parameters<typeof evaluateEmailTriage>[1] = [client], rules: EmailTriagePolicy["rules"] = []) => evaluateEmailTriage({ ...message, ...patch }, clients, [], { ...emptyTriagePolicy,assignAutomatically:true, rules });
describe("triagem conservadora de e-mails", () => {
    it("direciona endereço exato exclusivo ao responsável AP", () => { expect(check({ senderEmail: "CLIENTE@AURORA.TEST" })).toMatchObject({ clientId: "a", assignedToId: "pagar", confidence: 85 }); });
    it("usa o CNPJ do tomador e ignora o do fornecedor", () => { expect(check({ textBody: "Tomador CNPJ: 12.345.678/0001-90\nEmitente CNPJ: 99.888.777/0001-66\nBoleto" }, [client, other])).toMatchObject({ clientId: "a", assignedToId: "pagar" }); });
    it("não concatena números separados por palavras", () => { expect(check({ textBody: "Pedido 12345678. Contrato 000190" }).clientId).toBeNull(); });
    it("não usa remetente de plataforma como vínculo exclusivo", () => { expect(check({ senderEmail: "noreply@alerts.asaas.com" }, [{ ...client, operationalEmail: "noreply@alerts.asaas.com" }]).clientId).toBeNull(); });
    it("mantém endereço compartilhado sem CNPJ em revisão", () => { expect(check({ senderEmail: "cliente@aurora.test" }, [client, { ...other, operationalEmail: client.operationalEmail }])).toMatchObject({ clientId: null, assignedToId: null, reviewRequired: true }); });
    it("não transforma domínio de grupo em identidade automática", () => { expect(check({ senderEmail: "financeiro@casula.net" }, [client], [{ ...rule, domains: ["casula.net"] }]).clientId).toBeNull(); });
    it("domínio corporativo aprovado sozinho só sugere", () => { expect(check({ senderEmail: "outro@aurora.test" }, [client], [{ ...rule, domains: ["aurora.test"] }])).toMatchObject({ clientId: "a", confidence:85, assignedToId:"pagar" }); });
    it("identifica destinatário original em encaminhamento", () => { expect(check({ textBody: "Para: Cliente <cliente@aurora.test>\nSegue boleto" }).clientId).toBe("a"); });
    it("usa razão social validada no assunto", () => { expect(check({ subject: "Empresa Aurora LTDA: boleto" }).assignedToId).toBe("pagar"); });
    it("não escolhe entre dois clientes fortes", () => { expect(check({ textBody: "Tomador 12.345.678/0001-90; Cliente 99.888.777/0001-66" }, [client, other]).clientId).toBeNull(); });
    it("não aprende regras candidatas ainda não aprovadas", () => { expect(check({}, [client], [{ ...rule, approved: false, emails: [message.senderEmail] }]).clientId).toBeNull(); });
    it("ex-cliente confirmado vai apenas para spam no Hub", () => { expect(check({}, [client], [{ ...rule, kind: "BLOCK", clientId: null, emails: [message.senderEmail] }])).toMatchObject({ isSpam: true, clientId: null, assignedToId: null }); });
    it("não oculta mensagem com cliente ativo e ex-cliente em conflito", () => { expect(check({ textBody: "Tomador 12.345.678/0001-90" }, [client], [{ ...rule, kind: "BLOCK", clientId: null, emails: [message.senderEmail] }])).toMatchObject({ isSpam: false, clientId: null, reviewRequired: true }); });
    it.each([['Código de verificação: 123456', 'SECURITY'], ['Resultado de exame', 'RESTRICTED']])("não distribui conteúdo restrito %s", (subject, category) => { expect(check({ senderEmail: client.operationalEmail, subject })).toMatchObject({ category, clientId: null, assignedToId: null }); });
    it.each([['Folha de pagamento', 'PAYROLL'], ['Guia DARF', 'TAX'], ['Extrato bancário', 'RECONCILIATION'], ['Contas a pagar e contas a receber', 'AMBIGUOUS']])("mantém categoria especializada %s sem operador automático", (subject, category) => { expect(check({ senderEmail: client.operationalEmail, subject })).toMatchObject({ category, clientId: "a", assignedToId: null, reviewRequired: true }); });
    it("boleto emitido para cobrar cliente é contas a receber", () => { expect(check({ senderEmail: client.operationalEmail, subject: "Boleto emitido para cobrar cliente" }).assignedToId).toBe("receber"); });
    it("nota fiscal recebida de fornecedor não é emissão do cliente", () => { expect(check({ subject: "Nota fiscal emitida", textBody: "Tomador: Empresa Aurora LTDA" })).toMatchObject({ category: "PAYABLE", assignedToId: "pagar" }); });
    it("ignora propaganda da plataforma após o rodapé", () => { expect(check({ senderEmail: client.operationalEmail, textBody: "Boleto. Construído por IRecebi - contas a receber" }).category).toBe("PAYABLE"); });
    it("ignora cliente em mensagem antiga citada", () => { expect(check({ textBody: "Obrigado\n> Cliente: Empresa Aurora LTDA" }).clientId).toBeNull(); });
    it("usa identidade confirmada manualmente", () => { expect(evaluateEmailTriage(message, [client], [{ clientId: "a", normalizedEmail: message.senderEmail }], emptyTriagePolicy).clientId).toBe("a"); });
    it("não cria responsável quando o cadastro está vazio", () => { expect(check({ senderEmail: client.operationalEmail }, [{ ...client, payableResponsibleId: null }])).toMatchObject({ clientId: "a", assignedToId: null, reviewRequired: true }); });
    it("rejeita identificadores duplicados no arquivo", () => { expect(triagePolicySchema.safeParse({ ...emptyTriagePolicy, rules: [rule, rule] }).success).toBe(false); });
});

it("não confunde a palavra das com guia tributária",()=>{expect(check({senderEmail:client.operationalEmail,subject:"Boleto das parcelas de novembro"}).category).toBe("PAYABLE");});

it("ignora CNPJ do emitente em linha separada",()=>{expect(check({textBody:"Emitente\nCNPJ: 99.888.777/0001-66\nTomador\nCNPJ: 12.345.678/0001-90\nBoleto"},[client,other]).clientId).toBe("a");});

it("first-stage identification never requires or selects an owner",()=>{expect(evaluateEmailTriage({...message,senderEmail:client.operationalEmail},[client],[],emptyTriagePolicy)).toMatchObject({clientId:"a",assignedToId:null,identificationOnly:true,reviewRequired:false});});
it("recognizes a new employee in a registered exclusive company domain",()=>{expect(evaluateEmailTriage({...message,senderEmail:"novo@aurora.test"},[client],[],emptyTriagePolicy).clientId).toBe("a");});

it("uses the receiving client mailbox instead of its customer mentioned on an invoice",()=>{expect(evaluateEmailTriage({...message,recipientEmails:["financeiro@aurora.test"],textBody:"Tomador: Empresa Horizonte LTDA\nCNPJ: 99.888.777/0001-66\nBoleto"},[client,other],[],emptyTriagePolicy)).toMatchObject({clientId:"a",assignedToId:null});});
it("keeps conflicting explicit recipient clients for review",()=>{expect(evaluateEmailTriage({...message,recipientEmails:[client.operationalEmail,other.operationalEmail]},[client,other],[],emptyTriagePolicy).clientId).toBeNull();});
