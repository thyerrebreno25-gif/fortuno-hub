import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getOperationMember} from '@/modules/operations/auth';
import {trackingMonthInput as monthInput,obligationDateInput} from '@/modules/obligations/model';
import {ObligationError} from '@/modules/obligations/access';
import {readObligations,changeObligation,saveObligationTemplate} from '@/modules/obligations/server';
const change=z.object({clientId:z.string().min(1).max(100),month:monthInput,kind:z.string().min(1).max(80),revision:z.number().int().min(0),action:z.enum(['complete','reopen','request-disregard','approve','reject','set-date']),reason:z.string().trim().max(2000).optional(),dueDate:obligationDateInput.nullable().optional()});
const fail=(error:unknown)=>NextResponse.json({error:error instanceof ObligationError?error.message:error instanceof z.ZodError?error.issues[0]?.message||'Confira os campos informados.':'Não foi possível consultar ou atualizar as obrigações. Verifique a conexão e a instalação do módulo.'},{status:error instanceof ObligationError?error.status:error instanceof z.ZodError?400:503});
export async function GET(request:Request){
 try{
  const member=await getOperationMember("OBLIGATIONS");
  if(!member)throw new ObligationError('Sem acesso.',403);
  const params=new URL(request.url).searchParams;
  const scope=z.enum(['MINE','SQUAD','ALL']).optional().parse(params.get('scope')||undefined);
  return NextResponse.json(await readObligations(member,monthInput.parse(params.get('month')),scope),{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
export async function POST(request:Request){try{const member=await getOperationMember("OBLIGATIONS");if(!member)throw new ObligationError('Sem acesso.',403);const body=await request.json();if(body.action==='template'){const input=z.object({clientId:z.string().min(1).max(100),revision:z.number().int().min(0),template:z.unknown()}).parse(body);return NextResponse.json(await saveObligationTemplate(member,input.clientId,input.template,input.revision));}return NextResponse.json(await changeObligation(member,change.parse(body)));}catch(error){return fail(error);}}
