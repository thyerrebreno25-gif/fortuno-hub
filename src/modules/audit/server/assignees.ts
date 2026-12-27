import type { Prisma } from "@/generated/prisma/client";
import type { BatchMember } from "../batch-model";
import { isAuditAdministrator } from "../auth";

/** Operators and supervisors can own a correction; assignment never grants new access. */
export function auditAssigneeWhere(member: BatchMember & {teamLeaderId?:string|null}): Prisma.OrganizationMemberWhereInput {
  return {
    organizationId: member.organizationId, active: true,
    AND: [
      { OR: [{ role: "OPERATOR" }, { role: "MANAGER" }, { isTeamLeader: true, role: { not: "CLIENT" } }] },
      ...(!isAuditAdministrator(member.role) && member.isTeamLeader
        ? [{ OR: [{ teamLeaderId: member.id }, { userId: member.userId }, ...(member.teamLeaderId ? [{ id: member.teamLeaderId }] : [])] }]
        : []),
    ],
  };
}
