import {expect,it} from "vitest";
import {emojiWithSkinTone,EMOJI_SKIN_TONES} from "./emoji-skin-tone";
it("offers all five modifiers plus the standard tone for supported hands",()=>{expect(EMOJI_SKIN_TONES).toHaveLength(6);for(const {modifier} of EMOJI_SKIN_TONES)expect(emojiWithSkinTone("👍",modifier)).toBe("👍"+modifier);});
it("replaces an existing tone and leaves faces, hearts and unsupported modifiers intact",()=>{expect(emojiWithSkinTone("👍🏻","🏿")).toBe("👍🏿");expect(emojiWithSkinTone("👍🏻","")).toBe("👍");for(const emoji of ["😀","❤️","📅"])expect(emojiWithSkinTone(emoji,"🏽")).toBe(emoji);expect(emojiWithSkinTone("👍","invalid")).toBe("👍");});
