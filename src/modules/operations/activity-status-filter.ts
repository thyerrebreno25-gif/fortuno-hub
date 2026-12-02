export const activityStatuses=['OPEN','IN_PROGRESS','PAUSED','BLOCKED','COMPLETED','DISREGARDED'] as const;
export type ActivityStatusFilter=typeof activityStatuses[number];
export function parseActivityStatuses(params:URLSearchParams):ActivityStatusFilter[]{const values=[...new Set(params.getAll('status').flatMap(value=>value.split(',')).map(value=>value.trim()).filter(Boolean))];if(values.some(value=>!activityStatuses.includes(value as ActivityStatusFilter)))throw new Error('Selecione status válidos para as atividades.');return values as ActivityStatusFilter[];}
