# NOISE | Bubble Rush

لعبة NOISE Bubble Rush الجماعية بواجهة عربية RTL، تعمل على Cloudflare Workers مع Durable Objects (SQLite-backed) لحفظ حالة اللعبة واللاعبين والجلسات بشكل دائم.

## المتطلبات
- Node.js 20 أو أحدث
- حساب Cloudflare مع Workers Free
- تثبيت الاعتماديات عبر `npm install`

## الإعداد المحلي
1. `npm install`
2. اضبط سر المشرف: `npx wrangler secret put ADMIN_CODE` (أدخل الرمز مباشرة في الطرفية، ولا تضعه في الملفات).
3. `npm run dev`

## النشر
1. شغّل `npm run deploy` من بيئة موثوقة أو اربط المستودع بمسار نشر Cloudflare.
2. اضبط سر `ADMIN_CODE` باستخدام `npx wrangler secret put ADMIN_CODE`.
3. سيظهر عنوان Worker بصيغة `https://noise-bubble-rush.<your-subdomain>.workers.dev`.

## البنية
- الواجهة: Workers Static Assets.
- API وحالة المباراة: Durable Object واحد للغرفة العامة.
- التخزين: SQLite-backed Durable Object storage؛ لا يحتاج PostgreSQL أو Render.
- مزامنة الحالة: استعلامات HTTP دورية من الواجهة.
- جلسات المشرف واللاعبين تحفظ على الخادم وتستخدم Cookie آمنة HttpOnly.

## الأدوار
- المشرف: إضافة اللاعبين، اختيار الصعوبة، بدء/إيقاف/استئناف/إعادة الجولة.
- اللاعب: اختيار اسم مسجل وحل اللغز.
- المشاهد: متابعة حالة اللاعبين والترتيب.

## قبل اعتماد بطولة
يجب ضبط سر المشرف ونشر Worker، ثم اختبار عدة أجهزة ومتصفحات واللمس على iOS وإعادة الاتصال وسلوك الجولة والنتائج. لا تعتبر اللعبة معتمدة للبطولات قبل إكمال الاختبار الفعلي.

## إعداد Workers Builds
- Production branch: `cloudflare-free`
- Root directory: `/`
- Build command: `npm install`
- Deploy command: `npm run deploy`

أي تحديث لهذا الفرع يشغّل بناء الإنتاج تلقائيًا من Cloudflare Workers Builds.
