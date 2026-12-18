"use client";
import {reviewCaretOffset} from "@/modules/ai/editor-review";
import {AutomaticWritingReview} from "@/modules/ai/automatic-writing-review";
export function AutomaticDraftReview({text,disabled,onApply}:{text:string;disabled:boolean;onApply:(text:string)=>void}){
 return <AutomaticWritingReview channel="WHATSAPP" revision={text} disabled={disabled||!text.trim()} capture={()=>({snapshot:text,segments:[{id:"0",text}]})} onApply={(source,segments)=>{const active=document.activeElement,field=active instanceof HTMLTextAreaElement?active:null,start=field?.selectionStart,end=field?.selectionEnd;onApply(segments[0].text);if(field&&field.value===source.snapshot&&start!==undefined&&end!==undefined)requestAnimationFrame(()=>{if(document.activeElement===field&&field.value===segments[0].text)field.setSelectionRange(reviewCaretOffset(source.snapshot,segments[0].text,start),reviewCaretOffset(source.snapshot,segments[0].text,end));});}}/>;
}
