-- Round 17C (review 2026-12-12). Additive only, safe while the previous build still serves.
--
-- 1. CustomerCard.scanCode: the code in the barcode and under it (12 characters from the refCode alphabet). The serial
--    is the card's bearer key (/app/{serial} opens and can remove the card), so it no longer goes in the barcode; the
--    scanner still accepts serials from passes made before this change. Existing cards get a code here.
ALTER TABLE "CustomerCard" ADD COLUMN "scanCode" TEXT;
UPDATE "CustomerCard" AS cc
SET "scanCode" = (
  SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  FROM generate_series(1, 12 + 0 * length(cc."id"))
)
WHERE cc."scanCode" IS NULL;
CREATE UNIQUE INDEX "CustomerCard_scanCode_key" ON "CustomerCard"("scanCode");

-- 2. VoidedPass: when a card or a customer is deleted, iPhones holding the pass are told to refresh, but the row is gone
--    by the time they ask. This keeps the voided .pkpass (no customer name in it), a hash of the pass's web-service
--    token and the device ids for 30 days, so the Apple web service can still answer and the pass shows as void.
CREATE TABLE "VoidedPass" (
    "serial" TEXT NOT NULL,
    "passTypeId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "devices" TEXT NOT NULL DEFAULT '[]',
    "pkpass" BYTEA NOT NULL,
    "voidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VoidedPass_pkey" PRIMARY KEY ("serial")
);
CREATE INDEX "VoidedPass_voidedAt_idx" ON "VoidedPass"("voidedAt");
-- like every other table: RLS on with no policies (the app connects as the table owner; the Data API is off)
ALTER TABLE "VoidedPass" ENABLE ROW LEVEL SECURITY;
