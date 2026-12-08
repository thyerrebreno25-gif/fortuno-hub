import {NextResponse} from 'next/server';
import {getOperationMember} from '@/modules/operations/auth';
import {ObligationError} from '@/modules/obligations/access';
import {discoverClientObligations} from '@/modules/obligations/history';
export const maxDuration=120;
export async function POST(request:Request){try{const member=await getOperationMember("OBLIGATIONS");if(!member||!['MASTER','ADMIN','MANAGER'].includes(member.role)||member.canEdit===false||member.canManage===false)throw new ObligationError('Somente a gestão pode identificar recorrências.',403);const body=await request.json();return NextResponse.json(await discoverClientObligations(member,String(body.clientId||'')));}catch(error){return NextResponse.json({error:error instanceof ObligationError?error.message:'Não foi possível consultar o histórico do Conta Azul. Verifique a conexão do cliente e tente novamente.'},{status:error instanceof ObligationError?error.status:503});}}
