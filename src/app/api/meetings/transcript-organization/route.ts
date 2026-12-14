import {NextResponse} from "next/server";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {meetingAccess,findMeeting,meetingFailure,MeetingError} from "@/modules/meetings/auth";
import {withAIArtifact,aiFingerprint} from "@/modules/ai/artifacts";
import {summarizeMeetingPart} from "@/modules/meetings/report-ai";
import {reportSummarySchema,type ReportSummary} from "@/modules/meetings/report-model";
export const maxDuration=300;
const schema=z.object({meetingId:z.string().min(1).max(100),recordingId:z.string().min(1).max(100),source:z.enum(["FATHOM","MANUAL"])});
export async function POST(request:Request){
 try{
  const {member}=await meetingAccess("MEETINGS","canView");
  const input=schema.parse(await request.json());const meeting=await findMeeting(member,input.meetingId);
  const recording=input.source==="FATHOM"?await prisma.fathomRecording.findFirst({where:{id:input.recordingId,meetingId:meeting.id},select:{transcript:true}}):await prisma.meetingRecording.findFirst({where:{id:input.recordingId,meetingId:meeting.id},select:{transcript:true}});
  if(!recording?.transcript.trim())throw new MeetingError("Esta gravação ainda não tem transcrição disponível.",409);
  const transcript=recording.transcript;if(transcript.length>160000)throw new MeetingError("A transcrição é muito extensa para organizar nesta etapa. Use o relatório completo da reunião.",400);
  const fingerprint=aiFingerprint({v:1,id:input.recordingId,meetingId:meeting.id,title:meeting.title,source:input.source,transcript});
  const data=await withAIArtifact(member.organizationId,"MEETING_TRANSCRIPT",fingerprint,async()=>{
   const chunks:string[]=[];for(let start=0;start<transcript.length;start+=40000)chunks.push(transcript.slice(start,start+40000));
   const parts:ReportSummary[]=await Promise.all(chunks.map(chunk=>summarizeMeetingPart(JSON.stringify({title:meeting.title,transcript:chunk}),false,{organizationId:member.organizationId,userId:member.userId,feature:"MEETING_ORGANIZATION"})));
   return parts.length===1?parts[0]:await summarizeMeetingPart(JSON.stringify(parts),true,{organizationId:member.organizationId,userId:member.userId,feature:"MEETING_ORGANIZATION"});
  });
  return NextResponse.json({...data,result:reportSummarySchema.parse(data.result)},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){if(error instanceof MeetingError||error instanceof z.ZodError)return meetingFailure(error);return NextResponse.json({error:error instanceof Error?error.message:"Não foi possível organizar esta transcrição."},{status:503});}
}
