// Messaging providers stored in Merchant.settings.services (JSON). Pure, client + server safe.
// Our test providers are saved as services.test_sms / services.test_email = { connected, kind, test, sender, balance, connectedAt }.
// Providers connected elsewhere (Settings > Services) are detected by `kind` or by their key name.
export type Channel = "sms" | "email";
export type ProviderInfo = { key: string; name: string; sender: string; balance: number | null; test: boolean };
export type Providers = { sms: ProviderInfo | null; email: ProviderInfo | null };

type Svc = { connected?: boolean; kind?: string; test?: boolean; sender?: string; balance?: number; name?: string };

export function parseSettings(json: string | null | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(json || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function kindOf(key: string, s: Svc): Channel | null {
  if (s.kind === "sms" || s.kind === "email") return s.kind;
  if (/sms|twilio|unifonic|msegat|taqnyat/i.test(key)) return "sms";
  if (/mail|smtp|resend|sendgrid|ses/i.test(key)) return "email";
  return null;
}

export function providersOf(settingsJson: string | null | undefined): Providers {
  const services = (parseSettings(settingsJson).services ?? {}) as Record<string, Svc>;
  const out: Providers = { sms: null, email: null };
  for (const [key, s] of Object.entries(services)) {
    if (!s || !s.connected) continue;
    const k = kindOf(key, s);
    if (!k || out[k]) continue;
    out[k] = {
      key,
      name: s.name || (s.test ? (k === "sms" ? "مزود SMS تجريبي" : "مزود بريد تجريبي") : key),
      sender: s.sender || "",
      balance: typeof s.balance === "number" ? s.balance : null,
      test: !!s.test,
    };
  }
  return out;
}
