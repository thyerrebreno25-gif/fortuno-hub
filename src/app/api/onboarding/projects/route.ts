import { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRolePermissions } from "@/modules/permissions/permissions";
import { canManageOnboarding, getOnboardingMember, onboardingAccessDenied } from "@/modules/onboarding/auth/onboarding-auth";
import { createTransition, normalizeProject, transitionMembers, transitionParticipant } from "@/modules/onboarding/transition-server";
import { isTransition, TransitionError } from "@/modules/onboarding/transition-workflow";
import {reconcileOffboardingRules} from "@/modules/onboarding/offboarding-rules";

export async function GET() {
  try {
    const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
    const denied=await onboardingAccessDenied(member,"canView");if(denied)return denied;
    await reconcileOffboardingRules(member.organizationId,member.userId);
    const [rows,members,permissions,clients]=await Promise.all([
      prisma.onboarding.findMany({where:{organizationId:member.organizationId,NOT:{projectData:{equals:Prisma.AnyNull}}},orderBy:[{status:"asc"},{createdAt:"desc"}]}),
      transitionMembers(member.organizationId),getRolePermissions(member.organizationId,member.role),
      prisma.client.findMany({where:{organizationId:member.organizationId,active:true},select:{id:true,name:true,document:true,serviceSquad:true,operationLeaderId:true},orderBy:{name:"asc"}}),
    ]);
    const projects=rows.filter(row=>{const project=normalizeProject(row);return !isTransition(project)||canManageOnboarding(member.role)||row.createdById===member.userId||transitionParticipant(project,member.userId);}).map(normalizeProject);
    return NextResponse.json({projects,members,clients,currentUserId:member.userId,canConfigure:member.role==="MASTER",permissions:permissions.ONBOARDING});
  } catch(error){console.error("Erro ao carregar processos:",error);return NextResponse.json({error:"Não foi possível carregar os processos."},{status:500});}
}
export async function POST(request:Request) {
  try {
    const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
    // Creation follows the configured module permission, including commercial
    // users whose profiles have been granted canCreate.
    const denied=await onboardingAccessDenied(member,"canCreate");if(denied)return denied;
    const row=await createTransition(member.organizationId,member.userId,await request.json());
    return NextResponse.json({project:normalizeProject(row)},{status:201});
  } catch(error){if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});if(error instanceof SyntaxError)return NextResponse.json({error:"Dados inválidos."},{status:400});console.error("Erro ao criar processo:",error);return NextResponse.json({error:"Não foi possível criar o processo."},{status:500});}
}
