"use client";
import {useEffect,useState} from "react";
import {loadInvoiceCostCenters,remoteCostCenters,type InvoiceCatalogSource} from "./cost-center-catalog";

export function useInvoiceCostCenters(input:{clientId:string;sourceClientId:string;enabled:boolean;source:InvoiceCatalogSource;categoryLoading:boolean;localOptions:string[]}){
  const {clientId,sourceClientId,enabled,source,categoryLoading,localOptions}=input;
  const [catalog,setCatalog]=useState({clientId:"",options:[] as string[],error:"",loading:false});
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!clientId||clientId!==sourceClientId||!enabled||categoryLoading||!remoteCostCenters(source))return;
    const controller=new AbortController();
    void Promise.resolve().then(async()=>{
      if(controller.signal.aborted)return;
      setCatalog({clientId,options:[],error:"",loading:true});
      try{
        const options=await loadInvoiceCostCenters(clientId,controller.signal);
        if(!controller.signal.aborted)setCatalog({clientId,options,error:"",loading:false});
      }catch(error){
        if(!controller.signal.aborted)setCatalog({clientId,options:[],error:error instanceof Error?error.message:"Não foi possível consultar os centros de custo.",loading:false});
      }
    });
    return()=>controller.abort();
  },[clientId,sourceClientId,enabled,source,categoryLoading,revision]);
  const remote=remoteCostCenters(source),current=catalog.clientId===clientId;
  const waitingSource=clientId!==sourceClientId||categoryLoading||source==="LOADING";
  return {
    options:!enabled||waitingSource?[]:remote?(current?catalog.options:[]):source==="FORTUNO"?localOptions:[],
    loading:enabled&&Boolean(clientId)&&(waitingSource||remote&&(!current||catalog.loading)),
    error:!enabled||waitingSource?"":remote?(current?catalog.error:""):source==="ERROR"?"Não foi possível confirmar a origem dos centros de custo. Atualize os dados do cliente.":"",
    remote,
    reload:()=>setRevision(value=>value+1),
  };
}
