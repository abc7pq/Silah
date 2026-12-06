-- DropIndex
DROP INDEX "Feedback_merchantId_idx";

-- DropIndex
DROP INDEX "InboxMessage_merchantId_idx";

-- CreateIndex
CREATE INDEX "Feedback_merchantId_createdAt_idx" ON "Feedback"("merchantId", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_customerId_idx" ON "Feedback"("customerId");

-- CreateIndex
CREATE INDEX "InboxMessage_merchantId_createdAt_idx" ON "InboxMessage"("merchantId", "createdAt");
