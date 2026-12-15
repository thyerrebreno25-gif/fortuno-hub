import type {ReviewSegment} from "./text-review-model";
export function automaticWritingEligible(segments:ReviewSegment[]){
 const text=segments.map(s=>s.text).join(" ");
 return text.trim().length>=12&&text.length<=12000&&/\p{L}{3}/u.test(text)&&
 !/\b(?:senha|password|api[_ -]?key|access[_ -]?token|refresh[_ -]?token)\s*[:=]\s*\S+/i.test(text);
}
export const AUTOMATIC_WRITING_PAUSE=2500;
export const AUTOMATIC_WRITING_INTERVAL=20000;
