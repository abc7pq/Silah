import { syncWallets } from "@/lib/wallet/sync";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { configFromRow, fixedExpiryPassed, initialState } from "@/lib/cardModel";
import { newScanCode, serialCode } from "@/lib/ids";
import { latinDigits } from "@/lib/digits";
import { cleanName } from "@/lib/phone";
import { hitIp, PUBLIC_LIMITS, tooMany } from "@/lib/rateLimit";
import { bonusUpdate, findReferrer, freshRefCode, payReferrer } from "@/lib/scanner";
import { logSend } from "@/lib/outbox";
import { checkDmy, DATE_ERRORS, fieldKind, normPhone, packUtm, parseDmy, pad2, referralCfg, type Device } from "@/components/customer/lib";
import { deviceCookie, deviceSerials } from "@/components/customer/server";
import { publicOrigin } from "@/lib/publicUrl";
import { recordConsents, type ConsentInput } from "@/lib/consent";

/** True when the customer's LAST marketing consent row is not a grant: a withdrawal they made themself (card page), one
 *  the merchant recorded for them (dashboard, including the unticked box of «إضافة عملاء»), or the box they left
 *  unticked on the old join form (rows before 2026-12-20). A re-join must not switch the offers back on for them. */
async function optedOut(customerId: string) {
  const last = await db.consentRecord.findFirst({ where: { customerId, kind: "marketing" }, orderBy: { createdAt: "desc" }, select: { granted: true } });
  return !!last && !last.granted;
}
import { hasFeature } from "@/lib/limits";
import { jsonBody } from "@/lib/http";
import { joinClosed, JOIN_LOCKED } from "@/lib/access";

const TEST_LIMIT = 10;
const PHOTO_MAX = 400_000; // data URL chars (client resizes to ~256px)
/** card-link SMS to one phone (returning customer) per 24 h, on top of the 2-minute spacing */
const LINK_SMS_PER_DAY = 3;

type Body = Record<string, unknown>;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const card = await db.card.findUnique({ where: { slug: (await ctx.params).slug } });
  if (!card || card.status === "paused") return err("البطاقة غير متاحة حاليًا", 404);
  // anonymous endpoint: per-address limits (loopback exempt); the referral payout cap is kept in the database
  for (const [key, l] of [[`join:${card.id}`, PUBLIC_LIMITS.joinCard], ["join", PUBLIC_LIMITS.joinAny]] as const) {
    const r = hitIp(req, key, l.max, l.windowMs);
    if (!r.ok) {
      // visible in the journal: a shop Wi-Fi or carrier address that hits the limit on a launch day (review 2026-12-19B, L4)
      console.log(`[join:limit] ${key} refused for ${r.retryAfterSec}s`);
      const { body, init } = tooMany(r.retryAfterSec);
      return NextResponse.json(body, init);
    }
  }
  const cfg = configFromRow(card);
  const b = (await jsonBody(req)) as Body;
  // «التثبيت عبر رابط مشارك» (settings.installViaLink) off: a join that arrives through a customer's share link (?ref=
  // on /join → body.ref) is refused; the merchant's own join link (no ref) still works. Default (unset) = on.
  if (cfg.settings.installViaLink === false && typeof b.ref === "string" && b.ref.trim()) return err("المشاركة بالرابط غير مفعّلة لهذه البطاقة", 403);
  const fv = (b.fields && typeof b.fields === "object" ? b.fields : b) as Body;

  // ---- validate fields ----
  const vals: Record<string, string> = {};
  const byKind: Partial<Record<string, string>> = {};
  for (const f of cfg.formFields) {
    const kind = fieldKind(f);
    let raw = String(fv[f.key] ?? "").trim();
    // Arabic-Indic / Persian digits typed on an Arabic keyboard count as 0-9; names lose control / bidi-override characters
    if (["phone", "dob", "date", "number"].includes(kind)) raw = latinDigits(raw);
    if (["name", "first", "last"].includes(kind)) raw = cleanName(raw);
    const v = kind === "photo" ? raw.slice(0, PHOTO_MAX) : raw.slice(0, 200);
    if ((f.required || f.locked || kind === "phone") && !v) return err(`الحقل «${f.label}» مطلوب`);
    if (v) {
      if (kind === "email" && !/^\S+@\S+\.\S+$/.test(v)) return err(`«${f.label}» غير صحيح`);
      if (kind === "url" && !/^https?:\/\/\S+\.\S+/.test(v)) return err(`«${f.label}» يجب أن يكون رابطًا يبدأ بـ https://`);
      if (kind === "number" && !Number.isFinite(Number(v))) return err(`«${f.label}» يجب أن يكون رقمًا`);
      if (kind === "photo" && !/^data:image\/(png|jpe?g|webp);base64,/.test(v)) return err(`«${f.label}»: الصورة غير صالحة`);
      if (kind === "dob" || kind === "date") {
        const r = checkDmy(v, { noFuture: kind === "dob" });
        if (!r.ok) {
          if (r.reason === "incomplete") return err(`«${f.label}»: أدخل تاريخًا كاملا بصيغة يوم/شهر/سنة`);
          return err(`«${f.label}»: ${DATE_ERRORS[r.reason]}`);
        }
      }
    }
    vals[f.key] = v;
    if (v && !byKind[kind]) byKind[kind] = v;
  }

  const dial = latinDigits(String(b.dial ?? cfg.settings.countryCode ?? "+966"));
  const phone = normPhone(byKind.phone ?? "", dial);
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return err("رقم الجوال غير صحيح، تأكد من رمز الدولة والرقم");
  // a Saudi number is a mobile: +966 5XXXXXXXX, like the lead form (QA 2026-12-08 M4: 412345678 was accepted)
  if (digits.startsWith("966") && !/^9665\d{8}$/.test(digits)) return err("رقم الجوال غير صحيح: 9 أرقام تبدأ بـ 5");
  // always required since round 40 (COPY-4): every join writes its consent rows, as the legal pages promise
  if (!b.privacy) return err("يجب الموافقة على الشروط وسياسة الخصوصية");

  const fullName = byKind.name || [byKind.first, byKind.last].filter(Boolean).join(" ").trim();
  const dob = byKind.dob ? parseDmy(byKind.dob) : null;

  // ---- returning customer: same phone already has this card ----
  // Privacy: typing a phone number must not reveal someone else's card (the serial is its bearer key). If this browser
  // was issued / has opened that card (device cookie) we hand it back; otherwise the link is queued for the phone by SMS
  // (log-only until a provider exists) and, since round 16, the page no longer claims it was sent: it points to the
  // customer's own phone or the cashier's search instead.
  let customer = await db.customer.findUnique({ where: { merchantId_phone: { merchantId: card.merchantId, phone } } });
  // the account is locked, or suspended on /admin (round 37, decision 6): a holder on their own device still gets their
  // card back below, but nothing else is issued, queued (no card-link SMS row) or explained in another way than JOIN_LOCKED
  const acct = await db.merchant.findUnique({ where: { id: card.merchantId }, select: { trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true } });
  const closed = !acct || joinClosed(acct);
  // this device holds one of the customer's cards (issued or opened here, device cookie) → it is the customer.
  // Otherwise typing a phone number must not open or change the profile behind it, on this card or on another card
  // of the same merchant (name, e-mail, birthday, custom fields, marketing consent): the link goes to the phone by SMS.
  const held = deviceSerials(req.headers.get("cookie"));
  const joinKey = typeof b.joinKey === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(b.joinKey) ? b.joinKey : "";
  const theirCards = customer ? await db.customerCard.findMany({ where: { customerId: customer.id }, select: { code: true } }) : [];
  const sameDevice = !!customer && theirCards.some((c) => held.includes(c.code));
  // a profile the merchant created (dashboard / CSV) that has no card: issuing here would show that profile to whoever
  // typed the number, and the SMS link is log-only, so it is refused below (review 2026-12-19B, M1, owner's choice).
  // A profile the join form itself created and that holds no card any more (its program was deleted, or a first join
  // broke between the two writes) is a fresh self-join: the card goes to this device and the typed details replace the
  // stored ones, so nothing stored is shown
  const merchantMade = !!customer && /^(dashboard|import)\|/.test(customer.utm);
  const freshJoin = !!customer && !sameDevice && theirCards.length === 0 && !merchantMade;
  // SMS pacing: one per 2 minutes and LINK_SMS_PER_DAY a day per phone (SMS cost / harassment once SMS is real)
  const smsWhere = (ms: number) => ({ merchantId: card.merchantId, channel: "sms", to: phone, source: "card-link", createdAt: { gt: new Date(Date.now() - ms) } });
  const smsBusy = async () => (await db.outboxLog.count({ where: smsWhere(120_000) })) > 0 || (await db.outboxLog.count({ where: smsWhere(864e5) })) >= LINK_SMS_PER_DAY;
  const smsAnswer = async (code: string, sameCard: boolean) => {
    const recent = await smsBusy();
    const origin = publicOrigin(new URL(req.url).origin); // the SMS link must open on a phone (never localhost)
    if (!recent)
      await logSend({
        merchantId: card.merchantId,
        channel: "sms",
        to: phone,
        source: "card-link",
        body: `بطاقتك «${card.name}» من ${cfg.info.companyName || card.name}: ${origin}/app/${code}`,
      });
    return NextResponse.json(
      {
        error: sameCard
          ? `رقم الجوال هذا مسجّل مسبقًا في هذه البطاقة. حفاظًا على خصوصيتك لا نعرض البطاقة هنا: افتحها من الجوال الذي أُضيفت إليه (المحفظة أو رابط البطاقة)، أو اطلب من الموظف عند الدفع البحث برقم جوالك. وإن غيّرت جوالك فاطلب من المتجر إرسال رابط بطاقتك.`
          : !code
            ? `رقم الجوال هذا مسجّل لدى ${cfg.info.companyName || card.name} من قبل، ولم تُصدر بطاقة جديدة من هذا الجهاز حفاظًا على خصوصيتك. اطلب من الموظف عند الدفع البحث برقم جوالك، أو أعد المحاولة من الجوال الذي تستخدمه مع بطاقتك السابقة.`
            : `رقم الجوال هذا مسجّل لدى ${cfg.info.companyName || card.name} من قبل، وأُضيفت البطاقة الجديدة إلى حسابك. حفاظًا على خصوصيتك لا نعرضها هنا: اطلب من الموظف عند الدفع البحث برقم جوالك، أو افتحها من الجوال الذي تستخدمه مع بطاقتك السابقة.`,
        duplicate: true,
        sent: !recent,
        last2: digits.slice(-2),
      },
      { status: 409 },
    );
  };
  // a retry of a join whose answer never arrived (weak network): the card was issued and handed to this browser, but the
  // answer, and with it the device cookie, was lost. The browser sends the same random join key again; the card issued
  // under that key, for this phone, is answered as if for the first time (review 2026-12-19, M7). Only a card handed to
  // this device carries the key (never one sent by SMS), so the key cannot open anyone else's card.
  if (joinKey && customer) {
    const prior = await db.transaction.findUnique({ where: { requestId: `join:${joinKey}` }, select: { customerCardId: true } });
    const mine = prior ? await db.customerCard.findFirst({ where: { id: prior.customerCardId, cardId: card.id, customerId: customer.id } }) : null;
    if (mine) {
      const res = NextResponse.json({ id: mine.id, serial: mine.code, existing: false, retried: true, test: card.status !== "active", pushOptIn: mine.pushOptIn });
      res.headers.append("set-cookie", deviceCookie(req.headers.get("cookie"), mine.code));
      return res;
    }
  }
  if (customer) {
    const existing = await db.customerCard.findFirst({ where: { cardId: card.id, customerId: customer.id } });
    if (existing) {
      // a card the customer removed comes back only on the device that held it: typing the phone number from any other
      // device used to undo their removal (review 2026-12-12). Version bump: a scan read before must not overwrite this.
      const restored = existing.status === "removed" && sameDevice;
      if (restored) {
        await db.customerCard.update({ where: { id: existing.id }, data: { status: "active", version: { increment: 1 } } });
        syncWallets(existing.id, { reason: "restored" });
      }
      if (sameDevice) return NextResponse.json({ id: existing.id, serial: existing.code, existing: true, sameDevice: true, restored, pushOptIn: existing.pushOptIn });
      if (closed) return err(JOIN_LOCKED, 403);
      return smsAnswer(existing.code, true);
    }
    if (!sameDevice && closed) return err(JOIN_LOCKED, 403);
    // a customer the merchant added or imported without any card, on a device that holds none: a card issued here would
    // show their stored profile to whoever typed the number, and the SMS link is log-only, so nothing is issued and
    // nothing is created; the cashier issues it from the customer's profile (review 2026-12-19B, M1, owner's choice)
    if (!sameDevice && theirCards.length === 0 && merchantMade) return err("رقمك مسجّل لدى المتجر. اطلب من المتجر إصدار بطاقتك.", 409);
    // a customer of another card, on a device that never held any of their cards: the card is issued below for the
    // real owner (nothing typed here touches their profile) and its link goes by SMS — unless the phone already had
    // its SMS quota today, then nothing is created
    if (!sameDevice && !freshJoin && (await smsBusy())) return smsAnswer("", false);
  }
  // true when the new card's link must go by SMS instead of being handed to this device
  const viaSms = !!customer && !sameDevice && !freshJoin;

  // unique fields (phone is enforced by the Customer unique index)
  for (const f of cfg.formFields.filter((x) => x.unique && fieldKind(x) === "email" && vals[x.key])) {
    const dup = await db.customer.findFirst({ where: { merchantId: card.merchantId, email: vals[f.key], NOT: customer ? { id: customer.id } : undefined } });
    if (dup) return err(`«${f.label}» مستخدم من عميل آخر`, 409);
  }

  // ---- limits ----
  // the business's trial / subscription is over, or the platform owner suspended it (lib/access.ts `joinClosed`; round 37,
  // decision 6): customers keep the cards they have (the returning-customer path above still answers), but no new card
  // is issued until the account is activated again
  if (closed) return err(JOIN_LOCKED, 403);
  // a fixed expiry date that passed: nothing new is issued (review 2026-12-19B, M8). A pending membership (expiresAt = now
  // by design, «بانتظار التفعيل») is not this case and still issues
  if (fixedExpiryPassed(cfg.settings)) return err("انتهت صلاحية هذه البطاقة، ولا يمكن إصدار بطاقات جديدة منها. تواصل مع النشاط التجاري.", 403);
  const issued = await db.customerCard.count({ where: { cardId: card.id } });
  if (card.status !== "active" && issued >= TEST_LIMIT)
    return err(`هذه البطاقة ما زالت في الوضع التجريبي، وقد صدرت منها ${TEST_LIMIT} بطاقات تجريبية (الحد الأقصى). يجب على النشاط التجاري تفعيل البطاقة من لوحة التحكم لإصدار المزيد.`, 403);
  if (cfg.settings.maxCards > 0 && issued >= cfg.settings.maxCards)
    return err(`اكتمل العدد المتاح من هذه البطاقة (الحد الأقصى: ${cfg.settings.maxCards}). تواصل مع النشاط التجاري.`, 403);

  // ---- context: device, utm, referral ----
  const device: Device = b.device === "iPhone" || b.device === "Android" ? b.device : "Desktop";
  const u = (b.utm && typeof b.utm === "object" ? b.utm : {}) as Record<string, string>;
  const utm = packUtm({ source: u.source, medium: u.medium, campaign: u.campaign });
  // ?ref= is the referrer's public refCode; a serial from a link shared before round 6 still credits the referrer
  // no self-referral: ignored when this device already holds the referrer's card, or the referrer is this same
  // customer (QA 2026-12-08 R6). Merchants who want stricter rules pay referrals on the first visit (ref.trigger).
  const found = await findReferrer(card.id, b.ref);
  const referrer = found && !held.includes(found.code) && found.customerId !== customer?.id ? found : null;

  const extra: Record<string, string> = {};
  for (const f of cfg.formFields) {
    const k = fieldKind(f);
    if (vals[f.key] && !["name", "phone", "email"].includes(k) && !(k === "dob" && f.key === "birthday")) extra[f.key] = vals[f.key];
  }
  if (dob) extra.dob = `${pad2(dob.d)}/${pad2(dob.m)}/${dob.y}`;

  const isNewCustomer = !customer;
  const wasMarketing = !!customer?.marketing; // before this join touches the row
  if (!customer) {
    try {
      customer = await db.customer.create({
        data: {
          merchantId: card.merchantId,
          name: fullName || "عميل",
          phone,
          email: byKind.email ?? "",
          birthday: dob ? `${pad2(dob.d)}/${pad2(dob.m)}` : "",
          utm,
          device,
          marketing: true, // 2026-12-20 (owner): issuing the card includes the offers; the card page can turn them off
          extra: JSON.stringify(extra),
        },
      });
    } catch (e) {
      // the same phone submitted twice at the same moment (double tap): the first request is issuing the card
      if ((e as { code?: string }).code === "P2002") return err("وصل طلبك مرتين في اللحظة نفسها، انتظر لحظة ثم أعد المحاولة", 409);
      throw e;
    }
  } else if (viaSms) {
    // not this device: the stored profile is neither shown nor changed
  } else if (freshJoin) {
    // a fresh self-join on a profile with no card left: the typed details replace the stored ones (never shown).
    // Guarded on «still no card»: the profile's first card may be in flight in another request (review 2026-12-21,
    // DI-1), and then whoever typed the number is not its device: nothing stored is overwritten or answered
    const r = await db.customer.updateMany({
      where: { id: customer.id, cards: { none: {} } },
      data: { name: fullName || "عميل", email: byKind.email ?? "", birthday: dob ? `${pad2(dob.d)}/${pad2(dob.m)}` : "", utm, device, marketing: !(await optedOut(customer.id)), extra: JSON.stringify(extra) },
    });
    if (r.count !== 1) return err("وصل طلبك مرتين في اللحظة نفسها، انتظر لحظة ثم أعد المحاولة", 409);
    customer = await db.customer.findUniqueOrThrow({ where: { id: customer.id } });
  } else {
    // known customer joining another card of the same merchant: fill blanks only
    const old = (() => {
      try {
        return JSON.parse(customer.extra || "{}") as Record<string, string>;
      } catch {
        return {};
      }
    })();
    customer = await db.customer.update({
      where: { id: customer.id },
      data: {
        name: customer.name && customer.name !== "عميل" ? customer.name : fullName || customer.name,
        email: customer.email || byKind.email || "",
        birthday: customer.birthday || (dob ? `${pad2(dob.d)}/${pad2(dob.m)}` : ""),
        device: customer.device || device,
        // a customer who turned the offers off themself (card page / dashboard) stays off; anyone else is on
        marketing: customer.marketing || !(await optedOut(customer.id)),
        extra: JSON.stringify({ ...extra, ...old }),
      },
    });
  }

  // ---- PDPL consent log: what the customer agreed to on this form. Since 2026-12-20 the offers are part of issuing the
  // card (one checkbox, a fixed line under it), so a join that turned marketing on records it as granted here ----
  const consents: ConsentInput[] = [];
  if (b.privacy) consents.push({ kind: "privacy", granted: true }, { kind: "terms", granted: true });
  // the grant is recorded only with the act (the ticked box); a card whose merchant hid the box turns the offers on with no row
  if (b.privacy && customer.marketing && (isNewCustomer || freshJoin || !wasMarketing)) consents.push({ kind: "marketing", granted: true });
  // a consent is the customer's own: never recorded from a device that is not theirs
  if (!viaSms) await recordConsents(card.merchantId, customer.id, consents, "join_form");

  // ---- create the card ----
  // self-join: a gift balance / membership is granted only when the merchant turned it on (settings.selfJoinValue)
  // ONE source for the starting balances (review 2026-12-19B, M2 + L5): initialState applies the campaign link's own
  // welcome value (stamps or points, replacing the card's; L16) and validity, keeps the completed-card reward when the
  // welcome stamps fill the card, and leaves a membership not granted to self-joins «بانتظار التفعيل» (round 27, M1)
  const init = initialState(cfg, new Date(), { selfJoin: true, utm: String(u.source ?? "") });
  const expiresAt = init.expiresAt;
  let st = { stamps: init.stamps ?? 0, points: init.points ?? 0, rewardsAvailable: init.rewardsAvailable ?? 0, rewardsRedeemed: init.rewardsRedeemed ?? 0 };
  const ref = referralCfg(cfg);
  // referral rewards are a Grow+ feature: after a downgrade the saved settings stay but nothing is paid
  const owner = referrer && ref.enabled && ref.onIssue ? await db.merchant.findUnique({ where: { id: card.merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } }) : null;
  // no referral payout for a card issued on someone else's behalf (viaSms): a referral link plus other people's phone
  // numbers must not farm stamps
  const refOnIssue = !viaSms && !!referrer && ref.enabled && ref.onIssue && !!owner && hasFeature(owner, "referral");
  const newcomerBonus = refOnIssue ? bonusUpdate(cfg, st, ref.newcomer) : null;
  if (newcomerBonus) st = { ...st, ...newcomerBonus };

  // a double submit for a known customer: the first request's card is answered instead of a second one
  if (!isNewCustomer) {
    const again = await db.customerCard.findFirst({ where: { cardId: card.id, customerId: customer.id } });
    // the serial goes back only to the customer's own device; anyone else gets the SMS answer (review 2026-12-21, DI-1)
    if (again) return sameDevice ? NextResponse.json({ id: again.id, serial: again.code, existing: true, sameDevice: true, restored: false, pushOptIn: again.pushOptIn }) : smsAnswer(again.code, true);
  }
  let code = serialCode();
  while (await db.customerCard.findUnique({ where: { code } })) code = serialCode();
  let cc;
  try {
    cc = await db.customerCard.create({
      data: {
        code,
        refCode: await freshRefCode(),
        // the barcode value (round 17C): random from 32^12 (~10^18) values, so a collision is not a practical case
        scanCode: newScanCode(),
        cardId: card.id,
        customerId: customer.id,
        stamps: st.stamps,
        points: st.points,
        rewardsAvailable: st.rewardsAvailable,
        rewardsRedeemed: st.rewardsRedeemed,
        balance: init.balance ?? 0,
        expiresAt,
        utm,
        referredById: viaSms ? null : (referrer?.id ?? null),
        extra: JSON.stringify({ device, ...(card.status !== "active" ? { test: true } : {}) }),
      },
    });
  } catch (e) {
    // @@unique([cardId, customerId]): the other half of a double submit got there first — answer its card
    if ((e as { code?: string }).code !== "P2002") throw e;
    const again = await db.customerCard.findFirst({ where: { cardId: card.id, customerId: customer.id } });
    if (!again) throw e;
    // a brand-new customer's double tap is this device; a known customer's serial goes only to their own device (DI-1)
    return sameDevice || isNewCustomer ? NextResponse.json({ id: again.id, serial: again.code, existing: true, sameDevice: true, restored: false, pushOptIn: again.pushOptIn }) : smsAnswer(again.code, true);
  }
  // maxCards / test limit under concurrent joins: the count above can be passed by parallel requests; keep only the
  // cards issued within the limit (by creation order) and take this one back when it came after the limit
  const limit = card.status !== "active" ? (cfg.settings.maxCards > 0 ? Math.min(TEST_LIMIT, cfg.settings.maxCards) : TEST_LIMIT) : cfg.settings.maxCards;
  if (limit > 0) {
    const before = await db.customerCard.count({ where: { cardId: card.id, OR: [{ createdAt: { lt: cc.createdAt } }, { createdAt: cc.createdAt, id: { lt: cc.id } }] } });
    if (before >= limit) {
      await db.customerCard.delete({ where: { id: cc.id } });
      if (isNewCustomer) await db.customer.delete({ where: { id: customer.id } }).catch(() => null);
      return err(card.status !== "active" ? `هذه البطاقة ما زالت في الوضع التجريبي، وقد صدرت منها ${TEST_LIMIT} بطاقات تجريبية (الحد الأقصى). يجب على النشاط التجاري تفعيل البطاقة من لوحة التحكم لإصدار المزيد.` : `اكتمل العدد المتاح من هذه البطاقة (الحد الأقصى: ${cfg.settings.maxCards}). تواصل مع النشاط التجاري.`, 403);
    }
  }
  const startAmt = cfg.type === "reward" ? st.points : cfg.type === "gift" ? (init.balance ?? 0) : st.stamps;
  const issueRow = { merchantId: card.merchantId, customerCardId: cc.id, kind: "issue", isNew: true, amount: startAmt, balance: startAmt, device: "customer", note: "إصدار البطاقة", test: card.status !== "active" };
  // the join key goes only on a card handed to this device (not one sent by SMS); a key seen before is not kept again
  try {
    await db.transaction.create({ data: { ...issueRow, requestId: joinKey && !viaSms ? `join:${joinKey}` : null } });
  } catch (e) {
    if ((e as { code?: string }).code !== "P2002") throw e;
    await db.transaction.create({ data: issueRow });
  }

  // referrer reward (trigger: card issue)
  // one guarded write on the referrer card with its Transaction row, once per newcomer, capped per referrer
  // (REFERRAL_CAP: farming stamps with throw-away numbers stops there); the wallet pass syncs after the commit
  if (refOnIssue && referrer)
    await payReferrer({ merchantId: card.merchantId, referrerId: referrer.id, newcomerId: cc.id, n: ref.referrer, note: "مكافأة إحالة صديق", device: "customer" });

  if (viaSms) return smsAnswer(cc.code, false);
  const res = NextResponse.json({ id: cc.id, serial: cc.code, existing: false, test: card.status !== "active", pushOptIn: false });
  res.headers.append("set-cookie", deviceCookie(req.headers.get("cookie"), cc.code));
  return res;
}
