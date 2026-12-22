type Row=Record<string,unknown>;
const row=(value:unknown):Row=>value&&typeof value==="object"&&!Array.isArray(value)?value as Row:{};
const list=(v:unknown)=>Array.isArray(v)?v:[];
function source(content:Row,kind:"image"|"document"){
 if(typeof content.file_id==="string"){
  if(!content.file_id.startsWith("file_"))throw Error("O anexo pertence a outro provedor. Anexe novamente para consultar com Claude.");
  return {type:kind,source:{type:"file",file_id:content.file_id}};
 }
 const value=content.image_url||content.file_data||content.file_url;
 if(typeof value!=="string")throw Error("Anexo sem conteúdo compatível com Claude.");
 const data=/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
 if(data)return {type:kind,source:{type:"base64",media_type:data[1],data:data[2]}};
 if(/^https:\/\//.test(value))return {type:kind,source:{type:"url",url:value}};
 throw Error("Use uma imagem ou PDF válido para leitura com Claude.");
}
export function claudeMessagesBody(payload:Row,model:string){
 if(payload.previous_response_id)throw Error("A continuação do Claude exige o histórico desta solicitação. Inicie uma nova pergunta.");
 const messages:Array<{role:"user"|"assistant";content:Row[]}>=[],system:string[]=[];
 if(typeof payload.instructions==="string")system.push(payload.instructions);
 const append=(role:"user"|"assistant",block:Row)=>{const previous=messages.at(-1);if(previous?.role===role)previous.content.push(block);else messages.push({role,content:[block]});};
 const inputs=typeof payload.input==="string"?[{role:"user",content:payload.input}]:list(payload.input);
 for(const item of inputs){const value=row(item);
  if(value.type==="function_call"){let input:unknown;try{input=JSON.parse(String(value.arguments||"{}"));}catch{throw Error("Argumentos de ferramenta inválidos para Claude.");}append("assistant",{type:"tool_use",id:value.call_id,name:value.name,input});continue;}
  if(value.type==="function_call_output"){append("user",{type:"tool_result",tool_use_id:value.call_id,content:String(value.output??"")});continue;}
  if(value.type==="claude_thinking"){append("assistant",row(value.block));continue;}
  const role=value.role==="assistant"?"assistant":"user";
  if(value.role==="system"||value.role==="developer"){if(typeof value.content==="string")system.push(value.content);else for(const part of list(value.content)){const p=row(part);if(typeof p.text==="string")system.push(p.text);}continue;}
  const content=typeof value.content==="string"?[{type:"input_text",text:value.content}]:list(value.content);
  for(const part of content){const block=row(part);if(["input_text","output_text","text"].includes(String(block.type))&&typeof block.text==="string")append(role,{type:"text",text:block.text});else if(block.type==="input_image")append(role,source(block,"image"));else if(block.type==="input_file")append(role,source(block,"document"));else throw Error("Este conteúdo ainda não pode ser enviado ao Claude.");}
 }
 if(!messages.length)throw Error("Informe uma mensagem para o Claude.");
 const tools=list(payload.tools).map(t=>{const tool=row(t);if(tool.type!=="function")throw Error("Ferramentas hospedadas estão bloqueadas nesta conexão Claude.");return {name:tool.name,description:tool.description,input_schema:tool.parameters};});
 const format=row(row(payload.text).format),effort=row(payload.reasoning).effort;
 const output:Row={model,max_tokens:payload.max_output_tokens||4000,messages,system:system.join("\n"),stream:false,service_tier:"standard_only"};
 output.output_config={effort:["medium","high"].includes(String(effort))?effort:"low",...(format.type==="json_schema"?{format:{type:"json_schema",schema:JSON.parse(JSON.stringify(format.schema),(key,value)=>key==="$schema"?undefined:value)}}:{})};
 if(tools.length){output.tools=tools;const choice=payload.tool_choice;output.tool_choice=choice==="none"?{type:"none"}:{type:"auto",disable_parallel_tool_use:true};if(choice==="required")output.system=String(output.system||"")+"\nEste pedido exige consultar uma ferramenta autorizada antes de responder com dados. Se não puder consultar, informe a limitação sem presumir resultados.";}
 return output;
}
export function claudeResponse(body:unknown){
 const data=row(body);if(data.error)return {error:{type:row(data.error).type,message:"A API do Claude recusou a solicitação. Confira a conexão, o modelo, os limites e os créditos no provedor."}};
 const output:Row[]=[],texts:string[]=[];
 for(const item of list(data.content)){const block=row(item);if(block.type==="text"&&typeof block.text==="string"){texts.push(block.text);output.push({type:"message",role:"assistant",content:[{type:"output_text",text:block.text}]});}else if(block.type==="tool_use")output.push({type:"function_call",call_id:block.id,name:block.name,arguments:JSON.stringify(block.input||{})});else if(["thinking","redacted_thinking"].includes(String(block.type)))output.push({type:"claude_thinking",block});}
 const usage=row(data.usage),input=Number(usage.input_tokens),cached=Number(usage.cache_read_input_tokens??0),created=Number(usage.cache_creation_input_tokens??0),out=Number(usage.output_tokens);
 const known=usage.input_tokens!==null&&usage.output_tokens!==null&&[input,cached,created,out].every(v=>Number.isSafeInteger(v)&&v>=0);
 return {id:data.id,model:data.model,status:typeof data.id==="string"&&["end_turn","tool_use","stop_sequence"].includes(String(data.stop_reason))?"completed":"incomplete",output_text:texts.join("\n\n"),output,usage:{input_tokens:known?input+cached+created:null,output_tokens:known?out:null,total_tokens:known?input+cached+created+out:null,input_tokens_details:{cached_tokens:known?cached:null}},claudeUsage:known?{input,output:out,cached,created}:null};
}
