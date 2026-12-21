import {notFound} from 'next/navigation';
import ValidationAuditResult from '@/modules/audit/validation-result';
import ValidationPage from '@/modules/validation-dec08/page';
export default async function Page({searchParams}:{searchParams:Promise<{view?:string}>}){if(process.env.NODE_ENV!=='development'||process.env.FORTUNO_PREVIEW!=='1')notFound();return (await searchParams).view==="audit-result"?<ValidationAuditResult/>:<ValidationPage/>;}
