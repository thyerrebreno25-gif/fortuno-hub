import { NextResponse } from "next/server";
import { normalizeProject,transitionParticipant } from "@/modules/onboarding/transition-server";
import { isTransition,TransitionError } from "@/modules/onboarding/transition-workflow";
import { prisma } from "@/lib/prisma";
import {
  canManageOnboarding,
  getOnboardingMember, onboardingAccessDenied,
} from "@/modules/onboarding/auth/onboarding-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request:Request,context:Context) {
  const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
  const denied=await onboardingAccessDenied(member,"canView");if(denied)return denied;
  const {id}=await context.params,row=await prisma.onboarding.findFirst({where:{id,organizationId:member.organizationId}});
  if(!row)return NextResponse.json({error:"Processo não encontrado."},{status:404});
  const project=normalizeProject(row);
  if(isTransition(project)&&!canManageOnboarding(member.role)&&row.createdById!==member.userId&&!transitionParticipant(project,member.userId))return NextResponse.json({error:"Processo não encontrado."},{status:404});
  return NextResponse.json({project});
}

const asDateOnly = (value: unknown) => {
  const text = typeof value === "string" ? value : "";
  const date = new Date(`${text}T12:00:00`);
  if (!text || Number.isNaN(date.getTime())) return null;
  return date;
};

export async function PUT(request: Request, context: Context) {
  try {
    const member = await getOnboardingMember();
    if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    const accessDenied = await onboardingAccessDenied(member, "canEdit");
    if (accessDenied) return accessDenied;
    const { id } = await context.params;
    const body = await request.json();

    const existing = await prisma.onboarding.findFirst({
      where: { id, organizationId: member.organizationId },
    });
    if (!existing) return NextResponse.json({ error: "Implantação não encontrada." }, { status: 404 });

    if (existing.projectData && typeof existing.projectData === "object" && !Array.isArray(existing.projectData) && existing.projectData.workflowVersion === 2) {
      return NextResponse.json({ error: "Use os controles da sua etapa para atualizar este processo." }, { status: 409 });
    }
    const snapshot=existing.projectData as unknown as {stages?:Array<{id:string;tasks:Array<{id:string;responsibleId?:string;responsibleName?:string}>}>};
    for(const stage of snapshot?.stages||[])for(const task of stage.tasks||[]){
      const next=body.stages?.find((item:{id:string})=>item.id===stage.id)?.tasks?.find((item:{id:string})=>item.id===task.id);
      if(next?.responsibleId!==task.responsibleId||next?.responsibleName!==task.responsibleName)return NextResponse.json({error:"A atribuição foi alterada. Atualize o processo; somente o Master pode trocar responsáveis pela edição do processo."},{status:409});
      if(task.responsibleId&&task.responsibleId!==member.userId&&JSON.stringify(next)!==JSON.stringify(task))return NextResponse.json({error:"Você só pode alterar os itens atribuídos a você."},{status:403});
    }
    const startDate = asDateOnly(body.startDate) ?? existing.startDate;
    const expectedEndDate = asDateOnly(body.expectedEndDate) ?? existing.expectedEndDate;
    const status = body.status === "COMPLETED" ? "COMPLETED" : body.status === "IN_PROGRESS" ? "IN_PROGRESS" : "OPEN";

    const row = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Onboarding" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
      const current=await tx.onboarding.findFirst({where:{id,organizationId:member.organizationId}});
      if(!current||current.updatedAt.toISOString()!==existing.updatedAt.toISOString()||typeof body.updatedAt==="string"&&body.updatedAt!==current.updatedAt.toISOString())throw new TransitionError("O processo foi atualizado. Reabra a atividade para continuar.",409);
      const updated = await tx.onboarding.update({
        where: { id },
        data: {
          status,
          completedAt: status === "COMPLETED" ? existing.completedAt ?? new Date() : null,
          startDate,
          expectedEndDate,
          notes: typeof body.notes === "string" ? body.notes.trim() || null : existing.notes,
          companyName: typeof body.companyName === "string" ? body.companyName.trim() : existing.companyName,
          tradeName: typeof body.tradeName === "string" ? body.tradeName.trim() || null : existing.tradeName,
          cnpj: typeof body.cnpj === "string" ? body.cnpj.trim() : existing.cnpj,
          contactName: typeof body.contactName === "string" ? body.contactName.trim() || null : existing.contactName,
          contactPhone: typeof body.contactPhone === "string" ? body.contactPhone.trim() || null : existing.contactPhone,
          contactEmail: typeof body.contactEmail === "string" ? body.contactEmail.trim() || null : existing.contactEmail,
          supervisor: typeof body.supervisor === "string" ? body.supervisor.trim() || null : existing.supervisor,
          analystLead: typeof body.analystLead === "string" ? body.analystLead.trim() || null : existing.analystLead,
          team: typeof body.team === "string" ? body.team.trim() || null : existing.team,
          responsibleName: typeof body.responsible === "string" ? body.responsible.trim() || null : existing.responsibleName,
          projectData: body,
        },
      });

      await tx.onboardingHistory.create({
        data: {
          onboardingId: id,
          userId: member.userId,
          action: "PROJECT_UPDATED",
          entity: "ONBOARDING_PROJECT",
          entityId: id,
          beforeData: existing.projectData ?? undefined,
          afterData: body,
        },
      });
      return updated;
    });

    return NextResponse.json({ project: normalizeProject(row) });
  } catch (error) {
    if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});
    console.error("Erro ao salvar projeto de onboarding:", error);
    return NextResponse.json({ error: "Não foi possível salvar a implantação." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const member = await getOnboardingMember();
    if (!member) {
      return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    }
    const accessDenied = await onboardingAccessDenied(member, "canDelete");
    if (accessDenied) return accessDenied;
    if (!canManageOnboarding(member.role)) {
      return NextResponse.json(
        { error: "Seu perfil não possui permissão para excluir onboardings." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const project = await prisma.onboarding.findFirst({
      where: { id, organizationId: member.organizationId },
      select: {
        id: true,
        companyName: true,
        cnpj: true,
        status: true,
        projectData: true,
        _count: { select: { tasks: true, history: true } },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Implantação não encontrada." },
        { status: 404 },
      );
    }

    await prisma.$transaction(async (transaction) => {
      await transaction.auditLog.create({
        data: {
          userId: member.userId,
          action: "ONBOARDING_DELETED",
          entity: "Onboarding",
          entityId: project.id,
          beforeData: {
            companyName: project.companyName,
            cnpj: project.cnpj,
            status: project.status,
            tasks: project._count.tasks,
            historyEntries: project._count.history,
            projectData: project.projectData,
          },
        },
      });
      await transaction.onboarding.delete({ where: { id: project.id } });
    });

    return NextResponse.json({
      message: "Onboarding excluído. O registro da exclusão foi preservado na auditoria.",
    });
  } catch (error) {
    console.error("Erro ao excluir onboarding:", error);
    return NextResponse.json(
      { error: "Não foi possível excluir o onboarding." },
      { status: 500 },
    );
  }
}
