// Standard, global-region API prices checked against Anthropic on 2026-12-22.
export const CLAUDE_MODELS=[{id:"claude-sonnet-5-6",name:"Claude Sonnet 5.6",input:2,output:10,cached:.1},{id:"claude-opus-5-6",name:"Claude Opus 5.6",input:4,output:20,cached:.2},{id:"claude-haiku-5-5",name:"Claude Haiku 5.5",input:.5,output:2.5,cached:.05}] as const;
export const DEFAULT_CLAUDE_MODEL="claude-sonnet-5-6";
export function claudeStandardCost(model:string,input:number,output:number,cached=0,created=0){
 const configured=CLAUDE_MODELS.find(m=>m.id===model);if(!configured)return null;
 const rate=model==="claude-haiku-5-5"&&input+cached+created<=100000?{input:.1,output:.5,cached:.01}:configured;
 // Reserve the 1h cache-write maximum if a response reports cache creation.
 return (input*rate.input+output*rate.output+cached*rate.cached+created*rate.input*2)/1e6;
}
export type ClaudePublicConfig={configured:boolean;enabled:boolean;model:string;models:string[];checkedAt:string|null;dailyLimitUSD:number;dailyUsedUSD:number;revision:number;workspaceId:string|null};
