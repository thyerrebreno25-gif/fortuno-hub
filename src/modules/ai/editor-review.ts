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
 const selection=window.getSelection();
 const anchor=selection&&entries.includes(selection.anchorNode as Text)?{index:entries.indexOf(selection.anchorNode as Text),offset:selection.anchorOffset}:null;
 const focus=selection&&entries.includes(selection.focusNode as Text)?{index:entries.indexOf(selection.focusNode as Text),offset:selection.focusOffset}:null;
 const previous=entries.map(node=>node.data);
 entries.forEach((node,i)=>{node.data=segments[i].text;});
 if(selection&&anchor&&focus){selection.setBaseAndExtent(entries[anchor.index],reviewCaretOffset(previous[anchor.index],segments[anchor.index].text,anchor.offset),entries[focus.index],reviewCaretOffset(previous[focus.index],segments[focus.index].text,focus.offset));}
}

export function reviewCaretOffset(before:string,after:string,offset:number){let prefix=0;while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;let suffix=0;while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;if(offset<=prefix)return offset;if(offset>=before.length-suffix)return Math.max(0,Math.min(after.length,offset+after.length-before.length));return Math.min(after.length-suffix,prefix+Math.min(offset-prefix,after.length-prefix-suffix));}
