"use client";
import {useState,type ReactNode} from "react";
import {Alert as MantineAlert,Box,Badge,Button,Drawer,Stack,Text,type AlertProps} from "@mantine/core";
import {IconAlertTriangle} from "@tabler/icons-react";
export function AuditAttention({items=[],children,count,title="Alertas e conferências"}:{items?:string[];children?:ReactNode;count?:number;title?:string}){
 const [opened,setOpened]=useState(false),total=count??items.filter(Boolean).length;
 return <><Button variant={total?"light":"subtle"} color={total?"orange":"gray"} size="sm" leftSection={<IconAlertTriangle size={16}/>} rightSection={total?<Badge size="sm" color="orange" circle>{total}</Badge>:undefined} onClick={()=>setOpened(true)}>Alertas</Button><Drawer opened={opened} onClose={()=>setOpened(false)} title={title} position="right" size="lg"><Stack>{items.filter(Boolean).map((item,i)=><MantineAlert color="orange" key={i}>{item}</MantineAlert>)}{children}{!items.filter(Boolean).length&&!children&&<Text size="sm" c="dimmed">Nenhum alerta neste recorte.</Text>}</Stack></Drawer></>;
}
/** Compact legacy notices without hiding their actions or losing their details. */
export function AuditNotice({children,title,color,mt,mb,onClose,...props}:AlertProps&{children?:ReactNode}){
 const positive=color==="green"||color==="teal";
 return positive?<Box mt={mt} mb={mb}>{children}</Box>:<Box mt={mt} mb={mb}><AuditAttention count={1} title={typeof title==="string"?title:"Ponto de atenção"}><MantineAlert {...props} color={color||"orange"} title={title} onClose={onClose}>{children}</MantineAlert></AuditAttention></Box>;
}
