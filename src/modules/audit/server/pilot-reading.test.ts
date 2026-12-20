import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({read:vi.fn()}));vi.mock("./conta-azul-financial-source",()=>({fetchContaAzulAuditPeriod:m.read}));vi.mock("@/modules/ai/artifacts",()=>({aiFingerprint:(v:unknown)=>JSON.stringify(v)}));
vi.mock("./pilot-settlements",()=>({enrichPilotSettlements:vi.fn().mockResolvedValue({queried:1,available:1,unavailable:0,notApplicable:0,datedRows:0,withComposition:0})}));
import {readAuditPilot} from "./pilot-reading";
const row={id:"a",flow:"PAYABLE",description:"Fornecedor",counterparty:null,categories:[],costCenters:[],dueDate:"2026-11-01",competenceDate:null,status:"PAGO",total:20,paid:20,outstanding:0};
const base={payable:[row],receivable:[],all:[row]},empty={payable:[],receivable:[],all:[]};
beforeEach(()=>{vi.resetAllMocks();m.read.mockResolvedValueOnce(base).mockResolvedValueOnce(empty).mockResolvedValueOnce(base).mockResolvedValueOnce(empty);});
it("reads the selected and full historical periods twice with different page sizes and no sampling",async()=>{const reading=await readAuditPilot("hb","2026-11-01","2026-11-30",3);expect(m.read.mock.calls[1].slice(0,3)).toEqual(["hb","2026-08-01","2026-10-31"]);expect(m.read.mock.calls[2][4]).toMatchObject({pageSize:7,strict:true});expect(reading).toMatchObject({verified:true,totals:{currentPayable:{count:1,totalCents:2000}}});expect(reading.rows[0].ref).toBe("CURRENT:PAYABLE:a");});
it("does not approve a reading that changed between requests",async()=>{m.read.mockReset().mockResolvedValueOnce(base).mockResolvedValueOnce(empty).mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);await expect(readAuditPilot("hb","2026-11-01","2026-11-30",3)).rejects.toThrow("divergiram");});
