import {NextResponse} from 'next/server';
import {getOperationMember} from '@/modules/operations/auth';
import {OperationTimerError} from '@/modules/operations/timer-server';
import {deleteRoutineSection,previewRoutineSectionDeletion} from '@/modules/operations/routine-section-delete-server';
export const maxDuration=60;
type Context={params:Promise<{id:string}>};
const failure=(error:unknown)=>NextResponse.json({error:error instanceof OperationTimerError?error.message:'Não foi possível excluir a seção. Tente novamente.'},{status:error instanceof OperationTimerError?error.status:500});
export async function GET(_request:Request,context:Context){try{const member=await getOperationMember();if(!member)return NextResponse.json({error:'Sessão inválida.'},{status:401});return NextResponse.json({impact:await previewRoutineSectionDeletion(member,(await context.params).id)},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return failure(error);}}
export async function DELETE(request:Request,context:Context){try{const member=await getOperationMember();if(!member)return NextResponse.json({error:'Sessão inválida.'},{status:401});const body=await request.json().catch(()=>({}));return NextResponse.json(await deleteRoutineSection(member,(await context.params).id,{reason:typeof body.reason==='string'?body.reason:'',confirmation:typeof body.confirmation==='string'?body.confirmation:'',fingerprint:typeof body.fingerprint==='string'?body.fingerprint:''}));}catch(error){return failure(error);}}
