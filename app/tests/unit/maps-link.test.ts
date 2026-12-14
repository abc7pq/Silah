/**
 * Google Maps links → pins (lib/mapsLink.ts). Pure, no network: the short-link redirect is followed by the server
 * action; here we check every URL shape it can end on.
 *
 *   npx tsx --conditions=react-server tests/unit/maps-link.test.ts
 */
import { firstUrl, isShortHost, looksLikeMapsLink, parseMapsUrl, pinFromPreview } from "../../src/lib/mapsLink";
import { resolveMapsText } from "../../src/lib/mapsLinkResolve";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const pinOf = (u: string) => {
  const p = parseMapsUrl(u);
  return p && "pin" in p ? p.pin : null;
};
const near = (p: { lat: number; lng: number } | null, lat: number, lng: number) => !!p && Math.abs(p.lat - lat) < 1e-6 && Math.abs(p.lng - lng) < 1e-6;

// real redirect target of https://maps.app.goo.gl/P8pn578guxWoei288 (Kingdom Centre, shared from Google Maps web, 2026-12-07)
const kingdom =
  "https://www.google.com/maps/place/%D9%85%D8%B1%D9%83%D8%B2+%D8%A7%D9%84%D9%85%D9%85%D9%84%D9%83%D8%A9%D8%8C+%D8%A7%D9%84%D8%B9%D9%84%D9%8A%D8%A7%D8%8C+%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6+12214%E2%80%AD/@24.7111837,46.673401,17z/data=!4m6!3m5!1s0x3e2f02d3ee00e647:0x3bb9960e0269bbd4!8m2!3d24.7111837!4d46.673401!16zL20vMDVoNWY1?entry=tts&g_ep=EgoyMDI2MTIwMi4wIOC7DCoASAFQAw%3D%3D";
const k = pinOf(kingdom);
check("place link → !3d/!4d pin", near(k, 24.711184, 46.673401), JSON.stringify(k));
check("place link → Arabic name without bidi marks", k?.name === "مركز المملكة، العليا، الرياض 12214", JSON.stringify(k?.name));

// the place pin (!3d!4d) wins over the viewport centre (@) when they differ
check("!3d/!4d beats @viewport", near(pinOf("https://www.google.com/maps/place/X/@24.70,46.60,15z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d24.7123!4d46.6789"), 24.7123, 46.6789));
check("last !3d/!4d pair is the place", near(pinOf("https://www.google.com/maps/dir/a/b/data=!3d1.5!4d2.5!3d21.4858!4d39.1925"), 21.4858, 39.1925));
check("?q=lat,lng (dropped pin from the app)", near(pinOf("https://maps.google.com/?q=21.485811,39.192505"), 21.485811, 39.192505));
check("?q=loc:lat,lng", near(pinOf("https://maps.google.com/maps?q=loc:26.4207,50.0888"), 26.4207, 50.0888));
check("search api=1&query=lat,lng", near(pinOf("https://www.google.com/maps/search/?api=1&query=24.774265,46.738586"), 24.774265, 46.738586));
check("?ll=lat,lng", near(pinOf("https://maps.google.com/maps?ll=24.5,46.5&z=15"), 24.5, 46.5));
check("/maps/search/lat,+lng", near(pinOf("https://www.google.com/maps/search/24.711184,+46.673401?entry=tts"), 24.711184, 46.673401));
check("/maps/place/lat,lng/@…", near(pinOf("https://www.google.com/maps/place/24.711184,46.673401/@24.711184,46.673401,17z"), 24.711184, 46.673401));
check("/maps/place/lat,lng → no name", pinOf("https://www.google.com/maps/place/24.711184,46.673401/@24.7,46.6,17z")?.name === "");
check("only @viewport → still a pin", near(pinOf("https://www.google.com/maps/@24.6877,46.7219,15z"), 24.6877, 46.7219));
check("google.com.sa host", near(pinOf("https://www.google.com.sa/maps/place/Shop/@24.1,46.2,17z"), 24.1, 46.2));
check("negative coordinates", near(pinOf("https://maps.google.com/?q=-33.8568,151.2153"), -33.8568, 151.2153));

// app share with a place id only: no coordinates, but the name to search for
const ftid = parseMapsUrl("https://maps.google.com/?q=%D9%85%D9%82%D9%87%D9%89+%D8%A7%D9%84%D8%B1%D9%83%D9%86&ftid=0x3e2f02d3ee00e647:0x3bb9960e0269bbd4&entry=gps");
check("ftid-only link → name, no pin", !!ftid && !("pin" in ftid) && ftid.name === "مقهى الركن", JSON.stringify(ftid));

// consent interstitial (European server address) → the target in `continue`
const consent = "https://consent.google.com/m?continue=" + encodeURIComponent(kingdom) + "&gl=DE&hl=ar";
check("consent.google.com → continue target", near(pinOf(consent), 24.711184, 46.673401));

// rejected
check("out-of-range lat rejected", pinOf("https://maps.google.com/?q=124.5,46.5") === null);
check("0,0 rejected", pinOf("https://maps.google.com/?q=0,0") === null);
check("other site with Maps-looking path rejected", parseMapsUrl("https://evil.example/maps/@24.7,46.6,15z") === null);
check("google.com without /maps rejected", parseMapsUrl("https://www.google.com/search?q=24.7,46.6") === null);
check("lookalike host rejected", parseMapsUrl("https://google.com.evil.example/maps/@24.7,46.6,15z") === null);

// detection in pasted share text
check("share text with name + short link", looksLikeMapsLink("مركز المملكة\nhttps://maps.app.goo.gl/P8pn578guxWoei288"));
check("first URL extracted from share text", firstUrl("مركز المملكة https://maps.app.goo.gl/P8pn578guxWoei288.")?.href === "https://maps.app.goo.gl/P8pn578guxWoei288");
check("short host recognised", isShortHost(new URL("https://maps.app.goo.gl/abc")) && isShortHost(new URL("https://goo.gl/maps/abc")));
check("goo.gl outside /maps is not a Maps short link", !isShortHost(new URL("https://goo.gl/abc")));
check("http (not https) link not offered", !looksLikeMapsLink("http://maps.app.goo.gl/abc"));
check("plain address is not a link", !looksLikeMapsLink("حي العليا، الرياض"));
check("other site not a Maps link", !looksLikeMapsLink("https://example.com/maps/@24.7,46.6"));

// the resolver (short-link hops) with a fake fetch: never leaves Google's hosts
(async () => {
  const calls: string[] = [];
  const fake = (routes: Record<string, string | null>) =>
    (async (input: RequestInfo | URL) => {
      const href = String(input);
      calls.push(href);
      const loc = routes[href];
      return new Response(null, loc === undefined ? { status: 404 } : { status: 302, headers: loc ? { location: loc } : {} });
    }) as typeof fetch;

  const ok = await resolveMapsText("https://maps.app.goo.gl/abc", fake({ "https://maps.app.goo.gl/abc": kingdom }));
  check("short link → one hop → pin", ok.ok && near(ok.pin, 24.711184, 46.673401), JSON.stringify(ok));

  const viaConsent = await resolveMapsText("https://maps.app.goo.gl/c", fake({ "https://maps.app.goo.gl/c": consent }));
  check("short link → consent page → pin", viaConsent.ok, JSON.stringify(viaConsent));

  calls.length = 0;
  const evil = await resolveMapsText("https://maps.app.goo.gl/e", fake({ "https://maps.app.goo.gl/e": "https://169.254.169.254/latest/meta-data/" }));
  check("redirect to a non-Google host is refused, not fetched", !evil.ok && calls.length === 1 && !calls.some((c) => c.includes("169.254")), JSON.stringify({ evil, calls }));

  const httpHop = await resolveMapsText("https://maps.app.goo.gl/h", fake({ "https://maps.app.goo.gl/h": "http://www.google.com/maps/@24.7,46.6,15z" }));
  check("redirect to http:// refused", !httpHop.ok);

  calls.length = 0;
  const loop = await resolveMapsText("https://maps.app.goo.gl/l", fake({ "https://maps.app.goo.gl/l": "https://maps.app.goo.gl/l" }));
  check("redirect loop stops after 6 requests", !loop.ok && calls.length === 6, String(calls.length));

  calls.length = 0;
  const notLink = await resolveMapsText("https://example.com/maps/@24.7,46.6,15z", fake({}));
  check("non-Google URL refused without any request", !notLink.ok && calls.length === 0);

  const dead = await resolveMapsText("https://maps.app.goo.gl/dead", fake({}));
  check("dead short link → error, no pin", !dead.ok && !dead.name);

  const nameOnly = await resolveMapsText("https://maps.app.goo.gl/n", fake({ "https://maps.app.goo.gl/n": "https://maps.google.com/?q=Shop&ftid=0x1:0x2" }));
  check("place-id-only target → name for search", !nameOnly.ok && nameOnly.name === "Shop", JSON.stringify(nameOnly));

  calls.length = 0;
  const direct = await resolveMapsText("https://maps.google.com/?q=21.485811,39.192505", fake({}));
  check("full link needs no request", direct.ok && calls.length === 0);

  // 2026-12-14 (the owner's test): Apple Maps, coordinates as text, links without https://
  calls.length = 0;
  const apple = await resolveMapsText("https://maps.apple.com/place?coordinate=24.7114%2C46.6744&name=%D9%85%D9%82%D9%87%D9%89", fake({}));
  check("Apple Maps place link → pin and name, no request", apple.ok && near(apple.pin, 24.7114, 46.6744) && apple.pin.name === "مقهى" && calls.length === 0, JSON.stringify(apple));
  const appleOld = await resolveMapsText("https://maps.apple.com/?ll=21.4858,39.1925&q=Shop", fake({}));
  check("Apple Maps ?ll= link → pin", appleOld.ok && near(appleOld.pin, 21.4858, 39.1925) && appleOld.pin.name === "Shop", JSON.stringify(appleOld));
  const appleShort = await resolveMapsText("https://maps.apple/p/abc", fake({ "https://maps.apple/p/abc": "https://maps.apple.com/place?coordinate=24.5,46.5&name=X" }));
  check("Apple short link followed → pin", appleShort.ok && near(appleShort.pin, 24.5, 46.5), JSON.stringify(appleShort));
  const appleEvil = await resolveMapsText("https://maps.apple/p/e", fake({ "https://maps.apple/p/e": "https://evil.example/x?coordinate=1,1" }));
  check("Apple short link to another host refused", !appleEvil.ok);
  calls.length = 0;
  const coords = await resolveMapsText(" 24.711184, 46.673401 ", fake({}));
  check("coordinates as text → pin, no request", coords.ok && near(coords.pin, 24.711184, 46.673401) && calls.length === 0, JSON.stringify(coords));
  const arCoords = await resolveMapsText("٢٤٫٧١١١٨، ٤٦٫٦٧٣٤٠", fake({}));
  check("Arabic-digit coordinates → pin", arCoords.ok && near(arCoords.pin, 24.71118, 46.6734), JSON.stringify(arCoords));
  check("coordinates count as a pasted location", looksLikeMapsLink("24.7114, 46.6744") && !looksLikeMapsLink("12, 34") && !looksLikeMapsLink("حي العليا"));
  const bare = await resolveMapsText("maps.app.goo.gl/b", fake({ "https://maps.app.goo.gl/b": "https://www.google.com/maps/@24.6,46.7,15z" }));
  check("short link without https:// → followed", bare.ok && near(bare.pin, 24.6, 46.7), JSON.stringify(bare));
  check("Apple link without https:// is recognised", looksLikeMapsLink("maps.apple.com/?ll=24.7,46.6"));
  const pid = parseMapsUrl("https://www.google.com/maps/place/?q=place_id:ChIJ0");
  check("place_id is not used as a name to search", pid === null, JSON.stringify(pid));

  // the iPhone Google Maps app's share (?g_st=ic): name + ftid only; the place data the page links to has the position
  const previewBody = `)]}'\n[null,null,null,null,[[3509.28,45.9559349,28.41078],[0,0,0],[1024,768],13.1],null,[null,null,null,null,null,null,null,null,null,[null,null,28.41078,45.9559349]]]`;
  check("preview data → place position", near(pinFromPreview(previewBody), 28.41078, 45.955935), JSON.stringify(pinFromPreview(previewBody)));
  check("preview data without a place → null", pinFromPreview(")]}'\n[null,null,null,null,[[1,10.45,51.17]]]") === null);
  const page = "https://maps.google.com/?q=Piko&ftid=0x1:0x2";
  const fakeBody = (routes: Record<string, string>, bodies: Record<string, string>) =>
    (async (input: RequestInfo | URL) => {
      const href = String(input);
      calls.push(href);
      if (routes[href]) return new Response(null, { status: 302, headers: { location: routes[href] } });
      if (bodies[href] !== undefined) return new Response(bodies[href], { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
  calls.length = 0;
  const iphone = await resolveMapsText(
    "https://maps.app.goo.gl/i?g_st=ic",
    fakeBody({ "https://maps.app.goo.gl/i?g_st=ic": page }, { [page]: '<link href="/maps/preview/place?q=Piko&amp;pb=x">', "https://www.google.com/maps/preview/place?q=Piko&pb=x": previewBody }),
  );
  check("iPhone app link (name + ftid) → pin from the place data", iphone.ok && near(iphone.pin, 28.41078, 45.955935) && iphone.pin.name === "Piko", JSON.stringify(iphone));
  const evilPreview = await resolveMapsText(
    "https://maps.app.goo.gl/j",
    fakeBody({ "https://maps.app.goo.gl/j": page }, { [page]: '<link href="https://evil.example/maps/preview/place?x">' }),
  );
  check("a preview link to another host is never fetched", !evilPreview.ok && evilPreview.name === "Piko" && !calls.some((c) => c.includes("evil")), JSON.stringify(evilPreview));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
