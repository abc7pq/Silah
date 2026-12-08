/**
 * Is this an address Silah may call on a merchant's behalf (outgoing webhooks, the automation «HTTP» step)? https only,
 * no user:password, and never this server or a private network: localhost, *.local / *.internal names, and IP literals
 * in loopback, private, link-local (incl. the cloud metadata 169.254.169.254), CGNAT, multicast or IPv6 ULA ranges
 * (QA 2026-12-08 R7). Pure, so the form check and a future sender share it.
 *
 * A hostname can still RESOLVE to a private address: when real delivery ships, the sender must resolve the name, check
 * every address again with isPrivateIp(), connect to that checked address, and not follow redirects.
 */
export function isPublicHttpsUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(String(raw ?? "").trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || /\.(localhost|local|internal|lan|home|corp)$/.test(host)) return false;
  if (isIpLiteral(host)) return !isPrivateIp(host);
  return host.includes(".") && /^[a-z0-9.-]+$/.test(host);
}

function isIpLiteral(h: string) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":");
}

export function isPrivateIp(ip: string): boolean {
  let h = ip.toLowerCase().replace(/^\[|\]$/g, "");
  // IPv4-mapped IPv6 as the URL parser writes it: [::ffff:127.0.0.1] → ::ffff:7f00:1
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
  if (mapped) {
    const [hi, lo] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
    h = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h.replace(/^::ffff:/, ""));
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if ([a, b, Number(v4[3]), Number(v4[4])].some((n) => n > 255)) return true;
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (h.includes(":")) return h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h);
  return true; // not an IP we understand: treat as unsafe
}
