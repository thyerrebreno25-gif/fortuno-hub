import {Fragment} from "react";
import {Stack,Text} from "@mantine/core";
import {meetingTextBlocks} from "@/modules/meetings/meeting-text";
function Inline({text}:{text:string}){return <>{text.split(/(\*\*[^*]+\*\*|__[^_]+__)/g).map((part,i)=>/^(?:\*\*|__)/.test(part)?<strong key={i}>{part.slice(2,-2)}</strong>:<Fragment key={i}>{part}</Fragment>)}</>;}
export function AssistantMessageContent({text}:{text:string}){
 return <Stack gap={8} style={{overflowWrap:"anywhere",lineHeight:1.6}}>{meetingTextBlocks(text).map((block,i)=>block.kind==="heading"?<Text key={i} fw={700} mt={i?5:0}><Inline text={block.text}/></Text>:block.kind==="bullet"?<div key={i} style={{display:"flex",gap:8,paddingLeft:8}}><span aria-hidden="true">•</span><Text component="div" size="sm"><Inline text={block.text}/></Text></div>:<Text key={i} size="sm" style={{whiteSpace:"pre-wrap"}}><Inline text={block.text}/></Text>)}</Stack>;
}
