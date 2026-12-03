export const EMOJI_SKIN_TONES=[{modifier:"",label:"Padrão"},{modifier:"🏻",label:"Clara"},{modifier:"🏼",label:"Morena clara"},{modifier:"🏽",label:"Morena"},{modifier:"🏾",label:"Morena escura"},{modifier:"🏿",label:"Escura"}] as const;
const supportsTone=new Set(["🙏","👍","👎","👏","🙌","🤝","👋","👌","💪"]);
export function emojiWithSkinTone(emoji:string,tone:string){
 const base=emoji.replace(/[\u{1F3FB}-\u{1F3FF}]/gu,"");
 return supportsTone.has(base)&&EMOJI_SKIN_TONES.some(option=>option.modifier===tone)?base+tone:emoji;
}
