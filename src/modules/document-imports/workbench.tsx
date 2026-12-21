"use client";
import {ImportFileDropzone} from "@/components/files/import-file-dropzone";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
/* eslint-disable react-hooks/set-state-in-effect */

import { useUsageClient } from "@/modules/usage/client-context";
import { useEffect, useRef, useState } from "react";
import {Alert,Badge,Button,Checkbox,FileButton,Group,Modal,NumberInput,Paper,ScrollArea,Select,SimpleGrid,Stack,Table,Text,TextInput,Title} from "@mantine/core";
import { IconFileUpload, IconPlayerPlay, IconRefresh } from "@tabler/icons-react";
import { extractPdfTextLines } from "@/modules/bank-statements/pdf-reader.client";
import {readContractPdf} from "./contract-pdf.client";
import {contractNeedsAI} from "./contract-reading";
import { parseContract, parseInvestment } from "./parsers";
import { type ImportKind, type Review, type Option, type ContractReview, type InvestmentReview, digits, displayDate, money, monthDate, reviewIssues, schedule } from "./model";
import styles from "./workbench.module.css";
import { ContractDeliveryControls } from "./contract-delivery-controls";
import { BalanceCheck } from "./balance-check";
import { DeliveryControls, type DeliveryState } from "./delivery-controls";
type Company = { id: string; name: string; document: string | null; contaAzulConnection: null | { active: boolean; status: string } };
type Sale = { number: number; saleDate: string; dueDate: string; amountCents: number; description?: string };
type Simulation = { validatedAt: string; errors: string[]; warnings?: string[]; sales: Sale[]; totalCents: number; endDate: string | null };
type Draft = { fingerprint?:string; id: string; fileName: string; version: number; data: Review; status: string; simulation: Simulation | null; deliveries?: DeliveryState[] };
type Options = { categories: Option[]; financialAccounts: Option[]; customers: Option[]; services: Option[] };
const emptyOptions: Options = { categories: [], financialAccounts: [], customers: [], services: [] };
const paymentOptions = [{ value: "BOLETO_BANCARIO", label: "Boleto bancário" }, { value: "PIX_PAGAMENTO_INSTANTANEO", label: "Pix" }, { value: "TRANSFERENCIA_BANCARIA", label: "Transferência bancária" }, { value: "CARTAO_CREDITO", label: "Cartão de crédito" }, { value: "OUTRO", label: "Outro" }];
async function jsonResponse(response: Response) { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Não foi possível concluir a operação."); return body; }
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
export function ImportWorkbench({ kind }: { kind: ImportKind }) {
  const [companies, setCompanies] = useState<Company[]>([]), [clientId, setClientId] = useState("");
  useUsageClient(clientId);
  const [drafts, setDrafts] = useState<Draft[]>([]), [selected, setSelected] = useState<Draft | null>(null), [review, setReview] = useState<Review | null>(null);
  const [options, setOptions] = useState<Options>(emptyOptions), [loading, setLoading] = useState(true), [optionsLoading, setOptionsLoading] = useState(false), [busy, setBusy] = useState(false);
  const [canImport, setCanImport] = useState(false), [canEdit, setCanEdit] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0), [preview, setPreview] = useState(false), [password, setPassword] = useState("");
  const [canSend, setCanSend] = useState(false), [canDelete, setCanDelete] = useState(false), [deleteOpened, setDeleteOpened] = useState(false);
  const [readingStatus,setReadingStatus]=useState(""),[forceAI,setForceAI]=useState(false);
  const readingController=useRef<AbortController|null>(null);
  useEffect(()=>()=>readingController.current?.abort(),[]);
  const editable = canEdit && !selected?.deliveries?.length;
  const company = companies.find((item) => item.id === clientId);
  const connected = Boolean(company?.contaAzulConnection?.active && company.contaAzulConnection.status === "CONNECTED");
  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/document-imports?kind=${kind}`, { cache: "no-store" }).then(jsonResponse).then((body) => {
      if (active) { setCompanies(body.clients); setCanImport(body.permission.canImport && body.permission.canCreate); setCanEdit(body.permission.canEdit); setCanDelete(body.permission.canDelete); setCanSend(body.permission.canExport && body.permission.canEdit); }
    }).catch((cause) => { if (active) setError(errorMessage(cause)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind]);
  useEffect(() => {
    let active = true;
    setDrafts([]); setSelected(null); setReview(null); setOptions(emptyOptions); setError("");
    if (!clientId) return;
    fetch(`/api/document-imports?kind=${kind}&clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" }).then(jsonResponse).then((body) => { if (active) setDrafts(body.drafts); }).catch((cause) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [clientId, kind]);
  const buyerDocument = review?.kind === "CONTRACT" ? review.buyerDocument : "";
  useEffect(() => {
    let active = true;
    setOptions(emptyOptions); setOptionsLoading(false);
    if (!clientId || !connected) return;
    setOptionsLoading(true);
    const query = new URLSearchParams({ kind, clientId, options: "1", term: buyerDocument });
    fetch(`/api/document-imports?${query}`, { cache: "no-store" }).then(jsonResponse).then((body: Options) => {
      if (!active) return;
      setOptions({ ...emptyOptions, ...body });
      const matches = body.customers.filter((item) => buyerDocument && digits(item.document || "") === digits(buyerDocument));
      if (matches.length === 1) setReview((previous) => previous?.kind === "CONTRACT" ? { ...previous, customerId: previous.customerId || matches[0].value } : previous);
    }).catch((cause) => { if (active) setError(errorMessage(cause)); }).finally(() => { if (active) setOptionsLoading(false); });
    return () => { active = false; };
  }, [clientId, kind, connected, buyerDocument, revision]);
  async function calculateXp(){if(!review||review.kind!=="INVESTMENT")return;setBusy(true);setError("");try{const result=await jsonResponse(await fetch("/api/document-imports/calculate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId,review})}));setReview(result.review);setNotice("Rendimentos calculados com o saldo do CA no fechamento anterior. Salve e valide antes de enviar.");}catch(error){setError(errorMessage(error));}finally{setBusy(false);}}
  function changePeriod(field:"periodStart"|"periodEnd",value:string){if(review?.kind!=="INVESTMENT")return;setReview({...review,[field]:value,rows:review.rows.map(row=>row.method==="CA_DELTA"?{...row,amountCents:0,baseline:undefined}:row)});}
  function changeAccount(index:number,accountId:string){if(review?.kind!=="INVESTMENT")return;setReview({...review,rows:review.rows.map((row,i)=>i===index?{...row,accountId,...(row.method==="CA_DELTA"?{amountCents:0,baseline:undefined}:{})}:row)});}
  async function importFiles(files: File[]) {
    if (!clientId || !files.length) return;
    if (files.length > 10) { setError("Importe no máximo 10 PDFs por lote."); return; }
    const controller=new AbortController();readingController.current=controller;
    setBusy(true);setError("");setNotice("");
    const failures:string[]=[];let imported=0,duplicates=0,proposals=0;
    try{
      for(const file of files){
        if(controller.signal.aborted)break;
        try{
          setReadingStatus("Preparando "+file.name+"…");
          if(file.size>15*1024*1024||!/\.pdf$/i.test(file.name))throw Error("Use um PDF de até 15 MB.");
          const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
          const fingerprint=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
          const existing=drafts.find(d=>d.fingerprint===fingerprint);
          if(kind==="CONTRACT"&&existing?.deliveries?.length)throw Error("Este arquivo já tem envio iniciado. A revisão e as cobranças existentes foram preservadas.");
          if(kind==="CONTRACT"&&existing?.data.kind==="CONTRACT"&&existing.data.reading&&!forceAI){setSelected(existing);setReview(existing.data);duplicates++;continue;}
          let data:Review;
          if(kind==="CONTRACT"){
            const source=await readContractPdf(file,{password,signal:controller.signal,onProgress:message=>setReadingStatus(file.name+" · "+message)});
            const local=parseContract(source.lines);
            if(forceAI||source.ocrPages.length||contractNeedsAI(source.lines,local)){
              setReadingStatus(file.name+" · IA organizando partes, valores, prazos e evidências…");
              const result=await jsonResponse(await fetch("/api/document-imports/read-contract",{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({clientId,fileName:file.name,...source})}));
              data=result.review;
            }else data=local;
          }else data=parseInvestment(await extractPdfTextLines(file,password,100));
          if(controller.signal.aborted)break;
          const body=await jsonResponse(await fetch("/api/document-imports",{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({clientId,fingerprint,fileName:file.name,data})}));
          setDrafts(previous=>[body.draft,...previous.filter(item=>item.id!==body.draft.id)]);setSelected(body.draft);
          if(body.duplicate){duplicates++;if(data.kind==="CONTRACT"&&data.reading&&!body.draft.deliveries?.length&&canEdit){setReview(data);proposals++;}else setReview(body.draft.data);}
          else{imported++;setReview(body.draft.data);}
        }catch(cause){if(controller.signal.aborted)break;failures.push(file.name+": "+errorMessage(cause));}
      }
      setNotice(imported+" arquivo(s) importado(s)"+(duplicates?" · "+duplicates+" já existente(s)":"")+(proposals?" · Nova leitura de arquivo existente preparada: confira e salve a revisão para aplicá-la. A revisão anterior foi preservada.":"")+(controller.signal.aborted?" · Leitura restante cancelada.":"")+". Nenhum lançamento enviado ao CA.");
      if(failures.length)setError(failures.join("\n"));
    }finally{setPassword("");setBusy(false);setReadingStatus("");readingController.current=null;}
  }
  async function save(action: "save" | "simulate") {
    if (!selected || !review) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await jsonResponse(await fetch(`/api/document-imports/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, version: selected.version, data: review }) }));
      setSelected(body.draft); setReview(body.draft.data); setDrafts((previous) => previous.map((draft) => draft.id === selected.id ? body.draft : draft));
      if (action === "simulate") setPreview(true);
      setNotice(action === "save" ? "Revisão salva." : "Conferência concluída. O envio depende da confirmação em Enviar ao CA.");
    } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  }
  async function removeContract() {
    if (!selected || kind !== "CONTRACT") return;
    setBusy(true); setError("");
    try {
      await jsonResponse(await fetch(`/api/document-imports/${selected.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: selected.version }) }));
      setDrafts(previous => previous.filter(item => item.id !== selected.id)); setSelected(null); setReview(null); setDeleteOpened(false);
      setNotice("Contrato removido do Hub. O contrato e as vendas no CA foram preservados. Para restaurar a revisão, importe o mesmo PDF novamente.");
    } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  }
  const changeContract = (patch: Partial<ContractReview>) => setReview((previous) => previous?.kind === "CONTRACT" ? { ...previous, ...patch,...(previous.reading&&!patch.reading?{reading:{...previous.reading,reviewed:false,scheduleConfirmed:false}}:{}) } : previous);
  const issues = review ? reviewIssues(review) : [];
  const planned = review?.kind === "CONTRACT" ? schedule(review) : [];
  const changed = Boolean(review && selected && JSON.stringify(review) !== JSON.stringify(selected.data));
  if (loading) return <FortunoLoading variant="panel" label="Carregando"/>;
  return <Stack gap="md" className={styles.page}>
    <Group justify="space-between"><Title order={2}>{kind === "INVESTMENT" ? "Rendimentos de aplicações" : "Importação de contratos"}</Title><Badge color="green" variant="light">Envio ao CA habilitado</Badge></Group>
    <Paper withBorder radius="md" p="md"><Group align="flex-end">
      <Select className={styles.company} label="Empresa no Fortuno / Conta Azul" placeholder="Selecione a empresa" searchable clearable disabled={busy} value={clientId || null} onChange={(value) => { if (changed && !window.confirm("Descartar as alterações não salvas?")) return; setClientId(value || ""); setNotice(""); }} data={companies.map((item) => ({ value: item.id, label: item.name }))} />
      {clientId && <Badge color={connected ? "green" : "gray"}>{connected ? "CA conectado" : "CA não conectado"}</Badge>}
      <TextInput label="Senha do PDF (se houver)" type="password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} autoComplete="off" w={180} disabled={busy} />
      <ImportFileDropzone label="Importar documentos PDF" accept=".pdf,application/pdf" formatsLabel="PDF" multiple maxFiles={10} maxSize={15*1024*1024} disabled={!clientId||!canImport||busy} hint="Arraste PDFs aqui · até 10 arquivos de 15 MB" onFiles={async files=>{if(changed&&!window.confirm("Descartar as alterações não salvas?"))return;await importFiles(files);}}>{selectFiles=><FileButton onChange={selectFiles} accept=".pdf,application/pdf" multiple>{(props) => <Button {...props} leftSection={<IconFileUpload size={17} />} disabled={!clientId || !canImport||busy} loading={busy}>Importar PDFs</Button>}</FileButton>}</ImportFileDropzone>
      {kind==="CONTRACT"&&<Checkbox label="Reanalisar com IA mesmo se o layout for reconhecido" checked={forceAI} onChange={e=>setForceAI(e.currentTarget.checked)} disabled={busy}/>}
      <Button variant="subtle" leftSection={<IconRefresh size={16} />} disabled={!clientId || optionsLoading || busy} onClick={() => setRevision((value) => value + 1)}>Atualizar CA</Button>
    </Group></Paper>
    {readingStatus&&<Alert color="blue"><Group justify="space-between"><Text size="sm">{readingStatus}</Text><Button size="xs" variant="subtle" onClick={()=>readingController.current?.abort()}>Cancelar leitura</Button></Group></Alert>}
    {kind==="CONTRACT"&&<Text size="xs" c="dimmed">PDFs escaneados passam por OCR neste dispositivo. A IA organiza o texto quando necessário; confira os trechos e as condições antes de validar. Os limites de consumo do Hub continuam ativos.</Text>}
    {error && <Alert color="red" withCloseButton onClose={() => setError("")} style={{ whiteSpace: "pre-wrap" }}>{error}</Alert>}
    {notice && <Alert color="teal" withCloseButton onClose={() => setNotice("")}>{notice}</Alert>}
    {!clientId ? <Paper withBorder p="xl"><Text c="dimmed">Selecione a empresa para importar e revisar os documentos.</Text></Paper> : <div className={styles.workspace}>
      <Paper withBorder radius="md" p="sm"><Text fw={700} mb="sm">Arquivos <Badge variant="light">{drafts.length}</Badge></Text><Stack gap={7}>
        {!drafts.length && <Text size="sm" c="dimmed">Nenhum arquivo importado.</Text>}
        {drafts.map((draft) => <button key={draft.id} disabled={busy} className={`${styles.draft} ${selected?.id === draft.id ? styles.selected : ""}`} onClick={() => { if (changed && !window.confirm("Descartar as alterações não salvas e abrir outro arquivo?")) return; setSelected(draft); setReview(draft.data); setPreview(false); }}><Text size="sm" fw={600} lineClamp={2}>{draft.fileName}</Text><Badge size="xs" mt={6} color={draft.status === "TESTED" ? "teal" : "gray"}>{draft.status === "MISSING_CA" ? "Reenvio disponível" : draft.status === "SENT" ? "Enviado ao CA" : draft.deliveries?.length ? "Envio iniciado" : draft.status === "TESTED" ? "Validado" : "Em revisão"}</Badge></button>)}
      </Stack></Paper>
      <Stack gap="md" miw={0}>
        {!review || !selected ? <Paper withBorder p="xl"><Text c="dimmed">Importe um PDF ou abra uma revisão salva.</Text></Paper> : <>
          <Group justify="space-between"><div><Text fw={700}>{selected.fileName}</Text><Text size="xs" c="dimmed">{changed ? "Alterações não salvas" : "Revisão salva"}</Text></div><Group>{kind === "CONTRACT" && canDelete && <Button color="red" variant="subtle" disabled={busy} onClick={()=>setDeleteOpened(true)}>Excluir do Hub</Button>}<Button variant="default" disabled={!editable} loading={busy} onClick={() => void save("save")}>Salvar revisão</Button><Button leftSection={<IconPlayerPlay size={16} />} disabled={!editable || !connected || optionsLoading || issues.length > 0} loading={busy} onClick={() => void save("simulate")}>{kind === "INVESTMENT" ? "Validar dados e saldo" : "Validar contrato no CA"}</Button></Group></Group>
          {review.kind === "INVESTMENT" && <DeliveryControls draft={selected} review={review} companyName={company?.name || ""} clientId={clientId} accounts={options.financialAccounts} canSend={canSend && connected && !optionsLoading && !reviewIssues(review, true).length} busy={busy} dirty={changed} onBusy={setBusy} onResult={(updated, message, failure) => { if (updated) { const draft = updated as Draft; setSelected(draft); setReview(draft.data); setDrafts((previous) => previous.map((item) => item.id === draft.id ? draft : item)); setRevision((value) => value + 1); } setPreview(false); setNotice(message); setError(failure); }} />}
          {review.kind==="CONTRACT"&&review.reading&&<Paper withBorder p="md" radius="md"><Stack gap="sm"><Group><Badge>{review.reading.source==="OCR_AI"?"OCR + IA":"Leitura com IA"}</Badge><Badge variant="light">{review.reading.totalPages} páginas</Badge><Badge color={review.reading.requiresManualSchedule?"orange":"blue"}>{({FIXED_INSTALLMENTS:"Parcelas fixas",MONTHLY_OPEN_ENDED:"Mensalidade sem prazo definido",MILESTONE:"Pagamento por etapa",SUCCESS_FEE:"Honorários de êxito",MIXED:"Condições mistas",UNKNOWN:"Conferência necessária"})[review.reading.feeType]}</Badge></Group><Text size="sm" style={{whiteSpace:"pre-wrap"}}>{review.reading.summary}</Text><details><summary>Conferir evidências por página</summary>{review.reading.evidence.map((e,i)=><Text size="sm" mt="xs" key={i}>Página {e.page} · {e.quote}</Text>)}</details><Checkbox disabled={!editable||busy} label="Conferi as partes, datas, valores e evidências com o contrato original" checked={review.reading.reviewed} onChange={e=>changeContract({reading:{...review.reading!,reviewed:e.currentTarget.checked}})}/>{review.reading.requiresManualSchedule&&<Checkbox disabled={!editable||busy} label="Defini e conferi manualmente as cobranças fixas a cadastrar; condições de êxito e etapas não autorizadas ficam fora desta programação" checked={review.reading.scheduleConfirmed} onChange={e=>changeContract({reading:{...review.reading!,scheduleConfirmed:e.currentTarget.checked}})}/>}</Stack></Paper>}
          {review.kind === "CONTRACT" && <ContractDeliveryControls draft={selected} review={review} companyName={company?.name || ""} clientId={clientId} customers={options.customers} services={options.services} accounts={options.financialAccounts} categories={options.categories} canSend={canSend && connected && !optionsLoading && !reviewIssues(review, true).length} busy={busy} dirty={changed} onBusy={setBusy} onResult={(updated: unknown, message: string, failure: string) => { if (updated) { const draft = updated as Draft; setSelected(draft); setReview(draft.data); setDrafts((previous) => previous.map((item) => item.id === draft.id ? draft : item)); setRevision((value) => value + 1); } setPreview(false); setNotice(message); setError(failure); }} />}
          {optionsLoading && <FortunoLoading variant="compact" label="Consultando categorias e contas do CA…"/>}
          {issues.length > 0 && <Alert color="orange" title="Conferir os dados">{issues.map((issue) => <Text key={issue} size="sm">{issue}</Text>)}</Alert>}
          {review.kind === "INVESTMENT" ? <>
            <Paper withBorder p="md" radius="md"><SimpleGrid cols={{ base: 1, sm: 2, xl: 4 }}><TextInput label="Início do período" type="date" value={review.periodStart} disabled={!editable || busy} onChange={(event) => changePeriod("periodStart", event.currentTarget.value)} /><TextInput label="Fim do período" type="date" value={review.periodEnd} disabled={!editable || busy} onChange={(event) => changePeriod("periodEnd", event.currentTarget.value)} /><div><Text size="sm" fw={500}>Total dos rendimentos</Text><Title order={3}>{money(review.rows.reduce((sum, row) => sum + row.amountCents, 0))}</Title><Text size="xs" c="dimmed">{review.rows.length} receita(s) consolidada(s)</Text></div><BalanceCheck key={`${selected.id}-${selected.status}-${revision}`} review={{ ...review, rows: review.rows.map((row) => ({ ...row, amountCents: selected.deliveries?.some((item) => item.rowKey === row.key && item.status === "SENT") ? 0 : row.amountCents })) }} clientId={clientId} accounts={options.financialAccounts} connected={connected} /></SimpleGrid></Paper>
            {review.rows.some(row=>row.method==="CA_DELTA")&&<Button loading={busy} disabled={!editable||!connected||review.rows.some(row=>row.method==="CA_DELTA"&&!row.accountId)} onClick={()=>void calculateXp()}>Consultar fechamento anterior do CA e calcular rendimentos XP</Button>}
            {review.rows.map((row, index) => <Paper withBorder p="md" radius="md" key={row.key}>
              <Group justify="space-between" mb="sm"><Text fw={700}>{row.description}</Text><Badge>{row.evidence.length} {review.source==="MULTINVEST"?"registro(s) conferido(s)":review.source==="XP"?"posição(ões)":review.source==="NUBANK"?"apuração(ões)":"aplicação(ões)"}</Badge></Group>
              <SimpleGrid cols={{ base: 1, sm: 2, xl: 4 }}>
                <NumberInput label="Valor consolidado (R$)" decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." min={0} value={row.amountCents / 100} disabled={!editable || busy || row.method==="CA_DELTA" || row.method==="STATEMENT_DELTA"} onChange={(value) => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, amountCents: Math.round(Number(value) * 100) } : item) })} />
                <TextInput label="Data do rendimento" type="date" value={row.date} disabled={!editable || busy} onChange={(event) => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, date: event.currentTarget.value } : item) })} />
                <Select label="Categoria de receita no CA" searchable placeholder="Selecione" data={options.categories} value={row.categoryId || null} disabled={!editable || optionsLoading || busy} onChange={(value) => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, categoryId: value || "" } : item) })} />
                <Select label="Conta de liquidação no CA" searchable placeholder="Selecione" data={options.financialAccounts} value={row.accountId || null} disabled={!editable || optionsLoading || busy} onChange={(value) => changeAccount(index,value||"")} />
              </SimpleGrid><CalculationDetails row={row}/><details className={styles.details}><summary>Conferir valores extraídos</summary>{row.evidence.map((item, i) => <Text key={i} size="sm">Página {item.page} · {money(item.amountCents)} · {item.text}</Text>)}</details>
            </Paper>)}
          </> : <>
            <Paper withBorder p="md" radius="md"><SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Comprador identificado" value={review.buyer} disabled={!editable || busy} onChange={(event) => changeContract({ buyer: event.currentTarget.value })} />
              <TextInput label="CPF/CNPJ do comprador" value={review.buyerDocument} disabled={!editable || busy} onChange={(event) => changeContract({ buyerDocument: digits(event.currentTarget.value), customerId: "" })} />
              <TextInput label="E-mail do comprador" type="email" value={review.buyerEmail || ""} disabled={!editable || busy} onChange={(event) => changeContract({ buyerEmail: event.currentTarget.value })} />
              <TextInput label="Telefone do comprador" value={review.buyerPhone || ""} disabled={!editable || busy} onChange={(event) => changeContract({ buyerPhone: event.currentTarget.value })} />
              <Checkbox label="Cadastrar comprador automaticamente no CA se o CPF/CNPJ não existir" checked={review.autoCreateBuyer !== false} disabled={!editable || busy} onChange={(event) => changeContract({ autoCreateBuyer: event.currentTarget.checked })} />
              <Select label="Comprador cadastrado no CA" description="Se não for localizado, será cadastrado no envio confirmado usando os dados revisados." clearable searchable data={options.customers} value={review.customerId || null} placeholder="Localizar pelo CPF/CNPJ do contrato" disabled={!editable || optionsLoading || busy} onChange={(value) => changeContract({ customerId: value || "" })} />
              <Select label="Serviço cadastrado no CA" description="Um único item para todo o contrato, sem separar site e branding." searchable data={options.services} value={review.serviceId || null} disabled={!editable || optionsLoading || busy} onChange={(value) => changeContract({ serviceId: value || "" })} />
              <TextInput label="Descrição do contrato (item único)" value={review.description} disabled={!editable || busy} onChange={(event) => changeContract({ description: event.currentTarget.value })} />
              <Select label="Categoria de receita no CA" searchable data={options.categories} value={review.categoryId || null} disabled={!editable || optionsLoading || busy} onChange={(value) => changeContract({ categoryId: value || "" })} />
              <Select label="Conta financeira no CA" searchable data={options.financialAccounts} value={review.accountId || null} disabled={!editable || optionsLoading || busy} onChange={(value) => changeContract({ accountId: value || "" })} />
              <NumberInput label="Valor de cada venda (R$)" value={review.amountCents / 100} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." min={0} disabled={!editable || busy} onChange={(value) => changeContract({ amountCents: Math.round(Number(value) * 100) })} />
              <NumberInput label="Valor total do contrato (R$)" value={review.totalCents / 100} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." min={0} disabled={!editable || busy} onChange={(value) => changeContract({ totalCents: Math.round(Number(value) * 100) })} />
              <Select label="Forma de pagamento" data={paymentOptions} value={review.paymentMethod || null} disabled={!editable || busy} onChange={(value) => changeContract({ paymentMethod: (value || "") as ContractReview["paymentMethod"] })} />
              <TextInput label="Data original do documento" type="date" value={review.originalDate} disabled={!editable || busy} onChange={(event) => changeContract({ originalDate: event.currentTarget.value })} />
            </SimpleGrid></Paper>
            <Paper withBorder p="md" radius="md"><Text fw={700} mb="md">Programação das vendas</Text><SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }}>
              <TextInput label="Mês de início das vendas" type="month" value={review.startMonth.slice(0, 7)} disabled={!editable || busy} onChange={(event) => { const month = event.currentTarget.value; changeContract({ startMonth: month ? month + "-01" : "", firstDueDate: month ? monthDate(month + "-01", 0, review.dueDay || 1) : "" }); }} />
              <TextInput label="Dia de geração das vendas" value="01" readOnly />
              <NumberInput label="Vencer sempre no dia" value={review.dueDay || ""} min={1} max={31} allowDecimal={false} disabled={!editable || busy} onChange={(value) => changeContract({ dueDay: Number(value), firstDueDate: monthDate(review.startMonth, 0, Number(value) || 1) })} />
              <NumberInput label="Quantidade de cobranças" value={review.installments || ""} min={1} max={240} allowDecimal={false} disabled={!editable || busy} onChange={(value) => changeContract({ installments: Number(value) })} />
              <NumberInput label="Repetir a cada" value={review.interval} min={1} max={120} allowDecimal={false} disabled={!editable || busy} onChange={(value) => changeContract({ interval: Number(value) || 1 })} />
              <Select label="Periodicidade" data={[{ value: "MONTHLY", label: "Mês/meses" }, { value: "YEARLY", label: "Ano/anos" }]} value={review.frequency} disabled={!editable || busy} onChange={(value) => changeContract({ frequency: value as ContractReview["frequency"] })} />
            </SimpleGrid><Group mt="md"><Badge variant="light">Primeiro vencimento: {displayDate(review.firstDueDate)}</Badge><Badge variant="light">Término: {planned.length ? displayDate(monthDate(planned[planned.length - 1].saleDate, 0, "last")) : "—"}</Badge><Badge variant="light">Total previsto: {money(planned.reduce((sum, row) => sum + row.amountCents, 0))}</Badge></Group><ScheduleTable sales={planned} /></Paper>
          </>}
          {review.warnings.length > 0 && <details className={styles.details}><summary>Observações da leitura ({review.warnings.length})</summary>{review.warnings.map((warning, i) => <Text key={i} size="sm">{warning}</Text>)}</details>}
          {review.kind === "CONTRACT" && <Text size="sm" c="dimmed">Boleto e NF automáticos: configurar diretamente no Conta Azul. Escolher boleto como forma de pagamento não ativa a emissão automática.</Text>}
        </>}
      </Stack>
    </div>}
    <Modal opened={deleteOpened} onClose={()=>!busy&&setDeleteOpened(false)} title="Excluir contrato do Hub"><Stack><Text>Remover {selected?.fileName} da lista do Hub? O contrato e as vendas no Conta Azul serão preservados.</Text><Text size="sm" c="dimmed">O histórico de envio será mantido. Você pode restaurar a revisão importando o mesmo PDF novamente.</Text><Group justify="flex-end"><Button variant="default" disabled={busy} onClick={()=>setDeleteOpened(false)}>Cancelar</Button><Button color="red" loading={busy} onClick={()=>void removeContract()}>Excluir do Hub</Button></Group></Stack></Modal>
    <Modal opened={preview} onClose={() => setPreview(false)} title={kind === "INVESTMENT" ? "Resultado da conferência" : "Validação do contrato"} size="xl"><Stack>{selected?.simulation && <>
      <Alert color={selected.simulation.errors.length ? "orange" : "teal"}>{selected.simulation.errors.length ? "Há pendências para corrigir." : "Dados conferidos com os cadastros do CA."} Nenhuma venda, contrato ou baixa foi criada.</Alert>
      {selected.simulation.errors.map((issue) => <Text key={issue} size="sm" c="red">{issue}</Text>)}
      {!!selected.simulation.warnings?.length && <Alert color="orange" title="Observações de saldo · não bloqueiam o envio">{selected.simulation.warnings.map((warning) => <Text key={warning} size="sm">{warning}</Text>)}</Alert>}
      <ScheduleTable sales={selected.simulation.sales} /><Text fw={700}>Total: {money(selected.simulation.totalCents)}</Text>
      {selected.simulation.endDate && <Text>Término da recorrência: {displayDate(selected.simulation.endDate)}</Text>}
      <Text size="sm" c="dimmed">{kind === "INVESTMENT" ? "Conferência de leitura, cálculos e vínculos. Para criar as vendas e baixas, use Enviar ao CA e confirme os dados." : "Dados conferidos. Para criar o contrato recorrente, use Enviar contrato ao CA e confirme os dados."}</Text>
    </>}</Stack></Modal>
  </Stack>;
}
function ScheduleTable({ sales }: { sales: Sale[] }) { return <ScrollArea mah={400} mt="md"><Table striped withTableBorder><Table.Thead><Table.Tr><Table.Th>Venda</Table.Th><Table.Th>Geração</Table.Th><Table.Th>Vencimento</Table.Th><Table.Th>Valor</Table.Th></Table.Tr></Table.Thead><Table.Tbody>{sales.map((sale) => <Table.Tr key={sale.number}><Table.Td>{sale.number}{sale.description ? ` · ${sale.description}` : ""}</Table.Td><Table.Td>{displayDate(sale.saleDate)}</Table.Td><Table.Td>{displayDate(sale.dueDate)}</Table.Td><Table.Td>{money(sale.amountCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table></ScrollArea>; }

function CalculationDetails({row}:{row:InvestmentReview["rows"][number]}){return row.method==="CA_DELTA"?<Stack gap={2} mt="sm"><Text size="sm">Posição no extrato: {money(row.closingCents||0)}</Text><Text size="sm">Saldo anterior do CA: {row.baseline?money(row.baseline.balanceCents)+" em "+displayDate(row.baseline.date):"Selecione a conta e consulte o fechamento anterior."}</Text>{row.baseline&&<Text size="sm">Cálculo: {money(row.closingCents||0)} − {money(row.baseline.balanceCents)} = {money((row.closingCents||0)-row.baseline.balanceCents)}</Text>}</Stack>:row.method==="STATEMENT_DELTA"?<Text size="sm" mt="sm">Cálculo bruto: saldo final {money(row.closingCents||0)} − saldo anterior {money(row.openingCents||0)} + resgates seguidos de transferência {money(row.transferredRedemptionsCents||0)} = {money(row.amountCents)}</Text>:null;}
