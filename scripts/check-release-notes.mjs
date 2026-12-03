import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
const historyPath="src/modules/releases/history.json";
export function validateReleaseHistory(history){
 if(!Array.isArray(history)||!history.length)throw Error("O histórico de atualizações está vazio.");
 const ids=new Set();let previous=-Infinity;
 for(const release of history){
  const at=Date.parse(release.publishedAt);
  if(!release.id||ids.has(release.id)||!Number.isFinite(at)||at<previous||!release.title?.trim()||!release.changes?.length)throw Error("Revise IDs, datas, títulos e ordem do histórico de atualizações.");
  ids.add(release.id);previous=at;
  for(const change of release.changes)if(!change.area?.trim()||!change.text?.trim()||!["Correção","Melhoria","Implantação","Ajuste"].includes(change.type))throw Error("Cada alteração precisa de área, tipo e descrição para a equipe.");
 }
}
export function assertReleaseCoverage(files){
 const functional=files.some(file=>/^(src\/|prisma\/|public\/|scripts\/|package(?:-lock)?\.json|next\.config)/.test(file)&&file!==historyPath);
 if(functional&&!files.includes(historyPath))throw Error("Alteração funcional sem histórico: registre todas as correções, melhorias, implantações e ajustes em "+historyPath+" antes de publicar.");
}
function gitFiles(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim().split(/\r?\n/).filter(Boolean);}
export function checkReleaseNotes(workingTree=false){
 validateReleaseHistory(JSON.parse(readFileSync(new URL("../"+historyPath,import.meta.url),"utf8")));
 let files;
 if(workingTree)files=[...gitFiles(["diff","--name-only","HEAD"]),...gitFiles(["ls-files","--others","--exclude-standard"])];
 else {
  try{files=gitFiles(["diff","--name-only","HEAD^","HEAD"]);}
  catch{console.log("Histórico válido; comparação de revisão indisponível neste checkout.");return;}
 }
 assertReleaseCoverage(files);console.log("Histórico de atualizações conferido.");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){try{checkReleaseNotes(process.argv.includes("--working-tree"));}catch(error){console.error(error.message);process.exitCode=1;}}
