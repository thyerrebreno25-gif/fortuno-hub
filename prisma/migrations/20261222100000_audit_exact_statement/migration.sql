-- Retire unreviewed automatic proposals from the superseded criteria.
-- Original findings/evidence remain intact, with a system-labelled interaction.
-- Fence old workers before retiring proposals. Preserve their source snapshots.
UPDATE "AuditBatch" b SET status='PARTIAL',"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=NOW(),"lastError"='Aguardando o Extrato de Movimentações original. A base de títulos não foi liberada para gerar ajustes.'
WHERE b.mode<>'WARM' AND b.status IN ('QUEUED','RUNNING','PAUSED_BUDGET') AND EXISTS(SELECT 1 FROM "AuditBatchItem" i WHERE i."batchId"=b.id AND i.status IN ('QUEUED','READING','ANALYZING','BUDGET_WAIT') AND COALESCE(i.reading->>'basis','vencimento')<>'movimentacao');
UPDATE "AuditBatchItem" i SET status='FAILED',"nextAttemptAt"=NULL,"updatedAt"=NOW(),"lastError"='Aguardando o Extrato de Movimentações original; nenhum ajuste novo foi liberado sobre títulos por vencimento.'
FROM "AuditBatch" b WHERE b.id=i."batchId" AND b.mode<>'WARM' AND i.status IN ('QUEUED','READING','ANALYZING','BUDGET_WAIT') AND COALESCE(i.reading->>'basis','vencimento')<>'movimentacao';
INSERT INTO "AuditInteraction" (id,"findingId","userId",action,note,metadata)
SELECT 'criteria-v2-'||f.id,f.id,a."supervisorId",'CRITERIA_RETIRED',
'Apontamento automático arquivado pela atualização dos critérios. Reavaliar o Extrato de Movimentações original; este registro não deve orientar uma correção. Texto e evidências anteriores foram preservados.',
jsonb_build_object('automated',true,'criteriaVersion',2,'previousStatus',f.status,'previousRule',f."ruleCode")
FROM "AuditFinding" f JOIN "Audit" a ON a.id=f."auditId"
WHERE a.status<>'COMPLETED' AND COALESCE(a.summary->>'criteriaVersion','1')<>'2'
 AND f.source='AUTOMATIC' AND f.status='IDENTIFIED' AND f."operatorId" IS NULL
 AND COALESCE(f."ruleCode",'') NOT LIKE 'STATEMENT_%' AND COALESCE(f."ruleCode",'') NOT LIKE 'CA_TRANSITORY_%'
ON CONFLICT (id) DO NOTHING;
UPDATE "AuditFinding" f SET status='DISMISSED',"updatedAt"=NOW()
WHERE f.status='IDENTIFIED' AND f."operatorId" IS NULL AND EXISTS(SELECT 1 FROM "AuditInteraction" i WHERE i.id='criteria-v2-'||f.id AND i."findingId"=f.id);
UPDATE "Audit" SET summary=(COALESCE(summary,'{}'::jsonb)-'batchAI')
 ||CASE WHEN summary?'batchAI' THEN jsonb_build_object('legacyAIReview',summary->'batchAI') ELSE '{}'::jsonb END
 ||jsonb_build_object('criteriaUpgrade',jsonb_build_object('version',2,'requiresStatement',true,'reason','Os critérios anteriores usavam títulos ou comparações amplas. Uma nova análise exige o Extrato de Movimentações e comparação restrita ao pagamento correspondente do mês anterior.')),
 "updatedAt"=NOW()
WHERE status<>'COMPLETED' AND COALESCE(summary->>'criteriaVersion','1')<>'2' AND NOT COALESCE(summary->'criteriaUpgrade','{}'::jsonb)?'version';
