-- Round 8: the compound unique (customerCardId, endpoint) serves customerCardId lookups; the single-column index is redundant.
DROP INDEX IF EXISTS "PushSubscription_customerCardId_idx";
