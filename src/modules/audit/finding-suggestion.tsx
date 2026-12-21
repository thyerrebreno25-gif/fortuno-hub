"use client";
import {Alert,Text} from "@mantine/core";
import {auditFindingSuggestion} from "./finding-suggestions";
export function AuditFindingSuggestion({finding}:{finding:Parameters<typeof auditFindingSuggestion>[0]}){
 return <Alert color="blue" variant="light" title="Sugestão de ajuste" mt="sm"><Text size="sm" style={{whiteSpace:"pre-wrap"}}>{auditFindingSuggestion(finding)}</Text><Text size="xs" c="dimmed" mt={5}>Conferir a evidência antes de alterar. O gestor valida a orientação.</Text></Alert>;
}
