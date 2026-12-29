export type McpCheckClient={id:string;name:string;connected:boolean;document:string|null;policy:{enabled:boolean}};
export type McpCheckResult={clientId:string;name:string;state:"QUEUED"|"CHECKING"|"WAITING"|"SUCCESS"|"FAILED"|"SKIPPED";detail:string};
type CheckResponse={ok:boolean;status:number;body:{connected?:boolean;error?:string;message?:string;code?:string;retryAt?:string}};
export async function requestMcpCheck(clientId:string):Promise<CheckResponse>{
 const response=await fetch("/api/settings/conta-azul-mcp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId}),signal:AbortSignal.timeout(65000)});
 const body=await response.json().catch(()=>({error:"O servidor não concluiu a conferência. Tente novamente."}));
 return {ok:response.ok,status:response.status,body};
}
/** One client at a time; every request is still authorized and budgeted on the server. */
export async function checkAllMcpConnections(clients:McpCheckClient[],options:{stopped:()=>boolean;onResult:(result:McpCheckResult)=>void;check?:(id:string)=>Promise<CheckResponse>;wait?:(ms:number)=>Promise<void>;now?:()=>number}){
 const check=options.check||requestMcpCheck,wait=options.wait||((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))),now=options.now||Date.now;
 for(const client of clients){
  if(options.stopped())break;
  const emit=(state:McpCheckResult["state"],detail:string)=>options.onResult({clientId:client.id,name:client.name,state,detail});
  const skip=!client.connected?"Reconecte a conta deste cliente.":!client.policy.enabled?"O MCP deste cliente está pausado.":client.document?.replace(/\D/g,"").length!==14?"Confira o CNPJ do cadastro.":null;
  if(skip){emit("SKIPPED",skip);continue;}
  for(let attempt=0;attempt<3;attempt++){
   if(options.stopped())return;
   emit("CHECKING",attempt?"Retomando a conferência…":"Conferindo conexão e CNPJ…");
   let result:CheckResponse;
   try{result=await check(client.id);}catch{emit("FAILED","A comunicação foi interrompida. Confira a conexão antes de tentar novamente.");break;}
   if(result.ok){emit("SUCCESS","Conexão MCP e CNPJ conferidos.");break;}
   if(result.status===401||result.status===403){emit("FAILED","Sua sessão ou permissão mudou. Reabra o painel para continuar.");return;}
   const until=result.body.retryAt?Date.parse(result.body.retryAt):NaN;
   if((result.status===429||result.status===503)&&Number.isFinite(until)&&attempt<2){
    emit("WAITING","Aguardando o limite temporário do Conta Azul para retomar…");
    // Short waits allow the user to stop the queue while honoring Retry-After.
    const target=Math.max(now()+1000,until);
    while(now()<target&&!options.stopped())await wait(Math.min(1000,target-now()));
    if(options.stopped()){emit("SKIPPED","Conferência interrompida antes da próxima tentativa.");return;}
    continue;
   }
   emit(result.body.code==="MCP_PAUSED"||result.body.code==="MCP_DAILY_LIMIT"?"SKIPPED":"FAILED",result.body.error||"Não foi possível conferir este cliente.");break;
  }
 }
}
export function mcpCheckTotals(results:McpCheckResult[]){const total=(state:McpCheckResult["state"])=>results.filter(r=>r.state===state).length;return {success:total("SUCCESS"),failed:total("FAILED"),skipped:total("SKIPPED"),finished:total("SUCCESS")+total("FAILED")+total("SKIPPED"),total:results.length};}
