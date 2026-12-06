// Tiny event bus so any landing button (server-rendered or client) can open the shared modals.
export type LandingModal = "try" | "lead" | "video";
export const LANDING_EVENT = "silah:landing-open";

export function openLanding(kind: LandingModal, arg?: string) {
  window.dispatchEvent(new CustomEvent(LANDING_EVENT, { detail: { kind, arg } }));
}
