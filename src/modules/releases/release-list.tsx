"use client";
import {Badge,Group,Paper,Stack,Text,ThemeIcon} from "@mantine/core";
import {IconCheck} from "@tabler/icons-react";
import type {Release} from "./model";
const color=(type:string)=>type==="Correção"?"orange":type==="Implantação"?"teal":"blue";
export function ReleaseList({releases}:{releases:Release[]}){
 return <Stack gap="md">{releases.length?releases.map(release=><Paper key={release.id} withBorder radius="md" p="md"><Text size="xs" c="dimmed">{new Date(release.publishedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})} · Brasília</Text><Text fw={750} mt={4} mb="md">{release.title}</Text><Stack gap="md">{release.changes.map((change,index)=><Group key={index} align="flex-start" wrap="nowrap" gap="sm"><ThemeIcon color={color(change.type)} variant="light" size="sm" radius="xl"><IconCheck size={12}/></ThemeIcon><div><Group gap={6} mb={4}><Text size="xs" fw={750}>{change.area}</Text><Badge size="xs" variant="light" color={color(change.type)}>{change.type}</Badge></Group><Text size="sm">{change.text}</Text></div></Group>)}</Stack></Paper>):<Text c="dimmed" py="lg">Nenhuma nova alteração publicada neste intervalo.</Text>}</Stack>;
}
