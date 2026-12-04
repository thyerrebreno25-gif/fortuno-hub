import type { RoutingDecision } from "./classifier";
import { domainIsShared, platformSenderDomains, triageCategoryLabels, triageNormalize as norm, type EmailTriagePolicy } from "./triage-policy";
type Client = {
    id: string;
    name: string;
    document: string | null;
    operationalEmail: string | null;
    operationalEmailCc: string | null;
    serviceAliases: string | null;
    generalResponsibleId: string | null;
    operationLeaderId: string | null;
    payableResponsibleId: string | null;
    receivableResponsibleId: string | null;
    serviceSquad: "SQUAD_1" | "SQUAD_2" | null;
};
type Message = {
    senderEmail: string;
    subject: string;
    textBody: string;
    htmlBody?: string;
    recipientEmails?: string[];
    attachmentNames?: string[];
};
export type TriageDecision = RoutingDecision & {
    category: string;
    reviewRequired: boolean;
};
const has = (text: string, value: string) => value.length >= 5 && (` ${text} `).includes(` ${value} `);
export function evaluateEmailTriage(message: Message, clients: Client[], identities: {
    clientId: string;
    normalizedEmail: string;
}[], policy: EmailTriagePolicy): TriageDecision {
    const sender = message.senderEmail.trim().toLowerCase(), recipients = (message.recipientEmails || []).map(e => e.trim().toLowerCase());
    const html = (message.htmlBody || "").replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, " ").replace(/<\/(?:p|div|tr)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ");
    const raw = (message.subject + "\n" + (message.textBody.trim() || html).split(/constru[ií]do por\s+i\s?recebi|powered by\s+(?:irecebi|asaas)/i)[0].split(/\n(?:Em .{5,120}escreveu:|On .{5,120}wrote:|>)/i)[0] + "\n" + (message.attachmentNames || []).join(" ")).slice(0, 60000), text = norm(raw), subject = norm(message.subject);
    const category = /codigo de (?:acesso|seguranca|verificacao)|autenticacao|redefini.{0,15}senha|one time password/.test(text) ? "SECURITY" : /laudo|diagnostico|prontuario|resultado de exame/.test(text) ? "RESTRICTED" : /folha de pagamento|contracheque|pro labore|departamento pessoal|fopag|ferias|rescisao/.test(text) ? "PAYROLL" : /\bdarf\b|\biss\b|\bissqn\b|guia.{0,15}(?:imposto|das)|tributo|simples nacional/.test(text) ? "TAX" : /extrato|compra aprovada|pix recebido|credito recebido|conciliacao/.test(text) ? "RECONCILIATION" : /contas a pagar/.test(text) && /contas a receber/.test(text) ? "AMBIGUOUS" : /boleto emitido para cobrar cliente|contas a receber|recebimento de vendas|recebimento de cliente|emissao de nota fiscal/.test(text) ? "RECEIVABLE" : /boleto|cobranca|duplicata|contas a pagar|fatura|nota fiscal/.test(text) ? "PAYABLE" : /newsletter|promocao|oferta imperdivel/.test(text) ? "INFORMATIONAL" : "OTHER";
    const area: RoutingDecision["area"] = category === "PAYABLE" ? "ACCOUNTS_PAYABLE" : category === "RECEIVABLE" ? "ACCOUNTS_RECEIVABLE" : ["PAYROLL", "TAX", "RECONCILIATION", "SECURITY", "RESTRICTED", "AMBIGUOUS"].includes(category) ? "UNKNOWN" : "GENERAL";
    const base: TriageDecision = { clientId: null, assignedToId: null, area, squad: null, confidence: 0, reason: "Cliente não identificado; triagem manual.", isSpam: false, spamScore: 0, category, reviewRequired: true,identificationOnly:!policy.assignAutomatically };
    if (category === "SECURITY" || category === "RESTRICTED")
        return { ...base, reason: "Conteúdo restrito: revisar com a gestão, sem distribuição automática." };
    for (const line of raw.split(/[\r\n]+/)) {
        if (/^(?:to|para|destinat[aá]rio original)\s*:/i.test(line.trim()))
            for (const match of line.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi))
                recipients.push(match[0].toLowerCase());
    }
    const usableAddress = (email: string) => !domainIsShared(email.split("@")[1] || "", platformSenderDomains);
    const documentHit = (document: string) => {
        const digits = document.replace(/\D/g, "");
        if (![11, 14].includes(digits.length)) return false;
        const pattern = new RegExp("(?<!\\d)" + digits.split("").join("[.\\s/\\-]*") + "(?!\\d)", "g");
        return [...raw.matchAll(pattern)].some(match => {
            // The nearest party label also covers PDFs converted to multiline email text.
            const before=raw.slice(Math.max(0, match.index!-180),match.index);
            const roles=[...before.matchAll(/\b(emitente|prestador|fornecedor|tomador|cliente|sacado|pagador|comprador)\b/gi)];
            return !/^(emitente|prestador|fornecedor)$/i.test(roles.at(-1)?.[1]||"");
        });
    };
    const partyLines = raw.split(/[\r\n]+/).filter(line => /cliente|tomador|sacado|pagador|destinat[aá]rio|comprador|ol[aá][, ]|prezad[oa]/i.test(line)).map(norm);
    const partyHit = (name: string) => partyLines.some(line => has(line, norm(name)));
    const activeClientIds=new Set(clients.map(c=>c.id));
    const approved = policy.rules.filter(r => r.approved&&(r.kind==="BLOCK"||r.clientId&&activeClientIds.has(r.clientId)));
    const addressOwners = new Map<string, Set<string>>();
    const add = (email: string, id: string) => { email = email.trim().toLowerCase(); if (!email)
        return; const owners = addressOwners.get(email) || new Set<string>(); owners.add(id); addressOwners.set(email, owners); };
    for (const c of clients)
        for (const e of [c.operationalEmail || "", ...(c.operationalEmailCc || "").split(/[,;\n]/)])
            add(e, c.id);
    for (const i of identities)
        add(i.normalizedEmail, i.clientId);
    for (const r of approved)
        if (r.kind === "CLIENT" && r.clientId)
            for (const e of r.emails)
                add(e, r.clientId);
    const domainOwners=new Map<string,Set<string>>();
    for(const [email,owners] of addressOwners){const domain=email.split("@")[1];if(!domain||domainIsShared(domain))continue;const set=domainOwners.get(domain)||new Set<string>();for(const owner of owners)set.add(owner);domainOwners.set(domain,set);}
    const scoreRule = (r: EmailTriagePolicy["rules"][number]) => {
        const emails = r.emails.map(e => e.trim().toLowerCase()).filter(usableAddress);
        if (r.documents.some(documentHit))
            return 95;
        if (r.names.some(n => partyHit(n) || has(subject, norm(n))))
            return 90;
        if (emails.some(e => e === sender || recipients.includes(e)))
            return r.kind === "BLOCK" || emails.some(e => (e === sender || recipients.includes(e)) && addressOwners.get(e)?.size === 1) ? 85 : 45;
        if (r.domains.some(d => { d = d.replace(/^@/, "").toLowerCase(); return !domainIsShared(d) && [sender, ...recipients].some(e => e.split("@")[1] === d); }))
            return r.kind === "BLOCK" ? 85 : 70;
        return 0;
    };
    const candidates = clients.map(client => {
        const reasons: string[] = [], names = [client.name, ...(client.serviceAliases || "").split(/[,;\n]/)].filter(Boolean);
        let score = 0;
        if (documentHit(client.document || "")) {
            score = 95;
            reasons.push("documento do cliente no conteúdo");
        }
        if (names.some(n => partyHit(n) || has(subject, norm(n)))) {
            score = Math.max(score, 90);
            reasons.push("razão social/alias no assunto ou destinatário original");
        }
        const exclusive = [sender, ...recipients].some(e => usableAddress(e) && addressOwners.get(e)?.size === 1 && addressOwners.get(e)?.has(client.id));
        if (exclusive) {
            score = Math.max(score, 85);
            reasons.push("endereço exclusivo confirmado no cadastro");
        }
        if([sender,...recipients].some(email=>{const owners=domainOwners.get(email.split("@")[1]);return owners?.size===1&&owners.has(client.id);})){score=Math.max(score,85);reasons.push("domínio corporativo exclusivo vinculado ao cliente");}
        for (const rule of approved.filter(r => r.kind === "CLIENT" && r.clientId === client.id)) {
            const hit = scoreRule(rule);
            if (hit) {
                score = Math.max(score, hit);
                reasons.push("regra validada: " + rule.label);
            }
        }
        return { client, score, reasons };
    }).filter(c => c.score > 0).sort((a, b) => b.score - a.score);
    const recipientOwners=new Set<string>();
    for(const email of recipients){const exact=addressOwners.get(email);const domain=domainOwners.get(email.split("@")[1]);const owners=exact?.size===1?exact:domain?.size===1?domain:null;if(usableAddress(email)&&owners?.size===1)recipientOwners.add([...owners][0]);}
    const blocks = approved.filter(r => r.kind === "BLOCK" && scoreRule(r) >= 85), strong = candidates.filter(c => c.score >= 85);
    // Never hide an active client's message because another party appears in a footer.
    if (blocks.length && strong.length)
        return { ...base, confidence: 70, reason: "Conflito entre cliente ativo e lista de ex-clientes; conferir manualmente." };
    if (blocks.length)
        return { ...base, isSpam: true, spamScore: 95, confidence: 95, reason: "Ex-cliente validado: " + blocks.map(r => r.label).join(", "), reviewRequired: false };
    if (strong.length > 1&&recipientOwners.size!==1)
        return { ...base, confidence: 70, reason: "Mais de um cliente identificado; CNPJ, unidade ou destinatário precisam de conferência." };
    const preferred=recipientOwners.size===1?[...recipientOwners][0]:null;
    const best = (preferred?candidates.find(c=>c.client.id===preferred&&c.score>=85):null)||candidates[0];
    if (!best)
        return base;
    if (best.score < 85)
        return { ...base, confidence: best.score, reason: "Sugestão sem confirmação: " + best.client.name + ". " + best.reasons.join("; ") };
    const c = best.client;
    const owner = !policy.assignAutomatically?null:area === "ACCOUNTS_PAYABLE" ? c.payableResponsibleId : area === "ACCOUNTS_RECEIVABLE" ? c.receivableResponsibleId : area === "GENERAL" ? c.generalResponsibleId || c.operationLeaderId : null;
    return { ...base, clientId: c.id, assignedToId: owner, squad: c.serviceSquad, confidence: best.score, reason: best.reasons.join("; ") + " · categoria: " + triageCategoryLabels[category], reviewRequired:policy.assignAutomatically?!owner:false };
}
