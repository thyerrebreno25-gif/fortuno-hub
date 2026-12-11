import type {Prisma} from "@/generated/prisma/client";
export function integrationNoticeVisibility(memberId:string):Prisma.NoticeWhereInput{
 return {OR:[{NOT:{id:{startsWith:"integration-health:"}}},{recipients:{some:{memberId}}}]};
}
