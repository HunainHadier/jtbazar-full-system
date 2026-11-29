package com.example.ui.screens

import com.example.localization.AppLanguageManager

enum class PolicySection(
  val testTagSuffix: String,
  val titleEn: String,
  val titleUr: String
) {
  RETURNS("returns", "Returns & Complaints", "واپسی اور شکایات"),
  SHIPPING("shipping", "Shipping & Delivery", "شپنگ اور ترسیل"),
  FAQ("faq", "FAQ", "عام سوالات"),
  PRIVACY("privacy", "Privacy Policy", "رازداری کی پالیسی"),
  TERMS("terms", "Terms of Service", "سروس کی شرائط")
}

data class PolicyHighlightBanner(
  val badgeEn: String,
  val badgeUr: String,
  val headlineEn: String,
  val headlineUr: String,
  val bodyEn: String,
  val bodyUr: String
)

data class PolicyNumberedItem(
  val code: String,
  val labelEn: String,
  val labelUr: String,
  val headingEn: String,
  val headingUr: String,
  val bodyEn: String,
  val bodyUr: String
)

data class PolicyFaqItem(
  val questionEn: String,
  val questionUr: String,
  val answerEn: String,
  val answerUr: String
)

data class PolicyDocumentData(
  val section: PolicySection,
  val subtitleEn: String,
  val subtitleUr: String,
  val introEn: String,
  val introUr: String,
  val lastUpdatedEn: String,
  val lastUpdatedUr: String,
  val highlight: PolicyHighlightBanner? = null,
  val items: List<PolicyNumberedItem> = emptyList(),
  val faqs: List<PolicyFaqItem> = emptyList(),
  val supportPromptEn: String,
  val supportPromptUr: String
)

internal object MarketplacePolicyContent {

  fun buildDocument(section: PolicySection, returnWindowDays: Int): PolicyDocumentData {
    val effectiveDays = if (returnWindowDays > 0) returnWindowDays else 2
    return when (section) {
      PolicySection.RETURNS -> PolicyDocumentData(
        section = PolicySection.RETURNS,
        subtitleEn = "A clear review process, with JTBazar.",
        subtitleUr = "جے ٹی بازار کے ساتھ واضح جائزہ کا عمل۔",
        introEn = "Submit a request against an eligible delivered order item and follow its progress from your account.",
        introUr = "اپنے موصول شدہ اہل آرڈر آئٹم کے خلاف درخواست جمع کرائیں اور اپنے اکاؤنٹ سے اس کی پیش رفت دیکھیں۔",
        lastUpdatedEn = "Last updated: 7 November 2026",
        lastUpdatedUr = "آخری اپ ڈیٹ: 7 نومبر 2026",
        highlight = PolicyHighlightBanner(
          badgeEn = "Damage return request window",
          badgeUr = "نقصان واپسی کی درخواست کی مدت",
          headlineEn = "$effectiveDays calendar days after delivery",
          headlineUr = "ڈیلیوری کے بعد $effectiveDays کیلنڈر دن",
          bodyEn = "Submit a damage-related request within $effectiveDays calendar days of delivery. Every request is reviewed by JTBazar and is not automatically approved.",
          bodyUr = "نقصان سے متعلق درخواست ڈیلیوری کے $effectiveDays کیلنڈر دنوں کے اندر جمع کرائیں۔ ہر درخواست کا جے ٹی بازار جائزہ لیتا ہے اور یہ خودکار طور پر منظور نہیں ہوتی۔"
        ),
        items = listOf(
          PolicyNumberedItem(
            code = "01",
            labelEn = "Eligible issues",
            labelUr = "اہل مسائل",
            headingEn = "Wrong, damaged or defective",
            headingUr = "غلط، خراب یا ناقص آئٹم",
            bodyEn = "You may request a review if the wrong item or variant was delivered, an item arrived damaged or defective, an item is materially different from its listing, or an item is missing from your order. The team reviews the details and available evidence.",
            bodyUr = "اگر غلط چیز یا غلط ویریئنٹ موصول ہو، کوئی چیز ٹوٹی یا خراب حالت میں پہنچے، لسٹنگ سے نمایاں طور پر مختلف ہو، یا آرڈر میں کوئی چیز کم ہو تو آپ جائزے کی درخواست کر سکتے ہیں۔ ہماری ٹیم تفصیلات اور دستیاب ثبوت کا جائزہ لیتی ہے۔"
          ),
          PolicyNumberedItem(
            code = "02",
            labelEn = "Food and groceries",
            labelUr = "کھانا اور گروسری",
            headingEn = "Food and perishable items",
            headingUr = "کھانے اور جلد خراب ہونے والی اشیاء",
            bodyEn = "Food, fresh produce and other perishable or hygiene-sensitive products are not covered by the standard $effectiveDays-day return window. Contact JTBazar support about a food order issue so the team can review it.",
            bodyUr = "تیار کھانا، تازہ سبزیاں/پھل اور دیگر جلد خراب ہونے والی یا صفائی سے متعلق حساس اشیاء معیاری $effectiveDays دن کی واپسی کی مدت میں شامل نہیں ہیں۔ فوڈ آرڈر کے کسی مسئلے پر جے ٹی بازار سپورٹ سے رابطہ کریں تاکہ ٹیم اس کا جائزہ لے سکے۔"
          ),
          PolicyNumberedItem(
            code = "03",
            labelEn = "How to request",
            labelUr = "درخواست کا طریقہ",
            headingEn = "Open a case in your account",
            headingUr = "اپنے اکاؤنٹ میں کیس کھولیں",
            bodyEn = "Sign in, open your order, select the affected item and choose the relevant return, refund or complaint option. Explain what happened. A photo or other evidence is required for return and complaint cases; a refund request may be submitted without an evidence image.",
            bodyUr = "سائن ان کریں، اپنا آرڈر کھولیں، متاثرہ آئٹم منتخب کریں اور متعلقہ واپسی، ریفنڈ یا شکایت کا آپشن چنیں۔ جو مسئلہ پیش آیا اس کی وضاحت کریں۔ واپسی اور شکایت کے کیسز کے لیے تصویر یا ثبوت ضروری ہے؛ ریفنڈ کی درخواست تصویر کے بغیر بھی جمع کرائی جا سکتی ہے۔"
          ),
          PolicyNumberedItem(
            code = "04",
            labelEn = "Review",
            labelUr = "جائزہ",
            headingEn = "JTBazar reviews your request",
            headingUr = "جے ٹی بازار آپ کی درخواست کا جائزہ لیتا ہے",
            bodyEn = "JTBazar reviews the request, order details and any evidence you provide, then decides the appropriate next steps. You can follow the case status and decision from your account.",
            bodyUr = "جے ٹی بازار درخواست، آرڈر کی تفصیلات اور فراہم کردہ ثبوت کا جائزہ لے کر مناسب اگلا قدم طے کرتا ہے۔ آپ اپنے اکاؤنٹ سے کیس کا اسٹیٹس اور فیصلہ دیکھ سکتے ہیں۔"
          ),
          PolicyNumberedItem(
            code = "05",
            labelEn = "Returning an item",
            labelUr = "چیز واپس کرنا",
            headingEn = "Wait for instructions",
            headingUr = "ہدایات کا انتظار کریں",
            bodyEn = "Keep the item, packaging and included accessories in their original condition where reasonably possible. Do not send or hand an item back until JTBazar provides return or collection instructions. The arrangement depends on the item and service availability.",
            bodyUr = "جہاں تک ممکن ہو چیز، اس کی پیکنگ اور ساتھ موجود لوازمات کو اصل حالت میں محفوظ رکھیں۔ جب تک جے ٹی بازار واپسی یا کلیکشن کی ہدایات نہ دے، خود سے کوئی چیز واپس نہ بھیجیں یا حوالے نہ کریں۔ انتظام آئٹم اور سروس کی دستیابی پر منحصر ہوتا ہے۔"
          ),
          PolicyNumberedItem(
            code = "06",
            labelEn = "Refunds",
            labelUr = "رقم کی واپسی",
            headingEn = "After approval and verification",
            headingUr = "منظوری اور تصدیق کے بعد",
            bodyEn = "Refunds are considered for approved cases, including verified wrong, damaged, defective or missing items and eligible cancellations where payment was collected. JTBazar currently offers cash on delivery. For an approved refund, support will verify the order and coordinate the refund method and timing with you individually.",
            bodyUr = "منظور شدہ کیسز میں ریفنڈ پر غور کیا جاتا ہے، بشمول تصدیق شدہ غلط، خراب، ناقص یا کم اشیاء اور اہل منسوخیاں جہاں ادائیگی وصول ہوئی ہو۔ جے ٹی بازار فی الحال کیش آن ڈیلیوری فراہم کرتا ہے۔ منظور شدہ ریفنڈ کے لیے سپورٹ ٹیم آرڈر کی تصدیق کر کے آپ سے طریقہ کار اور وقت کے مطابق رابطہ کرے گی۔"
          )
        ),
        supportPromptEn = "Need help with a return or refund? Include your order number and the affected item when contacting support.",
        supportPromptUr = "واپسی یا ریفنڈ میں مدد درکار ہے؟ سپورٹ سے رابطہ کرتے وقت اپنا آرڈر نمبر اور متاثرہ آئٹم ضرور شامل کریں۔"
      )

      PolicySection.SHIPPING -> PolicyDocumentData(
        section = PolicySection.SHIPPING,
        subtitleEn = "From order confirmation to your door.",
        subtitleUr = "آرڈر کی تصدیق سے آپ کے دروازے تک۔",
        introEn = "JTBazar manages order confirmation and delivery from start to finish.",
        introUr = "جے ٹی بازار شروع سے آخر تک آرڈر کی تصدیق اور ترسیل کا انتظام خود سنبھالتا ہے۔",
        lastUpdatedEn = "Last updated: 9 November 2026",
        lastUpdatedUr = "آخری اپ ڈیٹ: 9 نومبر 2026",
        highlight = PolicyHighlightBanner(
          badgeEn = "Delivery at a glance",
          badgeUr = "ترسیل کا خلاصہ",
          headlineEn = "Area-based delivery fee · Shown at checkout",
          headlineUr = "علاقے کے مطابق ڈیلیوری فیس · چیک آؤٹ پر ظاہر",
          bodyEn = "Delivery charges vary according to your delivery area and distance, and the exact delivery fee is shown at checkout before you place your order. One delivery fee covers items delivered together. If an item is unavailable and must be delivered separately later, no additional delivery fee is charged for that follow-up delivery. Cash on delivery available.",
          bodyUr = "ڈیلیوری چارجز آپ کے علاقے اور فاصلے کے مطابق مختلف ہوتے ہیں، اور آرڈر دینے سے پہلے چیک آؤٹ پر درست ڈیلیوری فیس دکھائی جاتی ہے۔ ایک ساتھ پہنچائی جانے والی اشیاء پر ایک ہی ڈیلیوری فیس لاگو ہوتی ہے۔ اگر کوئی چیز دستیاب نہ ہو اور بعد میں الگ پہنچانی پڑے تو اس پر کوئی اضافی ڈیلیوری فیس نہیں لی جائے گی۔ کیش آن ڈیلیوری دستیاب ہے۔"
        ),
        items = listOf(
          PolicyNumberedItem(
            code = "01",
            labelEn = "Order confirmation",
            labelUr = "آرڈر کی تصدیق",
            headingEn = "JTBazar contacts you",
            headingUr = "جے ٹی بازار آپ سے رابطہ کرتا ہے",
            bodyEn = "After checkout, JTBazar receives your order and may call the phone number you provided to confirm the items, quantities, availability, address and delivery arrangements. An order is not treated as confirmed until JTBazar confirms it. Keep your phone number active and respond to confirmation calls.",
            bodyUr = "چیک آؤٹ کے بعد جے ٹی بازار آپ کا آرڈر وصول کرتا ہے اور اشیاء، مقدار، دستیابی، پتے اور ترسیل کی تصدیق کے لیے دیے گئے فون نمبر پر کال کر سکتا ہے۔ جب تک جے ٹی بازار تصدیق نہ کرے، آرڈر حتمی تصور نہیں ہوتا۔ اپنا فون نمبر فعال رکھیں اور تصدیقی کال کا جواب دیں۔"
          ),
          PolicyNumberedItem(
            code = "02",
            labelEn = "Delivery",
            labelUr = "ترسیل",
            headingEn = "Delivered by JTBazar",
            headingUr = "جے ٹی بازار کی جانب سے ترسیل",
            bodyEn = "Your order is delivered by a JTBazar delivery rider. The rider assigned to your order receives the delivery information needed to complete that order. Sellers do not handle your delivery or receive your personal delivery contact details.",
            bodyUr = "آپ کا آرڈر جے ٹی بازار کا ڈیلیوری رائیڈر پہنچاتا ہے۔ آپ کے آرڈر کے لیے مقرر کردہ رائیڈر کو صرف اسی آرڈر کی ترسیل کے لیے ضروری معلومات دی جاتی ہیں۔ فروخت کنندگان آپ کی ترسیل نہیں کرتے اور انہیں آپ کی ذاتی ڈیلیوری معلومات نہیں دی جاتیں۔"
          ),
          PolicyNumberedItem(
            code = "03",
            labelEn = "Delivery timing",
            labelUr = "ترسیل کا وقت",
            headingEn = "Confirmed arrangements matter",
            headingUr = "تصدیق شدہ اوقات",
            bodyEn = "Delivery timing depends on your location and product availability. For food orders, the expected preparation and delivery time will be shown on the order screen. For other products, the estimated or confirmed delivery schedule will be shared with your order. Unexpected circumstances may cause delays.",
            bodyUr = "ترسیل کا وقت آپ کے مقام اور پروڈکٹ کی دستیابی پر منحصر ہے۔ فوڈ آرڈرز کے لیے تیاری اور ترسیل کا متوقع وقت آرڈر اسکرین پر دکھایا جاتا ہے۔ دیگر مصنوعات کے لیے متوقع یا تصدیق شدہ شیڈول آرڈر کے ساتھ بتایا جاتا ہے۔ غیر متوقع حالات میں تاخیر ہو سکتی ہے۔"
          ),
          PolicyNumberedItem(
            code = "04",
            labelEn = "Your address",
            labelUr = "آپ کا پتہ",
            headingEn = "Provide complete details",
            headingUr = "مکمل تفصیلات درج کریں",
            bodyEn = "Provide a complete address including house or building number, street, area, city and a nearby landmark. A delivery pin may help where the checkout offers it, but it does not replace a written address. You or an authorized recipient should be reachable and available at the confirmed location.",
            bodyUr = "مکمل پتہ درج کریں جس میں گھر یا عمارت نمبر، گلی، علاقہ، شہر اور قریبی مشہور مقام شامل ہو۔ چیک آؤٹ پر موجود ڈیلیوری پن مددگار ہے لیکن تحریری پتے کا متبادل نہیں۔ تصدیق شدہ مقام پر آپ یا کوئی مجاز وصول کنندہ رابطے میں اور دستیاب ہونا چاہیے۔"
          ),
          PolicyNumberedItem(
            code = "05",
            labelEn = "Payment and charges",
            labelUr = "ادائیگی اور چارجز",
            headingEn = "Cash on delivery & area-based delivery charges",
            headingUr = "کیش آن ڈیلیوری اور علاقے کے مطابق چارجز",
            bodyEn = "Cash on Delivery is available. You may also make a manual payment through Easypaisa, JazzCash or bank transfer using the payment instructions provided by JTBazar. These transfers are not processed through an automatic online payment gateway in the app. Dynamic delivery charges are calculated according to the order and delivery details and shown at checkout before you place the order.",
            bodyUr = "کیش آن ڈیلیوری دستیاب ہے۔ آپ جے ٹی بازار کی ہدایات کے مطابق ایزی پیسہ، جاز کیش یا بینک ٹرانسفر سے دستی ادائیگی بھی کر سکتے ہیں۔ یہ ادائیگیاں ایپ کے خودکار آن لائن پیمنٹ گیٹ وے سے پراسیس نہیں ہوتیں۔ ڈیلیوری چارجز آرڈر اور ترسیل کی تفصیلات کے مطابق طے ہوتے ہیں اور آرڈر دینے سے پہلے چیک آؤٹ پر دکھائے جاتے ہیں۔"
          )
        ),
        supportPromptEn = "Delivery attempt could not be completed? Incorrect address, an unreachable phone number or no available recipient may delay delivery. Contact support promptly with your order number.",
        supportPromptUr = "ترسیل مکمل نہ ہو سکی؟ غلط پتہ، بند فون نمبر یا وصول کنندہ کی عدم دستیابی تاخیر کا سبب بن سکتی ہے۔ فوری طور پر اپنے آرڈر نمبر کے ساتھ سپورٹ سے رابطہ کریں۔"
      )

      PolicySection.FAQ -> PolicyDocumentData(
        section = PolicySection.FAQ,
        subtitleEn = "Frequently asked.",
        subtitleUr = "اکثر پوچھے جانے والے سوالات۔",
        introEn = "Clear answers about order confirmation, payment, delivery and customer accounts.",
        introUr = "آرڈر کی تصدیق، ادائیگی، ترسیل اور صارفین کے اکاؤنٹس سے متعلق واضح جوابات۔",
        lastUpdatedEn = "Last updated: 26 November 2026",
        lastUpdatedUr = "آخری اپ ڈیٹ: 26 نومبر 2026",
        faqs = listOf(
          PolicyFaqItem(questionEn = "How is my order confirmed?", questionUr = "میرے آرڈر کی تصدیق کیسے ہوتی ہے؟", answerEn = "After you place an order, the JTBazar team calls the phone number you provided to confirm the order and its details. Order processing begins after confirmation.", answerUr = "آرڈر دینے کے بعد جے ٹی بازار کی ٹیم آپ کے فراہم کردہ فون نمبر پر کال کر کے آرڈر اور اس کی تفصیلات کی تصدیق کرتی ہے۔ تصدیق کے بعد آرڈر کی کارروائی شروع ہوتی ہے۔"),
          PolicyFaqItem(questionEn = "Which payment methods can I use?", questionUr = "میں ادائیگی کے کون سے طریقے استعمال کر سکتا ہوں؟", answerEn = "You can pay by Cash on Delivery, or make a manual payment through Easypaisa, JazzCash or bank transfer using the payment instructions provided by JTBazar. These transfers are not processed through an automatic online payment gateway in the app.", answerUr = "آپ کیش آن ڈیلیوری کے ذریعے ادائیگی کر سکتے ہیں یا جے ٹی بازار کی ہدایات کے مطابق ایزی پیسہ، جاز کیش یا بینک ٹرانسفر سے دستی ادائیگی کر سکتے ہیں۔ یہ ادائیگیاں ایپ کے خودکار آن لائن پیمنٹ گیٹ وے سے پراسیس نہیں ہوتیں۔"),
          PolicyFaqItem(questionEn = "How are delivery charges calculated?", questionUr = "ڈیلیوری چارجز کیسے طے ہوتے ہیں؟", answerEn = "Delivery charges are dynamic and calculated according to the order and delivery details. The exact applicable charge is shown at checkout before you place the order.", answerUr = "ڈیلیوری چارجز آرڈر اور ترسیل کی تفصیلات کے مطابق طے ہوتے ہیں۔ درست قابل اطلاق فیس آرڈر دینے سے پہلے چیک آؤٹ پر دکھائی جاتی ہے۔"),
          PolicyFaqItem(questionEn = "Who delivers my order?", questionUr = "میرا آرڈر کون پہنچاتا ہے؟", answerEn = "Your order is delivered by a JTBazar delivery rider. The rider assigned to your order receives the information needed to complete that delivery. Sellers do not receive your personal phone number or delivery location.", answerUr = "آپ کا آرڈر جے ٹی بازار کا ڈیلیوری رائیڈر پہنچاتا ہے۔ آپ کے آرڈر کے لیے مقرر کردہ رائیڈر کو صرف اسی ترسیل کے لیے ضروری معلومات دی جاتی ہیں۔ فروخت کنندگان کو آپ کا ذاتی فون نمبر یا ڈیلیوری لوکیشن نہیں دی جاتی۔"),
          PolicyFaqItem(questionEn = "What happens if a product is unavailable?", questionUr = "اگر کوئی پروڈکٹ دستیاب نہ ہو تو کیا ہوگا؟", answerEn = "If a product is unavailable, JTBazar will contact you to discuss the available next steps.", answerUr = "اگر کوئی پروڈکٹ دستیاب نہ ہو تو جے ٹی بازار اگلے ممکنہ مرحلے پر بات کرنے کے لیے آپ سے رابطہ کرے گا۔"),
          PolicyFaqItem(questionEn = "Can I cancel my order?", questionUr = "کیا میں اپنا آرڈر منسوخ کر سکتا ہوں؟", answerEn = "You can cancel an order yourself while its status is Pending. Once the order moves beyond Pending, the cancellation option is no longer available. Contact customer support for help after that stage.", answerUr = "آپ آرڈر کا اسٹیٹس پینڈنگ ہونے تک خود اسے منسوخ کر سکتے ہیں۔ آرڈر پینڈنگ سے آگے بڑھ جائے تو منسوخی کا آپشن دستیاب نہیں رہتا۔ اس مرحلے کے بعد مدد کے لیے کسٹمر سپورٹ سے رابطہ کریں۔"),
          PolicyFaqItem(questionEn = "How will I receive order and account updates?", questionUr = "مجھے آرڈر اور اکاؤنٹ کی اپ ڈیٹس کیسے ملیں گی؟", answerEn = "JTBazar may send order updates and important account notifications by email and in-app notifications. Browser or device push notifications are sent only after you grant permission.", answerUr = "جے ٹی بازار آرڈر اپ ڈیٹس اور اہم اکاؤنٹ نوٹیفکیشنز ای میل اور ایپ کے اندر بھیج سکتا ہے۔ براؤزر یا ڈیوائس پر پش نوٹیفکیشن صرف آپ کی اجازت کے بعد بھیجے جاتے ہیں۔"),
          PolicyFaqItem(questionEn = "Can I suspend or delete my account?", questionUr = "کیا میں اپنا اکاؤنٹ معطل یا حذف کروا سکتا ہوں؟", answerEn = "To request account suspension, submit a support ticket. To delete your account, use the account deletion option available in JTBazar and follow the on-screen steps.", answerUr = "اکاؤنٹ معطل کروانے کے لیے سپورٹ ٹکٹ جمع کریں۔ اکاؤنٹ حذف کروانے کے لیے جے ٹی بازار میں موجود اکاؤنٹ ڈیلیٹ کرنے کا آپشن استعمال کریں اور اسکرین پر دی گئی ہدایات پر عمل کریں۔"),
          PolicyFaqItem(questionEn = "How do I contact support?", questionUr = "سپورٹ سے کیسے رابطہ کروں؟", answerEn = "Use Customer Support in the app or submit a support ticket from your account. Include your order number so the team can help you faster.", answerUr = "ایپ میں کسٹمر سپورٹ استعمال کریں یا اپنے اکاؤنٹ سے سپورٹ ٹکٹ جمع کریں۔ جلد مدد کے لیے اپنا آرڈر نمبر شامل کریں۔")
        ),
        supportPromptEn = "Still have a question about an order, payment or delivery? Contact JTBazar customer support.",
        supportPromptUr = "آرڈر، ادائیگی یا ترسیل سے متعلق مزید سوال ہے؟ جے ٹی بازار کسٹمر سپورٹ سے رابطہ کریں۔"
      )
      PolicySection.PRIVACY -> PolicyDocumentData(
        section = PolicySection.PRIVACY,
        subtitleEn = "Your details, handled with care.",
        subtitleUr = "آپ کی معلومات کی ذمہ داری سے حفاظت۔",
        introEn = "This policy explains how JTBazar uses customer information to operate the marketplace, confirm orders, arrange delivery and provide support.",
        introUr = "یہ پالیسی واضح کرتی ہے کہ جے ٹی بازار مارکیٹ پلیس چلانے، آرڈرز کی تصدیق، ترسیل اور صارفین کی مدد کے لیے معلومات کیسے استعمال کرتا ہے۔",
        lastUpdatedEn = "Last updated: 26 November 2026",
        lastUpdatedUr = "آخری اپ ڈیٹ: 26 نومبر 2026",
        items = listOf(
          PolicyNumberedItem(code = "01", labelEn = "Information we collect", labelUr = "جمع کی جانے والی معلومات", headingEn = "Account and order details", headingUr = "اکاؤنٹ اور آرڈر کی تفصیلات", bodyEn = "Depending on how you use JTBazar, we may collect your name, email address, phone number, account details, saved addresses, delivery instructions, order information, payment method and support messages.", bodyUr = "جے ٹی بازار کے استعمال کے مطابق ہم آپ کا نام، ای میل، فون نمبر، اکاؤنٹ کی تفصیلات، محفوظ پتے، ترسیل کی ہدایات، آرڈر، ادائیگی کے طریقے اور سپورٹ پیغامات جمع کر سکتے ہیں۔"),
          PolicyNumberedItem(code = "02", labelEn = "How we use information", labelUr = "معلومات کا استعمال", headingEn = "Orders, delivery and support", headingUr = "آرڈرز، ترسیل اور سپورٹ", bodyEn = "We use relevant information to manage your account, call you to confirm orders, check product availability, arrange delivery, send order and account updates, respond to support requests and investigate complaints.", bodyUr = "ہم متعلقہ معلومات اکاؤنٹ سنبھالنے، آرڈر کی تصدیق کے لیے کال کرنے، پروڈکٹ کی دستیابی چیک کرنے، ترسیل، آرڈر اور اکاؤنٹ اپ ڈیٹس بھیجنے، سپورٹ اور شکایات کے لیے استعمال کرتے ہیں۔"),
          PolicyNumberedItem(code = "03", labelEn = "Delivery access", labelUr = "ترسیل کے لیے رسائی", headingEn = "Only your assigned JTBazar rider", headingUr = "صرف آپ کے آرڈر کا مقرر کردہ جے ٹی بازار رائیڈر", bodyEn = "Your delivery name, phone number and location are shared only with the JTBazar delivery rider assigned to your order, so the rider can complete that delivery. Sellers are not given your personal phone number or delivery location.", bodyUr = "آپ کا نام، فون نمبر اور ڈیلیوری لوکیشن صرف اسی جے ٹی بازار رائیڈر کو دی جاتی ہے جو آپ کے آرڈر کے لیے مقرر ہو، تاکہ وہ آرڈر پہنچا سکے۔ فروخت کنندگان کو آپ کا ذاتی فون نمبر یا ڈیلیوری لوکیشن نہیں دی جاتی۔"),
          PolicyNumberedItem(code = "04", labelEn = "Authorized access", labelUr = "مجاز رسائی", headingEn = "Restricted admin access", headingUr = "صرف مجاز ایڈمن کی رسائی", bodyEn = "Customer information can be viewed only by authenticated and authorized JTBazar administrators or team members who have been granted the required access to perform their duties. Unauthorized staff cannot access customer information.", bodyUr = "صارف کی معلومات صرف تصدیق شدہ اور مجاز جے ٹی بازار ایڈمن یا ٹیم ممبر دیکھ سکتے ہیں جنہیں اپنی ذمہ داری کے لیے رسائی دی گئی ہو۔ غیر مجاز عملہ صارف کی معلومات تک رسائی حاصل نہیں کر سکتا۔"),
          PolicyNumberedItem(code = "05", labelEn = "Account security", labelUr = "اکاؤنٹ سیکیورٹی", headingEn = "Passwords and protection", headingUr = "پاس ورڈ اور تحفظ", bodyEn = "Customer passwords are handled through a secure authentication system. Account access is protected by authentication, and security measures are used to help prevent unauthorized access and misuse.", bodyUr = "صارفین کے پاس ورڈ محفوظ تصدیقی نظام کے ذریعے سنبھالے جاتے ہیں۔ اکاؤنٹ تک رسائی تصدیق کے ذریعے محفوظ ہے اور غیر مجاز رسائی یا غلط استعمال روکنے کے لیے حفاظتی اقدامات کیے جاتے ہیں۔"),
          PolicyNumberedItem(code = "06", labelEn = "Cookies and device storage", labelUr = "کوکیز اور ڈیوائس اسٹوریج", headingEn = "Essential app and website functions", headingUr = "ایپ اور ویب سائٹ کے ضروری افعال", bodyEn = "JTBazar may use essential cookies and device or browser storage to keep you signed in, remember your cart and preferences, and support the security and operation of the website or app.", bodyUr = "جے ٹی بازار آپ کو سائن اِن رکھنے، کارٹ اور ترجیحات یاد رکھنے، اور ویب سائٹ یا ایپ کی سیکیورٹی و کارکردگی کے لیے ضروری کوکیز اور ڈیوائس یا براؤزر اسٹوریج استعمال کر سکتا ہے۔"),
          PolicyNumberedItem(code = "07", labelEn = "Notifications", labelUr = "نوٹیفکیشنز", headingEn = "Email, in-app and push updates", headingUr = "ای میل، ایپ اور پش اپ ڈیٹس", bodyEn = "We may send order updates and important account notifications by email and through the app. Browser or device push notifications are sent only if you grant permission on your device or browser.", bodyUr = "ہم آرڈر اپ ڈیٹس اور اہم اکاؤنٹ نوٹیفکیشنز ای میل اور ایپ کے ذریعے بھیج سکتے ہیں۔ براؤزر یا ڈیوائس پر پش نوٹیفکیشن صرف آپ کی اجازت کے بعد بھیجے جاتے ہیں۔"),
          PolicyNumberedItem(code = "08", labelEn = "Your account choices", labelUr = "آپ کے اکاؤنٹ کے اختیارات", headingEn = "Update, suspend or delete your account", headingUr = "اکاؤنٹ اپ ڈیٹ، معطل یا حذف کریں", bodyEn = "You can update available account details in your profile. To request account suspension, submit a support ticket. If you want to delete your account, use the account deletion option available in JTBazar and follow the on-screen steps.", bodyUr = "آپ اپنے پروفائل میں دستیاب اکاؤنٹ تفصیلات اپ ڈیٹ کر سکتے ہیں۔ اکاؤنٹ معطل کروانے کے لیے سپورٹ ٹکٹ جمع کریں۔ اکاؤنٹ حذف کروانے کے لیے جے ٹی بازار میں موجود اکاؤنٹ ڈیلیٹ کرنے کا آپشن استعمال کریں اور اسکرین پر دی گئی ہدایات پر عمل کریں۔")
        ),
        supportPromptEn = "Questions about your information? Contact JTBazar support.",
        supportPromptUr = "اپنی معلومات سے متعلق سوالات ہیں؟ جے ٹی بازار سپورٹ سے رابطہ کریں۔"
      )

      PolicySection.TERMS -> PolicyDocumentData(
        section = PolicySection.TERMS,
        subtitleEn = "Clear terms for confident shopping.",
        subtitleUr = "اعتماد کے ساتھ خریداری کے لیے واضح شرائط۔",
        introEn = "Please read these terms before using JTBazar or placing an order. By using the marketplace, you agree to follow these terms.",
        introUr = "جے ٹی بازار استعمال کرنے یا آرڈر دینے سے پہلے یہ شرائط پڑھیں۔ مارکیٹ پلیس استعمال کرنے سے آپ ان شرائط پر عمل کرنے سے اتفاق کرتے ہیں۔",
        lastUpdatedEn = "Last updated: 26 November 2026",
        lastUpdatedUr = "آخری اپ ڈیٹ: 26 نومبر 2026",
        items = listOf(
          PolicyNumberedItem(code = "01", labelEn = "Using JTBazar", labelUr = "جے ٹی بازار کا استعمال", headingEn = "Marketplace access", headingUr = "مارکیٹ پلیس تک رسائی", bodyEn = "JTBazar provides an online marketplace for customers to browse and order products. You must use the app lawfully, provide accurate information and avoid misuse, fraudulent activity, fake orders or attempts to access accounts or information without authorization.", bodyUr = "جے ٹی بازار صارفین کو مصنوعات دیکھنے اور آرڈر کرنے کے لیے آن لائن مارکیٹ پلیس فراہم کرتا ہے۔ ایپ کو قانون کے مطابق استعمال کریں، درست معلومات دیں اور غلط استعمال، دھوکہ دہی، جعلی آرڈرز یا غیر مجاز رسائی کی کوشش نہ کریں۔"),
          PolicyNumberedItem(code = "02", labelEn = "Order confirmation", labelUr = "آرڈر کی تصدیق", headingEn = "Phone confirmation before processing", headingUr = "کارروائی سے پہلے فون پر تصدیق", bodyEn = "After an order is placed, the JTBazar team calls the customer to confirm the order and its details. Order processing begins after confirmation. JTBazar may contact the customer if an item is unavailable or an issue needs to be clarified.", bodyUr = "آرڈر جمع ہونے کے بعد جے ٹی بازار کی ٹیم آرڈر اور اس کی تفصیلات کی تصدیق کے لیے صارف کو کال کرتی ہے۔ تصدیق کے بعد آرڈر کی کارروائی شروع ہوتی ہے۔ کوئی چیز دستیاب نہ ہو یا وضاحت درکار ہو تو جے ٹی بازار صارف سے رابطہ کرتا ہے۔"),
          PolicyNumberedItem(code = "03", labelEn = "Prices and availability", labelUr = "قیمتیں اور دستیابی", headingEn = "Current listings and stock", headingUr = "موجودہ لسٹنگز اور اسٹاک", bodyEn = "Prices are displayed in Pakistani Rupees (PKR) and may be updated. Product availability depends on current stock and may change. If an ordered product is unavailable, JTBazar will contact the customer to discuss the next steps.", bodyUr = "قیمتیں پاکستانی روپے (PKR) میں دکھائی جاتی ہیں اور تبدیل ہو سکتی ہیں۔ مصنوعات کی دستیابی موجودہ اسٹاک پر منحصر ہے اور بدل سکتی ہے۔ آرڈر کی گئی چیز دستیاب نہ ہو تو جے ٹی بازار اگلے مرحلے پر بات کرنے کے لیے صارف سے رابطہ کرے گا۔"),
          PolicyNumberedItem(code = "04", labelEn = "Payment", labelUr = "ادائیگی", headingEn = "Available payment methods", headingUr = "دستیاب ادائیگی کے طریقے", bodyEn = "Customers may pay by Cash on Delivery or make a manual payment through Easypaisa, JazzCash or bank transfer using the instructions provided by JTBazar. Manual transfers are not an automatic online payment gateway checkout in the app. Customers must follow the payment instructions provided for their order.", bodyUr = "صارف کیش آن ڈیلیوری کے ذریعے ادائیگی کر سکتے ہیں یا جے ٹی بازار کی فراہم کردہ ہدایات کے مطابق ایزی پیسہ، جاز کیش یا بینک ٹرانسفر سے دستی ادائیگی کر سکتے ہیں۔ ایپ میں خودکار آن لائن پیمنٹ گیٹ وے چیک آؤٹ موجود نہیں۔ اپنے آرڈر کے لیے دی گئی ادائیگی کی ہدایات پر عمل کریں۔"),
          PolicyNumberedItem(code = "05", labelEn = "Delivery charges and delivery", labelUr = "ڈیلیوری چارجز اور ترسیل", headingEn = "Dynamic charges and JTBazar delivery", headingUr = "آرڈر کے مطابق چارجز اور جے ٹی بازار کی ترسیل", bodyEn = "Delivery charges are dynamic and calculated according to the order and delivery details. The applicable charge is shown at checkout before the order is placed. Orders are delivered by JTBazar delivery riders, not by sellers.", bodyUr = "ڈیلیوری چارجز آرڈر اور ترسیل کی تفصیلات کے مطابق طے ہوتے ہیں۔ قابل اطلاق فیس آرڈر دینے سے پہلے چیک آؤٹ پر دکھائی جاتی ہے۔ آرڈرز جے ٹی بازار کے رائیڈرز پہنچاتے ہیں، فروخت کنندگان نہیں۔"),
          PolicyNumberedItem(code = "06", labelEn = "Order cancellation", labelUr = "آرڈر کی منسوخی", headingEn = "Cancellation while Pending", headingUr = "پینڈنگ اسٹیٹس میں منسوخی", bodyEn = "Customers may cancel an order themselves while its status is Pending. Once an order moves beyond Pending, the normal cancellation option is not available. For help after that stage, contact JTBazar customer support.", bodyUr = "صارف آرڈر کا اسٹیٹس پینڈنگ ہونے تک خود اسے منسوخ کر سکتا ہے۔ آرڈر پینڈنگ سے آگے بڑھ جائے تو عام منسوخی کا آپشن دستیاب نہیں رہتا۔ اس مرحلے کے بعد مدد کے لیے جے ٹی بازار کسٹمر سپورٹ سے رابطہ کریں۔"),
          PolicyNumberedItem(code = "07", labelEn = "Customer responsibilities", labelUr = "صارف کی ذمہ داریاں", headingEn = "Accurate details and order receipt", headingUr = "درست معلومات اور آرڈر وصول کرنا", bodyEn = "Customers must provide a correct name, phone number and delivery address; review product details and prices before ordering; remain available to receive the delivery; pay using the selected payment method; and avoid fake orders or misleading information.", bodyUr = "صارف درست نام، فون نمبر اور ڈیلیوری پتہ فراہم کریں، آرڈر سے پہلے مصنوعات کی تفصیلات اور قیمتیں دیکھیں، ڈیلیوری وصول کرنے کے لیے دستیاب رہیں، منتخب ادائیگی کے طریقے سے ادائیگی کریں اور جعلی آرڈرز یا گمراہ کن معلومات سے گریز کریں۔"),
          PolicyNumberedItem(code = "08", labelEn = "Seller responsibilities", labelUr = "فروخت کنندہ کی ذمہ داریاں", headingEn = "Accurate listings and marketplace rules", headingUr = "درست لسٹنگز اور مارکیٹ پلیس کے اصول", bodyEn = "Sellers must provide accurate product descriptions and images, maintain product quality and authenticity, keep stock information accurate, follow JTBazar marketplace rules and must not list fake, prohibited or misleading products.", bodyUr = "فروخت کنندگان درست مصنوعات کی تفصیلات اور تصاویر دیں، معیار اور اصلیت برقرار رکھیں، اسٹاک کی درست معلومات رکھیں، جے ٹی بازار کے اصولوں پر عمل کریں اور جعلی، ممنوع یا گمراہ کن مصنوعات لسٹ نہ کریں۔"),
          PolicyNumberedItem(code = "09", labelEn = "Account restrictions", labelUr = "اکاؤنٹ پر پابندیاں", headingEn = "Suspension and termination", headingUr = "معطلی اور بندش", bodyEn = "JTBazar may restrict, suspend or terminate an account where there is suspected fraud, fake orders, prohibited or misleading listings, misuse of the platform, unauthorized activity or another serious violation of these terms.", bodyUr = "دھوکہ دہی کے شبہے، جعلی آرڈرز، ممنوع یا گمراہ کن لسٹنگز، پلیٹ فارم کے غلط استعمال، غیر مجاز سرگرمی یا ان شرائط کی سنگین خلاف ورزی پر جے ٹی بازار اکاؤنٹ محدود، معطل یا بند کر سکتا ہے۔"),
          PolicyNumberedItem(code = "10", labelEn = "Complaints and disputes", labelUr = "شکایات اور تنازعات", headingEn = "Support review and resolution", headingUr = "سپورٹ کا جائزہ اور حل", bodyEn = "Customers may submit a support ticket about an order or marketplace issue. JTBazar reviews the complaint and may request relevant information from the customer or seller. After review, JTBazar communicates the resolution in line with its applicable policies.", bodyUr = "صارف آرڈر یا مارکیٹ پلیس کے مسئلے پر سپورٹ ٹکٹ جمع کر سکتے ہیں۔ جے ٹی بازار شکایت کا جائزہ لیتا ہے اور صارف یا فروخت کنندہ سے متعلقہ معلومات مانگ سکتا ہے۔ جائزے کے بعد جے ٹی بازار اپنی متعلقہ پالیسیوں کے مطابق حل سے آگاہ کرتا ہے۔"),
          PolicyNumberedItem(code = "11", labelEn = "Intellectual property", labelUr = "دانشورانہ ملکیت", headingEn = "JTBazar content and seller materials", headingUr = "جے ٹی بازار کا مواد اور فروخت کنندہ کا مواد", bodyEn = "JTBazar branding, logo, app design and original content may not be copied, reproduced or used commercially without permission. Sellers are responsible for ensuring they have the rights and permissions needed for product images and descriptions they upload.", bodyUr = "جے ٹی بازار کی برانڈنگ، لوگو، ایپ ڈیزائن اور اصل مواد اجازت کے بغیر نقل، دوبارہ شائع یا تجارتی طور پر استعمال نہیں کیا جا سکتا۔ فروخت کنندگان اپ لوڈ کردہ مصنوعات کی تصاویر اور تفصیلات کے حقوق اور اجازت کے خود ذمہ دار ہیں۔"),
          PolicyNumberedItem(code = "12", labelEn = "Policy updates", labelUr = "پالیسی اپ ڈیٹس", headingEn = "Changes to these terms", headingUr = "ان شرائط میں تبدیلیاں", bodyEn = "JTBazar may update its Terms of Service and other marketplace policies when needed. Updated policies will be published in the app with a Last Updated date. Customers may be informed about important changes.", bodyUr = "جے ٹی بازار ضرورت کے مطابق اپنی سروس کی شرائط اور دیگر مارکیٹ پلیس پالیسیاں اپ ڈیٹ کر سکتا ہے۔ تازہ ترین پالیسیاں ایپ میں آخری اپ ڈیٹ کی تاریخ کے ساتھ شائع کی جائیں گی۔ اہم تبدیلیوں سے صارفین کو آگاہ کیا جا سکتا ہے۔")
        ),
        supportPromptEn = "Need help before placing an order? Contact JTBazar customer support.",
        supportPromptUr = "آرڈر دینے سے پہلے مدد چاہیے؟ جے ٹی بازار کسٹمر سپورٹ سے رابطہ کریں۔"
      )
    }
  }

  fun tabLabel(section: PolicySection): String = AppLanguageManager.tr(section.titleEn, section.titleUr)
}
