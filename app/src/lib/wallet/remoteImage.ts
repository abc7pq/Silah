// Remote images for pass rendering (merchant logos / strip pictures given as an https URL). The URL comes from a card
// design, i.e. from a merchant, and the fetch runs on anonymous requests (/api/wallet/img, pass downloads), so it is
// treated as hostile input (SSRF):
//  - https only, default port only, no credentials in the URL;
//  - the host name is resolved once and EVERY resolved address must be public (no loopback, private, link-local /
//    cloud metadata, CGNAT, multicast, reserved, IPv4-mapped / NAT64 forms of those); the connection is pinned to the
//    checked address (no DNS-rebinding window between the check and the connect);
//  - redirects are followed by hand, at most 3, and each hop goes through the same checks;
//  - image content types only, at most 2 MB (streamed: a missing or lying content-length cannot exceed it), 8 s overall.
import { lookup } from "dns/promises";
import { request } from "https";
import { BlockList, isIP } from "net";

export const REMOTE_MAX_BYTES = 2 * 1024 * 1024;
export const REMOTE_TIMEOUT_MS = 8000;
export const REMOTE_MAX_REDIRECTS = 3;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128], ["::1", 128], ["100::", 64], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const)
  blocked.addSubnet(net, bits, "ipv6");

/** An embedded IPv4 address (IPv4-mapped ::ffff:a.b.c.d, IPv4-compatible ::a.b.c.d, NAT64 64:ff9b::/96), else null. */
function embeddedV4(ip6: string): string | null {
  const low = ip6.toLowerCase();
  const dotted = /^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(low);
  if (dotted) return dotted[1];
  const hex = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(low);
  if (hex) {
    const a = parseInt(hex[1], 16), b = parseInt(hex[2], 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  return null;
}

/** True for every address a server-side fetch must never reach. Unknown / unparsable input counts as blocked. */
export function isBlockedAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return blocked.check(ip, "ipv4");
  if (v === 6) {
    const v4 = embeddedV4(ip);
    if (v4) return isBlockedAddress(v4);
    return blocked.check(ip, "ipv6");
  }
  return true;
}

export type RemoteGuard = {
  /** address filter (tests swap it to reach a local server) */
  isBlocked: (ip: string) => boolean;
  /** allowed ports; null = any (tests) */
  ports: number[] | null;
  /** TLS certificate verification (tests use a self-signed local server) */
  rejectUnauthorized: boolean;
};
export const DEFAULT_GUARD: RemoteGuard = { isBlocked: isBlockedAddress, ports: [443], rejectUnauthorized: true };

/** Parse + vet a URL (scheme, port, credentials). Returns null when it must not be fetched. */
function vetUrl(raw: string, guard: RemoteGuard): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname) return null;
  const port = u.port ? Number(u.port) : 443;
  if (guard.ports && !guard.ports.includes(port)) return null;
  return u;
}

/** Resolve a host and return one checked address (all resolved addresses must pass, so a mixed answer is refused). */
async function safeAddress(host: string, guard: RemoteGuard): Promise<{ address: string; family: number } | null> {
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (isIP(bare)) return guard.isBlocked(bare) ? null : { address: bare, family: isIP(bare) };
  const list = await lookup(bare, { all: true, verbatim: true });
  if (!list.length || list.some((a) => guard.isBlocked(a.address))) return null;
  return list[0];
}

type Hop = { status: number; location?: string; body?: Buffer };

/** One GET to a pinned address; resolves with the redirect target or the (capped) body. */
function getOnce(u: URL, addr: { address: string; family: number }, guard: RemoteGuard, deadline: number): Promise<Hop | null> {
  return new Promise((resolve) => {
    const left = deadline - Date.now();
    if (left <= 0) return resolve(null);
    let done = false;
    const finish = (v: Hop | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const req = request(
      {
        host: addr.address,
        family: addr.family,
        port: u.port ? Number(u.port) : 443,
        path: u.pathname + u.search,
        method: "GET",
        servername: isIP(u.hostname.replace(/^\[|\]$/g, "")) ? undefined : u.hostname,
        headers: { host: u.host, accept: "image/*", "user-agent": "SilahPassImages/1.0" },
        rejectUnauthorized: guard.rejectUnauthorized,
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          return finish({ status, location: String(res.headers.location ?? "") });
        }
        const type = String(res.headers["content-type"] ?? "");
        if (status !== 200 || !/^image\//i.test(type) || Number(res.headers["content-length"] ?? 0) > REMOTE_MAX_BYTES) {
          res.destroy();
          return finish(null);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > REMOTE_MAX_BYTES) {
            res.destroy();
            return finish(null);
          }
          chunks.push(c);
        });
        res.on("end", () => finish({ status, body: Buffer.concat(chunks) }));
        res.on("error", () => finish(null));
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      finish(null);
    }, left);
    req.on("error", () => finish(null));
    req.end();
  });
}

/** Fetch a remote image under the rules above; null when refused, failed, too big, too slow or not an image. */
export async function fetchRemoteImage(raw: string, guard: RemoteGuard = DEFAULT_GUARD): Promise<Buffer | null> {
  const deadline = Date.now() + REMOTE_TIMEOUT_MS;
  let url = raw;
  for (let hop = 0; hop <= REMOTE_MAX_REDIRECTS; hop++) {
    const u = vetUrl(url, guard);
    if (!u) return null;
    let addr: { address: string; family: number } | null;
    try {
      addr = await safeAddress(u.hostname, guard);
    } catch {
      return null;
    }
    if (!addr) return null;
    const r = await getOnce(u, addr, guard, deadline);
    if (!r) return null;
    if (r.body) return r.body;
    if (!r.location) return null;
    try {
      url = new URL(r.location, u).toString();
    } catch {
      return null;
    }
  }
  return null;
}
