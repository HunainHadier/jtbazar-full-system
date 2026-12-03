import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type VendorLanguage = 'en' | 'ur' | 'roman'
const dictionaries: Record<'ur' | 'roman', Record<string, string>> = {
  ur: {
    Workspace:'ورک اسپیس',Grow:'ترقی',Operations:'آپریشنز',Account:'اکاؤنٹ',Overview:'جائزہ',Orders:'آرڈرز',Products:'پروڈکٹس',Promotions:'پروموشنز',Reviews:'ریویوز',Inventory:'انوینٹری','Vendor Guide':'وینڈر گائیڈ',Support:'مدد',Settings:'ترتیبات','Vendor Center':'وینڈر سینٹر','Store open':'دکان کھلی ہے','Store closed':'دکان بند ہے','Manual switch in Settings':'ترتیبات میں دستی کنٹرول',Search:'تلاش','Search orders, products, pages…':'آرڈرز، پروڈکٹس اور صفحات تلاش کریں…','Store live':'دکان فعال ہے',Notifications:'اطلاعات','Mark all read':'سب کو پڑھا ہوا نشان زد کریں','Try again':'دوبارہ کوشش کریں','Shop settings':'دکان کی ترتیبات','View storefront':'دکان دیکھیں','Help & support':'مدد اور سپورٹ','Sign out':'لاگ آؤٹ','Latest product listings':'تازہ پروڈکٹ لسٹنگز','Operations snapshot':'آپریشنز کا خلاصہ','View all':'سب دیکھیں','Open orders':'آرڈرز کھولیں','Orders from your customers.':'آپ کے کسٹمرز کے آرڈرز۔','Orders could not be loaded':'آرڈرز لوڈ نہیں ہو سکے','Orders in view':'دکھائے گئے آرڈرز','Waiting for dispatch':'بھیجنے کے منتظر','Ready for pickup':'پک اپ کے لیے تیار','Delivery status':'ڈیلیوری کی صورتحال','View Details':'تفصیلات دیکھیں',Previous:'پچھلا',Next:'اگلا',Close:'بند کریں',Cancel:'منسوخ کریں',Save:'محفوظ کریں',Refresh:'ریفریش','Your stock, from live records.':'آپ کا اسٹاک، تازہ ریکارڈ کے مطابق۔','Stock records':'اسٹاک ریکارڈز','Low stock':'کم اسٹاک','Out of stock':'اسٹاک ختم','In stock':'اسٹاک موجود','Add stock':'اسٹاک شامل کریں','Edit product stock':'پروڈکٹ اسٹاک تبدیل کریں','Reviews for your shop.':'آپ کی دکان کے ریویوز۔','Average rating':'اوسط ریٹنگ','Shop reviews':'دکان کے ریویوز','Product reviews':'پروڈکٹ ریویوز','Customer cases':'کسٹمر کیسز','Support tickets':'سپورٹ ٹکٹس','Open tickets':'کھلے ٹکٹس','Create support ticket':'سپورٹ ٹکٹ بنائیں','Send reply':'جواب بھیجیں','Shop name':'دکان کا نام','Business type':'کاروبار کی قسم','Owner name':'مالک کا نام','Account email':'اکاؤنٹ ای میل','Business phone':'کاروباری فون','Shop description':'دکان کی تفصیل','Complete address':'مکمل پتہ','Language':'زبان','Dashboard language':'ڈیش بورڈ کی زبان'
  },
  roman: {
    Workspace:'Kaam ka hissa',Grow:'Taraqqi',Operations:'Kaam ka nizaam',Account:'Account',Overview:'Khulasa',Orders:'Orders',Products:'Products',Promotions:'Promotions',Reviews:'Reviews',Inventory:'Stock','Vendor Guide':'Vendor Guide',Support:'Madad',Settings:'Settings','Vendor Center':'Vendor Center','Store open':'Dukaan khuli hai','Store closed':'Dukaan band hai','Manual switch in Settings':'Settings mein manual control',Search:'Talash','Search orders, products, pages…':'Orders, products aur pages talash karein…','Store live':'Dukaan active hai',Notifications:'Itlaaat','Mark all read':'Sab ko parha hua karein','Try again':'Dobara koshish karein','Shop settings':'Dukaan ki settings','View storefront':'Dukaan dekhein','Help & support':'Madad aur support','Sign out':'Logout','Latest product listings':'Nayi product listings','Operations snapshot':'Kaam ka khulasa','View all':'Sab dekhein','Open orders':'Orders kholein','Orders from your customers.':'Aap ke customers ke orders.','Orders could not be loaded':'Orders load nahi ho sakay','Orders in view':'Dikhaye gaye orders','Waiting for dispatch':'Bhejne ke muntazir','Ready for pickup':'Pickup ke liye tayyar','Delivery status':'Delivery ki surat-e-haal','View Details':'Tafseel dekhein',Previous:'Pichla',Next:'Agla',Close:'Band karein',Cancel:'Mansookh karein',Save:'Save karein',Refresh:'Refresh','Your stock, from live records.':'Aap ka stock, live record ke mutabiq.','Stock records':'Stock records','Low stock':'Kam stock','Out of stock':'Stock khatam','In stock':'Stock mojood','Add stock':'Stock shamil karein','Edit product stock':'Product stock tabdeel karein','Reviews for your shop.':'Aap ki dukaan ke reviews.','Average rating':'Ausat rating','Shop reviews':'Dukaan ke reviews','Product reviews':'Product reviews','Customer cases':'Customer cases','Support tickets':'Support tickets','Open tickets':'Khulay tickets','Create support ticket':'Support ticket banayein','Send reply':'Jawab bhejein','Shop name':'Dukaan ka naam','Business type':'Karobar ki qisam','Owner name':'Malik ka naam','Account email':'Account email','Business phone':'Karobari phone','Shop description':'Dukaan ki tafseel','Complete address':'Mukammal pata','Language':'Zaban','Dashboard language':'Dashboard ki zaban'
  }
}

const menuTranslations: Record<'ur' | 'roman', Record<string, string>> = {
  ur: {
    'Daily food menu': 'روزانہ کا فوڈ مینو',
    'Your menu, available today.': 'آج کے لیے آپ کا مینو۔',
    'Create food listings, manage portions and quantity rules, and set daily availability.': 'فوڈ لسٹنگز بنائیں، پورشن اور مقدار کے اصول سنبھالیں، اور روزانہ دستیابی مقرر کریں۔',
    'Add menu item': 'مینو میں آئٹم شامل کریں',
    'Total listings': 'کل لسٹنگز',
    Approved: 'منظور شدہ',
    'Under review': 'جائزے کے منتظر',
    'Deletion requests': 'حذف کرنے کی درخواستیں',
    'Search name, SKU, slug…': 'نام، SKU یا سلگ تلاش کریں…',
    'All categories': 'تمام کیٹیگریز',
    'All approval statuses': 'منظوری کی تمام صورتحال',
    Rejected: 'مسترد',
    'All visibility': 'نمائش کی تمام صورتحال',
    Visible: 'نظر آنے والی',
    Hidden: 'چھپی ہوئی',
    'All stock levels': 'اسٹاک کی تمام صورتحال',
    'In stock': 'اسٹاک موجود',
    'Low stock': 'کم اسٹاک',
    'Out of stock': 'اسٹاک ختم',
    'Sort products': 'پروڈکٹس ترتیب دیں',
    'Sort: Name A–Z': 'ترتیب: نام A–Z',
    'Sort: Name Z–A': 'ترتیب: نام Z–A',
    'Sort: Price low to high': 'ترتیب: کم قیمت سے زیادہ',
    'Sort: Price high to low': 'ترتیب: زیادہ قیمت سے کم',
    'Sort: Newest first': 'ترتیب: پہلے نئی',
    'Sort: Stock low to high': 'ترتیب: کم اسٹاک سے زیادہ',
    'Sort: Stock high to low': 'ترتیب: زیادہ اسٹاک سے کم',
    'Product view': 'پروڈکٹ دیکھنے کا انداز',
    'List view': 'فہرست کا انداز',
    'Card view': 'کارڈ کا انداز',
    'Loading live products…': 'تازہ پروڈکٹس لوڈ ہو رہے ہیں…',
    'No products match these filters': 'ان فلٹرز سے کوئی پروڈکٹ نہیں ملی',
    'No products found': 'کوئی پروڈکٹ نہیں ملی',
    'Create a listing or adjust your filters.': 'لسٹنگ بنائیں یا فلٹرز تبدیل کریں۔',
    Uncategorized: 'غیر درجہ بند',
    Edit: 'تبدیل کریں',
    'Request removal': 'ہٹانے کی درخواست',
    'Food menu': 'فوڈ مینو',
    'Edit product': 'پروڈکٹ میں تبدیلی کریں',
    'Create product': 'پروڈکٹ بنائیں',
    'Listing changes use the vendor-authorized JTBazar marketplace workflows.': 'لسٹنگ کی تبدیلیاں JTBazar کے منظور شدہ وینڈر طریقۂ کار کے مطابق ہوتی ہیں۔',
    'Loading saved images and variants…': 'محفوظ تصاویر اور ویریئنٹس لوڈ ہو رہے ہیں…',
    'Product details': 'پروڈکٹ کی تفصیلات',
    'Product name *': 'پروڈکٹ کا نام *',
    'Product URL slug *': 'پروڈکٹ کا URL سلگ *',
    'Auto-created from the product name. Edit if needed.': 'پروڈکٹ کے نام سے خود بنے گا۔ ضرورت ہو تو تبدیل کریں۔',
    'Category *': 'کیٹیگری *',
    'Select category': 'کیٹیگری منتخب کریں',
    'Food menu and daily availability': 'فوڈ مینو اور روزانہ دستیابی',
    'Selling unit *': 'فروخت کی اکائی *',
    'Price per unit (PKR) *': 'فی اکائی قیمت (PKR) *',
    'Minimum quantity *': 'کم از کم مقدار *',
    'Quantity increment *': 'مقدار میں اضافہ *',
    'Daily status': 'آج کی دستیابی',
    Available: 'دستیاب',
    'Not today': 'آج دستیاب نہیں',
    'Coming soon': 'جلد دستیاب',
    'Available quantity today': 'آج دستیاب مقدار',
    'Food type': 'کھانے کی قسم',
    'Optional product type': 'پروڈکٹ کی قسم (اختیاری)',
    Ingredients: 'اجزاء',
    'One ingredient per line': 'ہر سطر میں ایک جزو لکھیں',
    Allergens: 'الرجی پیدا کرنے والے اجزاء',
    'One vendor-confirmed allergen per line': 'ہر سطر میں وینڈر سے تصدیق شدہ ایک الرجی والا جزو لکھیں',
    'Dietary classification': 'غذائی درجہ بندی',
    'Not specified': 'متعین نہیں',
    Vegetarian: 'ویجیٹیرین',
    'Non-vegetarian': 'نان ویجیٹیرین',
    Vegan: 'ویگن',
    'Spice level': 'مصالحے کی تیزی',
    'Mild, medium or hot': 'ہلکا، درمیانہ یا تیز',
    'Item preparation time (minutes)': 'تیاری کا وقت (منٹ)',
    'Dietary labels': 'غذائی لیبلز',
    'One label per line (e.g. gluten-free)': 'ہر سطر میں ایک لیبل لکھیں (مثلاً گلوٹن فری)',
    'Customizations and add-ons': 'حسبِ پسند تبدیلیاں اور اضافی چیزیں',
    'Create option groups such as size, toppings or extras. Set each extra price and whether customers must choose it.': 'سائز، ٹاپنگز یا اضافی چیزوں کے گروپ بنائیں۔ ہر اضافی چیز کی قیمت اور لازمی انتخاب ہونا مقرر کریں۔',
    'Add group': 'گروپ شامل کریں',
    'Group name': 'گروپ کا نام',
    'e.g. Choose your sauce': 'مثلاً اپنی چٹنی منتخب کریں',
    'Selection type': 'انتخاب کی قسم',
    'Choose one': 'ایک منتخب کریں',
    'Choose multiple': 'ایک سے زیادہ منتخب کریں',
    'Customer must make a selection': 'کسٹمر کے لیے انتخاب ضروری ہے',
    'Minimum choices': 'کم از کم انتخاب',
    'Maximum choices': 'زیادہ سے زیادہ انتخاب',
    'Option label': 'آپشن کا نام',
    'e.g. Extra cheese': 'مثلاً اضافی پنیر',
    'Extra price (PKR)': 'اضافی قیمت (PKR)',
    'Remove option': 'آپشن ہٹائیں',
    'Add option': 'آپشن شامل کریں',
    'Remove group': 'گروپ ہٹائیں',
    'Include this item in today’s menu': 'اس آئٹم کو آج کے مینو میں شامل کریں',
    'Customer ordering remains subject to backend category, price, stock and quantity validation.': 'کسٹمر کا آرڈر کیٹیگری، قیمت، اسٹاک اور مقدار کی بیک اینڈ جانچ کے تابع رہے گا۔',
    'Pricing and commission': 'قیمت اور کمیشن',
    'Base price (PKR) *': 'بنیادی قیمت (PKR) *',
    'Portion price range': 'پورشن کی قیمت کی حد',
    'Enter a price for every option': 'ہر آپشن کی قیمت درج کریں',
    'The lowest portion price is used to calculate the catalog display price.': 'کیٹلاگ میں دکھائی جانے والی قیمت کم ترین پورشن قیمت سے طے ہوتی ہے۔',
    'Discount (%)': 'ڈسکاؤنٹ (%)',
    'Price breakdown': 'قیمت کی تفصیل',
    'Loading…': 'لوڈ ہو رہا ہے…',
    'Not verified': 'تصدیق نہیں ہوئی',
    'Your base price': 'آپ کی بنیادی قیمت',
    'JTBazar commission': 'JTBazar کمیشن',
    'Customer price before discount': 'ڈسکاؤنٹ سے پہلے کسٹمر کی قیمت',
    'Discount amount': 'ڈسکاؤنٹ کی رقم',
    'Customer price after discount': 'ڈسکاؤنٹ کے بعد کسٹمر کی قیمت',
    commission: 'کمیشن',
    'Inventory tracking': 'انوینٹری ٹریکنگ',
    'Track inventory for this listing': 'اس لسٹنگ کا اسٹاک ٹریک کریں',
    'Initial stock quantity': 'ابتدائی اسٹاک کی مقدار',
    'Portions and sizes': 'پورشن اور سائز',
    'Add portion': 'پورشن شامل کریں',
    'Add portion sizes such as Small, Medium or Large. Every portion has its own required price and stock.': 'چھوٹے، درمیانے یا بڑے پورشن شامل کریں۔ ہر پورشن کی اپنی قیمت اور اسٹاک مقرر کریں۔',
    'Option name': 'آپشن کا نام',
    'Option value': 'آپشن کی قدر',
    'Variant price (PKR) *': 'پورشن کی قیمت (PKR) *',
    Stock: 'اسٹاک',
    'Variant image': 'پورشن کی تصویر',
    'View saved image': 'محفوظ تصویر دیکھیں',
    Remove: 'ہٹائیں',
    'No variant image selected.': 'پورشن کی کوئی تصویر منتخب نہیں کی گئی۔',
    'Variant images must be 10 MB or smaller.': 'پورشن کی تصویر 10 MB یا اس سے کم ہونی چاہیے۔',
    'New image': 'نئی تصویر',
    'New image:': 'نئی تصویر:',
    'Product images': 'پروڈکٹ کی تصاویر',
    'Product images (': 'پروڈکٹ کی تصاویر (',
    'Primary image': 'بنیادی تصویر',
    'Saved image': 'محفوظ تصویر',
    'Add JPG / PNG / WebP / AVIF images': 'JPG / PNG / WebP / AVIF تصاویر شامل کریں',
    'At least one image required. Maximum 8 total, 10 MB each. Existing images are retained when you add more.': 'کم از کم ایک تصویر ضروری ہے۔ زیادہ سے زیادہ 8 تصاویر، ہر ایک 10 MB تک۔ نئی تصاویر شامل کرنے پر موجودہ تصاویر برقرار رہیں گی۔',
    'Description and SEO': 'تفصیل اور SEO',
    'Short description': 'مختصر تفصیل',
    'Full description': 'مکمل تفصیل',
    'SEO title': 'SEO عنوان',
    'SEO description': 'SEO کی تفصیل',
    'Saving…': 'محفوظ ہو رہا ہے…',
    'Save changes': 'تبدیلیاں محفوظ کریں',
    'Submit listing': 'لسٹنگ جمع کریں',
    'Product images (0/8)': 'پروڈکٹ کی تصاویر (0/8)',
    'Grocery & Essentials': 'گروسری اور ضروری اشیا',
    'Fashion & Accessories': 'فیشن اور لوازمات',
    'Home & Kitchen': 'گھر اور کچن',
    'Electronics & Mobile': 'الیکٹرانکس اور موبائل',
    'Beauty & Personal Care': 'بیوٹی اور ذاتی نگہداشت',
    'Health & Wellness': 'صحت اور تندرستی',
    'Baby, Kids & Toys': 'بچوں کی اشیا اور کھلونے',
    'Books & Stationery': 'کتابیں اور اسٹیشنری',
    'Sports & Outdoors': 'کھیل اور بیرونی سرگرمیاں',
    'Pet Supplies': 'پالتو جانوروں کا سامان',
    'Homemade Meals': 'گھر کے بنے کھانے',
    'Snacks & Street Food': 'اسنیکس اور اسٹریٹ فوڈ',
    'Bakery & Desserts': 'بیکری اور میٹھے پکوان',
    Beverages: 'مشروبات',
    'Homemade Meals · Food': 'گھر کے بنے کھانے · فوڈ',
    'Snacks & Street Food · Food': 'اسنیکس اور اسٹریٹ فوڈ · فوڈ',
    'Bakery & Desserts · Food': 'بیکری اور میٹھے پکوان · فوڈ',
    'Beverages · Food': 'مشروبات · فوڈ',
    '· Food': '· فوڈ',
  },
  roman: {
    'Daily food menu': 'Rozana food menu',
    'Your menu, available today.': 'Aaj ke liye aap ka menu.',
    'Create food listings, manage portions and quantity rules, and set daily availability.': 'Food listings banayein, portions aur quantity rules manage karein, aur rozana availability set karein.',
    'Add menu item': 'Menu item shamil karein',
    'Total listings': 'Kul listings',
    Approved: 'Manzoor shuda',
    'Under review': 'Review ke muntazir',
    'Deletion requests': 'Delete karne ki requests',
    'Search name, SKU, slug…': 'Naam, SKU ya slug talash karein…',
    'All categories': 'Tamam categories',
    'All approval statuses': 'Approval ki tamam surat-e-haal',
    Rejected: 'Mustarad',
    'All visibility': 'Visibility ki tamam surat-e-haal',
    Visible: 'Nazar aane wali',
    Hidden: 'Chhupi hui',
    'All stock levels': 'Stock ki tamam surat-e-haal',
    'In stock': 'Stock mojood',
    'Low stock': 'Kam stock',
    'Out of stock': 'Stock khatam',
    'Sort products': 'Products sort karein',
    'Sort: Name A–Z': 'Sort: Naam A–Z',
    'Sort: Name Z–A': 'Sort: Naam Z–A',
    'Sort: Price low to high': 'Sort: Kam price se zyada',
    'Sort: Price high to low': 'Sort: Zyada price se kam',
    'Sort: Newest first': 'Sort: Naye pehle',
    'Sort: Stock low to high': 'Sort: Kam stock se zyada',
    'Sort: Stock high to low': 'Sort: Zyada stock se kam',
    'Product view': 'Product dekhne ka andaaz',
    'List view': 'List view',
    'Card view': 'Card view',
    'Loading live products…': 'Latest products load ho rahe hain…',
    'No products match these filters': 'In filters se koi product nahi mila',
    'No products found': 'Koi product nahi mila',
    'Create a listing or adjust your filters.': 'Listing banayein ya filters tabdeel karein.',
    Uncategorized: 'Ghair darja band',
    Edit: 'Edit karein',
    'Request removal': 'Hatane ki request',
    'Food menu': 'Food menu',
    'Edit product': 'Product edit karein',
    'Create product': 'Product banayein',
    'Listing changes use the vendor-authorized JTBazar marketplace workflows.': 'Listing ki tabdeeliyan JTBazar ke manzoor shuda vendor tareeqe ke mutabiq hoti hain.',
    'Loading saved images and variants…': 'Mehfooz tasveerein aur variants load ho rahe hain…',
    'Product details': 'Product ki tafseel',
    'Product name *': 'Product ka naam *',
    'Product URL slug *': 'Product ka URL slug *',
    'Auto-created from the product name. Edit if needed.': 'Product ke naam se khud banega. Zaroorat ho to edit karein.',
    'Category *': 'Category *',
    'Select category': 'Category select karein',
    'Food menu and daily availability': 'Food menu aur rozana availability',
    'Selling unit *': 'Farokht ki unit *',
    'Price per unit (PKR) *': 'Har unit ki price (PKR) *',
    'Minimum quantity *': 'Kam az kam quantity *',
    'Quantity increment *': 'Quantity ka izafa *',
    'Daily status': 'Aaj ki availability',
    Available: 'Dastiyab',
    'Not today': 'Aaj dastiyab nahi',
    'Coming soon': 'Jald dastiyab',
    'Available quantity today': 'Aaj ki dastiyab quantity',
    'Food type': 'Khanay ki qisam',
    'Optional product type': 'Product ki qisam (ikhtiyari)',
    Ingredients: 'Ajza',
    'One ingredient per line': 'Har line mein ek juz likhein',
    Allergens: 'Allergy paida karne wale ajza',
    'One vendor-confirmed allergen per line': 'Har line mein vendor se tasdeeq shuda ek allergy wala juz likhein',
    'Dietary classification': 'Ghizai darja bandi',
    'Not specified': 'Muqarrar nahi',
    Vegetarian: 'Vegetarian',
    'Non-vegetarian': 'Non-vegetarian',
    Vegan: 'Vegan',
    'Spice level': 'Masalay ki tezi',
    'Mild, medium or hot': 'Halka, darmiyana ya tez',
    'Item preparation time (minutes)': 'Tayari ka waqt (minutes)',
    'Dietary labels': 'Ghizai labels',
    'One label per line (e.g. gluten-free)': 'Har line mein ek label likhein (misal: gluten-free)',
    'Customizations and add-ons': 'Apni pasand ki tabdeeliyan aur izafi cheezein',
    'Create option groups such as size, toppings or extras. Set each extra price and whether customers must choose it.': 'Size, toppings ya extras ke groups banayein. Har extra ki price aur lazmi selection set karein.',
    'Add group': 'Group shamil karein',
    'Group name': 'Group ka naam',
    'e.g. Choose your sauce': 'Misal: Apni sauce select karein',
    'Selection type': 'Selection ki qisam',
    'Choose one': 'Ek select karein',
    'Choose multiple': 'Ek se zyada select karein',
    'Customer must make a selection': 'Customer ke liye selection zaroori hai',
    'Minimum choices': 'Kam az kam selections',
    'Maximum choices': 'Zyada se zyada selections',
    'Option label': 'Option ka naam',
    'e.g. Extra cheese': 'Misal: Izafi cheese',
    'Extra price (PKR)': 'Izafi price (PKR)',
    'Remove option': 'Option hatayein',
    'Add option': 'Option shamil karein',
    'Remove group': 'Group hatayein',
    'Include this item in today’s menu': 'Is item ko aaj ke menu mein shamil karein',
    'Customer ordering remains subject to backend category, price, stock and quantity validation.': 'Customer ka order category, price, stock aur quantity ki backend jaanch ke mutabiq hoga.',
    'Pricing and commission': 'Price aur commission',
    'Base price (PKR) *': 'Base price (PKR) *',
    'Portion price range': 'Portion price ki range',
    'Enter a price for every option': 'Har option ki price enter karein',
    'The lowest portion price is used to calculate the catalog display price.': 'Catalog mein dikhne wali price sab se kam portion price se calculate hoti hai.',
    'Discount (%)': 'Discount (%)',
    'Price breakdown': 'Price ki tafseel',
    'Loading…': 'Load ho raha hai…',
    'Not verified': 'Tasdeeq nahi hui',
    'Your base price': 'Aap ki base price',
    'JTBazar commission': 'JTBazar commission',
    'Customer price before discount': 'Discount se pehle customer price',
    'Discount amount': 'Discount ki raqam',
    'Customer price after discount': 'Discount ke baad customer price',
    commission: 'commission',
    'Inventory tracking': 'Inventory tracking',
    'Track inventory for this listing': 'Is listing ka stock track karein',
    'Initial stock quantity': 'Ibtidai stock quantity',
    'Portions and sizes': 'Portions aur sizes',
    'Add portion': 'Portion shamil karein',
    'Add portion sizes such as Small, Medium or Large. Every portion has its own required price and stock.': 'Small, Medium ya Large portions shamil karein. Har portion ki apni price aur stock set karein.',
    'Option name': 'Option ka naam',
    'Option value': 'Option ki value',
    'Variant price (PKR) *': 'Portion ki price (PKR) *',
    Stock: 'Stock',
    'Variant image': 'Portion ki tasveer',
    'View saved image': 'Mehfooz tasveer dekhein',
    Remove: 'Hatayein',
    'No variant image selected.': 'Portion ki koi tasveer select nahi ki gayi.',
    'Variant images must be 10 MB or smaller.': 'Portion ki tasveer 10 MB ya is se kam honi chahiye.',
    'New image': 'Nayi tasveer',
    'New image:': 'Nayi tasveer:',
    'Product images': 'Product ki tasveerein',
    'Product images (': 'Product ki tasveerein (',
    'Primary image': 'Bunyadi tasveer',
    'Saved image': 'Mehfooz tasveer',
    'Add JPG / PNG / WebP / AVIF images': 'JPG / PNG / WebP / AVIF tasveerein shamil karein',
    'At least one image required. Maximum 8 total, 10 MB each. Existing images are retained when you add more.': 'Kam az kam ek tasveer zaroori hai. Kul zyada se zyada 8, har ek 10 MB tak. Nayi tasveerein shamil karne par purani tasveerein barqarar rahengi.',
    'Description and SEO': 'Tafseel aur SEO',
    'Short description': 'Mukhtasar tafseel',
    'Full description': 'Mukammal tafseel',
    'SEO title': 'SEO title',
    'SEO description': 'SEO ki tafseel',
    'Saving…': 'Mehfooz ho raha hai…',
    'Save changes': 'Tabdeeliyan mehfooz karein',
    'Submit listing': 'Listing submit karein',
    'Product images (0/8)': 'Product ki tasveerein (0/8)',
    'Grocery & Essentials': 'Grocery aur zaroori ashya',
    'Fashion & Accessories': 'Fashion aur accessories',
    'Home & Kitchen': 'Ghar aur kitchen',
    'Electronics & Mobile': 'Electronics aur mobile',
    'Beauty & Personal Care': 'Beauty aur zaati dekh bhaal',
    'Health & Wellness': 'Sehat aur tandurusti',
    'Baby, Kids & Toys': 'Bachon ki ashya aur khilone',
    'Books & Stationery': 'Kitabein aur stationery',
    'Sports & Outdoors': 'Sports aur outdoor activities',
    'Pet Supplies': 'Pets ka samaan',
    'Homemade Meals': 'Ghar ke banay khanay',
    'Snacks & Street Food': 'Snacks aur street food',
    'Bakery & Desserts': 'Bakery aur mithaiyan',
    Beverages: 'Mashroobat',
    'Homemade Meals · Food': 'Ghar ke banay khanay · Food',
    'Snacks & Street Food · Food': 'Snacks aur street food · Food',
    'Bakery & Desserts · Food': 'Bakery aur mithaiyan · Food',
    'Beverages · Food': 'Mashroobat · Food',
    '· Food': '· Food',
  },
}

Object.assign(dictionaries.ur, menuTranslations.ur)
Object.assign(dictionaries.roman, menuTranslations.roman)

const textOriginals = new WeakMap<Text, string>()
const attrOriginals = new WeakMap<Element, Map<string, string>>()
function translate(value: string, language: VendorLanguage) {
  if (language === 'en') return value
  const original = value.trim()
  const result = dictionaries[language][original]
  if (result) return value.replace(original, result)

  const commission = original.match(/^(\d+(?:\.\d+)?)% commission$/)
  if (commission) {
    return value.replace(original, `${commission[1]}% ${dictionaries[language].commission}`)
  }
  const imageCount = original.match(/^Product images \((\d+\/\d+)\)$/)
  if (imageCount) {
    return value.replace(original, `${dictionaries[language]['Product images']} (${imageCount[1]})`)
  }
  const newImage = original.match(/^New image: (.+)$/)
  if (newImage) {
    return value.replace(original, `${dictionaries[language]['New image']}: ${newImage[1]}`)
  }
  return value
}
type ContextValue = { language: VendorLanguage; setLanguage: (value: VendorLanguage) => void; t: (value: string) => string }
const LanguageContext = createContext<ContextValue | null>(null)
export function VendorLanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<VendorLanguage>(() => {
    try { const saved = localStorage.getItem('jtbazar-vendor-dashboard-language'); return saved === 'ur' || saved === 'roman' ? saved : 'en' } catch { return 'en' }
  })
  const setLanguage = (value: VendorLanguage) => {
    setLanguageState(value)
    try { localStorage.setItem('jtbazar-vendor-dashboard-language', value) } catch { /* optional storage */ }
  }
  useEffect(() => {
    document.documentElement.lang = language === 'ur' ? 'ur' : 'en'
    document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr'
    const applyText = (item: Text) => {
      const parent = item.parentElement
      if (!parent || ['SCRIPT','STYLE','TEXTAREA'].includes(parent.tagName)) return
      if (!textOriginals.has(item)) textOriginals.set(item, item.nodeValue || '')
      item.nodeValue = translate(textOriginals.get(item) || '', language)
    }
    const scan = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) applyText(root as Text)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) applyText(node as Text)
      const elements = root instanceof Element ? [root, ...Array.from(root.querySelectorAll('*'))] : []
      for (const element of elements) {
        let attrs = attrOriginals.get(element)
        if (!attrs) { attrs = new Map(); attrOriginals.set(element, attrs) }
        for (const name of ['placeholder','aria-label','title']) {
          const current = element.getAttribute(name)
          if (current && !attrs.has(name)) attrs.set(name, current)
          const original = attrs.get(name)
          if (original) element.setAttribute(name, translate(original, language))
        }
      }
    }
    scan(document.body)
    const observer = new MutationObserver(records => {
      records.forEach(record => {
        record.addedNodes.forEach(node => scan(node))
        if (record.type === 'characterData' && record.target.nodeType === Node.TEXT_NODE) {
          const item = record.target as Text
          const original = textOriginals.get(item)
          if (original !== undefined && item.nodeValue !== translate(original, language)) {
            textOriginals.set(item, item.nodeValue || '')
            applyText(item)
          }
        }
      })
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [language])
  const value = useMemo(() => ({ language, setLanguage, t: (text: string) => translate(text, language) }), [language])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
export function useVendorLanguage() {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useVendorLanguage must be used inside VendorLanguageProvider')
  return value
}
