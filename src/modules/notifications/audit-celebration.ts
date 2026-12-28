// One-off announcement: explicit UTC instants correspond to 13h–16h in Brasília.
export const AUDIT_CELEBRATION = {
  id: "audit-final-stretch-2026-12-28",
  startsAt: "2026-12-28T13:00:00-03:00",
  endsAt: "2026-12-28T16:00:00-03:00",
} as const;

export function auditCelebrationActive(now = new Date()) {
  return now.getTime() >= Date.parse(AUDIT_CELEBRATION.startsAt) && now.getTime() < Date.parse(AUDIT_CELEBRATION.endsAt);
}

export function auditCelebrationReceiptId(organizationId: string, userId: string) {
  return `hub-announcement:${AUDIT_CELEBRATION.id}:${organizationId}:${userId}`;
}

export type AuditCelebrationState = {
  id: string;
  scope: string;
  now: string;
  startsAt: string;
  endsAt: string;
  eligible: boolean;
  acknowledged: boolean;
};
