export type ClientPortfolio={id:string;name:string;operationLeaderId?:string|null;payableResponsibleId?:string|null;receivableResponsibleId?:string|null;generalResponsibleId?:string|null};
export const portfolioFields=['operationLeaderId','payableResponsibleId','receivableResponsibleId','generalResponsibleId'] as const;
export function isMyEmailClient(client:ClientPortfolio,userId:string){return Boolean(userId)&&portfolioFields.some(field=>client[field]===userId);}
export function portfolioClientWhere(userId:string){return {OR:portfolioFields.map(field=>({[field]:userId}))};}
export function toggleEmailClient(current:string|null,next:string|null){return current===next?null:next;}
