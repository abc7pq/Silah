-- Round 6 (additive only): optimistic concurrency + public referral code on customer cards, session versions,
-- terms acceptance, password-reset tokens, staff name snapshot on transactions, indexes for hot queries.
ALTER TABLE "CustomerCard" ADD COLUMN "refCode" TEXT;
ALTER TABLE "CustomerCard" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "CustomerCard_refCode_key" ON "CustomerCard"("refCode");

ALTER TABLE "Merchant" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Merchant" ADD COLUMN "termsAcceptedAt" DATETIME;
ALTER TABLE "Merchant" ADD COLUMN "termsVersion" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Merchant" ADD COLUMN "emailVerifiedAt" DATETIME;

ALTER TABLE "Manager" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Transaction" ADD COLUMN "staffName" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Transaction_merchantId_kind_idx" ON "Transaction"("merchantId", "kind");

CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthToken_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_merchantId_idx" ON "AuthToken"("merchantId");

CREATE INDEX "PushMessage_status_scheduledAt_idx" ON "PushMessage"("status", "scheduledAt");
CREATE INDEX "PushSubscription_customerCardId_idx" ON "PushSubscription"("customerCardId");
