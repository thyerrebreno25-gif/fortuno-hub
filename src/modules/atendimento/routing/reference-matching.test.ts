import { expect, it } from "vitest";
import { prepareReferenceRules } from "./reference-matching";
const rule = { id: "r", label: "Aurora", kind: "CLIENT" as const, clientId: null, approved: false, emails: ["financeiro@aurora.test"], domains: [], documents: [], names: [] };
it("maps a unique reference directly to its registered client", () => { expect(prepareReferenceRules([rule], [{ id: "a", name: "Aurora Marketing Digital LTDA", serviceAliases: null }])[0]).toMatchObject({ clientId: "a", approved: true }); });
it("leaves shared brands unconfirmed", () => { expect(prepareReferenceRules([rule], [{ id: "a", name: "Aurora Sul LTDA", serviceAliases: null }, { id: "b", name: "Aurora Norte LTDA", serviceAliases: null }])[0]).toMatchObject({ clientId: null, approved: false }); });
it("does not learn a shared platform address or generic short brand", () => { expect(prepareReferenceRules([{ ...rule, label: "ABC", emails: ["noreply@asaas.com"], domains: ["gmail.com"] }], [{ id: "a", name: "ABC LTDA", serviceAliases: null }])[0]).toMatchObject({ approved: false, emails: [], domains: [] }); });
it("does not invent a client that is absent from the current database", () => { expect(prepareReferenceRules([rule], [])[0]).toMatchObject({ clientId: null, approved: false }); });
it("does not activate unconfirmed ex-client spam candidates from reference material", () => { expect(prepareReferenceRules([{ ...rule, kind: "BLOCK", names: ["Empresa antiga LTDA"] }], [])[0].approved).toBe(false); });
