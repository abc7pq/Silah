-- The one foreign key without a covering index (Supabase performance lint after the move to Postgres): Manager.locationId.
CREATE INDEX IF NOT EXISTS "Manager_locationId_idx" ON "Manager"("locationId");
