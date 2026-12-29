import type {PilotReading} from "./server/pilot-reading";
import type {PilotAIReview} from "./pilot-model";
import type {AuditAccountBalance} from "./transitory-accounts";
import type {AuditFindingDraft} from "./types";
export type McpPilotBase={clientId:string;company:unknown;reading:PilotReading;accounts:Array<{id:string;nome:string;tipo?:string}>;categories:unknown[];costCenters:unknown[];catalog:Array<{name:string;description?:string;readOnly:boolean;parameters:string[];required:string[]}>;calls:number;collectedAt:string};
export type McpPilotBalances={accounts:AuditAccountBalance[];findings:AuditFindingDraft[];reading:PilotReading;segments:number;calls:number};
export type McpPilotReview={review:PilotAIReview;cached:boolean};
export type McpPilotComparison={matches:boolean;movementsMatch:boolean;pendingMatch:boolean;balancesMatch:boolean;mcpRows:number;apiRows:number;checkedAt:string;limitation:string};
