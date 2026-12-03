# السيد صلاح الحديدي — الموقع الرسمي والديوان الصوتي
**Sayed Salah Al-Hadidi — Official Literary Home & Living Voice Sanctuary**

موقع أدبي ودافئ ثنائي اللغة (العربية RTL والإنجليزية LTR) مستلهم من صفاء **السماء الزرقاء والغيوم البيضاء**، ومجهّز بالكامل للرفع على **GitHub** والاستضافة المجانية على **Vercel** أو **Netlify** مع التخزين السحابي **Supabase**.

---

## المزايا الرئيسية
- **واجهة زوار نقية وهادئة:** لا يظهر للزوار أي زر تسجيل أو حذف أو تعديل؛ فقط الاستماع، **وضع «سماء الاستماع»**، تصفّح الكتب، و**مشاركة رابط مباشر** لكل تسجيل صوتي (`?voice=<id>`).
- **بوابة الكاتب السرية (PIN):** زر هادئ في أسفل الموقع («بوابة الكاتب») أو عبر الرابط `/#author` يفتح لوحة أرقام هاتفية سهلة (4 إلى 6 أرقام) مع خيار **«تذكّر هذا الجهاز»**.
  - الرمز الافتراضي في الوضع المحلي التجريبي: `1950` (قابل للتغيير فوراً من داخل الاستوديو).
- **تسجيلات عامة وخاصة:** يستطيع السيد صلاح اختيار ما إذا كان التسجيل **«منشوراً للزوار»** أو **«خاصاً بالكاتب فقط»** لا يراه أي زائر، ويمكنه تحويل أي تسجيل بين خاص وعام بضغطة زر.
- **بنية هجينة ذكية (محلي + سحابي):** يعمل الموقع فوراً محلياً عبر `IndexedDB`، وبمجرد وضع مفاتيح **Supabase** في `js/config.js` يتحوّل تلقائياً إلى التخزين السحابي الحقيقي (PostgreSQL + Storage + حماية Row-Level Security).

---

## دليل الإطلاق السحابي (Supabase + GitHub + Vercel / Netlify)

### 1) إعداد التخزين السحابي المجاني في Supabase (3 دقائق)
1. أنشئ مشروعاً مجانياً على [supabase.com](https://supabase.com).
2. من القائمة الجانبية افتح **SQL Editor** ← **New query**، انسخ محتوى الملف `supabase/setup.sql` بالكامل واضغط **Run**.
3. أنشئ حساب الكاتب (مرة واحدة فقط):
   - اذهب إلى **Authentication** ← **Users** ← **Add user** ← **Create new user**.
   - البريد الإلكتروني: `author@salah-al-hadidi.site`
   - كلمة المرور: `salah-pin-` متبوعة بالرمز السري الذي تختارينه للسيد صلاح (مثلاً إذا كان الرمز `1950` تكون كلمة المرور: `salah-pin-1950` — ويفضّل اختيار 6 أرقام خاصة به).
   - فعّل **Auto Confirm User** ثم اضغط **Create user**.
4. من **Project Settings** ← **API** انسخ:
   - `Project URL`
   - `anon public key`
5. افتح الملف `js/config.js` والصق القيمتين داخل `supabaseUrl` و`supabaseAnonKey`.

### 2) الرفع على GitHub والاستضافة على Vercel أو Netlify
```bash
git init
git add .
git commit -m "Launch Sayed Salah Al-Hadidi Voice Sanctuary"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/salah-al-hadidi.git
git push -u origin main
```
- **على Vercel:** افتح [vercel.com](https://vercel.com) ← **Add New Project** ← اختر المستودع واضغط **Deploy** (ملف `vercel.json` جاهز مسبقاً).
- **على Netlify:** افتح [netlify.com](https://netlify.com) ← **Import from Git** ← اختر المستودع واضغط **Deploy** (ملف `netlify.toml` جاهز مسبقاً).

---

## التشغيل المحلي للتجربة
```bash
npm start
```
ثم افتح المتصفح على `http://127.0.0.1:4173`.
