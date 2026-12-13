-- Round 20 (2026-12-13): one plan with every feature (owner), and the tables nothing uses any more.
-- Safe while the previous build still serves for a few seconds: it reads plan ids through getPlan(), which falls back,
-- and it touches the dropped tables only in the daily prune and the customer erasure. All five tables were empty
-- in production when this was written (checked 2026-12-13).
--
-- Merchant."apiKey" is NOT dropped here: the previous build's Prisma client still selects it until the restart. It is
-- dropped by the next migration (20261213181000_drop_api_key), deployed right after this one.

-- every stored plan id (start / grow / business) becomes the one plan
UPDATE "Merchant" SET "plan" = 'full' WHERE "plan" <> 'full';
UPDATE "SubscriptionRequest" SET "plan" = 'full' WHERE "plan" <> 'full';
UPDATE "ActivationCode" SET "plan" = 'full' WHERE "plan" <> 'full';
ALTER TABLE "Merchant" ALTER COLUMN "plan" SET DEFAULT 'full';

-- removed features (rounds 16 and 17C) whose tables stayed behind
DROP TABLE IF EXISTS "AutomationRun";
DROP TABLE IF EXISTS "Automation";
DROP TABLE IF EXISTS "Campaign";
DROP TABLE IF EXISTS "InboxMessage";
DROP TABLE IF EXISTS "Webhook";
