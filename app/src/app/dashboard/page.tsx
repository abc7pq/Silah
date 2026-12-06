import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { PERIODS, resolveRange, riyadhToday } from "@/components/dashboard/stats";
import { PeriodBar } from "@/components/dashboard/PeriodBar";
import { DashBody, DashSkeleton } from "@/components/dashboard/DashBody";
import { currentCardId } from "@/components/dashboard/cardFilter";
import { StartHere, startHereState } from "@/components/dashboard/StartHere";
import { WeeklySummary } from "@/components/dashboard/WeeklySummary";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const range = resolveRange(sp.period, sp.from, sp.to);
  const cardId = await currentCardId(m.id);
  const [card, start] = await Promise.all([
    cardId ? db.card.findUnique({ where: { id: cardId }, select: { name: true } }) : null,
    startHereState(m),
  ]);
  const max = riyadhToday();
  return (
    <Main className="!pt-0">
      <PeriodBar key={`${range.period}${range.from}${range.to}`} periods={PERIODS} period={range.period} from={range.from} to={range.to} max={max} />
      {start && <StartHere m={m} state={start} />}
      <Suspense key={`weekly|${cardId ?? "all"}`} fallback={<div className="box mb-3.5 h-[148px] animate-pulse" aria-hidden />}>
        <WeeklySummary merchantId={m.id} cardId={cardId} />
      </Suspense>
      <Suspense key={`${range.period}|${range.from}|${range.to}|${cardId ?? "all"}`} fallback={<DashSkeleton />}>
        <DashBody merchant={{ id: m.id, plan: m.plan, settings: m.settings, trial: m.trial, trialEndsAt: m.trialEndsAt }} range={range} cardId={cardId} cardName={card?.name ?? null} />
      </Suspense>
    </Main>
  );
}
