/* Silah (صِلة) service worker — Web Push, offline card for customer cards, offline shell for the staff scanner. Scope "/". */
const CARD_CACHE = "silah-card-v1";
// the staff scanner's page shell (/scanner) and its static assets; emptied on scanner logout / login
const SCANNER_CACHE = "silah-scanner-v1";
const SCANNER_PAGE = /^\/scanner\/?$/;
const SCANNER_MANIFEST = "/scanner/manifest.webmanifest";
// the customer's card page (and its details): /app/NNNNNN-NNN-NNN[/details]
const CARD_PAGE = /^\/app\/\d{6}-\d{3}-\d{3}(\/details)?\/?$/;
const CARD_MANIFEST = /^\/app\/\d{6}-\d{3}-\d{3}\/manifest\.webmanifest$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => (k.startsWith("silah-card-") && k !== CARD_CACHE) || (k.startsWith("silah-scanner-") && k !== SCANNER_CACHE))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);

/*
 * Offline card and scanner shell. Only card pages, the scanner page and static assets are touched; everything else
 * (dashboard, every /api/ call) goes straight to the network without the worker and is never cached.
 * - card page navigations: network-first; a good response refreshes the cached copy, no network -> last cached copy
 *   (the page then shows «آخر تحديث منذ …»).
 * - /_next/static, fonts and images: network as usual, the cached copy only when the network fails (never stale
 *   code while online).
 */
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // scanner sign-in / sign-out (and the owner's dashboard sign-out, whose session the owner's scanner runs on): the
  // cached shell holds the previous user's name and counters, drop it
  if (req.method === "POST" && (url.pathname === "/api/scanner/logout" || url.pathname === "/api/scanner/login" || url.pathname === "/api/auth/logout")) {
    event.waitUntil(caches.delete(SCANNER_CACHE));
    return;
  }
  if (req.method !== "GET") return;
  if (url.pathname.startsWith("/api/")) return;
  /*
   * Scanner page: network-first. A signed-in page (the app, not the login form) refreshes the cached shell; the login
   * form clears it. No network -> the last shell, so the scanner opens offline and its outbox keeps working.
   */
  if ((req.mode === "navigate" && SCANNER_PAGE.test(url.pathname)) || url.pathname === SCANNER_MANIFEST) {
    const key = url.pathname === SCANNER_MANIFEST ? SCANNER_MANIFEST : "/scanner";
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic" && !res.redirected) {
            const copy = res.clone();
            event.waitUntil(
              (key === SCANNER_MANIFEST ? Promise.resolve(true) : copy.clone().text().then((html) => html.includes('data-testid="scanner-user"')))
                .then((signedIn) => caches.open(SCANNER_CACHE).then((c) => (signedIn ? c.put(key, copy) : c.delete(key))))
                .catch(() => null),
            );
          }
          return res;
        })
        .catch(() => caches.open(SCANNER_CACHE).then((c) => c.match(key)).then((r) => r || Response.error())),
    );
    return;
  }
  if ((req.mode === "navigate" && CARD_PAGE.test(url.pathname)) || CARD_MANIFEST.test(url.pathname)) {
    // a first view (?new=1 / ?existing=1 / ?restored=1) or a wallet error page is a one-off: cached under the bare path
    // it would greet the customer or show the error again on every offline open
    const oneOff = ["new", "existing", "restored", "via", "wallet_error"].some((k) => url.searchParams.has(k));
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic" && !oneOff) {
            const copy = res.clone();
            event.waitUntil(caches.open(CARD_CACHE).then((c) => c.put(url.pathname, copy)));
          }
          return res;
        })
        .catch(() => caches.open(CARD_CACHE).then((c) => c.match(url.pathname)).then((r) => r || Response.error())),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || /\.(png|svg|webp|jpe?g|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      fetch(req).catch(() =>
        caches
          .match(req, { cacheName: CARD_CACHE })
          .then((r) => r || caches.match(req, { cacheName: SCANNER_CACHE }))
          .then((r) => r || Response.error()),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "صِلة";
  const options = {
    body: data.body || "",
    icon: data.icon || "/icon.svg",
    badge: "/icon.svg",
    dir: "rtl",
    lang: "ar",
    tag: data.tag || undefined,
    data: { url: data.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url === target.href && "focus" in c) return c.focus();
      }
      // only a tab already on this card (its page or details) is re-pointed; never the merchant's dashboard, the
      // scanner or another card's tab, which would lose what is on screen there
      const base = target.pathname.replace(/\/(details|push)\/?$/, "");
      for (const c of list) {
        const u = new URL(c.url);
        if (u.origin === self.location.origin && (u.pathname === base || u.pathname.startsWith(base + "/")) && "navigate" in c)
          return c.navigate(target.href).then((w) => (w ? w.focus() : undefined));
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
