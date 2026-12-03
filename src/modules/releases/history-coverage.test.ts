import {expect,it} from "vitest";
import {assertReleaseCoverage,validateReleaseHistory} from "../../../scripts/check-release-notes.mjs";
import history from "./history.json";
it("accepts the complete chronological published history",()=>{expect(()=>validateReleaseHistory(history)).not.toThrow();});
it("stops a functional publication without an accompanying history update",()=>{for(const file of ["src/app/page.tsx","public/brand/logo.png","prisma/migrations/new/migration.sql","scripts/ensure-management.mjs","package-lock.json"])expect(()=>assertReleaseCoverage([file])).toThrow("sem histórico");expect(()=>assertReleaseCoverage(["src/app/page.tsx","src/modules/releases/history.json"])).not.toThrow();expect(()=>assertReleaseCoverage(["docs/notes.md"])).not.toThrow();});
it("rejects duplicate versions and entries without a useful description",()=>{expect(()=>validateReleaseHistory([history[0],history[0]])).toThrow();expect(()=>validateReleaseHistory([{...history[0],changes:[{area:"Hub",type:"Melhoria",text:""}]}])).toThrow();});
