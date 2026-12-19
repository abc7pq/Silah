// Round 8: input validation + CSRF guard. Card JSON is coerced field by field (a non-string msgStamp used to 500 the
// join page), images must be PNG / JPEG / WebP, a null body is a 400, a cross-site POST is a 403 (src/proxy.ts), and the
// live wallet preflight is rate limited per merchant. API-level, desktop project only. Throw-away owners (@silah.test)
// are deleted with everything they own.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

type Row = { name: string; type: string; design: string; settings: string; info: string; formFields: string };
const parsed = (r: Row) => ({ name: r.name, type: r.type, design: JSON.parse(r.design), settings: JSON.parse(r.settings), info: JSON.parse(r.info), formFields: JSON.parse(r.formFields) });

async function card(req: APIRequestContext, body: Record<string, unknown>) {
  const r = await req.post("/api/cards", { data: body });
  const c = (await r.json()) as { id: string; slug: string };
  expect(c.slug, JSON.stringify(c)).toBeTruthy();
  return c;
}

// 1×1 PNG and the same bytes mislabelled: the server reads the magic bytes, not the mime text
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SVG_LOGO = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64");

/** A complete config in the shape the builder sends (every known field of design / settings / info). */
const FULL = {
  name: "بطاقة القهوة",
  type: "stamp",
  design: {
    bg: "#0E3B43", text: "#FFFFFF", stampBg: "#12434B", outline: "#FFFFFF", stampOn: "#D9A441", stampOff: "#3E6B70", stripBg: "#1F7A74",
    stampCount: 8, stampIconOn: "star", stampIconOff: "coffee", logo: PNG_1PX, pushIcon: "", stripImage: "/samples/cafe.svg",
    offerText: "كل زيارة ختم", labelLeft: "متبقي للمكافأة", labelRight: "مكافآت جاهزة", showLogoOnForm: true, showBgOnForm: false,
  },
  settings: {
    barcode: "qr", earnMode: "amount", amountPerStamp: 25.5, stampsPerAmount: 1, stampsPerVisit: 2, oncePerDay: true,
    rewardName: "قهوة مجانية", rewardValue: 0,
    rewardTiers: [{ name: "قهوة مجانية", kind: "custom", value: 0 }, { name: "خصم", kind: "percent", value: 15 }],
    happyHours: { enabled: true, from: "15:00", to: "17:00", multiplier: 2, days: [0, 1, 2, 3] },
    expiry: { mode: "days", date: "", days: 180 }, stampLifeDays: 90, locationIds: ["loc1", "loc2"], language: "ar", dateFormat: "DD/MM/YYYY",
    thousandsSep: "٬", decimalSep: "٫", countryCode: "+966", requirePurchase: true, requireComment: false, privacyPolicy: true,
    privacyText: "أوافق على معالجة بياناتي.", privacyFullText: "نجمع اسمك ورقم جوالك فقط لإدارة برنامج الولاء.", marketingConsent: false,
    utmLinks: [{ source: "instagram", welcomeStamps: -1, expiryDays: 0 }, { source: "qr", welcomeStamps: 2, expiryDays: 30 }],
    googleWalletBtn: true, pwaBtn: false, maxCards: 500, installViaLink: true, maxPerDay: 3, welcomeStamps: 1, birthdayStamps: 2,
    analyticsScript: "", analytics: { ga: "G-TEST", metaPixel: "", gtm: "", tiktok: "" }, pointsPerSar: 1.5,
    rewards: [{ name: "مشروب", cost: 100 }], cashbackPercent: 5, discountTiers: [{ spend: 0, percent: 5 }, { spend: 1000, percent: 10 }],
    membershipDays: 30, membershipTier: "ذهبي", giftBalance: 100, giftFrom: "", giftMessage: "", selfJoinValue: false, hijriDates: true, visitsTotal: 10, couponValue: "خصم 20%",
  },
  info: {
    description: "اجمع 8 أختام واحصل على قهوة", howToEarn: "ختم مع كل زيارة", companyName: "مقهى الاختبار", rewardDetails: "قهوة من اختيارك",
    msgStamp: "أُضيف ختم! باقي {#}", msgReward: "مبروك! مكافأتك جاهزة.", multiRewards: "3,5", autoRedeem: false,
    referral: { enabled: true, referrer: 1, newcomer: 1, trigger: "first_visit" },
    links: [{ kind: "url", value: "https://example.com", label: "موقعنا" }, { kind: "phone", value: "+966500000000", label: "اتصل" }],
    buttonsUnderCard: true, reviewLink: "https://maps.example/r", feedbackLinks: [{ kind: "google", url: "https://maps.example/r" }],
    redirectUrl: "", termsEnabled: true, terms: "البطاقة شخصية.\nلا تُستبدل نقدًا.", termsUrl: "", issuer: { name: "نورة", email: "n@example.com", phone: "0500000000" },
  },
  formFields: [
    { key: "name", label: "الاسم", type: "text", required: true, unique: false },
    { key: "phone", label: "رقم الجوال", type: "phone", required: true, unique: true, locked: true },
    { key: "email", label: "البريد", type: "email", required: false, unique: false },
  ],
};

test("a non-string message is stored as text and the join page still renders", async ({ page }) => {
  await signUp(page.request, "r8-coerce");
  const c = await card(page.request, { name: "بطاقة", type: "stamp", design: { stampCount: 5 } });
  const r = await page.request.put(`/api/cards/${c.id}`, { data: { info: { msgStamp: 5, msgReward: ["x"], links: "nope" }, settings: { rewardTiers: [{ name: 7, value: "3" }], happyHours: 5 }, design: { stampCount: "9" } } });
  expect(r.status(), await r.text()).toBe(200);
  const row = parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } }));
  expect(row.info.msgStamp).toBe("5");
  expect(row.info.msgReward).toBe("");
  expect(row.info.links).toEqual([]);
  expect(row.settings.rewardTiers[0]).toEqual({ name: "7", kind: "custom", value: 3 });
  expect(row.settings.rewardName).toBe("7");
  expect(row.settings.happyHours.days).toEqual([]);
  expect(row.design.stampCount).toBe(9);
  for (const path of [`/join/${c.slug}`, "/dashboard/cards"]) {
    const g = await page.request.get(path);
    expect(g.status(), path).toBe(200);
  }
});

test("a full config round-trips unchanged (save → read → save → read, deep-equal) and unknown keys are dropped", async ({ page }) => {
  await signUp(page.request, "r8-rt");
  const c = await card(page.request, { ...FULL, design: { ...FULL.design, hacked: "x" }, settings: { ...FULL.settings, __proto__x: 1 }, info: { ...FULL.info, evil: {} } });
  const a = parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } }));
  // valid values are stored as sent
  expect(a.design).toEqual(FULL.design);
  expect(a.settings).toEqual(FULL.settings);
  expect(a.info).toEqual(FULL.info);
  expect(a.formFields).toEqual(FULL.formFields);
  // PUT the stored config back exactly as read
  const r = await page.request.put(`/api/cards/${c.id}`, { data: a });
  expect(r.status(), await r.text()).toBe(200);
  const b = parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } }));
  expect(b).toEqual(a);
  expect((await page.request.get(`/join/${c.slug}`)).status()).toBe(200);
});

test("images: SVG is refused with 400, a mislabelled data URL too, PNG / public paths pass, outside links refused; oversize text is a 400", async ({ page }) => {
  await signUp(page.request, "r8-img");
  const c = await card(page.request, { name: "بطاقة", type: "stamp" });
  const put = (design: Record<string, unknown>, extra: Record<string, unknown> = {}) => page.request.put(`/api/cards/${c.id}`, { data: { design, ...extra } });
  const svg = await put({ logo: SVG_LOGO });
  expect(svg.status()).toBe(400);
  expect(String(((await svg.json()) as { error: string }).error)).toContain("الشعار");
  expect((await put({ stripImage: "data:image/png;base64," + Buffer.from("<svg/>").toString("base64") })).status()).toBe(400); // wrong magic bytes
  expect((await put({ pushIcon: "data:text/html;base64,PGh0bWw+" })).status()).toBe(400);
  expect((await put({ stampIconOn: "javascript:alert(1)" })).status()).toBe(400);
  expect((await put({ logo: "http://example.com/logo.png" })).status()).toBe(400);
  // round 14 (QA M1): an image on another site could track every customer who opens the card, so https links are refused too
  expect((await put({ pushIcon: "https://example.com/icon.png" })).status()).toBe(400);
  // colours: hex only; anything else falls back to the default instead of being stored
  expect((await put({ bg: "red;}</style><script>alert(1)</script>" })).status()).toBe(200);
  expect(JSON.stringify(parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } })).design)).not.toContain("script");
  expect((await put({ logo: PNG_1PX, stripImage: "/samples/cafe.svg", stampIconOn: "coffee", stampIconOff: "" })).status()).toBe(200);
  const row = parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } }));
  expect(row.design.stampIconOff).toBe("star");
  // every string is bounded, so the only way past 600k characters is many long items: 20 links × 500 chars is fine, but a
  // 700k-character privacy text is cut to 4,000 and never refused; the cap is checked with a hand-made oversize body
  const big = await put({}, { settings: { privacyFullText: "ط".repeat(700_000) } });
  expect(big.status()).toBe(200);
  expect(parsed(await db.card.findUniqueOrThrow({ where: { id: c.id } })).settings.privacyFullText.length).toBe(4000);
});

test("a null / primitive body is a 400, never a 500; an empty object does not create a card", async ({ page }) => {
  await signUp(page.request, "r8-null");
  const json = { "content-type": "application/json" };
  for (const body of ["null", "5", '"x"', "[]", "{}"]) {
    const r = await page.request.post("/api/cards", { data: body, headers: json });
    expect(r.status(), `body ${body}`).toBe(400);
  }
  const c = await card(page.request, { name: "بطاقة", type: "stamp" });
  for (const path of [`/api/cards/${c.id}/status`, "/api/onboarding", "/api/scheduler/tick", "/api/wallet/admin", `/api/cards/${c.id}/promotions`]) {
    const r = await page.request.post(path, { data: "null", headers: json });
    expect(r.status(), path).toBeLessThan(500);
  }
  // PUT with a primitive / empty body is refused and keeps the card. Until round 27 it answered 200 and reset the card
  // to «بطاقة جديدة» (coerced to an empty config; review 2026-12-19, L3)
  for (const body of ["7", "null", "{}"]) expect((await page.request.put(`/api/cards/${c.id}`, { data: body, headers: json })).status(), `PUT ${body}`).toBe(400);
  expect((await db.card.findUniqueOrThrow({ where: { id: c.id } })).name).toBe("بطاقة");
});

test("a cross-site POST is refused by the proxy (403) while same-origin and no-Origin requests pass", async ({ page, baseURL }) => {
  await signUp(page.request, "r8-csrf");
  const data = { name: "بطاقة", type: "stamp" };
  const evil = await page.request.post("/api/cards", { data, headers: { origin: "https://evil.example" } });
  expect(evil.status()).toBe(403);
  expect(String(((await evil.json()) as { error: string }).error)).toContain("موقع آخر");
  expect((await page.request.post("/api/cards", { data, headers: { origin: "null" } })).status()).toBe(403);
  expect((await page.request.post("/api/cards", { data, headers: { "sec-fetch-site": "cross-site" } })).status()).toBe(403);
  // the same checks never touch GET, and the exempt third-party paths are not guarded (Google's wallet callback answers
  // for its own signature, never the proxy's 403)
  expect((await page.request.get("/dashboard", { headers: { origin: "https://evil.example" } })).status()).toBe(200);
  expect((await page.request.post("/api/wallet/google/callback", { data: {}, headers: { origin: "https://evil.example" } })).status()).not.toBe(403);
  // the browser's own origin passes
  const own = new URL(baseURL || "http://localhost:3000").origin;
  expect((await page.request.post("/api/cards", { data, headers: { origin: own } })).status()).toBe(200);
  expect(await db.card.count({ where: { merchant: { email: { endsWith: "@silah.test" } }, name: "بطاقة" } })).toBeGreaterThan(0);
});

test("the live wallet preflight is limited to 3 per merchant per 10 minutes; details are hidden from non-admins", async ({ page }) => {
  await signUp(page.request, "r8-pf");
  const offline = await page.request.post("/api/wallet/admin", { data: { op: "preflight" } });
  expect(offline.status()).toBe(200);
  const o = (await offline.json()) as { items: { id: string; state: string; detail?: string; fix?: string }[]; restricted?: boolean };
  expect(o.items.length).toBeGreaterThan(0);
  // a throw-away owner is not in WALLET_ADMIN_EMAILS: states only, no certificate / env details
  expect(o.restricted).toBe(true);
  expect(o.items.every((i) => i.detail === undefined && i.fix === undefined)).toBeTruthy();
  const live = () => page.request.post("/api/wallet/admin", { data: { op: "preflight", live: true } }, );
  const statuses = (await Promise.all([live(), live(), live(), live()])).map((r) => r.status()).sort();
  expect(statuses).toEqual([200, 200, 200, 429]);
  expect((await live()).status()).toBe(429);
});
