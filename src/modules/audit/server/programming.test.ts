import {beforeEach,it,expect,vi} from "vitest";
const db=vi.hoisted(()=>({find:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{operationActivity:{findFirst:db.find}}}));
import {auditProgramming} from "./programming";
beforeEach(()=>vi.resetAllMocks());
it("preserva a criação antiga sem programar ou consultar tarefas automaticamente",async()=>{expect(await auditProgramming("o","c",undefined)).toBeNull();expect(db.find).not.toHaveBeenCalled();});
it("revalida organização e cliente e preserva a data real da ocorrência",async()=>{db.find.mockResolvedValue({id:"activity",scheduledDate:new Date("2026-12-17T00:00Z"),dueAt:new Date("2026-12-16T21:00Z"),process:{name:"Auditoria Quinzenal"},clientProcess:null,responsibleId:"owner"});expect(await auditProgramming("o","c","activity")).toEqual({activityId:"activity",scheduledDay:"2026-12-17",dueAt:"2026-12-16T21:00:00.000Z",responsibleId:"owner"});expect(db.find.mock.calls[0][0].where).toMatchObject({organizationId:"o",clientId:"c",deletedAt:null,status:{not:"DISREGARDED"}});});
it("recusa tarefa de outro escopo ou processo sem alterar a tarefa",async()=>{db.find.mockResolvedValue(null);await expect(auditProgramming("o","c","foreign")).rejects.toThrow("não está disponível");db.find.mockResolvedValue({process:{name:"Conciliação de Pagamentos"},clientProcess:{recurrenceType:"DAILY",recurrenceData:{interval:1}}});await expect(auditProgramming("o","c","other")).rejects.toThrow("não está disponível");});
