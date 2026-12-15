"use client";
import {AutomaticWritingReview} from "@/modules/ai/automatic-writing-review";
export function AutomaticDraftReview({text,disabled,onApply}:{text:string;disabled:boolean;onApply:(text:string)=>void}){
 return <AutomaticWritingReview channel="WHATSAPP" revision={text} disabled={disabled||!text.trim()} capture={()=>({snapshot:text,segments:[{id:"0",text}]})} onApply={(_source,segments)=>onApply(segments[0].text)}/>;
}
