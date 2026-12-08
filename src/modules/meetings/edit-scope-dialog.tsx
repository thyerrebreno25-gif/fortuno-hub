'use client';
import {Button,Modal,Stack,Text} from '@mantine/core';
export function MeetingEditScopeDialog({opened,busy=false,onClose,onSelect}:{opened:boolean;busy?:boolean;onClose:()=>void;onSelect:(scope:'single'|'following')=>void}){
 return <Modal opened={opened} onClose={()=>!busy&&onClose()} title="Aplicar alteração da reunião" centered><Stack><Text>Como deseja aplicar esta alteração?</Text><Text size="sm" c="dimmed">Reuniões anteriores e já realizadas serão preservadas. Entregas e notas próprias de cada ocorrência serão mantidas.</Text><Button disabled={busy} onClick={()=>onSelect('single')}>Somente esta reunião</Button><Button disabled={busy} variant="light" onClick={()=>onSelect('following')}>Esta reunião e as próximas da série</Button></Stack></Modal>;
}
