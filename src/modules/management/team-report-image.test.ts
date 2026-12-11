
import {expect,it} from "vitest";
import sharp from "sharp";
import {createTeamReportImage} from "./team-report-image";
import {REPORT_TEAMS} from "./team-report-model";
import {teamFixture} from "./__fixtures__/team-report";
it.each(REPORT_TEAMS)("renders the complete single-team PNG for %s",async team=>{
 const bytes=await createTeamReportImage(teamFixture,team);
 expect(await sharp(bytes).metadata()).toMatchObject({format:"png",width:960,height:1216});
 if(process.env.FORTUNO_TEAM_IMAGE_PREVIEW){const fs=await import("node:fs/promises");await fs.mkdir(process.env.FORTUNO_TEAM_IMAGE_PREVIEW,{recursive:true});await fs.writeFile(process.env.FORTUNO_TEAM_IMAGE_PREVIEW+"/"+(team==="Elite do Fluxo"?"elite":"forca")+".png",bytes);}
},30000);
