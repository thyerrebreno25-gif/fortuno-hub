-- Reset the module's visible tracking window without deleting guides, rules or financial history.
-- Only generated fiscal notices from before January 2027 are closed. Safe to replay.
UPDATE "Notice"
SET "closedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
WHERE "closedAt" IS NULL
  AND (
    (id LIKE 'obligation-summary:%'
      AND right(id, 7) ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      AND right(id, 7) < '2027-01')
    OR id IN (
      SELECT "noticeId" FROM "HubObligation"
      WHERE month < '2027-01' AND "noticeId" IS NOT NULL
    )
  );
