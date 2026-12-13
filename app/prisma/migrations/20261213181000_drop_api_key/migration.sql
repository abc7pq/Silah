-- Round 20, step 2 (2026-12-13): the public API was never built; Merchant."apiKey" (empty on every row) goes. Deployed
-- after 20261213180000_one_plan, once the running build's Prisma client no longer selects this column.
ALTER TABLE "Merchant" DROP COLUMN IF EXISTS "apiKey";
