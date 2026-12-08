import {NextResponse} from 'next/server';
import {getOperationMember} from '@/modules/operations/auth';
import {bulkBlockInput} from '@/modules/operations/bulk-block';
import {blockOperationActivities} from '@/modules/operations/block-server';
import {OperationTimerError} from '@/modules/operations/timer-server';
export const maxDuration=60;
export async function POST(request:Request){try{const member=await getOperationMember();if(!member)return NextResponse.json({error:'Sessão inválida.'},{status:401});const parsed=bulkBlockInput.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||'Confira a seleção.'},{status:400});return NextResponse.json(await blockOperationActivities(member,parsed.data.activities,parsed.data.reason));}catch(error){return NextResponse.json({error:error instanceof OperationTimerError?error.message:'Não foi possível impedir a seleção. Nenhuma alteração foi confirmada.'},{status:error instanceof OperationTimerError?error.status:500});}}
