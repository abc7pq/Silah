-- Row Level Security on every application table (round 9). The app connects as the table owner (Supabase's
-- "postgres" role, which also has BYPASSRLS), so Prisma sees no change; the point is that no other role — the Data API
-- roles "anon" / "authenticated" on Supabase, or anything added later — can read a row through a side door without an
-- explicit policy. No policies are defined on purpose: there is no row a non-owner should see.
-- Applied on the Frankfurt project by the owner's session through the Supabase MCP on 2026-12-06 (same statements);
-- kept here so a fresh database gets it from `prisma migrate deploy`. Idempotent.
ALTER TABLE "Merchant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Card" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppleDeviceRegistration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WalletSyncLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Transaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Manager" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Location" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Promotion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PushMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AutoPushRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Automation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Campaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConsentRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Webhook" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SavedFilter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OutboxLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InboxMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AutomationRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ScheduledJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuthToken" ENABLE ROW LEVEL SECURITY;

-- Supabase only: the Data API roles must hold no grant on these tables (the project was created with the Data API off,
-- so there is none; this makes it explicit). On a plain Postgres the roles do not exist and the block is a no-op.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
  END IF;
END $$;
