import "server-only";
import {prisma} from "@/lib/prisma";

/** The Hub consistently uses the oldest membership as the current organization.
 * Check that same membership; another organization's status is never changed. */
export async function primaryMembershipIsActive(userId:string){
 const member=await prisma.organizationMember.findFirst({where:{userId},orderBy:{createdAt:"asc"},select:{active:true}});
 // Allow identities that are still completing their initial organization/invite flow.
 return member?.active!==false;
}
