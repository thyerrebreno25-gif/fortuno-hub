-- Existing members stay active. Inactivation never removes their history or relationships.
ALTER TABLE "OrganizationMember" ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
