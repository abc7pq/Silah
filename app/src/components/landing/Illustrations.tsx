// Original Silah landing illustrations (inline SVG + CSS). Pure presentational, server- and client-safe.
import { Icon } from "@/components/Icon";
import { SAMPLE_CAFE, SAMPLE_DATE, SAMPLE_DATE_HIJRI, SAMPLE_TIME } from "@/config/samples";

/** Deterministic QR-looking pattern (decorative only, not scannable). */
export function FakeQR({ size = 96, seed = 7, color = "#0E3B43" }: { size?: number; seed?: number; color?: string }) {
  const n = 21;
  let s = seed * 7919 + 13;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  const cells: [number, number][] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!inFinder(x, y) && rnd() > 0.52) cells.push([x, y]);
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} fill={color} />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} fill={color} />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <rect x={-1} y={-1} width={23} height={23} fill="#fff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}_${y}`} x={x} y={y} width={1} height={1} fill={color} />
      ))}
      {finder(0, 0)}
      {finder(n - 7, 0)}
      {finder(0, n - 7)}
    </svg>
  );
}

/** Small realistic phone shell for illustrations. */
export function MiniPhone({
  children,
  w = 190,
  h = 360,
  className = "",
  screen = "#fff",
}: {
  children: React.ReactNode;
  w?: number;
  h?: number;
  className?: string;
  screen?: string;
}) {
  return (
    <div
      className={`relative shrink-0 rounded-[32px] bg-[#0d0f14] p-[7px] shadow-[0_24px_50px_rgba(14, 59, 67,.28),inset_0_0_0_2px_#2a2e37] ${className}`}
      style={{ width: w, height: h }}
    >
      <div className="relative h-full overflow-hidden rounded-[26px]" style={{ background: screen }}>
        <div className="absolute left-1/2 top-[7px] z-10 h-[16px] w-[58px] -translate-x-1/2 rounded-full bg-black" />
        {children}
      </div>
    </div>
  );
}

/* ---------------- tools ---------------- */

export function NotifIllo() {
  return (
    <div className="relative mx-auto flex h-[280px] w-full max-w-[360px] flex-col items-center justify-center">
      <div className="absolute inset-6 rounded-[40px] bg-gradient-to-b from-[#FDE7B8] to-[#F7C873] opacity-70 blur-2xl" />
      <div className="en relative text-[64px] font-extralight leading-none tracking-tight text-navy/85">{SAMPLE_TIME}</div>
      {/* fixed mock date (5 Dec 2026 is a Saturday); matches the wallet mock in WalletPass.tsx */}
      <div className="relative mt-1 text-[12px] text-navy/60">{SAMPLE_DATE} · {SAMPLE_DATE_HIJRI}</div>
      <div className="relative isolate mt-6 w-full px-2">
        {/* soft blurred glow behind the bubble (amber -> sky), seen through its frosted glass */}
        <div aria-hidden="true" className="absolute -inset-y-3 inset-x-0 -z-20 rounded-[28px] bg-gradient-to-l from-amber/80 via-[#E8C27A]/55 to-[#38BDF8]/55 blur-xl" />
        <div className="absolute inset-x-6 -bottom-2.5 -z-10 h-6 rounded-b-[20px] bg-white/55 shadow-sm" />
        <div className="relative flex gap-3 rounded-[20px] bg-white/90 p-3.5 shadow-[0_14px_30px_rgba(120,72,0,.18)] backdrop-blur">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-[#2B1A12] text-amber">
            <Icon name="coffee" size={22} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <b className="font-semibold text-navy">{SAMPLE_CAFE}</b>
              <span>الآن</span>
            </div>
            <p className="mt-0.5 text-[13px] leading-5 text-ink">تبقّى ختم واحد على قهوتك المجانية. نراك اليوم؟</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReviewsIllo() {
  return (
    <div className="relative mx-auto flex h-[300px] w-full max-w-[360px] items-end justify-center overflow-hidden">
      <MiniPhone w={196} h={360} className="translate-y-[70px] rotate-[-4deg]" screen="linear-gradient(160deg,#F472B6 0%,#A855F7 50%,#38BDF8 100%)">
        <div className="flex h-full flex-col items-center px-4 pt-12 text-center text-white">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/25 backdrop-blur">
            <Icon name="star" size={24} strokeWidth={2} />
          </span>
          <b className="mt-3 text-[15px]">كيف كانت زيارتك؟</b>
          <span className="mt-1 text-[11px] opacity-85">رأيك يهمّ فريق {SAMPLE_CAFE}</span>
          <div className="mt-3 flex gap-1 text-[#EDD9AC]">
            {[0, 1, 2, 3, 4].map((i) => (
              <svg key={i} viewBox="0 0 24 24" width="22" height="22" fill={i < 4 ? "currentColor" : "rgba(255,255,255,.35)"} aria-hidden="true">
                <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
              </svg>
            ))}
          </div>
          <span className="mt-4 rounded-full bg-white px-4 py-1.5 text-[11px] font-semibold text-[#7C3AED]">أرسل التقييم</span>
        </div>
      </MiniPhone>
      <div className="absolute end-2 top-6 rotate-[5deg] rounded-2xl bg-white px-3 py-2 text-[11px] shadow-lg sm:end-6">
        <b className="block text-navy">تقييم جديد ★★★★★</b>
        <span className="text-slate-500">«أفضل قهوة في الحي»</span>
      </div>
    </div>
  );
}

export function GiftIllo() {
  return (
    <div className="relative mx-auto h-[280px] w-full max-w-[360px]">
      <svg viewBox="0 0 300 280" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="gf-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#EDD9AC" />
            <stop offset="1" stopColor="#E8C27A" />
          </linearGradient>
          <linearGradient id="gf-l" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#D9A441" />
            <stop offset="1" stopColor="#E08A00" />
          </linearGradient>
          <linearGradient id="gf-r" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#B98322" />
            <stop offset="1" stopColor="#8A6416" />
          </linearGradient>
        </defs>
        <ellipse cx="150" cy="250" rx="96" ry="14" fill="#0E3B43" opacity=".14" />
        {/* box */}
        <polygon points="70,130 150,170 150,250 70,210" fill="url(#gf-l)" />
        <polygon points="150,170 230,130 230,210 150,250" fill="url(#gf-r)" />
        {/* lid */}
        <polygon points="62,118 150,162 150,178 62,134" fill="#E08A00" />
        <polygon points="150,162 238,118 238,134 150,178" fill="#8A6416" />
        <polygon points="150,74 238,118 150,162 62,118" fill="url(#gf-top)" />
        {/* ribbons */}
        <polygon points="119,93 199,133 181,142 101,102" fill="#1A4D55" />
        <polygon points="181,93 199,102 119,142 101,133" fill="#1A4D55" />
        <polygon points="101,141 119,150 119,234 101,225" fill="#145059" />
        <polygon points="181,150 199,141 199,225 181,234" fill="#0E3B43" />
        {/* bow */}
        <path d="M150 112 C 128 84, 98 88, 108 106 C 114 118, 138 116, 150 112 Z" fill="#1A4D55" />
        <path d="M150 112 C 172 84, 202 88, 192 106 C 186 118, 162 116, 150 112 Z" fill="#145059" />
        <path d="M150 112 C 136 96, 116 96, 118 104" stroke="#3B5B85" strokeWidth="2" fill="none" />
        <ellipse cx="150" cy="112" rx="9" ry="6" fill="#0E3B43" />
        <path d="M146 116 L136 138 M154 116 L166 136" stroke="#145059" strokeWidth="5" strokeLinecap="round" />
        {/* confetti */}
        <circle cx="40" cy="70" r="5" fill="#F472B6" />
        <circle cx="262" cy="60" r="4" fill="#38BDF8" />
        <rect x="248" y="170" width="9" height="9" rx="2" fill="#8B5CF6" transform="rotate(25 252 174)" />
        <rect x="36" y="180" width="8" height="8" rx="2" fill="#0E3B43" transform="rotate(-20 40 184)" />
        <circle cx="90" cy="40" r="3" fill="#0E3B43" />
        <circle cx="214" cy="36" r="3.5" fill="#F472B6" />
        <path d="M262 110 q 6 -8 12 0" stroke="#0E3B43" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <path d="M24 120 q 6 -8 12 0" stroke="#38BDF8" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      </svg>
      <div className="absolute start-2 top-3 rotate-[-6deg] rounded-xl bg-white px-3 py-1.5 text-[12px] font-semibold text-navy shadow-md">
        كل عام وأنت بخير، ريم!
      </div>
    </div>
  );
}

export function ReferralIllo() {
  return (
    <div className="relative mx-auto flex h-[300px] w-full max-w-[360px] items-end justify-center overflow-hidden">
      <MiniPhone w={200} h={360} className="translate-y-[60px]" screen="#F8FAFC">
        <div className="flex flex-col items-center px-3 pt-10 text-center">
          <b className="text-[13px] text-navy">ادع صديقك وتربحان معًا</b>
          <span className="mt-0.5 text-[10px] text-slate-500">ختمان لك، وختم ترحيبي لصديقك</span>
          <div className="mt-3 rounded-xl bg-white p-2 shadow-sm">
            <FakeQR size={96} seed={11} />
          </div>
          <div className="mt-3 flex w-full items-center gap-1 rounded-lg border border-line bg-white p-1 ps-2 text-[10px]">
            <span className="en flex-1 truncate text-start text-slate-500">silah.sa/r/NOURA24</span>
            <span className="flex items-center gap-1 rounded-md bg-navy px-2 py-1 text-white">
              <Icon name="copy" size={11} /> نسخ
            </span>
          </div>
        </div>
      </MiniPhone>
      {[
        ["share", "top-10 start-3 sm:start-8", "bg-[#22C55E]"],
        ["chat", "top-24 end-3 sm:end-8", "bg-[#0EA5E9]"],
        ["link", "top-[150px] start-6 sm:start-12", "bg-navy"],
      ].map(([ic, pos, bg]) => (
        <span key={ic} className={`absolute grid h-12 w-12 place-items-center rounded-2xl text-white shadow-lg ${pos} ${bg}`}>
          <Icon name={ic} size={22} strokeWidth={2} />
        </span>
      ))}
    </div>
  );
}

export function MapIllo() {
  return (
    <div className="relative mx-auto h-[280px] w-full max-w-[360px]">
      <svg viewBox="0 0 300 260" className="h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id="mp-clip">
            <polygon points="30,110 103,86 103,222 30,246" />
            <polygon points="103,86 176,110 176,246 103,222" />
            <polygon points="176,110 249,86 249,222 176,246" />
          </clipPath>
        </defs>
        <ellipse cx="140" cy="244" rx="120" ry="12" fill="#0E3B43" opacity=".14" />
        <polygon points="30,110 103,86 103,222 30,246" fill="#EAF5EC" />
        <polygon points="103,86 176,110 176,246 103,222" fill="#D3E9D8" />
        <polygon points="176,110 249,86 249,222 176,246" fill="#EAF5EC" />
        <g clipPath="url(#mp-clip)">
          <path d="M20 170 C 80 150, 120 200, 180 170 S 250 150, 270 160" stroke="#7DD3FC" strokeWidth="9" fill="none" />
          <path d="M60 80 L 90 260 M 20 140 L 270 120 M 150 80 L 210 260" stroke="#fff" strokeWidth="6" fill="none" />
          <path d="M60 80 L 90 260 M 20 140 L 270 120 M 150 80 L 210 260" stroke="#F8D48A" strokeWidth="2" fill="none" strokeDasharray="5 5" />
          <ellipse cx="225" cy="200" rx="22" ry="14" fill="#A7D8B0" />
          <ellipse cx="55" cy="210" rx="18" ry="10" fill="#A7D8B0" />
          <rect x="112" y="128" width="16" height="12" rx="2" fill="#CBD5E1" />
          <rect x="190" y="138" width="20" height="14" rx="2" fill="#CBD5E1" />
          <rect x="44" y="118" width="14" height="10" rx="2" fill="#CBD5E1" />
        </g>
        <polygon points="103,86 176,110 176,246 103,222" fill="#0E3B43" opacity=".06" />
        {/* pulse + pin */}
        <ellipse cx="140" cy="150" rx="34" ry="11" fill="none" stroke="#D9A441" strokeWidth="2" opacity=".55" />
        <ellipse cx="140" cy="150" rx="18" ry="6" fill="#D9A441" opacity=".35" />
        <path d="M140 150 C 140 150, 108 108, 108 84 A 32 32 0 1 1 172 84 C 172 108, 140 150, 140 150 Z" fill="#D9A441" />
        <path d="M140 150 C 140 150, 108 108, 108 84 A 32 32 0 0 1 140 52 L 140 150 Z" fill="#E8C27A" />
        <circle cx="140" cy="84" r="13" fill="#0E3B43" />
        <circle cx="140" cy="84" r="5" fill="#D9A441" />
      </svg>
      <div className="absolute end-1 top-4 rounded-xl bg-white px-3 py-1.5 text-[11px] shadow-md sm:end-4">
        <b className="block text-navy">أنت على بعد 100م</b>
        <span className="text-slate-500">مرّ علينا، قهوتك جاهزة</span>
      </div>
    </div>
  );
}

/* ---------------- steps ---------------- */

export function LaptopIllo() {
  const bars = [38, 52, 44, 66, 58, 80, 72];
  return (
    <div className="relative mx-auto w-full max-w-[420px] px-2 pt-4">
      <div className="rounded-t-[14px] bg-[#1c1f26] p-[7px] shadow-[0_20px_40px_rgba(14, 59, 67,.25)]">
        <div className="flex aspect-[16/10] overflow-hidden rounded-[5px] bg-[#F8FAFC] text-[7px] leading-tight sm:text-[8px]">
          <div className="flex w-[22%] flex-col gap-1.5 bg-navy p-1.5 text-white/80">
            <span className="mb-1 flex items-center gap-1 font-bold text-white">
              <span className="grid h-3.5 w-3.5 place-items-center rounded-[3px] bg-amber text-[7px] text-navy">ص</span>صِلة
            </span>
            {["الرئيسية", "البطاقات", "العملاء", "الرسائل", "الإعدادات"].map((t, i) => (
              <span key={t} className={`rounded-[3px] px-1 py-0.5 ${i === 1 ? "bg-white/15 text-white" : ""}`}>{t}</span>
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-1.5 p-2">
            <div className="flex items-center justify-between">
              <b className="text-[8px] text-navy sm:text-[9px]">تصميم البطاقة</b>
              <span className="rounded-[3px] bg-amber px-1.5 py-0.5 font-semibold text-navy">حفظ</span>
            </div>
            <div className="flex flex-1 gap-1.5">
              <div className="flex flex-1 flex-col gap-1 rounded-[4px] border border-line bg-white p-1.5">
                {["نوع البطاقة: أختام", "عدد الأختام: 10", "المكافأة: قهوة مجانية"].map((t) => (
                  <span key={t} className="rounded-[3px] bg-canvas px-1 py-0.5 text-slate-600">{t}</span>
                ))}
                <div className="mt-auto flex gap-1">
                  {["#2B1A12", "#0E3B43", "#D9A441", "#14532D", "#831843"].map((c) => (
                    <span key={c} className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div className="flex w-[38%] flex-col overflow-hidden rounded-[5px] bg-[#2B1A12] text-white">
                <span className="flex items-center gap-1 p-1 font-bold">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-amber" />{SAMPLE_CAFE}
                </span>
                <div className="grid grid-cols-5 gap-[2px] bg-[#4A2E20] p-1">
                  {Array.from({ length: 10 }, (_, i) => (
                    <span key={i} className={`aspect-square rounded-[2px] ${i < 6 ? "bg-amber" : "border border-white/40"}`} />
                  ))}
                </div>
                <div className="mx-auto my-1 grid h-6 w-6 place-items-center rounded-[2px] bg-white">
                  <FakeQR size={20} seed={3} />
                </div>
              </div>
            </div>
            <div className="flex h-[22%] items-end gap-1 rounded-[4px] border border-line bg-white px-1.5 pb-1 pt-1.5">
              {bars.map((b, i) => (
                <span key={i} className="flex-1 rounded-t-[2px] bg-[#5B8DD6]" style={{ height: `${b}%`, opacity: 0.55 + i * 0.06 }} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="relative mx-[-6%] h-[12px] rounded-b-[14px] bg-gradient-to-b from-[#d6dbe3] to-[#9aa3b2]">
        <span className="absolute left-1/2 top-0 h-[4px] w-[16%] -translate-x-1/2 rounded-b-md bg-[#7d8696]" />
      </div>
    </div>
  );
}

export function PosterIllo() {
  return (
    <div className="relative mx-auto flex h-[300px] w-full max-w-[360px] items-end justify-center">
      <div className="absolute bottom-[18px] h-[10px] w-[86%] rounded-full bg-[#0E3B43] opacity-15 blur-[2px]" />
      <div className="absolute bottom-[26px] h-[6px] w-[78%] rounded-full bg-gradient-to-l from-[#C9A27A] to-[#B08159]" />
      <div className="relative mb-[30px] flex flex-col items-center">
        <div className="relative w-[160px] rounded-[10px] border-[3px] border-white/80 bg-white shadow-[0_18px_34px_rgba(14, 59, 67,.25)]">
          <div className="rounded-t-[7px] bg-navy px-3 pb-3 pt-3 text-center text-white">
            <span className="mx-auto mb-1 grid h-7 w-7 place-items-center rounded-[7px] bg-amber text-[15px] font-bold text-navy">ص</span>
            <b className="block text-[13px] leading-5">امسح واحصل على بطاقتك</b>
            <span className="text-[10px] text-white/70">بدون تطبيق • ثوان فقط</span>
          </div>
          <div className="flex flex-col items-center px-3 py-3">
            <FakeQR size={92} seed={29} />
            <span className="mt-2 rounded-full bg-amber-soft px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">القهوة السادسة علينا</span>
          </div>
        </div>
        <div className="h-[8px] w-[120px] rounded-b-md bg-gradient-to-b from-[#cbd5e1] to-[#94a3b8]" />
      </div>
      <svg viewBox="0 0 60 70" className="absolute bottom-[30px] end-4 w-[54px] sm:end-10" aria-hidden="true">
        <path d="M8 22 h36 l-4 40 a6 6 0 0 1 -6 5 h-16 a6 6 0 0 1 -6 -5z" fill="#fff" stroke="#E2E8F0" />
        <rect x="8" y="34" width="36" height="12" fill="#D9A441" />
        <path d="M44 28 h5 a7 7 0 0 1 0 14 h-5" stroke="#E2E8F0" strokeWidth="3" fill="none" />
        <path d="M20 6 q4 5 0 10 M28 4 q4 5 0 10" stroke="#94A3B8" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function SignupIllo() {
  return (
    <div className="relative mx-auto flex h-[300px] w-full max-w-[360px] items-end justify-center overflow-hidden">
      <MiniPhone w={200} h={360} className="translate-y-[64px]" screen="#F8FAFC">
        <div className="px-3 pt-9">
          <div className="overflow-hidden rounded-xl bg-[#2B1A12] text-white">
            <div className="flex items-center gap-1.5 p-2 text-[11px] font-bold">
              <span className="grid h-4 w-4 place-items-center rounded-[4px] bg-amber text-navy">
                <Icon name="coffee" size={10} strokeWidth={2.2} />
              </span>
              {SAMPLE_CAFE}
            </div>
            <div className="h-9 bg-[url('/samples/coffee.svg')] bg-cover bg-center" />
          </div>
          <div className="mt-2 space-y-1.5 text-[10px]">
            {[
              ["الاسم", "نورة"],
              ["الجوال", "05x xxx xx12"],
              ["تاريخ الميلاد", "12 / 03"],
            ].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-line bg-white px-2 py-1.5">
                <span className="block text-[8.5px] text-slate-600">{l}</span>
                <span className="text-ink">{v}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-lg bg-amber py-2 text-center text-[11px] font-bold text-navy">احصل على البطاقة</div>
        </div>
      </MiniPhone>
      <div className="absolute end-2 top-8 flex items-center gap-1.5 rounded-full bg-navy px-3 py-1.5 text-[12px] font-semibold text-white shadow-lg sm:end-8">
        <Icon name="clock" size={14} /> <span className="en">0:24</span>
      </div>
      <div className="absolute start-2 top-24 flex items-center gap-1.5 rounded-2xl bg-white px-3 py-2 text-[11px] shadow-lg sm:start-6">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-ok text-white">
          <Icon name="check" size={12} strokeWidth={2.6} />
        </span>
        أُضيفت إلى المحفظة
      </div>
    </div>
  );
}

export function ScannerIllo() {
  return (
    <div className="relative mx-auto flex h-[320px] w-full max-w-[360px] items-end justify-center overflow-hidden">
      <MiniPhone w={210} h={380} className="translate-y-[50px]" screen="#fff">
        <div className="px-3 pt-8 text-[10px]">
          <div className="flex items-center justify-between">
            <b className="text-[12px] text-navy">نورة العتيبي</b>
            <span className="rounded-full bg-ok-soft px-1.5 py-0.5 text-[9px] font-semibold text-ok">بطاقة نشطة</span>
          </div>
          <div className="mt-1.5 grid grid-cols-5 gap-1 rounded-lg bg-[url('/samples/coffee.svg')] bg-cover bg-center p-1.5">
            {Array.from({ length: 5 }, (_, i) => (
              <span
                key={i}
                className={`grid aspect-square place-items-center rounded-[28%] border ${i < 3 ? "border-white bg-white/90 text-amber" : "border-white/60 bg-white/15 text-white/80"}`}
              >
                <Icon name="coffee" size={11} strokeWidth={2} />
              </span>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 rounded-lg bg-canvas p-0.5 text-center text-[10px]">
            <span className="rounded-md bg-white py-1 font-semibold text-navy shadow-sm">إضافة</span>
            <span className="py-1 text-slate-500">استبدال</span>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl border border-line px-1.5 py-1">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-canvas text-navy">
              <Icon name="minus" size={14} strokeWidth={2.4} />
            </span>
            <b className="en text-[20px] text-navy">2</b>
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-canvas text-navy">
              <Icon name="plus" size={14} strokeWidth={2.4} />
            </span>
          </div>
          <div className="mt-2 rounded-xl bg-navy py-2 text-center text-[11px] font-bold text-white">أضف أختامًا</div>
          <div className="mt-2 divide-y divide-line rounded-lg border border-line">
            {[
              ["الأختام", "3 من 5"],
              ["المكافآت المتاحة", "1"],
              ["آخر زيارة", "اليوم"],
            ].map(([l, v]) => (
              <div key={l} className="flex justify-between px-2 py-1">
                <span className="text-slate-500">{l}</span>
                <b className="text-navy">{v}</b>
              </div>
            ))}
          </div>
        </div>
      </MiniPhone>
    </div>
  );
}

export function CrmIllo() {
  const rows = [
    ["ن", "نورة العتيبي", "8", "اليوم", "bg-[#F472B6]", "نشط"],
    ["ف", "فهد القحطاني", "3", "أمس", "bg-[#38BDF8]", "نشط"],
    ["ر", "ريم الشهري", "10", "قبل 3 أيام", "bg-[#8B5CF6]", "مكافأة"],
    ["خ", "خالد الدوسري", "1", "قبل أسبوعين", "bg-[#D9A441]", "خامل"],
  ];
  return (
    <div className="relative mx-auto w-full max-w-[440px] py-4">
      <div className="overflow-hidden rounded-[18px] bg-white shadow-[0_20px_40px_rgba(14, 59, 67,.18)]">
        <div className="flex items-center gap-2 border-b border-line p-3">
          <b className="text-[13px] text-navy">العملاء</b>
          <span className="en rounded-full bg-canvas px-2 py-0.5 text-[10px] text-slate-600">1,284</span>
          <span className="ms-auto flex w-[42%] items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] text-slate-400">
            <Icon name="search" size={11} /> بحث بالاسم أو الجوال
          </span>
        </div>
        <div className="flex gap-1.5 px-3 pt-2.5 text-[10px]">
          {["الكل", "نشط", "قريب من المكافأة", "خامل"].map((c, i) => (
            <span key={c} className={`whitespace-nowrap rounded-full px-2 py-0.5 ${i === 0 ? "bg-navy text-white" : "bg-canvas text-slate-600"}`}>{c}</span>
          ))}
        </div>
        <div className="p-3 pt-2">
          <div className="grid grid-cols-[1fr_44px_64px_56px] gap-2 border-b border-line pb-1.5 text-[9.5px] text-slate-600">
            <span>العميل</span>
            <span>الأختام</span>
            <span>آخر زيارة</span>
            <span>الحالة</span>
          </div>
          {rows.map(([a, n, s, d, c, st]) => (
            <div key={n} className="grid grid-cols-[1fr_44px_64px_56px] items-center gap-2 border-b border-line py-1.5 text-[10.5px] last:border-b-0">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-bold text-white ${c}`}>{a}</span>
                <span className="truncate text-ink">{n}</span>
              </span>
              <b className="en text-navy">{s}</b>
              <span className="truncate text-slate-500">{d}</span>
              <span
                className={`w-fit rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                  st === "خامل" ? "bg-canvas text-slate-600" : st === "مكافأة" ? "bg-amber-soft text-amber-800" : "bg-ok-soft text-ok"
                }`}
              >
                {st}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute -bottom-1 end-3 flex items-center gap-1.5 rounded-xl bg-navy px-3 py-2 text-[11px] text-white shadow-lg">
        <Icon name="download" size={13} /> تصدير Excel
      </div>
    </div>
  );
}

/* ---------------- trust band: six sample merchant cards (brand v2) ---------------- */

/** Product benefits listed beside the cards (icon names from components/Icon). */
export const TRUST_BENEFITS: { icon: string; label: React.ReactNode }[] = [
  {
    icon: "wallet",
    // the Latin names stay whole: a narrow cell must not break «Apple» away from «داخل» or split «Google Wallet»
    label: (
      <>
        <span className="nw">داخل Apple</span> <span className="nw">وGoogle Wallet</span> بدون تطبيق
      </>
    ),
  },
  { icon: "qr", label: "مسح بثوان عند الكاشير" },
  { icon: "bell", label: "إشعارات ذكية تعيد العميل" },
  { icon: "coin", label: "مكافآت تحمي هامش ربحك" },
  { icon: "chart", label: "تقارير بزيارات عملائك" },
  { icon: "clock", label: "جاهزة خلال دقائق" },
];

type TrustBody =
  | { kind: "stamps"; total: number; filled: number; reward: string }
  | { kind: "points"; points: string; goal: string; target: string; pct: number }
  | { kind: "member"; tier: string; perk: string };
type TrustCard = { k: string; name: string; mono: string; type: string; city: string; tone: "sand" | "gold" | "sea" | "white" | "deep" | "cream"; body: TrustBody };

// Sample merchants (invented names). DOM order = grid order: odd = column A (right in RTL), even = column B.
const TRUST_CARDS: TrustCard[] = [
  { k: "cafe", name: "قهوة الواحة", mono: "و", type: "مقهى", city: "الرياض", tone: "sand", body: { kind: "stamps", total: 10, filled: 7, reward: "القهوة العاشرة مجانًا" } },
  { k: "salon", name: "صالون لمسة", mono: "ل", type: "صالون", city: "الدمام", tone: "sea", body: { kind: "stamps", total: 5, filled: 3, reward: "قصة مجانية" } },
  { k: "bakery", name: "مخبز السنابل", mono: "س", type: "مخبز", city: "جدة", tone: "gold", body: { kind: "stamps", total: 6, filled: 4, reward: "كرواسون مجاني" } },
  { k: "flowers", name: "ورد الياسمين", mono: "ي", type: "متجر ورد", city: "أبها", tone: "deep", body: { kind: "stamps", total: 8, filled: 6, reward: "باقة ورد مجانية" } },
  { k: "gym", name: "نادي النخبة", mono: "ن", type: "نادي رياضي", city: "المدينة", tone: "white", body: { kind: "points", points: "1,250", target: "2,000", goal: "شهر اشتراك مجاني", pct: 62.5 } },
  { k: "food", name: "مطعم السفرة", mono: "س", type: "مطعم", city: "تبوك", tone: "cream", body: { kind: "member", tier: "عضو ذهبي", perk: "خصم 15٪ على كل طلب" } },
];

function TrustCardBody({ b }: { b: TrustBody }) {
  if (b.kind === "stamps")
    return (
      <>
        <div className="tc-dots" style={{ gridTemplateColumns: `repeat(${b.total > 6 ? Math.ceil(b.total / 2) : b.total}, max-content)` }}>
          {Array.from({ length: b.total }, (_, j) => (
            <i key={j} className={j < b.filled ? "on" : undefined} />
          ))}
        </div>
        <div className="tc-foot">
          <span>
            <Icon name="gift" size={12} strokeWidth={2} /> {b.reward}
          </span>
          <span className="en">
            {b.filled}/{b.total}
          </span>
        </div>
      </>
    );
  if (b.kind === "points")
    return (
      <>
        <div className="tc-points">
          <b className="en">{b.points}</b> نقطة
          <span className="tc-bar">
            <span style={{ width: `${b.pct}%` }} />
          </span>
        </div>
        <div className="tc-foot">
          <span>
            <Icon name="gift" size={12} strokeWidth={2} /> {b.goal}
          </span>
          <span className="en">{b.target}</span>
        </div>
      </>
    );
  return (
    <>
      <div className="tc-member">
        <span className="tc-tier">
          <Icon name="crown" size={13} strokeWidth={2} /> {b.tier}
        </span>
      </div>
      <div className="tc-foot">
        <span>
          <Icon name="pct" size={12} strokeWidth={2} /> {b.perk}
        </span>
      </div>
    </>
  );
}

/** Decorative (aria-hidden): the heading, text and benefits beside it carry the meaning. */
export function TrustCards() {
  return (
    <div className="tc-cluster" aria-hidden="true">
      {TRUST_CARDS.map((c, i) => (
        <div key={c.k} className="tc-slot reveal" style={{ transitionDelay: `${100 + i * 90}ms` }}>
          <div className={`tc-card tc-${c.tone}`} data-k={c.k}>
            <div className="tc-top">
              <span className="tc-mono">{c.mono}</span>
              <span className="tc-id">
                <b>{c.name}</b>
                <small>{c.type}</small>
              </span>
              <span className="tc-city">{c.city}</span>
            </div>
            <TrustCardBody b={c.body} />
          </div>
        </div>
      ))}
    </div>
  );
}
