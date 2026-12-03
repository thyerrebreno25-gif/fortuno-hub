import {Alert,Stack,Text,Title} from "@mantine/core";
import {getAccountMember} from "@/modules/account/server/account-auth";
import {releaseHistory} from "@/modules/releases/model";
import {ReleaseList} from "@/modules/releases/release-list";
export default async function UpdatesPage(){
 const member=await getAccountMember();if(!member||member.role==="CLIENT")return <Alert color="orange">Histórico disponível para a equipe do Hub.</Alert>;
 const now=new Date();return <Stack><div><Title order={2}>Atualizações do Fortuno Hub</Title><Text c="dimmed">Histórico de correções, melhorias, implantações e ajustes, da mais recente para a mais antiga.</Text></div><ReleaseList releases={releaseHistory.filter(entry=>new Date(entry.publishedAt)<=now).slice().reverse()}/></Stack>;
}
