import {expect,it} from "vitest";
import {claudeMessagesBody,claudeResponse} from "./claude-adapter";
it("maps text, system instructions and strict JSON to the native Claude API",()=>{
 const result=claudeMessagesBody({instructions:"Regras",input:[{role:"user",content:"Olá"}],max_output_tokens:1200,text:{format:{type:"json_schema",schema:{type:"object",properties:{ok:{type:"boolean"}}}}}},"claude-sonnet-5-6");
 expect(result).toMatchObject({model:"claude-sonnet-5-6",system:"Regras",max_tokens:1200,messages:[{role:"user",content:[{type:"text",text:"Olá"}]}],output_config:{format:{type:"json_schema"}}});expect(result).not.toHaveProperty("previous_response_id");
});
it("preserves tool calls, results and signed thinking through a stateless tool round trip",()=>{
 const first=claudeResponse({id:"msg",model:"claude-sonnet-5-6",stop_reason:"tool_use",content:[{type:"thinking",thinking:"internal",signature:"signed"},{type:"tool_use",id:"tool1",name:"query_hub",input:{area:"tasks"}}],usage:{input_tokens:100,output_tokens:10}});
 const result=claudeMessagesBody({input:[{role:"user",content:"Quantas tarefas?"},...first.output!,{type:"function_call_output",call_id:"tool1",output:'{"total":3}'}],tools:[{type:"function",name:"query_hub",parameters:{type:"object"}}]},"claude-sonnet-5-6");
 expect(result.messages).toEqual([{role:"user",content:[{type:"text",text:"Quantas tarefas?"}]},{role:"assistant",content:[{type:"thinking",thinking:"internal",signature:"signed"},{type:"tool_use",id:"tool1",name:"query_hub",input:{area:"tasks"}}]},{role:"user",content:[{type:"tool_result",tool_use_id:"tool1",content:'{"total":3}'}]}]);
});
it("accepts inline PDF/image inputs but rejects another provider's file IDs and hosted tools",()=>{
 const result=claudeMessagesBody({input:[{role:"user",content:[{type:"input_file",file_data:"data:application/pdf;base64,QUJD"},{type:"input_image",image_url:"data:image/png;base64,QUJD"}]}]},"claude-sonnet-5-6");expect(JSON.stringify(result)).toContain('"media_type":"application/pdf"');
 expect(()=>claudeMessagesBody({input:[{role:"user",content:[{type:"input_file",file_id:"file-openai"}]}]},"claude-sonnet-5-6")).toThrow("outro provedor");expect(()=>claudeMessagesBody({input:"Oi",tools:[{type:"web_search"}]},"claude-sonnet-5-6")).toThrow("hospedadas");
});
it("marks exhausted/refused output incomplete and normalizes cache usage without exposing raw errors",()=>{
 const result=claudeResponse({id:"msg",stop_reason:"max_tokens",content:[{type:"text",text:"parcial"}],usage:{input_tokens:10,output_tokens:20,cache_read_input_tokens:30,cache_creation_input_tokens:40}});expect(result).toMatchObject({status:"incomplete",usage:{input_tokens:80,output_tokens:20,total_tokens:100,input_tokens_details:{cached_tokens:30}}});expect(JSON.stringify(claudeResponse({error:{type:"authentication_error",message:"SECRET"}}))).not.toContain("SECRET");
});
it("keeps unreported usage unknown so the paid reservation is not released as zero",()=>{
 expect(claudeResponse({id:"msg",stop_reason:"end_turn",content:[{type:"text",text:"Resposta"}]})).toMatchObject({usage:{input_tokens:null,output_tokens:null},claudeUsage:null});
});
