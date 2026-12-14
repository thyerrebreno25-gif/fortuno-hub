import {beforeEach,describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:mocks.query,$executeRaw:mocks.execute}}));
import {withAIArtifact,aiFingerprint} from "./artifacts";
beforeEach(()=>vi.resetAllMocks());
describe("cache de resultados de IA",()=>{
 it("reaproveita inclusive resultado nulo sem nova requisição",async()=>{
  mocks.query.mockResolvedValue([{status:"READY",result:null}]);const generate=vi.fn();
  expect(await withAIArtifact("org","kind","hash",generate)).toEqual({result:null,cached:true});
  expect(generate).not.toHaveBeenCalled();expect(mocks.execute).not.toHaveBeenCalled();
 });
 it("bloqueia execução concorrente e respeita intervalo após erro",async()=>{
  mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  const generate=vi.fn();await expect(withAIArtifact("org","kind","hash",generate)).rejects.toThrow(/processada/);expect(generate).not.toHaveBeenCalled();
  mocks.query.mockResolvedValueOnce([{status:"FAILED"}]);await expect(withAIArtifact("org","kind","hash",generate)).rejects.toThrow(/recentemente/);
 });
 it("salva resultado com escopo e libera a reserva também quando falha",async()=>{
  mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{fingerprint:"hash"}]);
  expect(await withAIArtifact("org","kind","hash",async()=>({summary:"ok"}))).toEqual({result:{summary:"ok"},cached:false});
  expect(mocks.execute.mock.calls[0].slice(1)).toContain("org");
  mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{fingerprint:"hash2"}]);
  await expect(withAIArtifact("org","kind","hash2",async()=>{throw Error("falha");})).rejects.toThrow("falha");
  expect(mocks.execute.mock.calls[1][0].join("")).toContain("FAILED");
 });
 it("usa hash determinístico sem conteúdo bruto na chave",()=>{
  expect(aiFingerprint({text:"confidencial"})).toMatch(/^[a-f0-9]{64}$/);
  expect(aiFingerprint({text:"a"})).not.toBe(aiFingerprint({text:"b"}));
 });
});
