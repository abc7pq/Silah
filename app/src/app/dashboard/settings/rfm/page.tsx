import { redirect } from "next/navigation";

/** The RFM editor was hidden on 2026-12-20 (owner): the nine segments keep their default bands (`lib/rfm.ts`). Old
 *  bookmarks land on the settings page. */
export default function Rfm() {
  redirect("/dashboard/settings");
}
