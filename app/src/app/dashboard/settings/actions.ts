"use server";

import { revalidatePath } from "next/cache";
import { isPublicHttpsUrl } from "@/lib/publicHttps";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { logSend } from "@/lib/outbox";
import { WEBHOOK_EVENTS } from "./webhooks/events";

const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").trim().slice(0, max);

async function mergeSettings(merchantId: string, patch: Record<string, unknown>) {
  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  let cur: Record<string, unknown> = {};
  try {
    cur = JSON.parse(m.settings || "{}");
  } catch {}
  await db.merchant.update({ where: { id: merchantId }, data: { settings: JSON.stringify({ ...cur, ...patch }) } });
}

export async function webhookOp(fd: FormData) {
  const m = await requireMerchant();
  const op = str(fd, "op");
  const id = str(fd, "id");
  const back = "/dashboard/settings/webhooks";
  if (op === "create") {
    const url = str(fd, "url");
    // https and a public address only (QA 2026-12-08 R7): a webhook must never reach this server or a private network
    if (!isPublicHttpsUrl(url)) redirect(`${back}?error=url`);
    if ((await db.webhook.count({ where: { merchantId: m.id } })) >= 10) redirect(`${back}?error=limit`);
    await db.webhook.create({ data: { merchantId: m.id, url } });
    revalidatePath(back);
    redirect(`${back}?saved=created`);
  }
  const hook = id ? await db.webhook.findFirst({ where: { id, merchantId: m.id } }) : null;
  if (!hook) redirect(`${back}?error=missing`);
  if (op === "delete") {
    await db.webhook.delete({ where: { id: hook.id } });
    revalidatePath(back);
    redirect(`${back}?saved=deleted`);
  }
  if (op === "toggle") {
    await db.webhook.update({ where: { id: hook.id }, data: { status: hook.status === "active" ? "paused" : "active" } });
    revalidatePath(back);
    redirect(`${back}?saved=toggled`);
  }
  if (op === "test") {
    const payload = {
      event: "test.ping",
      sentAt: new Date().toISOString(),
      merchant: { id: m.id, name: m.companyName },
      data: { message: "طلب اختبار من صِلة" },
    };
    await logSend({ merchantId: m.id, channel: "http", to: hook.url, subject: "POST test.ping", body: JSON.stringify(payload), source: `webhook:${hook.id}` });
    await db.webhook.update({ where: { id: hook.id }, data: { events: hook.events + 1 } });
    revalidatePath(back);
    redirect(`${back}?saved=test`);
  }
  redirect(back);
}

export async function saveWebhookEvents(fd: FormData) {
  const m = await requireMerchant();
  const events = WEBHOOK_EVENTS.map(([k]) => k).filter((k) => fd.get(k) === "on");
  await mergeSettings(m.id, { webhookEvents: events });
  revalidatePath("/dashboard/settings/webhooks");
  redirect("/dashboard/settings/webhooks?saved=events");
}

