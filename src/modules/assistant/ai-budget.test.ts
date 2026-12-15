import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const mock=vi.hoisted(()=>({lock:vi.fn(),count:vi.fn(),update:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:mock.transaction}}));
import {reserveAssistantAI,assistantDayStart,assistantDailyLimit} from "./ai-budget";
import type {AssistantMember} from "./auth";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("OPENAI_ASSISTANT_DAILY_REQUESTS","");mock.count.mockResolvedValue(0);mock.transaction.mockImplementation(fn=>fn({$executeRaw:mock.lock,assistantMessage:{count:mock.count,update:mock.update}}));});
afterEach(()=>vi.unstubAllEnvs());
describe("orçamento por usuário",()=>{
 it("usa dia de Brasília e limite conservador mesmo com variável inválida",()=>{
  expect(assistantDayStart(new Date("2026-12-14T01:00:00Z")).toISOString()).toBe("2026-12-13T03:00:00.000Z");
  vi.stubEnv("OPENAI_ASSISTANT_DAILY_REQUESTS","invalid");expect(assistantDailyLimit()).toBe(300);
 });
 it("reserva sob trava transacional com organização e usuário",async()=>{
  await reserveAssistantAI({organizationId:"org",userId:"u"} as AssistantMember,"msg",null);
  expect(mock.lock).toHaveBeenCalledTimes(1);
  expect(mock.count.mock.calls[0][0].where).toMatchObject({role:"USER",conversation:{organizationId:"org",userId:"u"},metadata:{path:["aiReserved"],equals:true}});
  expect(mock.update.mock.calls[0][0]).toMatchObject({where:{id:"msg"},data:{metadata:{aiReserved:true}}});
  expect(mock.lock.mock.invocationCallOrder[0]).toBeLessThan(mock.count.mock.invocationCallOrder[0]);
 });
 it("limite esgotado não reserva nem abre chamadas externas",async()=>{
  mock.count.mockResolvedValue(300);await expect(reserveAssistantAI({organizationId:"o",userId:"u"} as AssistantMember,"m",null)).rejects.toThrow("limite pessoal diário de 300");
  expect(mock.update).not.toHaveBeenCalled();
 });
});

it("permite a pergunta 300 e respeita um limite configurado explicitamente",async()=>{mock.count.mockResolvedValue(299);await reserveAssistantAI({organizationId:"o",userId:"u"} as AssistantMember,"m",null);expect(mock.update).toHaveBeenCalledOnce();vi.stubEnv("OPENAI_ASSISTANT_DAILY_REQUESTS","450");expect(assistantDailyLimit()).toBe(450);vi.stubEnv("OPENAI_ASSISTANT_DAILY_REQUESTS","900");expect(assistantDailyLimit()).toBe(500);});
