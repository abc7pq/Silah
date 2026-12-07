-- Platform-owner admin area (/admin, round 12): merchant suspension, «call me» lead follow-up, and an audit log of
-- what the owner did. Additive only: new nullable / defaulted columns and one new table, safe while the app serves.
ALTER TABLE "Merchant" ADD COLUMN "suspendedAt" TIMESTAMP(3);
ALTER TABLE "Merchant" ADD COLUMN "suspendReason" TEXT NOT NULL DEFAULT '';

ALTER TABLE "Lead" ADD COLUMN "handledAt" TIMESTAMP(3);
ALTER TABLE "Lead" ADD COLUMN "note" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Lead_createdAt_idx" ON "Lead"("createdAt");

CREATE TABLE "AdminAudit" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL DEFAULT '',
    "detail" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AdminAudit_createdAt_idx" ON "AdminAudit"("createdAt");

-- same rule as 20261206230000_rls_all_tables: RLS on, no policies (only the table owner the app connects as reads it)
ALTER TABLE "AdminAudit" ENABLE ROW LEVEL SECURITY;
