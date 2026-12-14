import type {ReviewSegment} from "./text-review-model";
export type EditorCapture={snapshot:string;segments:ReviewSegment[]};
function nodes(root:HTMLElement){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.textContent?.length&&!(node.parentElement?.closest("script,style,[contenteditable=false]"))?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;}});const result:Text[]=[];while(walker.nextNode())result.push(walker.currentNode as Text);return result;}
export function captureEditorReview(root:HTMLElement|null):EditorCapture{
 if(!root)return {snapshot:"",segments:[]};
 return {snapshot:root.innerHTML,segments:nodes(root).map((node,i)=>({id:String(i),text:node.textContent||""}))};
}
export function applyEditorReview(root:HTMLElement|null,source:EditorCapture,segments:ReviewSegment[]){
 if(!root||root.innerHTML!==source.snapshot)throw Error("O rascunho mudou durante a revisão. Revise novamente para aplicar.");
 const entries=nodes(root);
 if(entries.length!==segments.length||segments.some((s,i)=>s.id!==String(i)))throw Error("A estrutura do rascunho mudou. Revise novamente.");
 entries.forEach((node,i)=>{node.textContent=segments[i].text;});
}
