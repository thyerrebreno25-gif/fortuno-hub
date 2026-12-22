export function operatorClientGroups<T extends {id:string;client:{id:string;name:string};findings:Array<{id:string;status:string}>}>(audits:T[]){
 const groups=new Map<string,{client:T["client"];audits:T[];findings:T["findings"][number][]}>();
 for(const audit of audits){let group=groups.get(audit.client.id);if(!group){group={client:audit.client,audits:[],findings:[]};groups.set(audit.client.id,group);}group.audits.push(audit);const seen=new Set(group.findings.map(f=>f.id));for(const finding of audit.findings)if(!seen.has(finding.id)){group.findings.push(finding);seen.add(finding.id);}}
 return [...groups.values()].map(group=>({...group,pending:group.findings.filter(f=>!["VALIDATED","DISMISSED"].includes(f.status)).length})).sort((a,b)=>b.pending-a.pending||a.client.name.localeCompare(b.client.name,"pt-BR"));
}
