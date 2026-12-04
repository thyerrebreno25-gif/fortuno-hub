import { z } from "zod";
const values = z.array(z.string().trim().min(1).max(180)).max(100).default([]);
export const triageRuleSchema = z.object({
    id: z.string().min(1).max(100),
    label: z.string().trim().min(1).max(180),
    kind: z.enum(["CLIENT", "BLOCK"]),
    clientId: z.string().max(100).nullable().default(null),
    approved: z.boolean().default(false),
    emails: values,
    domains: values,
    documents: values,
    names: values,
});
export const triagePolicySchema = z.object({
    version: z.literal(1),
    mode: z.enum(["SIMULATION", "AUTOMATIC"]).default("SIMULATION"),
    assignAutomatically:z.boolean().default(false),
    rules: z.array(triageRuleSchema).max(300),
}).refine(p => new Set(p.rules.map(r => r.id)).size === p.rules.length, {
    message: "Cada regra precisa de um identificador único.",
});
export type EmailTriagePolicy = z.infer<typeof triagePolicySchema>;
export const emptyTriagePolicy: EmailTriagePolicy = { version: 1, mode: "SIMULATION", assignAutomatically:false, rules: [] };
export const triageNormalize = (value: string) => value.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ")
    .trim().replace(/\s+/g, " ");
export const platformSenderDomains = new Set([
    "fortunogestao.com.br", "organizebpo.com", "bwa.global", "asaas.com", "asaas.com.br",
    "irecebi.com", "irecebi.com.br", "mastertributario.com.br", "contaazul.com",
]);
export const sharedTriageDomains = new Set([
    ...platformSenderDomains, "gmail.com", "googlemail.com", "hotmail.com", "outlook.com",
    "live.com", "yahoo.com", "yahoo.com.br", "msn.com", "icloud.com", "uol.com.br",
    "bol.com.br", "terra.com.br", "hotmail.com.br", "outlook.com.br", "live.com.br", "ig.com.br", "globo.com", "r7.com", "oi.com.br", "zipmail.com.br", "proton.me", "protonmail.com", "mail.com", "aol.com", "me.com", "casula.net", "studiovelocity.com.br", "jadlog.com.br",
    "jadlogbrasilia.com.br", "jadloggoiania.com.br", "grupolead.com.br",
]);
export function domainIsShared(domain: string, domains = sharedTriageDomains) {
    const normalized = domain.replace(/^@/, "").toLowerCase();
    return [...domains].some(d => normalized === d || normalized.endsWith("." + d));
}
export const triageCategoryLabels: Record<string, string> = {
    PAYABLE: "Contas a pagar", RECEIVABLE: "Contas a receber", PAYROLL: "Folha / DP",
    TAX: "Impostos", RECONCILIATION: "Conciliação", SECURITY: "Segurança",
    RESTRICTED: "Restrito", INFORMATIONAL: "Informativo", OTHER: "Outros", AMBIGUOUS: "Financeiro ambíguo",
};
