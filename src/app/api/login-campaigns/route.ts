import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
export async function GET(){
 try{
  const now=new Date();
  const [items,boundary]=await Promise.all([
   prisma.$queryRaw<Array<{id:string;title:string;subtitle:string;label:string;color:string}>>`SELECT id,title,subtitle,label,color FROM "HubLoginCampaign" WHERE published=true AND "startsAt"<=${now} AND "endsAt">${now} ORDER BY "startsAt" DESC,"updatedAt" DESC LIMIT 10`,
   prisma.$queryRaw<Array<{nextChangeAt:Date|null}>>`SELECT MIN(edge) AS "nextChangeAt" FROM (SELECT "startsAt" AS edge FROM "HubLoginCampaign" WHERE published=true AND "startsAt">${now} UNION ALL SELECT "endsAt" FROM "HubLoginCampaign" WHERE published=true AND "endsAt">${now}) edges`
  ]);
  return NextResponse.json({items,nextChangeAt:boundary[0]?.nextChangeAt||null},{headers:{'Cache-Control':'public, max-age=60, s-maxage=60'}});
 }catch{return NextResponse.json({items:[]},{headers:{'Cache-Control':'public, max-age=60'}});}
}
