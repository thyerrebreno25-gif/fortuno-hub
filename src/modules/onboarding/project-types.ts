export type TaskStatus = "NOT_STARTED" | "IN_PROGRESS" | "WAITING_CLIENT" | "BLOCKED" | "COMPLETED" | "NOT_APPLICABLE";

export type Task = {
  id: string;
  title: string;
  tip: string;
  status: TaskStatus;
  estimatedMinutes: number;
  trackedSeconds: number;
  runningSince?: string | null;
  comments: { author: string; text: string; date: string; userId?: string }[];
  responsibleId?: string;
  responsibleName?: string;
  role?: TransitionRole;
  notApplicableReason?: string;
};

export type Stage = {
  id: string;
  name: string;
  department: string;
  weight: number;
  tasks: Task[];
  durationBusinessDays?: number;
  plannedStart?: string;
  plannedDue?: string;
  releasedOn?: string;
  dueOn?: string;
  completedAt?: string | null;
  completedBy?: string | null;
};

export type Project = {
  id: string;
  companyName: string;
  tradeName: string;
  cnpj: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  responsible: string;
  supervisor: string;
  analystLead: string;
  team: string;
  startDate: string;
  expectedEndDate: string;
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED";
  notes: string;
  createdAt: string;
  stages: Stage[];
  workflowVersion?: number;
  workflowType?: TransitionKind;
  assignments?: TransitionAssignments;
  updatedAt?: string;
  attachments?: TransitionAttachment[];
  clientId?: string | null;
  registration?: Record<string,string>;
};


export type TransitionKind = "ONBOARDING" | "OFFBOARDING";
export type TransitionRole = "commercial" | "financial" | "supervisor" | "operator" | "manager";
export type TransitionAssignments = Record<TransitionRole, string>;
export type TransitionAttachment = {id:string;taskId:string;name:string;size:number;mimeType:string;uploadedById:string;createdAt:string};
export type TransitionMember = {id:string;name:string|null;email:string};
export type TransitionClient = {id:string;name:string;document:string|null;serviceSquad:string|null;operationLeaderId:string|null};
