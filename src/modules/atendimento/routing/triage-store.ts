import { prisma } from "@/lib/prisma";
import { emptyTriagePolicy, triagePolicySchema } from "./triage-policy";
export async function readEmailTriagePolicy(organizationId: string) {
    const rows = await prisma.$queryRaw<Array<{
        policy: unknown;
        updatedAt: Date;
    }>> `SELECT policy,"updatedAt" FROM "EmailTriagePolicy" WHERE "organizationId"=${organizationId}`;
    return { policy: rows[0] ? triagePolicySchema.parse(rows[0].policy) : emptyTriagePolicy, updatedAt: rows[0]?.updatedAt.toISOString() || null };
}
