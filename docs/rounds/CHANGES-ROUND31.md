# Round 31: before 1 January + showcase protection (2026-12-19)

Owner: «اعتمد» on `docs/PLAN-2026-12-REVIEW2-FIXES.md` (plan v2 of review 2, `docs/REVIEW-2026-12-19B-FLOWS.md`). This is
its first round: the one date-bound item plus the small privacy fixes and the guards that keep the showcase merchant safe.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| M8 + L42 | A fixed expiry date («تاريخ ثابت») that already passed on the Riyadh clock: `validateConfig` reports «تاريخ الانتهاء قد مضى، حدّد تاريخًا قادمًا» (inline in the builder, blocks activation; saves still work), the join page shows «انتهت صلاحية هذه البطاقة…» before the form, and `/api/issue` answers 403. A pending membership (`expiresAt = now` by design) is not this case. The coupon template `bakery-coupon` expires by duration (365 days) instead of the fixed 2026-12-31, and the landing samples' expiries moved to 2031 (the coupon sample carried 2026-12-31, the membership sample 2027-01-15) | `app/src/lib/cardModel.ts` (`fixedExpiryPassed`, `EXPIRY_PASSED`, `validateConfig(cfg, now)`), `app/src/app/join/[slug]/page.tsx`, `app/src/app/api/issue/[slug]/route.ts`, `app/src/config/templates.ts`, `app/src/config/samples.ts` |
| M7 | The builder shows the server's Arabic reason when a save fails (toast) instead of «تحقق من الاتصال»; on 409 `type_locked` it restores the config from before the type change and locks the type step, so autosave resumes | `app/src/components/dash/CardBuilder.tsx` |
| M16 | The legacy `/p/{id}` page and its manifest route are deleted (they turned a card id into its bearer serial with no guard); `robots.ts` and the hero mock text no longer mention `/p/` | `app/src/app/p/**` (deleted), `app/src/app/robots.ts`, `app/src/components/landing/HeroWallet.tsx` |
| L8 | `strip.png?serial=` looks the serial up through `guardSerial`: a serial that exists nowhere counts as a guess for the address; a serial of another card is not counted (Google fetches real serials) and renders the empty grid as before | `app/src/app/api/wallet/img/[cardId]/[file]/route.ts` |
| M20 | «مزامنة البطاقة الآن» with a text: refused for a removed card or a customer without marketing consent (same text as the customer profile), limited to 10 per merchant per 10 minutes, and sent through `logSend` (one delivery path: wallet message + Web Push, one «سجل الإرسال» row, source `wallet-test`). A plain sync (no text) is unchanged. The tester box says the message was logged | `app/src/app/api/wallet/admin/route.ts`, `app/src/components/dash/WalletTester.tsx` |
| L27 | «تفعيل الآن» with months on an account that is active with no end date (the showcase) answers the notice «الحساب بلا تاريخ انتهاء، لم يتغير شيء…» instead of writing an end date | `app/src/lib/subscriptions.ts` (`wouldEndOpenAccount`), `app/src/app/admin/(panel)/actions.ts`, `app/src/components/admin/Pager.tsx` |
| plan §4 | `npm run showcase:check`: read-only script that prints the showcase invariants (one owner of the demo cards, `trial = false`, `paidUntil = null`, not suspended, 8 demo cards active, `demo-coupon` by duration, 0 `@silah.test` merchants) and exits 1 when one is broken. Run after every round's tests and after every deploy | `app/scripts/showcase-check.ts`, `app/package.json` |

The builder's fixed-date picker also starts from today on the Riyadh clock (`riyadhYmd`, lazy client state).

An adversarial review of the diff (3 reviewers + a verifier) before the server run found: the existing `wallet.spec.ts`
sent its manual sync with a message and would now get 403 (fixed: the sync check sends no message); two quick type
clicks could leave the builder stuck after a refused change (the revert now puts only the stored type's fields back onto
the current config); the tester's sentence promised delivery whatever the status (it now follows the status); the
`no_end` notice pointed at a control that only exists on the merchant page (text fixed); four doc lines still described
`/p/{id}` or the old sync contract (fixed).

## 2. Production data change (owner's hand)

`demo-coupon` on silah.win still carries the fixed date 2026-12-31 (verified by a read-only query on 2026-12-19). The code
change makes the template and the samples safe; the live row is changed through the dashboard (the showcase account has
no usable password): the owner signs in to `/admin` (incognito), opens the showcase dashboard as the merchant, and the
coupon's expiry is set to «مدة ثابتة بعد الإصدار» 365 days.

**Done 2026-12-19 (owner: «فتحته عندي بالمتصفح»):** the owner signed in to `/admin`; Claude (Claude in Chrome, same browser)
opened the showcase merchant → «فتح لوحة التاجر كأنك هو» → `demo-coupon` → الإعدادات → «مدة ثابتة بعد الإصدار» (365 was
already the stored duration) → «تم الحفظ», then «العودة إلى الإدارة». A read-only query showed `mode: days`, and
`showcase:check` from the PC printed `demo-coupon expiry mode: days` and no problems. The join page stays 200.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean; `tests/unit/round31.test.ts` **16/16** (fixed date valid until Riyadh
  midnight and «passed» after it; empty date keeps its message; duration/unlimited never «passed»; the coupon template by
  duration; every sample expiry after 2030; `wouldEndOpenAccount` four cases).
- New e2e `tests/e2e/round31.spec.ts`: past-date coupon → activation 422 with the message, join page alert and no form,
  `/api/issue` 403, nothing issued; a future date works again. Builder: type step open, a first card issued behind it,
  click another type → toast with the server's reason, type reverted, step disabled, stored type unchanged. `/p/{id}` and
  its manifest 404; strip.png 200 for a real serial and for an unknown one. Wallet test message: 403 without consent and
  nothing logged; 200 + one `wallet-test` row with consent; plain sync still works; removed card 403.
- Server, first run (copy `/opt/silah/r31`, secrets blanked): unit files all passed; focused 16 passed / 1 failed; full
  **127 passed / 1 failed / 2 skipped**. The one failure was the `wallet.spec.ts` case the adversarial review had
  predicted (a manual sync with a message, now 403 without consent); fixed before the second run. `showcase:check` ran
  on production (read-only) and printed the invariants, flagging only `demo-coupon expiry mode: date` (expected until the
  owner's change, §2). 0 `@silah.test` merchants left.
- Server, second run (copy `/opt/silah/r31b`, with the review fixes): unit **15/15 files**; focused (round31, wallet,
  hardening-r8, round29) **17/17**; full desktop e2e **128 passed / 0 failed / 2 skipped**. Dev-log errors were only
  aborted test connections and the e2e's own Apple log lines. 0 `@silah.test` merchants left; `showcase:check` on
  production after the owner's change: `demo-coupon expiry mode: days`, **showcase OK**. The copy was deleted.
- Also checked at the owner's request: `/admin` overview and `/admin/audit` in the owner's browser (today's audit rows:
  «دخول» and «فتح لوحة التاجر» only; no activation, the showcase still «مشترك (بلا انتهاء)»); `/admin`, `/admin/audit`
  and `/admin/merchants` answer 307 → `/admin/login` without a session; 0 warnings in the journal.
- **Deployed 2026-12-19** (80ae3c6, owner: «ارفع وانشر»). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp`,
  `/join/demo-coupon` 200; `/p/…` and its manifest 404; `/dashboard` 307; cross-site POST 403; `/api/health` ok;
  robots.txt without `/p/`; 0 warnings; `showcase:check` on the live checkout: showcase OK (`demo-coupon` by duration).
