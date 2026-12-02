export function clientTransitionStatus(process?:{status:string;projectData:unknown}|null):"EXITING"|"ONBOARDING"|null{
  if(!process)return null;
  const data=process.projectData as {workflowType?:string}|null;
  if(data?.workflowType==="OFFBOARDING")return "EXITING";
  return process.status!=="COMPLETED"?"ONBOARDING":null;
}
