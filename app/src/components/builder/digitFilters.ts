import { latinDigits } from "@/lib/digits";

/** The builder's two digit-only fields keep digits typed on an Arabic or Persian keyboard (round 41, INPUT-7). */
export const multiRewardsInput = (v: string) => latinDigits(v).replace(/[^\d,،\s]/g, "");
export const issuerPhoneInput = (v: string) => latinDigits(v).replace(/[^\d ]/g, "");
