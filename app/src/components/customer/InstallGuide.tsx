// Step illustrations for "add to home screen" (simple original inline SVG drawings, no screenshots).
const A = "#D9A441";
const FRAME = "#2A3142";
const SCREEN = "#F4F6FA";
const MUTED = "#C9D1DE";

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 100 180" className="h-[150px] w-auto" aria-hidden="true">
      <rect x="3" y="3" width="94" height="174" rx="16" fill={FRAME} />
      <rect x="8" y="8" width="84" height="164" rx="12" fill={SCREEN} />
      <rect x="38" y="12" width="24" height="6" rx="3" fill={FRAME} />
      {children}
    </svg>
  );
}

/** Fake page content (a card) so the phone reads as "your card page". */
const Page = () => (
  <g>
    <rect x="16" y="34" width="68" height="44" rx="6" fill="#0E3B43" />
    <rect x="22" y="40" width="20" height="4" rx="2" fill="#fff" opacity=".8" />
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} cx={27 + i * 11} cy="62" r="4" fill={i < 3 ? A : "#334155"} />
    ))}
    <rect x="34" y="86" width="32" height="32" rx="3" fill="#fff" stroke={MUTED} />
    <path d="M38 90h8v8h-8zM54 90h8v8h-8zM38 106h8v8h-8zM52 104h4v4h-4zM58 110h4v4h-4z" fill="#0E3B43" />
  </g>
);

const Ring = ({ cx, cy, r = 9 }: { cx: number; cy: number; r?: number }) => (
  <circle cx={cx} cy={cy} r={r} fill="none" stroke={A} strokeWidth="2.5">
    <animate attributeName="r" values={`${r};${r + 2.5};${r}`} dur="1.6s" repeatCount="indefinite" />
  </circle>
);

function IosShare() {
  return (
    <Phone>
      <Page />
      <rect x="8" y="148" width="84" height="24" fill="#E8ECF2" />
      <path d="M20 160h8M70 156h8v8h-8z" stroke="#7B8798" strokeWidth="1.6" fill="none" />
      {/* share icon: square with up arrow */}
      <path d="M45 157v-1a1 1 0 0 1 1-1h1M53 155h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-9M50 151v9M47 154l3-3 3 3" stroke="#2563EB" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <Ring cx={50} cy={158} />
    </Phone>
  );
}

function IosSheet() {
  return (
    <Phone>
      <Page />
      <rect x="8" y="78" width="84" height="94" rx="10" fill="#fff" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x="14" y={88 + i * 19} width="72" height="15" rx="4" fill={i === 2 ? "#FFF7E6" : "#F1F4F8"} />
          <rect x="20" y={93 + i * 19} width={i === 2 ? 36 : 28} height="4" rx="2" fill={i === 2 ? "#0E3B43" : MUTED} />
          {i === 2 && <path d="M74 91.5h6v7h-6zM77 93v4M75 95h4" stroke="#0E3B43" strokeWidth="1.2" fill="none" />}
        </g>
      ))}
      <Ring cx={50} cy={133.5} r={11} />
    </Phone>
  );
}

function IosAdd() {
  return (
    <Phone>
      <rect x="8" y="22" width="84" height="18" fill="#fff" />
      <rect x="14" y="28" width="16" height="5" rx="2" fill={MUTED} />
      <rect x="68" y="27" width="18" height="7" rx="3" fill="#2563EB" />
      <rect x="16" y="50" width="22" height="22" rx="6" fill="#0E3B43" />
      <circle cx="27" cy="61" r="5" fill={A} />
      <rect x="44" y="55" width="36" height="5" rx="2" fill="#0E3B43" />
      <rect x="44" y="64" width="26" height="4" rx="2" fill={MUTED} />
      <Ring cx={77} cy={30.5} r={10} />
    </Phone>
  );
}

function AndroidMenu() {
  return (
    <Phone>
      <rect x="8" y="22" width="84" height="14" fill="#fff" />
      <rect x="14" y="26" width="56" height="6" rx="3" fill="#E8ECF2" />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx="82" cy={25.5 + i * 3.5} r="1.2" fill="#334155" />
      ))}
      <Page />
      <Ring cx={82} cy={29} r={8} />
    </Phone>
  );
}

function AndroidInstall() {
  return (
    <Phone>
      <Page />
      <rect x="40" y="24" width="50" height="100" rx="6" fill="#fff" stroke="#E2E8F0" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          {i === 3 && <rect x="42" y={29 + i * 18} width="46" height="15" rx="3" fill="#FFF7E6" />}
          <rect x="47" y={34 + i * 18} width={i === 3 ? 32 : 24} height="4" rx="2" fill={i === 3 ? "#0E3B43" : MUTED} />
        </g>
      ))}
      <Ring cx={65} cy={90} r={12} />
    </Phone>
  );
}

function AndroidConfirm() {
  return (
    <Phone>
      <Page />
      <rect x="8" y="8" width="84" height="164" rx="12" fill="#000" opacity=".35" />
      <rect x="14" y="62" width="72" height="54" rx="8" fill="#fff" />
      <rect x="20" y="70" width="14" height="14" rx="4" fill="#0E3B43" />
      <circle cx="27" cy="77" r="3" fill={A} />
      <rect x="38" y="73" width="38" height="4" rx="2" fill="#0E3B43" />
      <rect x="20" y="102" width="22" height="8" rx="3" fill="#F1F4F8" />
      <rect x="56" y="102" width="24" height="8" rx="3" fill="#2563EB" />
      <Ring cx={68} cy={106} r={10} />
    </Phone>
  );
}

/** Safari's share icon (square with an arrow out of the top), drawn inline in the step text. */
export function ShareGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mx-0.5 inline-block -translate-y-px align-middle text-sky-300" data-ios-share-glyph>
      <path d="M12 3v12M8 7l4-4 4 4M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
    </svg>
  );
}

const STEPS: Record<"ios" | "android", { img: React.ReactNode; text: React.ReactNode }[]> = {
  ios: [
    {
      img: <IosShare />,
      text: (
        <>
          في Safari اضغط زر المشاركة <ShareGlyph /> (مربع يخرج منه سهم) في الشريط السفلي. إن لم تجده فاضغط «⋯» أولا.
        </>
      ),
    },
    { img: <IosSheet />, text: "مرّر القائمة للأسفل واختر «إضافة إلى الشاشة الرئيسية»." },
    { img: <IosAdd />, text: "اضغط «إضافة» في أعلى الشاشة، فتظهر أيقونة البطاقة بين تطبيقاتك وتفتح بطاقتك مباشرة." },
  ],
  android: [
    { img: <AndroidMenu />, text: "في Chrome اضغط قائمة النقاط الثلاث ⋮ في أعلى الشاشة." },
    { img: <AndroidInstall />, text: "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»." },
    { img: <AndroidConfirm />, text: "اضغط «تثبيت» للتأكيد، فتظهر البطاقة بين تطبيقاتك." },
  ],
};

export function GuideSteps({ platform }: { platform: "ios" | "android" }) {
  return (
    <ol className="space-y-3" data-guide={platform}>
      {STEPS[platform].map((s, i) => (
        <li key={i} className="flex items-center gap-3 rounded-2xl bg-white/[.06] p-3">
          <div className="shrink-0">{s.img}</div>
          <div>
            <span className="mb-1 inline-grid h-6 w-6 place-items-center rounded-full bg-amber text-[12px] font-bold text-navy">{i + 1}</span>
            <p className="text-[13.5px] leading-6 text-white/85">{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
