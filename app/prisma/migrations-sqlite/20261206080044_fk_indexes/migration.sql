-- CreateIndex
CREATE INDEX "AutoPushRule_merchantId_idx" ON "AutoPushRule"("merchantId");

-- CreateIndex
CREATE INDEX "Automation_merchantId_idx" ON "Automation"("merchantId");

-- CreateIndex
CREATE INDEX "AutomationRun_merchantId_idx" ON "AutomationRun"("merchantId");

-- CreateIndex
CREATE INDEX "AutomationRun_automationId_idx" ON "AutomationRun"("automationId");

-- CreateIndex
CREATE INDEX "Campaign_merchantId_idx" ON "Campaign"("merchantId");

-- CreateIndex
CREATE INDEX "Card_merchantId_idx" ON "Card"("merchantId");

-- CreateIndex
CREATE INDEX "CustomerCard_cardId_idx" ON "CustomerCard"("cardId");

-- CreateIndex
CREATE INDEX "CustomerCard_customerId_idx" ON "CustomerCard"("customerId");

-- CreateIndex
CREATE INDEX "CustomerCard_referredById_idx" ON "CustomerCard"("referredById");

-- CreateIndex
CREATE INDEX "Feedback_merchantId_idx" ON "Feedback"("merchantId");

-- CreateIndex
CREATE INDEX "InboxMessage_merchantId_idx" ON "InboxMessage"("merchantId");

-- CreateIndex
CREATE INDEX "Location_merchantId_idx" ON "Location"("merchantId");

-- CreateIndex
CREATE INDEX "Manager_merchantId_idx" ON "Manager"("merchantId");

-- CreateIndex
CREATE INDEX "OutboxLog_merchantId_createdAt_idx" ON "OutboxLog"("merchantId", "createdAt");

-- CreateIndex
CREATE INDEX "Promotion_merchantId_idx" ON "Promotion"("merchantId");

-- CreateIndex
CREATE INDEX "PushMessage_merchantId_idx" ON "PushMessage"("merchantId");

-- CreateIndex
CREATE INDEX "SavedFilter_merchantId_idx" ON "SavedFilter"("merchantId");

-- CreateIndex
CREATE INDEX "ScheduledJob_merchantId_idx" ON "ScheduledJob"("merchantId");

-- CreateIndex
CREATE INDEX "Transaction_customerCardId_createdAt_idx" ON "Transaction"("customerCardId", "createdAt");

-- CreateIndex
CREATE INDEX "Transaction_merchantId_createdAt_idx" ON "Transaction"("merchantId", "createdAt");

-- CreateIndex
CREATE INDEX "Transaction_managerId_idx" ON "Transaction"("managerId");

-- CreateIndex
CREATE INDEX "Webhook_merchantId_idx" ON "Webhook"("merchantId");
