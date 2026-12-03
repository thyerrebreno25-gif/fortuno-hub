import type {Prisma} from "@/generated/prisma/client";
/** Operational approvers are Master and active supervisors with active operators. */
export function operationApprovalAudience(organizationId: string): Prisma.OrganizationMemberWhereInput {
  return {organizationId, active: true, OR: [{role: "MASTER"}, {role: {in: ["ADMIN", "MANAGER"]}, teamMembers: {some: {organizationId, active: true, role: "OPERATOR"}}}]};
}
/** Also hides legacy approvals sent to finance/administrative profiles. */
export function operationApprovalVisibility(member: {organizationId: string; userId: string; role: string}): Prisma.NoticeWhereInput {
  if (member.role === "MASTER") return {};
  const ordinary = {NOT: {id: {startsWith: "operation-disregard:"}}};
  if (!["ADMIN", "MANAGER"].includes(member.role)) return ordinary;
  return {OR: [ordinary, {recipients: {some: {member: {...operationApprovalAudience(member.organizationId), userId: member.userId}}}}]};
}
