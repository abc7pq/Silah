# Landing spec (صِلة)

Card-sample imagery: we DESIGN our own photo-style images (rich illustrated/gradient SVG scenes per business type: spa, coffee, barber, flowers, restaurant, gym, beauty, bakery) saved in `app/public/samples/`. Never use the reference site's images, logos or text.

## Hero
- Big bold 2-line headline + lighter subline ("حوّل زوّارك إلى عملاء دائمين / ببطاقات ولاء رقمية").
- Wide rounded primary button "ابدأ مجاناً" (amber gradient) beside a round circular "تجربة" demo button. Under them, small grey line: "تجربة مجانية 14 يوم. بدون بطاقة ائتمان."
- Large realistic iPhone frame (black bezel, dynamic island, status bar 21:17, "تم" and a "..." circle at top) showing a wallet pass: bold display business name (sample brand e.g. "قهوة نيو"); row of 5 rounded-square stamp tiles (filled = coffee cup icon, empty = grey ghost cup) with a small reward label ("السادسة علينا" + cup); two labelled fields "أختام حتى المكافأة: 3 أختام" and "المكافآت المتاحة: 0"; white barcode/QR box at bottom with "اضغط ••• للتفاصيل".
- Under the phone: segmented tabs "iPhone" | "أندرويد مع Google Wallet" | "أندرويد مع تطبيق" (scrollable on mobile); switching changes the phone mockup to Android/Google Wallet pass style.

## Card types showcase (coloured section background, soft navy/blue tint)
- Vertical stack of large white cards (radius ~32px), one per type: Stamps, Reward points, Discount, Cashback, Membership, Gift, Coupon, Multipass.
- Each: phone frame with that type's wallet pass, a photo-style image strip behind the stamps, stamps as translucent white tiles with outline icons over it. Under the phone: type name large on the right (RTL); black pill "جرّبها" above a black circular "+" on the left. "+" expands a short description; "جرّبها" opens the customer issue page of a seeded demo card of that type.

## Sticky bottom bar
- Dark rounded floating bar fixed at bottom on mobile: "احصل على بطاقتك الأولى مجهّزة من خبرائنا مجاناً" opening a lead-form modal (store leads in DB).

## General
- Mobile-first; desktop shows the showcase as a 2-column grid. Smooth scroll, subtle fade-in on scroll, sticky header.

---

# v2: full public-site tour + effects (replaces/extends the spec above)
Copy rules unchanged: Silah brand + our own Arabic copy, own designed images, no reference logos/images/text, and no real third-party brand logos (fictional cards in the wallet stack).

## Section order (mirror exactly)
1. Thin top promo bar (brand colour, white text, link "سجّل الآن"): "اجمع 30 عضو خلال تجربتك المجانية واحصل على شهر إضافي مجاناً".
2. Header (sticky, light grey): logo right, nav المنتج / الأسعار / تجربة / الأسئلة; left: "دخول" link + outlined rounded "جرّبه مجاناً" button.
3. Hero (centered): grey eyebrow "برنامج ولاء رقمي", huge 2-line bold headline, two stat columns "حتى 2x الاحتفاظ بالعملاء" / "حتى 30% الإيرادات" with gradient-text numbers (pink→purple, purple→sky), then CTA row (wide rect button + round "تجربة" circle) + trial line, then big iPhone.
4. Hero phone effect: Wallet-style STACK of many fictional cards (bank/store/airline/cafe). On scroll, stack slides up and the Silah sample coffee stamp card comes forward and opens fully (scroll-linked; phone pinned/sticky during sequence).
5. Device tabs under phone: iPhone | أندرويد مع Google Wallet | أندرويد بدون Google Wallet (white active segment, blue inactive; active slides 0.3s; switches pass style).
6. Card types: big white headline + faded subline on coloured bg; 2-col grid (1 col mobile) of large rounded cards (radius ~28px, bg #F1F6FB). Each: phone with photo-strip pass, title bottom-right, black pill "جرّبها" + black circle "+". "+" swaps the face to details (title, 3 bullets with outlined circle-check icons, centered dark "جرّبها") and "+" becomes "×" (cross-fade 0.3s). "جرّبها" opens a modal with "ثبّت البطاقة" for that demo type (links to the issue page).
7. Trust band: white-outlined rounded box, text "موثوق من أعمال محلية في ..." + white map illustration.
8. Tools: headline "كافئ عملاءك. واحصد المكافأة." then one full-width rounded card per tool: dark headline with key words in amber accent, 3D-style illustration opposite, "+" bottom corner expands details: push notifications (notification bubble), reviews (phone with gradient), birthday (3D gift), referral (phone with QR + share icons + copy link), geo notifications (3D folded map with pin).
9. Pricing (round 20, one plan): "باقة واحدة. كل شيء." + subline, segmented شهري/سنوي toggle (yearly first, «وفّر 40%»), ONE card «الباقة الكاملة»: 69.99 ر.س شهريًا / 499.99 ر.س سنويًا (≈ 41.67 a month), «ابدأ تجربتك المجانية», trial line, the list of everything included (ticks), then «تدير سلسلة كبيرة؟ تواصل معنا». Prices from config. FAQ has «كم السعر؟».
10. How to start: headline + subline "جهّز برنامج ولائك في 15 دقيقة" + "شاهد فيديو التجربة"; step cards like tools: إنشاء بطاقة (laptop mockup of our dashboard), اطبع رمز QR (table-stand poster), سجّل العملاء في أقل من 30 ثانية, امسح بطاقات العملاء (phone: stamps strip, إضافة/استبدال segmented, − 2 + stepper, dark "أضف أختام" button, stats rows), أدر قاعدة عملائك (CRM).
11. FAQ accordion: rows separated by thin white lines, bold white question, white circle "+"; opens max-height+opacity 0.3s cubic-bezier(0.19,1,0.22,1).
12. Final CTA: black section, "الولاء متاح للجميع", outline phone containing "ابدأ مجاناً." + brand "سجّل مجاناً" button.
13. Footer light grey: copyright + address, links (الخصوصية، الشروط، حماية البيانات), payment badges centered.
14. Mobile only: sticky dark floating bar "احصل على بطاقتك الأولى مجهّزة من خبرائنا مجاناً" (lead form modal).

## Effects
- SIGNATURE: whole page background colour changes per section on scroll: body { transition: background-color 1s linear }; IntersectionObserver sets body bg from each section's data-bg when it crosses mid-viewport. Silah sequence: #F8FAFC → #DCE7F5 → #5B8DD6 → navy-tinted slate → #F5E6C8 → #F59E0B → #E0A82E → #6FBF73 → #4FB3C8 → #6C8EAD → #C2414F → #0B192C. Section headings white on coloured bgs; sublines semi-transparent white. Cards inside sections use a pale tint of the current bg.
- Reveal: headings/cards opacity 0→1 + translateY(40px→0), transition opacity, transform 1s cubic-bezier(0.19,1,0.22,1), on viewport enter.
- "+" toggles: face cross-fade 0.3s ease-in-out, icon rotates + → ×.
- Buttons/links: background-color/color/border-color 0.2s ease-in-out on hover; cards "all 0.3s ease" slight lift/shadow on hover.
- Respect prefers-reduced-motion.
