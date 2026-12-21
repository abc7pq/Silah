import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { devProbe } from "@/lib/devProbe";
import { Main, Pager } from "@/components/dash/ui";
import { configFromRow, fmtDate, passView } from "@/lib/cardModel";
import { DRAWER_FIELDS, FIELDS, type FieldDef } from "@/lib/segments";
import { merchantRfm, SEG_COLOR } from "@/lib/rfm";
import { customFieldLabels, customKeysOf, initials, loadList, pick, utmSourcesOf, type ListParams } from "@/components/customers/query";
import { FilterBar } from "@/components/customers/FilterBar";
import { CustomerTable, type TRow } from "@/components/customers/CustomerTable";
import { HeaderActions } from "@/components/customers/HeaderActions";
import { Stars } from "@/components/customers/Modal";
import { GLOSSARY_SOURCES, sourceLabel, sourceTooltip } from "@/lib/sources";
import { EmptyState } from "@/components/ui/States";

const SOURCE_FIELD_LABELS: Record<string, string> = { utmSource: "المصدر", utmMedium: "وسيط الحملة (UTM)", utmCampaign: "اسم الحملة (UTM)" };

export default async function Customers({ searchParams }: { searchParams: Promise<ListParams> }) {
  const m = await requireMerchant();
  await devProbe("customers");
  const sp = await searchParams;
  const size = [10, 20, 50, 100].includes(Number(sp.size)) ? Number(sp.size) : 10;
  // only the page shown is built as full rows; counts and badges come from the database (review 2026-12-21C, PERF-1)
  const list = await loadList(m.id, sp, { page: Number(sp.page) || 1, size });
  const pages = Math.max(1, Math.ceil(list.matched / size));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const pageRows = list.rows;

  const [installed, txCount, fb, cards, details, labels, customKeys, utmSources] = await Promise.all([
    db.customerCard.count({ where: { card: { merchantId: m.id }, installedVia: { not: "" }, status: "active" } }),
    db.transaction.count({ where: { merchantId: m.id, kind: { not: "issue" }, test: false } }), // test-mode transactions are not stats
    db.feedback.aggregate({ where: { merchantId: m.id }, _avg: { rating: true }, _count: true }),
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "asc" } }),
    db.customer.findMany({ where: { id: { in: pageRows.map((r) => r.id) } }, include: { cards: { include: { card: true }, orderBy: { createdAt: "asc" } } } }),
    customFieldLabels(m.id),
    customKeysOf(m.id),
    utmSourcesOf(m.id),
  ]);
  const byId = new Map(details.map((d) => [d.id, d]));

  // custom-field columns: every non-internal key found in Customer.extra
  const customCols = customKeys.map((k) => ({ key: k, label: labels[k] ?? k }));

  const rows: TRow[] = pageRows.map((r) => {
    const d = byId.get(r.id);
    return {
      id: r.id,
      name: r.name,
      initials: initials(r.name),
      created: fmtDate(r.createdAt),
      birthday: r.birthday,
      phone: r.phone,
      rating: r.rating,
      utm: r.utmSource,
      utmLabel: sourceLabel(r.utmSource),
      utmFull: sourceTooltip(r.utmSource, r.utmMedium, r.utmCampaign),
      device: r.device && r.device !== "—" ? r.device : "",
      via: r.installedVia,
      cards: (d?.cards ?? []).map((x) => {
        const v = passView(configFromRow(x.card), x);
        return { name: x.card.name, summary: `${v.fields[0]?.label ?? ""} ${v.fields[0]?.value ?? ""}`.trim(), removed: x.status === "removed" };
      }),
      seg: r.rfm,
      segColor: SEG_COLOR[r.rfm] ?? "#64748B",
      extra: Object.fromEntries(customKeys.map((k) => [k, r.extra[k] ?? ""])),
    };
  });

  const sourceValues = [...new Set([...utmSources, ...GLOSSARY_SOURCES])];
  const dupLabel = (v: string) => sourceValues.filter((x) => sourceLabel(x) === sourceLabel(v)).length > 1;
  const sourceOptions = sourceValues.map((v) => ({ value: v, label: dupLabel(v) ? `${sourceLabel(v)} (${v})` : sourceLabel(v) })).sort((a, b) => a.label.localeCompare(b.label, "ar"));
  const params = pick(sp);
  const rfmNames = merchantRfm(m.settings).map((s) => s.name);
  const fields: FieldDef[] = DRAWER_FIELDS.map((id) => FIELDS.find((f) => f.id === id)!)
    .filter(Boolean)
    .map((f) => (f.id === "rfm" ? { ...f, options: rfmNames.map((n) => ({ value: n, label: n })) } : f))
    .map((f) => (f.id in SOURCE_FIELD_LABELS ? { ...f, label: SOURCE_FIELD_LABELS[f.id] } : f))
    // sources: pick from the merchant's own values + the glossary ones, shown with their Arabic label
    .map((f) => (f.id === "utmSource" ? { ...f, ops: ["eq", "neq", "contains", "empty", "notEmpty"] as FieldDef["ops"], options: sourceOptions } : f));
  const qs = new URLSearchParams(params).toString();
  const avg = fb._avg.rating;
  const firstCard = cards.find((c) => c.status === "active") ?? cards[0];
  const maskExport = (() => {
    try {
      return !!JSON.parse(m.settings || "{}").exportMaskPhones;
    } catch {
      return false;
    }
  })();

  return (
    <Main>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">قاعدة العملاء</h1>
        <HeaderActions
          exportHref={`/api/customers/export${qs ? `?${qs}` : ""}`}
          exportCount={list.matched}
          maskPhones={maskExport}
          cards={cards.map((c) => ({ id: c.id, name: c.name, active: c.status === "active", status: c.status }))}
        />
      </div>
      {list.total === 0 ? (
        <EmptyState
          icon="users"
          testId="customers-empty"
          title="لا يوجد عملاء بعد"
          body={
            firstCard
              ? "يظهر هنا كل عميل يسجّل في بطاقتك. اعرض رمز QR في متجرك أو شارك رابط التسجيل ليبدأ عملاؤك بالانضمام."
              : "يظهر هنا كل عميل يسجّل في بطاقة الولاء. ابدأ بإنشاء بطاقتك الأولى ثم شارك رمزها مع عملائك."
          }
          action={firstCard ? { href: `/dashboard/cards/${firstCard.id}/kit`, label: "تنزيل رمز QR وحزمة التسويق", icon: "qr" } : { href: "/dashboard/cards/new", label: "أنشئ بطاقتك الأولى", icon: "plus" }}
        />
      ) : (
      <>
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4" data-testid="kpis">
        <div className="box"><div className="kv en">{list.total}</div><div className="kl">إجمالي العملاء</div></div>
        <div className="box"><div className="kv en">{installed}</div><div className="kl">بطاقات مثبتة</div></div>
        <div className="box"><div className="kv en">{txCount}</div><div className="kl">عمليات على البطاقات</div></div>
        <div className="box">
          <div className="kv flex items-center gap-2">
            <Stars value={avg ?? 0} size={22} />
            <span className="en text-lg">{avg ? avg.toFixed(1) : "—"}</span>
          </div>
          <div className="kl">{fb._count ? `تقييم العملاء (عدد التقييمات: ${fb._count})` : "تقييم العملاء — لا توجد تقييمات بعد"}</div>
        </div>
      </div>
      <FilterBar
        params={params}
        pills={list.pills.map((p) => ({ id: p.id, group: p.group, label: p.label, color: p.color, count: p.count }))}
        saved={list.saved.map((s) => ({ id: s.id, name: s.name, kind: s.kind, count: s.count }))}
        fields={fields}
        drawerRules={list.drawer}
        matched={list.matched}
        total={list.total}
      />
      <CustomerTable
        rows={rows}
        allIds={list.ids}
        customCols={customCols}
        cards={cards.map((c) => ({ id: c.id, name: c.name, active: c.status === "active", status: c.status }))}
        params={params}
      />
      <Pager total={list.matched} page={page} size={size} base={`/dashboard/customers${qs ? `?${qs}` : ""}`} />
      </>
      )}
    </Main>
  );
}
