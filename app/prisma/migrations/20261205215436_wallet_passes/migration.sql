-- CreateTable
CREATE TABLE "AppleDeviceRegistration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceLibraryId" TEXT NOT NULL,
    "pushToken" TEXT NOT NULL,
    "passTypeId" TEXT NOT NULL,
    "customerCardId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastPushAt" DATETIME,
    CONSTRAINT "AppleDeviceRegistration_customerCardId_fkey" FOREIGN KEY ("customerCardId") REFERENCES "CustomerCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WalletSyncLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerCardId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "status" INTEGER NOT NULL DEFAULT 0,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletSyncLog_customerCardId_fkey" FOREIGN KEY ("customerCardId") REFERENCES "CustomerCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CustomerCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "stamps" INTEGER NOT NULL DEFAULT 0,
    "points" REAL NOT NULL DEFAULT 0,
    "balance" REAL NOT NULL DEFAULT 0,
    "totalSpend" REAL NOT NULL DEFAULT 0,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "rewardsAvailable" INTEGER NOT NULL DEFAULT 0,
    "rewardsRedeemed" INTEGER NOT NULL DEFAULT 0,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" DATETIME,
    "lastVisitAt" DATETIME,
    "installedVia" TEXT NOT NULL DEFAULT '',
    "installedAt" DATETIME,
    "pushOptIn" BOOLEAN NOT NULL DEFAULT false,
    "utm" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'active',
    "referredById" TEXT,
    "referralStamps" INTEGER NOT NULL DEFAULT 0,
    "lastRewardAt" DATETIME,
    "lastRedeemAt" DATETIME,
    "extra" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "walletToken" TEXT NOT NULL DEFAULT '',
    "walletUpdatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerCard_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CustomerCard_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CustomerCard" ("balance", "cardId", "code", "createdAt", "customerId", "expiresAt", "extra", "id", "installedAt", "installedVia", "lastRedeemAt", "lastRewardAt", "lastVisitAt", "points", "pushOptIn", "referralStamps", "referredById", "rewardsAvailable", "rewardsRedeemed", "stamps", "status", "totalSpend", "used", "utm", "visits") SELECT "balance", "cardId", "code", "createdAt", "customerId", "expiresAt", "extra", "id", "installedAt", "installedVia", "lastRedeemAt", "lastRewardAt", "lastVisitAt", "points", "pushOptIn", "referralStamps", "referredById", "rewardsAvailable", "rewardsRedeemed", "stamps", "status", "totalSpend", "used", "utm", "visits" FROM "CustomerCard";
DROP TABLE "CustomerCard";
ALTER TABLE "new_CustomerCard" RENAME TO "CustomerCard";
CREATE UNIQUE INDEX "CustomerCard_code_key" ON "CustomerCard"("code");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AppleDeviceRegistration_customerCardId_idx" ON "AppleDeviceRegistration"("customerCardId");

-- CreateIndex
CREATE UNIQUE INDEX "AppleDeviceRegistration_deviceLibraryId_customerCardId_key" ON "AppleDeviceRegistration"("deviceLibraryId", "customerCardId");

-- CreateIndex
CREATE INDEX "WalletSyncLog_customerCardId_createdAt_idx" ON "WalletSyncLog"("customerCardId", "createdAt");
