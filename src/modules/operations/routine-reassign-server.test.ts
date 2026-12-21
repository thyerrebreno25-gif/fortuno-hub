import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));vi.mock("@/lib/prisma",()=>({prisma:{}}));
import {reassignRoutine} from "./routine-reassign-server";
it("fills unassigned tasks without touching a manual owner, and pauses only the transferred running task",async()=>{
 const now=new Date(),rows=[{id:"empty",responsibleId:null},{id:"manual",responsibleId:"manual-owner"}],update=vi.fn().mockResolvedValue({count:1}),events=vi.fn(),stop=vi.fn().mockResolvedValue({count:1});
 const find=vi.fn(async({where}:{where:{responsibleId?:null}})=>where.responsibleId===null?rows.filter(r=>r.responsibleId===null):rows),timers=vi.fn().mockResolvedValue([{id:"timer",activityId:"empty",startedAt:new Date(+now-60000)}]);
 const tx={operationActivity:{findMany:find,updateMany:update},operationTimeEntry:{findMany:timers,updateMany:stop},operationEvent:{createMany:events}} as never;
 expect(await reassignRoutine(tx,{organizationId:"org",userId:"manager"} as never,"yield","default",{onlyUnassigned:true})).toEqual({transferred:1,pausedTimers:1});expect(update.mock.calls[0][0]).toMatchObject({where:{clientProcessId:"yield",organizationId:"org",responsibleId:null,id:{in:["empty"]}},data:{responsibleId:"default"}});expect(update.mock.calls[1][0]).toMatchObject({where:{responsibleId:"default",id:{in:["empty"]},status:"IN_PROGRESS"},data:{status:"PAUSED"}});expect(events.mock.calls[0][0].data).toHaveLength(1);expect(events.mock.calls[0][0].data[0]).toMatchObject({activityId:"empty",metadata:{action:"FILL_ROUTINE_DEFAULT",fromResponsibleId:null,toResponsibleId:"default"}});expect(timers.mock.calls[0][0].where.activity).toMatchObject({responsibleId:null,clientProcessId:"yield"});
});
