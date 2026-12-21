// Where a customer card actually is (round 35, review 2026-12-19B M4 / L9).
//
// `CustomerCard.installedVia` is one word («apple» | «google» | «pwa» | «»), written by whichever channel last proved
// itself: the first Apple registration, Google's signed save callback, the web card's home-screen launch. One word
// cannot hold two wallets, and until this round nothing cleared «apple» when the last iPhone deleted the pass, so the
// card page kept saying «في Apple Wallet ✓» and hid the notification bar for ever. The truth lives elsewhere:
//   Apple  = registered devices (AppleDeviceRegistration rows; Wallet registers on add and unregisters on delete, and
//            APNs tells us about dead tokens with 410 / BadDeviceToken / Unregistered);
//   Google = a confirmed save (`extra.googleConfirmedAt`, set by the signed save callback, cleared by its delete
//            callback; rows saved before this round carry installedVia = «google» instead);
//   web    = installedVia = «pwa» (the only evidence there is).
// `walletState()` reads those; `installedVia` stays as the one-word summary the counts, segments and exports use, and
// `reconcileInstalledVia()` repairs it whenever evidence disappears (a device unregistered, a token dead, a Google
// delete callback), never on a guess.
import { db } from "@/lib/db";
import { parseExtra } from "./cardExtra";

export type WalletState = {
  apple: boolean;
  google: boolean;
  /** the web card launched from the home screen (installedVia «pwa») */
  web: boolean;
  /** in Apple or Google Wallet: updates reach the lock screen without web push */
  inWallet: boolean;
  /** the one-word summary the counts and segments use; «apple» wins over «google» over «pwa» */
  via: "apple" | "google" | "pwa" | "";
};

export type WalletStateRow = {
  installedVia: string;
  extra: string;
  /** registered Apple devices; when the caller did not load the count, the stored claim stands in */
  appleDevices?: number;
};

/**
 * Google evidence: a confirmed save, or the bare word «google» of a save recorded before round 35 unless Google's
 * delete callback came after it (`googleRemovedAt`, which a later save clears). The word alone used to outlive the
 * delete, so the card stayed «في Google Wallet ✓» and kept syncing (review 2026-12-21C, WALLETPROTO-1).
 * Shared with googleTracked().
 */
export function googleEvidence(installedVia: string, extra: Record<string, unknown>): boolean {
  if (extra.googleConfirmedAt) return true;
  return installedVia === "google" && !extra.googleRemovedAt;
}

export function walletState(cc: WalletStateRow): WalletState {
  const apple = cc.appleDevices === undefined ? cc.installedVia === "apple" : cc.appleDevices > 0;
  const extra = parseExtra(cc.extra);
  const google = googleEvidence(cc.installedVia, extra);
  // the web word, or the durable mark the install route writes on every standalone launch (round 40, W1: a web card
  // saved to Google Wallet and then deleted there used to lose its web evidence with the word)
  const web = cc.installedVia === "pwa" || !!extra.webAt;
  return { apple, google, web, inWallet: apple || google, via: apple ? "apple" : google ? "google" : web ? "pwa" : "" };
}

/**
 * After evidence changed (an Apple device unregistered, a dead APNs token forgotten, a Google save or delete callback):
 * bring `installedVia` back in line with what is left: a registered iPhone → «apple», else a confirmed Google save →
 * «google», else the web word «pwa» is kept (there is no counter-evidence for a web card), else «». Never a guess: a
 * wallet word is written only when its evidence exists. Returns the word now stored, or null when the card is gone.
 */
export async function reconcileInstalledVia(customerCardId: string): Promise<string | null> {
  const cc = await db.customerCard.findUnique({ where: { id: customerCardId }, select: { installedVia: true, extra: true, _count: { select: { appleDevices: true } } } });
  if (!cc) return null;
  const s = walletState({ installedVia: cc.installedVia, extra: cc.extra, appleDevices: cc._count.appleDevices });
  // installedVia «google» with no confirmation key is a save recorded before this round: still evidence, keep it
  const next = s.apple ? "apple" : s.google ? "google" : s.web ? "pwa" : "";
  if (next === cc.installedVia) return next;
  // no `extra` change → no version bump needed (like the registration route); guarded on the word we read
  await db.customerCard.updateMany({ where: { id: customerCardId, installedVia: cc.installedVia }, data: { installedVia: next } });
  return next;
}
