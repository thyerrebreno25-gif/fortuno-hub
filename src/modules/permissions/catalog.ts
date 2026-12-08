/** Shared by the server and the profile editor so a module cannot disappear from the matrix. */
export const PERMISSION_MODULES = [
 ["MANAGEMENT","Gestão e Painel gerencial"], ["DASHBOARD","Dashboard"],
 ["COLLABORATORS","Painel do colaborador"], ["NOTICES","Avisos"],
 ["ASSISTANT","Assistente Fortuno"], ["CLIENTS","Clientes"],
 ["IMPORTS","Importações · extratos, faturas e adquirentes"],
 ["PURCHASE_INVOICES","Notas de compra e integração Conta Azul"],
 ["INVESTMENT_INCOME","Rendimentos de aplicações"], ["CONTRACT_IMPORTS","Importação de contratos"],
 ["SALES_RECONCILIATION","Conferência de vendas"], ["OPERATIONS","Gestão de tarefas"],
 ["OBLIGATIONS","Impostos, folha e benefícios"], ["SERVICE_CENTER","Central de e-mail"],
 ["WHATSAPP","Central WhatsApp"], ["MEETINGS","Central de reuniões"],
 ["DAILY_ACTIVITIES","Atividades Daily"], ["CALENDAR","Agenda"],
 ["NOTION","Notion · páginas e bases"], ["OPERATIONAL_MAPPING","Mapeamento Operacional"],
 ["AUDIT","Auditoria"], ["MOTOR_EXCHANGE","Motor Cambial"],
 ["ONBOARDING","Onboarding / Offboarding"], ["REPORTS","Relatórios"],
 ["HISTORY","Histórico"], ["SUPPORT","Suporte"],
 ["CAMPAIGNS","Campanhas e comunicados"], ["SETTINGS","Configurações"],
] as const;
export const MODULE_CODES=PERMISSION_MODULES.map(([code])=>code);
export type ModuleCode=(typeof PERMISSION_MODULES)[number][0];
export const LEGACY_MODULES:Partial<Record<ModuleCode,ModuleCode>>={COLLABORATORS:'OPERATIONS',OBLIGATIONS:'OPERATIONS',CAMPAIGNS:'SETTINGS'};
