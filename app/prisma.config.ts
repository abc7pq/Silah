// Prisma 7 CLI config. The CLI (migrate deploy, generate) uses DIRECT_URL (the session pooler); the app connects
// through the transaction pooler with a driver adapter (src/lib/db.ts). Prisma 7 no longer loads .env by itself.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // process.env, not env(): `prisma generate` (postinstall) must work where no database URL is set
  datasource: { url: process.env.DIRECT_URL ?? "" },
});
