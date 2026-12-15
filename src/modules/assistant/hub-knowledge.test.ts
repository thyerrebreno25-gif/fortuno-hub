import {expect,it} from "vitest";
import {HUB_WORKFLOW_KNOWLEDGE,publishedHubKnowledge} from "./hub-knowledge";
import {searchPlatformGuide} from "./platform-knowledge";
it("mapeia as regras das frentes do Hub sem substituir dados atuais",()=>{
 expect(HUB_WORKFLOW_KNOWLEDGE.length).toBeGreaterThanOrEqual(15);
 const avulsa=searchPlatformGuide("atividades avulsas tempo cliente");expect(avulsa.some(a=>a.content.includes("20h"))).toBe(true);
 const flow=searchPlatformGuide("onboarding offboarding etapas dias úteis");expect(flow.some(a=>a.content.includes("dias úteis"))).toBe(true);
});
it("só inclui histórico publicado até o instante consultado",()=>{
 const old=publishedHubKnowledge(new Date("2026-12-01T00:00Z"));expect(old).toHaveLength(0);
 expect(publishedHubKnowledge(new Date("2026-12-15T23:00Z")).every(r=>+new Date(r.publishedAt)<=+new Date("2026-12-15T23:00Z"))).toBe(true);
});
