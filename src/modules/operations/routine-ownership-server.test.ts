import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));vi.mock("@/lib/prisma",()=>({prisma:{}}));
const m=vi.hoisted(()=>({routines:vi.fn(),update:vi.fn(),lock:vi.fn(),reassign:vi.fn()}));
vi.mock("./routine-reassign-server",()=>({reassignRoutine:m.reassign}));
import {fillMissingRoutineOwners,inheritedOwner} from "./routine-ownership-server";
const tx={operationClientProcess:{findMany:m.routines,update:m.update},$queryRaw:m.lock} as never;
const member={organizationId:"org",userId:"manager"} as never;
const row=(id:string,name:string,responsibleId:string|null)=>({id,clientId:"client",responsibleId,process:{name}});
beforeEach(()=>{vi.resetAllMocks();m.reassign.mockResolvedValue({transferred:1,pausedTimers:0});});
it("only fills unassigned dependents, never another reconciliation or a manually owned sibling",async()=>{
 m.routines.mockResolvedValue([row("source","Conciliação de Recebimentos","new"),row("yield","Lançar Rendimentos de Aplicação","manual"),row("empty","Emissão de Nota Fiscal",null),row("payment","Conciliação de Pagamentos",null),row("card","Conciliar Faturas de Cartão de Crédito",null)]);
 expect(await fillMissingRoutineOwners(tx,member,"client","Conciliação de Recebimentos","new")).toEqual({transferred:1,pausedTimers:0});expect(m.routines.mock.calls[0][0].where).toMatchObject({clientId:"client",active:true,responsibleId:null,client:{organizationId:"org"}});expect(m.update.mock.calls.map(c=>c[0].where.id)).toEqual(["empty"]);expect(m.reassign).toHaveBeenCalledWith(tx,member,"empty","new",{onlyUnassigned:true});
});
it("does not propagate edits from an application-yield routine back to any source",async()=>{expect(await fillMissingRoutineOwners(tx,member,"client","Lançar Rendimentos de Aplicação","manual")).toEqual({transferred:0,pausedTimers:0});expect(m.routines).not.toHaveBeenCalled();expect(m.reassign).not.toHaveBeenCalled();});
it("does not erase dependent owners when a source is unassigned",async()=>{await fillMissingRoutineOwners(tx,member,"client","Conciliação de Recebimentos",null);expect(m.routines).not.toHaveBeenCalled();expect(m.update).not.toHaveBeenCalled();});
it("still resolves reconciliation defaults for a newly created unassigned dependent",async()=>{m.routines.mockResolvedValue([row("source","Conciliação de Recebimentos","default")]);expect(await inheritedOwner(tx,"client","Lançar Rendimentos de Aplicação",true)).toBe("default");m.routines.mockResolvedValue([]);await expect(inheritedOwner(tx,"client","Lançar Rendimentos de Aplicação",true)).rejects.toMatchObject({status:409});expect(await inheritedOwner(tx,"client","Lançar Rendimentos de Aplicação")).toBeNull();});
