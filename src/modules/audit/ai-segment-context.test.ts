import {expect,it} from "vitest";
import {auditSegmentContext} from "./ai-segment-context";
import type {PilotReading} from "./server/pilot-reading";
it("keeps full ledgers and MCP tool traces out of repeated AI segment context",()=>{
 const row={ref:"current:1"},large=Array.from({length:10000},()=>({description:"Private source data"}));
 const reading={rows:[row],analysisContext:{source:"CONTA_AZUL_MOVEMENTS",transport:"MCP",director:{context:{currentRecords:large}},toolCalls:large,directorCandidates:[],accountBalances:[]}} as unknown as PilotReading;
 const result=auditSegmentContext(reading,reading.rows);expect(JSON.stringify(result)).not.toContain("Private source data");expect(result).toMatchObject({source:"CONTA_AZUL_MOVEMENTS",transport:"MCP"});expect(JSON.stringify(result).length).toBeLessThan(500);
});
