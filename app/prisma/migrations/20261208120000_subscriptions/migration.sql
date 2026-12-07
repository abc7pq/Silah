-- Manual subscriptions (round 13): trial → «اطلب الاشتراك» request → the platform owner takes payment privately and
-- activates the account with a one-time code or from /admin. Additive only (a nullable column and two new tables), safe
-- while the previous build still serves.
-- Existing merchants with trial = false keep paidUntil NULL, which means "active with no end date": on 2026-12-08 that is
-- only the showcase merchant, which must never lock.
ALTER TABLE "Merchant" ADD COLUMN "paidUntil" TIMESTAMP(3);

CREATE TABLE "SubscriptionRequest" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "contactTime" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'new',
    "adminNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "handledAt" TIMESTAMP(3),
    CONSTRAINT "SubscriptionRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SubscriptionRequest_status_createdAt_idx" ON "SubscriptionRequest"("status", "createdAt");
CREATE INDEX "SubscriptionRequest_merchantId_idx" ON "SubscriptionRequest"("merchantId");
ALTER TABLE "SubscriptionRequest" ADD CONSTRAINT "SubscriptionRequest_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ActivationCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "tail" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "merchantId" TEXT,
    "requestId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedBy" TEXT,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "ActivationCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ActivationCode_codeHash_key" ON "ActivationCode"("codeHash");
CREATE INDEX "ActivationCode_createdAt_idx" ON "ActivationCode"("createdAt");

-- same rule as 20261206230000_rls_all_tables: RLS on, no policies (only the table owner the app connects as reads it)
ALTER TABLE "SubscriptionRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivationCode" ENABLE ROW LEVEL SECURITY;
