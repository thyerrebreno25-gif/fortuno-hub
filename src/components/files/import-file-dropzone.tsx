"use client";
import {useCallback,useRef,useState,type ReactNode} from "react";
import {Alert,Text} from "@mantine/core";
import {Dropzone} from "@mantine/dropzone";
import {importFileSelectionError,type ImportFileRules} from "./import-file-selection";
import styles from "./import-file-dropzone.module.css";
type SelectFiles=(files:File[]|File|null)=>void;
type Props=ImportFileRules&{label:string;hint?:string|null;disabled?:boolean;onFiles:(files:File[])=>void|Promise<void>;children:ReactNode|((select:SelectFiles)=>ReactNode)};
function PickerContent({render,onSelect}:{render:(select:SelectFiles)=>ReactNode;onSelect:SelectFiles}){return render(onSelect);}
/** Both the existing picker and file drops follow the same validation and callback. */
export function ImportFileDropzone({children,onFiles,label,hint="Arraste o arquivo para esta área ou use o botão de seleção.",disabled,...rules}:Props){
 const [error,setError]=useState(""),pending=useRef(false);
 const select:SelectFiles=useCallback(selected=>{
  const files=selected?Array.isArray(selected)?selected:[selected]:[];
  if(!files.length||disabled||pending.current)return;
  const problem=importFileSelectionError(files,rules);if(problem){setError(problem);return;}
  setError("");pending.current=true;
  void(async()=>{try{await onFiles(files);}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível receber o arquivo. Tente novamente.");}finally{pending.current=false;}})();
 },[disabled,onFiles,rules]);
 return <div><Dropzone className={styles.zone} disabled={disabled} onDrop={select} onReject={()=>setError("Não foi possível receber os arquivos. Use "+rules.formatsLabel+".")} multiple activateOnClick={false} activateOnKeyboard={false} enablePointerEvents dragEventsBubbling={false} preventDropOnDocument aria-label={label}>
  <Dropzone.Accept><span className={styles.feedback}>Solte aqui para adicionar</span></Dropzone.Accept>
  {typeof children==="function"?<PickerContent render={children} onSelect={select}/>:children}
  {hint&&<Text size="xs" c="dimmed" ta="center" py={6}>{hint}</Text>}
 </Dropzone>{error&&<Alert mt="xs" color="red" withCloseButton onClose={()=>setError("")}>{error}</Alert>}</div>;
}
