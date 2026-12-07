# إثوبيوس — مدرسة المسرح (React + Express + SQLite)

## تشغيل محلي
```bash
npm install
npm run dev:server   # السيرفر على http://localhost:4000
npm run dev          # الموقع على http://localhost:5173 (بيحوّل /api و /uploads للسيرفر)
```

## الإنتاج (Railway)
`railway.json` بيعمل `npm run build` ثم `npm start`. السيرفر نفسه بيقدّم الموقع المبني (`dist`) والـ API من نفس الدومين.

### متغيرات البيئة
| المتغير | الغرض |
|---|---|
| `JWT_SECRET` | سر توقيع التوكن (اختياري؛ لو مش موجود بيتولد ويتخزن في `DATA_DIR`) |
| `ADMIN_PASSWORD` | باسورد الأدمن الافتراضي عند إنشائه لأول مرة (الافتراضي `Admin@123` — **غيّره**) |
| `DATA_DIR` | مكان قاعدة البيانات والصور. على Railway اعمل Volume واربطه على `/data` وحط `DATA_DIR=/data` |

> من غير Volume، ملفات Railway بتتمسح مع كل نشر جديد، يعني الحجوزات والصور المرفوعة هتضيع.
