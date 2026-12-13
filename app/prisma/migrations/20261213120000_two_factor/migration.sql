-- Round 19 (2026-12-13): phone confirmation by SMS and optional two-step sign-in for business owners.
-- Additive only (new columns with defaults on "Merchant"), safe while the previous build still serves.
--
-- phoneVerifiedAt   when the owner confirmed Merchant.phone with an SMS code (cleared when the phone changes)
-- twoFactor         "" (off) | "totp" (authenticator app) | "sms" (code to the confirmed phone)
-- totpSecret        the authenticator secret, AES-256-GCM sealed with a key derived from AUTH_SECRET ("" when unused)
-- totpLastStep      the last accepted TOTP time step: a code is accepted once (replay guard)
-- backupCodes       JSON array of SHA-256 hashes of the unused one-time backup codes
-- twoFactorVersion  bumped when 2FA is turned off / reset / every session is ended: "remember this device" stops working
ALTER TABLE "Merchant"
  ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "twoFactor" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "totpSecret" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "totpLastStep" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "backupCodes" TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN "twoFactorVersion" INTEGER NOT NULL DEFAULT 0;
