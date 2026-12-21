# Silah Arabic glossary (مسرد المصطلحات)

One word per idea, everywhere: dashboard, customers, messages, scanner, customer pages, templates, default pushes, emails/SMS, automations and the landing page. If a screen needs a term that is not here, add it here first.

## People and revenue

| Concept | Use | Do not use |
| --- | --- | --- |
| Wallet pass (Apple / Google) | **البطاقة** («البطاقة في Apple Wallet»، «أُلغيت البطاقة») | الجواز، الباس، التذكرة (a Saudi reader hears «جواز» as passport; internal docs may say "pass") |
| Customer (has a card) | **العميل / العملاء** | العضو، الأعضاء، حامل البطاقة (except on membership cards: «العضوية» for the card itself) |
| A person vs a card (QA 2026-12-20 SIL-04): «إجمالي العملاء» counts people (two cards = one person); visits, «العملاء الجدد» and the revenue parts are counted **per card** | say **«على البطاقة نفسها»** in a hint that counts per card, and **«أشخاص»** where people are counted | mixing the two in one tile row without a hint |
| Customer with 2+ visits | **العملاء العائدون** (singular: عميل عائد) | العملاء المتكررون، الأعضاء المتكررون |
| A card whose first visit is in the period (per card, not per person) | **العملاء الجدد** («أول زيارة على البطاقة نفسها») | الأعضاء الجدد |
| Customer who joined through another customer's link | **الإحالات** (a customer: عميل بالإحالة) | أعضاء الإحالة، عملاء الإحالة |
| Revenue from returning customers (their 2nd+ visit, not referred) | **إيرادات العملاء العائدين** | إيرادات الأعضاء المتكررين، إيرادات الولاء (for this part alone) |
| Revenue from referred customers (every purchase they make) | **إيرادات الإحالات** | إيرادات الإحالة، إيرادات أعضاء الإحالة |
| Revenue from returning customers + referrals | **إيرادات الولاء** = إيرادات العملاء العائدين + إيرادات الإحالات | الإيرادات المضافة، إيرادات الأعضاء المتكررين |
| Revenue from new customers (first visit, not referred) | **إيرادات العملاء الجدد** | إيرادات الأعضاء الجدد |
| All revenue recorded through Silah | **إجمالي الإيرادات** = إيرادات الولاء + إيرادات العملاء الجدد (the three parts never overlap) | الإيرادات الإجمالية |
| Return on investment | **العائد على الاستثمار** = إيرادات الولاء ÷ تكلفة الاشتراك للفترة | ROI (English) in UI text |
| Plan cost used for ROI during the free trial | **الاستثمار المتوقع بعد التجربة** (the plan price, with one line saying nothing is paid during the trial and until when it runs) | «الاستثمار (باقة الأعمال)» alone during a trial; ROI on a cost of 0 |
| Visits, counted per card | **زيارات العملاء الجدد** / **زيارات العملاء العائدين** / **زيارات العملاء بالإحالة** (hints say «على البطاقة») | زيارات جديدة، زيارات متكررة، زيارات أعضاء الإحالة |
| Cards issued in the period (not the same as first visits) | **عملاء انضموا خلال الفترة** | أعضاء جدد خلال الفترة |
| Customer with 2+ visits whose last visit was 14–35 days ago | **على وشك الانقطاع** | عملاء خاملون (that is the RFM segment «خامل») |
| Weekly insights card on the dashboard | **ملخص الأسبوع** (آخر 7 أيام مقارنة بالأسبوع الذي قبلها) | |
| Customer lifetime value | **القيمة الدائمة للعميل** | CLV in UI text |

## Activity

| Concept | Use |
| --- | --- |
| Visit / transaction | **زيارة** (count shown to merchants) / **عملية** (one scanner action) |
| Stamp / add a stamp | **ختم** (two: ختمان؛ 3–10: أختام؛ 11+: ختمًا) / **أضف ختمًا** |
| Reward / redeem | **مكافأة** / **صرف المكافأة** |
| Points, balance, cashback | **النقاط**، **الرصيد**، **الاسترداد النقدي** |
| Undo a scanner action | **تراجع** (creates a reverse operation, never deletes history) |
| Test operation on a non-activated card | **عملية تجريبية** |
| Card status | **نشطة** / **تجريبية** / **موقوفة** |
| The merchant's offers pushed to a customer's card (what the join consent includes and the card details switch stops) | **العروض والرسائل التسويقية** («استلام العروض والرسائل التسويقية») — never «إشعارات» for them: an «إشعار» is a card update the customer cannot stop |
| Scanner | **الماسح** |
| The web card (the card page opened in the browser and added to the home screen) | **بطاقة ويب** on the landing and in the plan text, **بطاقة الويب** with the article inside a sentence (the in-app browser note); the CSV export's **تطبيق ويب** names the install channel, not the card (round 40) |
| The merchant bringing back a card the customer removed from their phone (round 41) | **استعادة البطاقة** (button on the customer profile; «تمت استعادة البطاقة. أرسل للعميل «رابط تثبيت البطاقة» ليفتحه على جواله.») |
| `{customerFirstName}` for a customer with no name (the join's placeholder «عميل») | **عميلنا** («يا عميلنا»); compound first names stay whole: «عبد الله», «أبو بكر» |
| The amount the scanner will send, shown under the field (round 41) | **سيُسجَّل** (purchase) / **سيُخصم** (spend) / **سيُشحن** (top-up) + the money format of this glossary |
| A comma that cannot be a decimal mark or thousands separator | «استخدم النقطة للكسور، مثل 12.50» |
| The code printed under a pass's barcode (the 12-character scan code, or the 12-digit serial of older passes) | **رقم البطاقة** (what the pass and the card page call it; the kiosk asks the customer to type it) — never «الرقم التسلسلي» to a customer |
| The barcode / QR on a pass | **الباركود** («امسح الباركود»); the image's label is **رمز البطاقة** — never ask a customer to «type» the رمز |
| Push notification | **إشعار** (pl. إشعارات)؛ «إشعار فوري» only where the type matters |
| Alert to the merchant or staff (bell, low-rating alert, scanner sound) | **تنبيه** (pl. التنبيهات) — never for pushes sent to customers |

## Customer sources (UTM `source` → label; raw value in a tooltip)

| raw | label |
| --- | --- |
| referral | إحالة |
| google | جوجل |
| qr | رمز QR |
| instagram | إنستقرام |
| snapchat | سناب شات |
| tiktok | تيك توك |
| x / twitter | إكس |
| whatsapp | واتساب |
| facebook | فيسبوك |
| website / site | الموقع الإلكتروني |
| store / shop (in-store QR, counter) | المتجر |
| direct / (none) | رابط مباشر |
| anything else | the raw value as is |

## Writing rules

- Warm, short Modern Standard Arabic that reads naturally in Saudi Arabia. Address the merchant and the customer directly; prefer neutral forms over «ـ/ـة» splits (e.g. «يمكنك» rather than «عزيزي/عزيزتي»).
- Arabic punctuation: «،» «؛» «؟» and quotes « ». No English leftovers in UI text (brand names like Google Wallet, iPhone stay in Latin).
- Credentials: «كلمة المرور بالحروف الإنجليزية والأرقام والرموز فقط، لا بالعربية» and «البريد الإلكتروني بالحروف الإنجليزية فقط» are the two sentences for the Latin-only rule (`src/lib/latin.ts`); the hint under a new-password box is «8 أحرف على الأقل، بحروف إنجليزية أو أرقام أو رموز، لا بالعربية» (`PASSWORD_HINT`, one constant for every form).
- Numbers: Western digits (0–9) as in the rest of the product; thousands with «,»; money as «1,200 ر.س» (no «.00» for whole riyals, two digits otherwise: «37.50 ر.س»), currency after the number with a no-break space.
- Money on screen: the number comes first in reading order, so in RTL it sits on the right and «ر.س» on its left («13,342 ر.س» read right to left). Never wrap a whole amount in an LTR box (that puts «ر.س» first); in code isolate only the number (`<bdi class="en">`) — the dashboard's `<Money>` does this.
- Counting: 1 «عميل واحد»، 2 «عميلان»، 3–10 «5 عملاء»، 11–99 «21 عميلًا»، hundreds ending in 00–02 and zero take the plain singular «100 عميل»، «0 زيارة» (`arCount` in components/dashboard/plural.ts). The same for «ريال»: «3 ريالات»، «52 ريالًا»، «31.5 ريال».
- Dashboard colours: one colour per idea — blue = إجمالي الإيرادات، amber = الولاء / العائدون، pink = الإحالات، green = العملاء الجدد (lines, dots, legends, donuts and bars all follow it).
- Dates: dd/mm/yyyy, Riyadh time; full dates in tooltips «الخميس 04/12/2026». Hijri only where the occasion needs it.
- Tanween on alef is typed **«ًا»** (fathatan, then alef: «مجانًا»، «يومًا»، «ختمًا»), never «اً». Both read the same, but Safari/WebKit lifts the whole word when the mark comes after the alef. Merchants type card text on their own keyboards, so card text is corrected the same way when it is read (`fixTanween` in lib/cardModel.ts). After lam the mark is left out, because WebKit misdraws lam-alef with tanween in either order: «عميلا»، «أولا»، «أهلا» (the alef still marks the case).
- No tanween or short vowel on the last letter of a word that ends in a non-joining or final form (Safari/WebKit drops such a word to the next line): «جاري» (not «جارٍ»)، «ثوان»، «كاف»، «المتبقي من التجربة» (not «متبقٍ»). Shadda alone is fine («سجّل»).
- Phones, serials, emails and amounts sit in `dir="ltr"` / `<bdi>`; user-entered names `dir="auto"`.
