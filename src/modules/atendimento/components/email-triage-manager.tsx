"use client";
import {prepareReferenceRules} from "../routing/reference-matching";
import { useEffect, useState } from "react";
import { Alert, Badge, Button, FileInput, Group, Modal, Paper, Pagination, ScrollArea, Select, Stack, Switch, Table, Text, TextInput } from "@mantine/core";
import { triagePolicySchema, emptyTriagePolicy, triageNormalize, triageCategoryLabels, type EmailTriagePolicy } from "../routing/triage-policy";
type Client = {
    id: string;
    name: string;
    serviceAliases: string | null;
    document: string | null;
};
type Row = {
    id: string;
    subject: string;
    clientId: string | null;
    currentClientId: string | null;
    assignedToId: string | null;
    assigneeName: string | null;
    confidence: number;
    category: string;
    reason: string;
    isSpam: boolean;
    reviewRequired: boolean;
};
const labels = triageCategoryLabels;
const split = (value: string) => value.split(/[;,\n]/).map(x => x.trim()).filter(Boolean);
export function EmailTriageManager({ opened, onClose }: {
    opened: boolean;
    onClose: () => void;
}) { return <Modal opened={opened} onClose={onClose} title="Triagem inteligente de e-mails" size="min(1200px, 95vw)" centered>{opened && <TriageEditor />}</Modal>; }
function TriageEditor() {
    const [policy, setPolicy] = useState<EmailTriagePolicy>(emptyTriagePolicy), [clients, setClients] = useState<Client[]>([]), [stamp, setStamp] = useState<string | null>(null), [rows, setRows] = useState<Row[]>([]), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [search, setSearch] = useState(""), [page, setPage] = useState(1);
    const filtered = policy.rules.filter(r => triageNormalize(r.label + " " + (clients.find(c => c.id === r.clientId)?.name || " ") + " " + r.emails.join(" ")).includes(triageNormalize(search)));
    const pages = Math.max(1, Math.ceil(filtered.length / 10));
    const visible = filtered.slice((Math.min(page, pages) - 1) * 10, Math.min(page, pages) * 10);
    async function load() { const r = await fetch("/api/atendimento/routing/triage", { cache: "no-store" }), b = await r.json(); if (!r.ok)
        throw Error(b.error); setPolicy(b.policy); setClients(b.clients); setStamp(b.updatedAt); setReady(true); }
    useEffect(() => {
        let cancelled=false;
        void fetch("/api/atendimento/routing/triage",{cache:"no-store"}).then(async response=>{
            const body=await response.json();if(!response.ok)throw Error(body.error);return body;
        }).then(body=>{if(cancelled)return;setPolicy(body.policy);setClients(body.clients);setStamp(body.updatedAt);setReady(true);})
          .catch(error=>{if(!cancelled)setError(error instanceof Error?error.message:"Não foi possível carregar a triagem.");});
        return ()=>{cancelled=true;};
    }, []);
    function change(id: string, patch: Partial<EmailTriagePolicy["rules"][number]>) { setRows([]); setPolicy(p => ({ ...p, rules: p.rules.map(r => r.id === id ? { ...r, ...patch } : r) })); }
    async function importFile(file: File | null) { if (!file)
        return; setError(""); if (file.size > 1000000) {
        setError("A base deve ter até 1 MB.");
        return;
    } try {
        const parsed = triagePolicySchema.parse(JSON.parse(await file.text()));
        const prepared=prepareReferenceRules(parsed.rules,clients);
        const activeIds=new Set(clients.map(c=>c.id));
        const rules=[...prepared.map(rule=>{const previous=policy.rules.find(r=>r.id===rule.id);return previous?.approved&&(previous.kind==="BLOCK"||previous.clientId&&activeIds.has(previous.clientId))?previous:rule;}),...policy.rules.filter(rule=>!prepared.some(r=>r.id===rule.id))];
        setSearch("");
        setPage(1);
        setPolicy({ ...parsed, mode: "AUTOMATIC",assignAutomatically:false, rules });
        setRows([]);
        setNotice("Base identificada pelo cadastro. Vínculos únicos estão preparados; casos ambíguos permanecem sem confirmação. Novos tickets serão direcionados aos responsáveis cadastrados de cada área. Salve para aplicar.");
    }
    catch {
        setError("Arquivo inválido. Utilize a base de regras JSON no formato da triagem.");
    } }
    async function run(save: boolean) { if (busy || !ready)
        return; setBusy(true); setError(""); setNotice(""); try {
        const response = await fetch("/api/atendimento/routing/triage", { method: save ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ policy, expectedUpdatedAt: stamp }) });
        const body = await response.json();
        if (!response.ok)
            throw Error(body.error);
        if (save) {
            await load();
            setNotice("Configuração salva. Novos tickets identificados seguem para A receber, A pagar ou Supervisão do cliente.");
        }
        else {
            setRows(body.rows);
            setNotice(body.notice);
        }
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    }
    finally {
        setBusy(false);
    } }
    async function reapplySpam(){if(busy||!ready)return;setBusy(true);setError("");try{const response=await fetch("/api/atendimento/spam/reapply",{method:"POST"});const body=await response.json();if(!response.ok)throw Error(body.error);setNotice(body.rules+" referência(s) de spam revisada(s); "+body.changed+" e-mail(s) da caixa movido(s) para Spam.");}catch(error){setError(error instanceof Error?error.message:"Não foi possível reaplicar o spam.");}finally{setBusy(false);}}
    return <Stack><Alert color="blue">Remetente, destinatário, CNPJ e razão social são cruzados com o cadastro. Plataformas e grupos compartilhados exigem identificação da empresa. Conflitos ficam para conferência. O spam é apenas no Hub; o Gmail permanece intacto.</Alert>{error && <Alert color="red">{error}</Alert>}{notice && <Alert color="teal">{notice}</Alert>}<Group align="end"><Select label="Modo" value={policy.mode} onChange={v => setPolicy(p => ({ ...p, mode: v as EmailTriagePolicy["mode"] }))} data={[{ value: "SIMULATION", label: "Simulação — mantém identificação atual" }, { value: "AUTOMATIC", label: "Identificação automática do cliente" }]} disabled={busy || !ready}/><FileInput label="Importar base de referência" accept="application/json,.json" onChange={file => void importFile(file)} disabled={busy || !ready}/><Button disabled={busy || !ready || policy.rules.length >= 300} variant="light" onClick={() => { setSearch(""); setPage(Math.ceil((policy.rules.length + 1) / 10)); setPolicy(p => ({ ...p, rules: [...p.rules, { id: crypto.randomUUID(), label: "Nova regra", kind: "CLIENT", clientId: null, approved: false, emails: [], domains: [], documents: [], names: [] }] })); }}>Adicionar regra</Button></Group><Text size="sm" c="dimmed">Aprovar uma regra confirma seus identificadores. Endereços compartilhados não devem ser tratados como exclusivos. Após identificar o cliente, a área financeira e o responsável são derivados do cadastro. Conteúdo ambíguo fica em Supervisão. Tickets já direcionados manualmente são preservados.</Text><Group justify="space-between"><TextInput label="Pesquisar regras" placeholder="Cliente ou endereço" value={search} onChange={e => { setSearch(e.currentTarget.value); setPage(1); }}/><Text size="sm">{filtered.length} regra(s) · {policy.rules.filter(r => r.approved).length} conferida(s)</Text></Group><ScrollArea h={420}><Stack>{visible.map(rule => <Paper key={rule.id} withBorder p="sm" radius="md"><Stack gap="xs"><Group wrap="nowrap"><TextInput label="Identificação" value={rule.label} onChange={e => change(rule.id, { label: e.currentTarget.value })} style={{ flex: 1 }} disabled={busy}/><Select label="Destino" value={rule.kind} onChange={value => change(rule.id, { kind: value as "CLIENT" | "BLOCK", approved: false, clientId: null })} data={[{ value: "CLIENT", label: "Cliente ativo" }, { value: "BLOCK", label: "Ex-cliente → Spam" }]} disabled={busy}/><Switch label="Vínculo conferido" checked={rule.approved} disabled={busy || rule.kind === "CLIENT" && !rule.clientId} onChange={e => change(rule.id, { approved: e.currentTarget.checked })}/><Button size="xs" color="red" variant="subtle" disabled={busy} onClick={() => { setRows([]); setPolicy(p => ({ ...p, rules: p.rules.filter(r => r.id !== rule.id) })); }}>Remover</Button></Group>{rule.kind === "CLIENT" && <Select searchable clearable label="Cliente cadastrado" placeholder="Selecione o cliente correto" value={rule.clientId} onChange={value => change(rule.id, { clientId: value, approved: false })} data={clients.map(c => ({ value: c.id, label: c.name + (c.document ? " · " + c.document : "") }))} disabled={busy}/>}<Group grow>{([['emails', 'E-mails exatos'], ['domains', 'Domínios exclusivos'], ['documents', 'CNPJ / CPF'], ['names', 'Razão social / nomes']] as const).map(([field, label]) => <TextInput key={rule.id + field + JSON.stringify(rule[field])} label={label} description="Separe por ponto e vírgula" defaultValue={rule[field].join('; ')} onBlur={e => { const values = split(e.currentTarget.value); if (JSON.stringify(values) !== JSON.stringify(rule[field]))
        change(rule.id, { [field]: values, approved: false }); }} disabled={busy}/>)}</Group></Stack></Paper>)}{!policy.rules.length && <Text c="dimmed">Importe a base ou adicione uma regra. Os cadastros de clientes também são utilizados na simulação.</Text>}</Stack></ScrollArea><Pagination total={pages} value={Math.min(page, pages)} onChange={setPage}/><Group justify="flex-end"><Button variant="subtle" color="gray" disabled={busy||!ready} onClick={()=>void reapplySpam()}>Aplicar spam já marcado</Button><Button variant="light" loading={busy} disabled={!ready} onClick={() => void run(false)}>Simular últimos 30 e-mails</Button><Button loading={busy} disabled={!ready} onClick={() => void run(true)}>Salvar configuração</Button></Group>{rows.length > 0 && <><Text fw={700}>Resultado proposto — nenhuma mensagem alterada</Text><ScrollArea h={300}><Table><Table.Thead><Table.Tr>{["E-mail", "Cliente atual → proposto", "Categoria", "Decisão", "Pontos / motivo"].map(v => <Table.Th key={v}>{v}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{rows.map(row => <Table.Tr key={row.id}><Table.Td>{row.subject}</Table.Td><Table.Td><Text size="xs" c="dimmed">{clients.find(c => c.id === row.currentClientId)?.name || "Sem vínculo"} →</Text>{clients.find(c => c.id === row.clientId)?.name || "Não confirmado"}</Table.Td><Table.Td>{labels[row.category] || row.category}</Table.Td><Table.Td><Badge color={row.isSpam ? "gray" : row.reviewRequired ? "orange" : "teal"}>{row.isSpam ? "Spam" : row.reviewRequired ? "Conferência" : "Identificado"}</Badge>{row.assigneeName && <Text size="xs">{row.assigneeName}</Text>}</Table.Td><Table.Td>{row.confidence} · {row.reason}</Table.Td></Table.Tr>)}</Table.Tbody></Table></ScrollArea></>}</Stack>;
}
