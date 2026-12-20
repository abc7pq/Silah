/**
 * Pure pieces of the sign-in code step (no React, no Next imports), shared by `components/auth/TwoFactorStep` and the
 * tests. Round 37, review 2026-12-19B L26.
 */
export type Challenge = { twoFactor: "totp" | "sms"; sms?: string; smsUsable?: boolean; phoneHint?: string };

/** The SMS option cannot send at all right now (no SMS service, or the number is no longer a confirmed Saudi mobile):
 *  no code went out and «أرسل مرة أخرى» would fail every time, so the step says so and opens the backup-code field. */
export const smsDown = (c: Challenge) => c.twoFactor === "sms" && (c.sms === "unavailable" || c.smsUsable === false);
export const SMS_DOWN_TEXT = "الرسائل النصية غير متاحة لحسابك الآن، فلم نرسل رمزًا. أدخل أحد رموزك الاحتياطية للدخول.";
