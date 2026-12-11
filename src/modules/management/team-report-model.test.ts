
import {expect,it} from "vitest";
import {teamReportSnapshot,teamReportMessage} from "./team-report-model";
import {teamFixture} from "./__fixtures__/team-report";

it("isolates every team and recomputes totals without carrying global or customer details",()=>{
 const report=teamReportSnapshot(teamFixture,"Elite do Fluxo"),json=JSON.stringify(report);
 expect(report.rows).toHaveLength(5);expect(report.emailTickets).toMatchObject({open:10,received:15,resolved:5,unassigned:0});
 for(const s of ["Outra pessoa","Pedro Duarte","Força Tática","PRIVATE","GLOBAL_PRIVATE","999"])expect(json).not.toContain(s);
 expect(teamFixture.rows).toHaveLength(11);expect(report.serviceSnapshot).toBeUndefined();expect(report.feedback).toBeUndefined();expect(report.pendingWork).toBeUndefined();
 expect(teamReportSnapshot(teamFixture,"Força Tática Financeira").rows.map(p=>p.name)).toContain("Pedro Duarte");
});
it("has a team greeting without dashboard links or management wording",()=>{const text=teamReportMessage("Elite do Fluxo",teamFixture.day);expect(text).toContain("Elite do Fluxo");expect(text).not.toMatch(/https?:|dashboard|gestão/i);});
