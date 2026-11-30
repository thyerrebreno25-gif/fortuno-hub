-- Rename legacy labels without changing clients, activities, owners or routing enum identities.
WITH source AS (
 SELECT id,"notionSquad","serviceSquad",
  lower(regexp_replace(btrim(COALESCE("notionSquad",'')),'[[:space:]_-]+','','g')) AS legacy,
  translate(lower(regexp_replace(btrim("notionSquad"),'[[:space:]]+',' ','g')),'áàãâéêíóôõúç','aaaaeeiooouc') AS normalized
 FROM "Client"
), mapped AS (
 SELECT id,CASE
  WHEN legacy ~ '^(equipe|squad)0?1$' OR normalized IN ('forca tatica financeira','forca tatitca financeira') THEN 'Força Tática Financeira'
  WHEN legacy ~ '^(equipe|squad)0?2$' OR normalized='elite do fluxo' THEN 'Elite do Fluxo'
  WHEN legacy='' AND "serviceSquad"='SQUAD_1' THEN 'Força Tática Financeira'
  WHEN legacy='' AND "serviceSquad"='SQUAD_2' THEN 'Elite do Fluxo'
  ELSE "notionSquad" END AS team FROM source
), routing AS (
 SELECT m.id,m.team,CASE WHEN m.team='Força Tática Financeira' THEN 'SQUAD_1'::"ClientSquad" WHEN m.team='Elite do Fluxo' THEN 'SQUAD_2'::"ClientSquad" ELSE c."serviceSquad" END AS squad
 FROM mapped m JOIN "Client" c ON c.id=m.id
)
UPDATE "Client" c SET "notionSquad"=r.team,"serviceSquad"=r.squad FROM routing r
 WHERE c.id=r.id AND (c."notionSquad" IS DISTINCT FROM r.team OR c."serviceSquad" IS DISTINCT FROM r.squad);
UPDATE "OperationActivity" SET team=CASE WHEN lower(regexp_replace(btrim(team),'[[:space:]_-]+','','g')) ~ '^(equipe|squad)0?1$' THEN 'Força Tática Financeira' ELSE 'Elite do Fluxo' END
 WHERE lower(regexp_replace(btrim(team),'[[:space:]_-]+','','g')) ~ '^(equipe|squad)0?[12]$';
UPDATE "OperationClientProcess" SET team=CASE WHEN lower(regexp_replace(btrim(team),'[[:space:]_-]+','','g')) ~ '^(equipe|squad)0?1$' THEN 'Força Tática Financeira' ELSE 'Elite do Fluxo' END
 WHERE lower(regexp_replace(btrim(team),'[[:space:]_-]+','','g')) ~ '^(equipe|squad)0?[12]$';
