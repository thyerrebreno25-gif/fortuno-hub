import {readFile,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import sharp from "sharp";
import {SIGNATURE_CATALOG} from "../src/modules/atendimento/email-signatures/catalog.ts";
import {buildEmailMime} from "../src/modules/atendimento/email-signatures/mime.ts";

// Explicitly requested deterministic photo replacement. This script produces
// review files only. It never changes approved-assets.json or sends an email.
const [recipePath,outputPath]=process.argv.slice(2);
if(!recipePath||!outputPath)throw new Error("Informe a receita JSON e a pasta de prévia.");
const recipe=JSON.parse(await readFile(recipePath,"utf8"));
const scale=Number(recipe.outputScale||1);
if(![1,2,3].includes(scale))throw new Error("Escala inválida para a assinatura.");
const width=575*scale,height=185*scale;
const output=path.resolve(outputPath);await mkdir(output,{recursive:true});
for(const folder of ["png","eml","html"])await mkdir(path.join(output,folder),{recursive:true});
const sha=value=>createHash("sha256").update(value).digest("hex");
const escape=value=>String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const frame=await sharp(recipe.frameReference).ensureAlpha().raw().toBuffer({resolveWithObject:true});
if(frame.info.width!==width||frame.info.height!==height)throw new Error("A referência precisa corresponder à resolução de saída.");
function photoMask(data,straightRight=547){
 const mask=new Uint8Array(575*185);
 const white=(x,y)=>{const p=(y*575+x)*4;return data[p]>=245&&data[p+1]>=245&&data[p+2]>=245;};
 // Each supplied banner has a slightly different inner portrait crop. Derive
 // its curved edge separately, preserving the actual white frame pixels.
 let topLeft=412;while(topLeft<=558&&!white(topLeft,0))topLeft++;while(topLeft<=558&&white(topLeft,0))topLeft++;
 for(let y=0;y<165;y++){
  let left=412,right=straightRight;
  while(left<=558&&!white(left,y))left++;
  while(left<=558&&white(left,y))left++;
  if(y>=98){
   right=558;while(right>=412&&!white(right,y))right--;
   while(right>=left&&white(right,y))right--;
   if(right<485&&left<485)right=Math.min(straightRight,topLeft+straightRight-left);
  }
  if(left>right||left<417||right>554)continue;
  for(let x=left;x<=right;x++)mask[y*575+x]=1;
 }
 return mask;
}
async function smoothMask(shape){
 // Render the vector at 8× and downsample its alpha, so the curved edge has
 // consistent subpixel antialiasing instead of following old photograph pixels.
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="4600" height="1480" viewBox="0 0 575 185"><path d="${shape}" fill="white"/></svg>`;
 return sharp(Buffer.from(svg)).resize(width,height).ensureAlpha().raw().toBuffer();
}
const report=[];
for(let index=0;index<SIGNATURE_CATALOG.length;index++){
 const person=SIGNATURE_CATALOG[index],source=recipe.people[person.id];
 if(!source)throw new Error(`Falta original de ${person.id}`);
 const original=await readFile(source.original);
 const image=await sharp(original).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 if(image.info.width!==width||image.info.height!==height)throw new Error(`Dimensão inválida: ${person.id}`);
 const smooth=Boolean(source.photo&&(source.smoothFrame||scale>1));
 const eraser=smooth?await smoothMask("M413 0H558V99.5A72.5 72.5 0 0 1 485.5 172A72.5 72.5 0 0 1 413 99.5Z"):null;
 const inner=smooth?await smoothMask("M422 0H548V99A63 63 0 0 1 485 162A63 63 0 0 1 422 99Z"):null;
 const mask=eraser?Uint8Array.from({length:width*height},(_,i)=>eraser[i*4+3]>0?1:0):source.photo?photoMask(image.data,source.photoRight):new Uint8Array(width*height);
 const selected=[...mask.keys()].filter(i=>mask[i]);
 if(source.photo&&(selected.length<12000*scale*scale||selected.length>(smooth?24000:22000)*scale*scale))throw new Error(`Confira a máscara de ${person.id}.`);
 const bounds=selected.reduce((box,i)=>({minX:Math.min(box.minX,i%width),maxX:Math.max(box.maxX,i%width),minY:Math.min(box.minY,Math.floor(i/width)),maxY:Math.max(box.maxY,Math.floor(i/width))}),{minX:width,maxX:0,minY:height,maxY:0});
 const {minX,maxX,minY,maxY}=bounds;
 let png=scale>1?await sharp(original).removeAlpha().png({compressionLevel:9,adaptiveFiltering:true}).toBuffer():original;
 if(source.photo){
  const rotated=await sharp(source.photo).rotate().toBuffer();
  const dimensions=await sharp(rotated).metadata();
  const crop=source.crop||{left:.12,top:.07,width:.76,height:.64};
  const rect={left:Math.floor(dimensions.width*crop.left),top:Math.floor(dimensions.height*crop.top),width:Math.floor(dimensions.width*crop.width),height:Math.floor(dimensions.height*crop.height)};
  const photoLeft=smooth?422*scale:minX,photoTop=smooth?0:minY,photoWidth=smooth?126*scale:maxX-minX+1,photoHeight=smooth?162*scale:maxY-minY+1;
  const portrait=await sharp(rotated).extract(rect).resize(photoWidth,photoHeight,{fit:"cover",position:"centre"}).ensureAlpha().raw().toBuffer();
  const pixels=Buffer.from(image.data),portraitWidth=maxX-minX+1;
  if(eraser&&inner){
   // Clear the former irregular inner edge to white, retaining the outer
   // artwork, then blend the real portrait through one smooth circular path.
   for(let i=0;i<mask.length;i++)if(mask[i])for(let c=0;c<3;c++)pixels[i*4+c]=Math.round(pixels[i*4+c]*(1-eraser[i*4+3]/255)+255*eraser[i*4+3]/255);
   for(let y=photoTop;y<photoTop+photoHeight;y++)for(let x=photoLeft;x<photoLeft+photoWidth;x++){
    const a=(y*width+x)*4,b=((y-photoTop)*photoWidth+x-photoLeft)*4,alpha=inner[a+3]/255;
    for(let c=0;c<3;c++)pixels[a+c]=Math.round(portrait[b+c]*alpha+pixels[a+c]*(1-alpha));
   }
  }else{
   for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(mask[y*575+x]){
    const a=(y*width+x)*4,b=((y-minY)*portraitWidth+x-minX)*4;
    portrait.copy(pixels,a,b,b+4);
   }
  }
  png=await sharp(pixels,{raw:{width,height,channels:4}}).removeAlpha().png({compressionLevel:9,adaptiveFiltering:true}).toBuffer();
 }
 const final=await sharp(png).ensureAlpha().raw().toBuffer();
 let changedOutsidePhoto=0;
 for(let i=0;i<mask.length;i++)if(!mask[i]&&image.data.subarray(i*4,i*4+4).compare(final.subarray(i*4,i*4+4)))changedOutsidePhoto++;
 if(changedOutsidePhoto)throw new Error(`Arte alterada fora da foto: ${person.id}`);
 const qr=await sharp(original).extract({left:24*scale,top:109*scale,width:53*scale,height:53*scale}).ensureAlpha().raw().toBuffer();
 const finalQr=await sharp(png).extract({left:24*scale,top:109*scale,width:53*scale,height:53*scale}).ensureAlpha().raw().toBuffer();
 if(sha(qr)!==sha(finalQr))throw new Error(`QR alterado: ${person.id}`);
 await writeFile(path.join(output,"png",`${person.id}.png`),png);
 const contentId=`fortuno-signature-${person.id}@preview`;
 const signature=`<div style="margin-top:24px"><p>Atenciosamente,</p><img src="cid:${contentId}" width="575" height="185" alt="${escape(person.name+" — "+person.title+" — "+person.email)}" style="display:block;max-width:100%;height:auto;border:0"></div>`;
 const text=`Olá!\n\nEsta é uma prévia local da assinatura de e-mail para aprovação. Nenhum e-mail foi enviado.\n\nAtenciosamente,\n${person.name}\n${person.title}\n${person.email}\nFortuno Gestão Financeira`;
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="font-family:Arial,sans-serif;color:#18365c;padding:24px"><p>Olá!</p><p>Esta é uma prévia local da assinatura de e-mail para aprovação.</p>${signature}</body></html>`;
 const mime=buildEmailMime({from:`${person.name} <${person.email}>`,to:"Teste local <destinatario@example.invalid>",subject:"Teste local de assinatura Fortuno",text,html,attachments:[],inlineImages:[{contentId,name:`assinatura-${person.id}.png`,mimeType:"image/png",base64:png.toString("base64")}]});
 await writeFile(path.join(output,"eml",`${person.id}.eml`),mime);
 const standalone=html.replace(`cid:${contentId}`,`data:image/png;base64,${png.toString("base64")}`);
 await writeFile(path.join(output,"html",`${person.id}.html`),standalone);
 report.push({...person,photoUpdated:Boolean(source.photo),sha256:sha(png),width,height,displayWidth:575,displayHeight:185,scale,bytes:png.length,changedOutsidePhoto,validationRegion:smooth?"photo-and-frame":"photo",smoothFrame:smooth,qrUnchanged:true,approved:false});
}
await writeFile(path.join(output,"validation.json"),JSON.stringify({createdAt:new Date().toISOString(),method:"Montagem determinística autorizada pelo usuário",deployed:false,signatures:report},null,2));
const cards=report.map(person=>`<article data-name="${escape(person.name.toLowerCase())}"><header><div><h2>${escape(person.name)}</h2><p>${escape(person.title)} · ${escape(person.email)}</p></div><span class="badge ${person.photoUpdated?"updated":""}">${person.photoUpdated?"Foto atualizada":"Foto mantida"}</span></header><div class="sample"><img src="png/${person.id}.png" width="575" height="185" alt="Assinatura ${escape(person.name)}"></div><footer><a href="png/${person.id}.png" download>Baixar PNG</a><a href="eml/${person.id}.eml" download>Teste no e-mail (.eml)</a><a href="html/${person.id}.html" target="_blank">Abrir prévia</a></footer></article>`).join("");
const gallery=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fortuno · Revisão das assinaturas</title><style>*{box-sizing:border-box}body{margin:0;background:#f1f5fa;color:#173559;font:15px Arial,sans-serif}main{max-width:1320px;margin:auto;padding:36px 28px}h1{font-size:30px;margin:8px 0 14px}p{line-height:1.6}small{font-size:12px;letter-spacing:2px;color:#547490}nav{display:flex;gap:14px;align-items:center;margin:24px 0}input{padding:13px 16px;border:1px solid #d6dfeb;border-radius:10px;flex:1;font:inherit}button{padding:13px;border:1px solid #cfdae8;background:white;border-radius:10px;color:#173559;cursor:pointer}.notice{background:#e7eff9;padding:14px 18px;border-radius:10px;color:#345674}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}article{background:white;border:1px solid #dce5f0;border-radius:16px;overflow:hidden;box-shadow:0 5px 20px #15315b06}header{padding:20px 20px 12px;display:flex;gap:12px;justify-content:space-between}h2{font-size:18px;margin:0}header p{font-size:12px;color:#657b96;margin:7px 0}.badge{white-space:nowrap;align-self:flex-start;padding:6px 8px;font-size:10px;background:#edf1f6;border-radius:6px;color:#5c728c}.updated{background:#daf4e8;color:#147b57}.sample{padding:10px 20px 18px}.sample img{display:block;width:100%;height:auto}footer{border-top:1px solid #e8edf5;padding:15px 20px;display:flex;gap:18px;flex-wrap:wrap}a{color:#1966af;font-size:12px;text-decoration:none}.dark .sample{background:#132338}.dark .sample img{box-shadow:0 0 0 1px #ffffff12}@media(max-width:900px){.grid{grid-template-columns:1fr}main{padding:24px 16px}header{flex-wrap:wrap}}[hidden]{display:none!important}</style><main><small>FORTUNO / IDENTIDADE NOS E-MAILS</small><h1>Assinaturas prontas para sua revisão</h1><p>${report.length} assinaturas · ${report.filter(p=>p.photoUpdated).length} fotos atualizadas · ${report.filter(p=>!p.photoUpdated).length} fotos mantidas · PNG ${width} × ${height} · mesmo layout original</p><div class="notice">Prévia local. A integração ainda não está ativada no Hub e nenhum e-mail foi enviado. Textos, logotipo e QR Code foram preservados. Fotos e molduras foram atualizadas na área reservada aos retratos. Luana Gomes permanece com a foto enviada na assinatura.</div><nav><input id="search" placeholder="Buscar colaborador" aria-label="Buscar colaborador"><button id="theme">Testar fundo escuro</button></nav><section class="grid">${cards}</section><p style="color:#789;font-size:12px;margin-top:28px">As assinaturas serão aplicadas pelo e-mail do operador autenticado. Confira nome, cargo e e-mail, além do enquadramento das fotos, antes da aprovação.</p></main><script>document.getElementById('search').addEventListener('input',e=>document.querySelectorAll('article').forEach(card=>card.hidden=!card.dataset.name.includes(e.target.value.toLowerCase())));document.getElementById('theme').addEventListener('click',()=>{document.body.classList.toggle('dark');document.getElementById('theme').textContent=document.body.classList.contains('dark')?'Testar fundo claro':'Testar fundo escuro'});</script></html>`;
await writeFile(path.join(output,"index.html"),gallery);
await writeFile(path.join(output,"LEIA-ME.txt"),"Abra index.html para revisar as 14 assinaturas.\nPNG: artes finais em alta resolução, exibidas no tamanho habitual de 575 × 185 pixels.\nHTML: prévia individual com imagem incorporada.\nEML: mensagem local com assinatura CID, sem envio. O destinatário é um endereço de teste inválido.\nLuana Gomes e fotos sem atualização identificada foram mantidas.\nNenhuma assinatura está aprovada ou ativa no Hub.\n");
console.log(JSON.stringify({output,total:report.length,updated:report.filter(p=>p.photoUpdated).length,unchangedOutsidePhoto:report.every(p=>p.changedOutsidePhoto===0),qrPreserved:report.every(p=>p.qrUnchanged)},null,2));
