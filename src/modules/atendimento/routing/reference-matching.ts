import { domainIsShared, platformSenderDomains, triageNormalize, type EmailTriagePolicy } from "./triage-policy";
type Client = {
    id: string;
    name: string;
    serviceAliases: string | null;
};
const core = (value: string) => triageNormalize(value).replace(/\b(?:ltda|eireli|limitada|me|epp|sa)\b/g, " ").trim().replace(/\s+/g, " ");
export function prepareReferenceRules(rules: EmailTriagePolicy["rules"], clients: Client[]) {
    const prepared = rules.map(rule => {
        const names = [rule.label, ...rule.names].map(core).filter(n => n.length >= 5);
        const matches = clients.filter(c => [c.name, ...(c.serviceAliases || "").split(/[,;\n]/)].map(core).some(name => names.some(n => name === n || (" " + name + " ").includes(" " + n + " "))));
        const client = matches.length === 1 ? matches[0] : null;
        const emails = rule.emails.filter(email => !domainIsShared(email.split("@")[1] || "", platformSenderDomains));
        const domains = rule.domains.filter(domain => !domainIsShared(domain));
        const safeNames = rule.names.filter(n => n.trim().length >= 5);
        const usable = emails.length + domains.length + safeNames.length + rule.documents.length > 0;
        return { ...rule, emails, domains, names: client ? [...new Set([...safeNames, client.name])] : safeNames, clientId: rule.kind === "CLIENT" ? client?.id || null : null, approved: rule.kind === "CLIENT" ? Boolean(client && usable) : false };
    });
    const owners = new Map<string, Set<string>>();
    for (const r of prepared)
        for (const email of r.emails) {
            const key = email.toLowerCase();
            const set = owners.get(key) || new Set<string>();
            set.add(r.clientId || core(r.label));
            owners.set(key, set);
        }
    return prepared.map(r => r.kind === "CLIENT" ? { ...r, emails: r.emails.filter(e => owners.get(e.toLowerCase())?.size === 1) } : r);
}
