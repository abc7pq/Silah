-- Round 8.
-- 1. A browser has one Web Push endpoint per origin, so a customer holding cards from two merchants had the second
--    card silently steal the first merchant's subscription (endpoint was globally unique). The row is now per card.
DROP INDEX IF EXISTS "PushSubscription_endpoint_key";
CREATE UNIQUE INDEX "PushSubscription_customerCardId_endpoint_key" ON "PushSubscription"("customerCardId", "endpoint");
CREATE INDEX "PushSubscription_endpoint_idx" ON "PushSubscription"("endpoint");
-- 2. Indexes for the queries the performance audit found scanning whole tables: the per-merchant scheduled-jobs list,
--    the daily prune of finished jobs, and the age-based prunes of OutboxLog and WalletSyncLog.
CREATE INDEX "ScheduledJob_merchantId_status_runAt_idx" ON "ScheduledJob"("merchantId", "status", "runAt");
CREATE INDEX "ScheduledJob_status_doneAt_idx" ON "ScheduledJob"("status", "doneAt");
CREATE INDEX "OutboxLog_createdAt_idx" ON "OutboxLog"("createdAt");
CREATE INDEX "WalletSyncLog_createdAt_idx" ON "WalletSyncLog"("createdAt");
