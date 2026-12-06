-- Round 5: per-manager permissions (Business plan) and the PDPL consent log.
ALTER TABLE "Manager" ADD COLUMN "permissions" TEXT NOT NULL DEFAULT '';

CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "version" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConsentRecord_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ConsentRecord_customerId_idx" ON "ConsentRecord"("customerId");
CREATE INDEX "ConsentRecord_merchantId_idx" ON "ConsentRecord"("merchantId");
