-- One card per customer per card template (round 6, part E): a double submit on /join issued two cards for a known
-- customer. The unique index also covers the lookups that used CustomerCard_cardId_idx (cardId is its first column).
DROP INDEX IF EXISTS "CustomerCard_cardId_idx";
CREATE UNIQUE INDEX "CustomerCard_cardId_customerId_key" ON "CustomerCard"("cardId", "customerId");
