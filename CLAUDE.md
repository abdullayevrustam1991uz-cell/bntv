# BNTV o'quv platformasi

"Bojxona nazoratining texnik vositalari" (BNTV) fani uchun o'quv platformasi. Platforma Bojxona institutida ishlatiladi, o'qituvchi U. Ibrohimov. Loyiha egasi Rustam bilan o'zbek tilida (lotin yozuvida) gaplashing. Platforma interfeysi ham o'zbek tilida bo'ladi, rus guruhlari uchun mavzu nomlari va testlar rus tilida.

## Hozirgi holat

`prototype/index.html` — claude.ai'da qurilgan, ishlaydigan bitta faylli prototip (HTML + CSS + JS, kutubxonalarsiz). Rustam uni ma'qulladi, endi shu prototipni haqiqiy ilovaga aylantirish kerak.

Prototipda bor:
- **O'qituvchi ko'rinishi**
  - Dars jadvali: haftalik setka, bugungi darslar, darsni bosganda o'sha guruh va mavzu ochiladi, kun va juftliklarni sozlash, birinchi dars sanasi
  - Mavzular va materiallar: ma'ruza matni, video (YouTube havolasi yoki MP4), taqdimot fayli, test muharriri, Word'dan ?/+/- import, natijalar jadvali
- **Talaba ko'rinishi**: mavzu kartochkalari, progress, ma'ruza/video/taqdimot/test tablari, test yechish (aralashtirish, taymer, savollar paneli, natija va xatolar tahlili)
- Holat faqat brauzerning `localStorage`'ida saqlanadi (kalit `bntv-demo-v1`), qurilmalar orasida sinxronlanmaydi.

Prototip ma'lumotlari `data/` papkasiga JSON qilib chiqarilgan (pastga qarang). Yangi ilovada ma'lumotlar prototip ichidan emas, shu fayllardan (keyinroq bazadan) olinsin.

## Fan tuzilmasi (hujjatlardan)

- 10 ta mavzu: `data/mavzular.json` (o'zbekcha va ruscha nomlar, o'quv dasturdagi qisqa mazmun).
- Guruhlar va soatlar: `data/guruhlar.json`. Har guruhning mavzular ketma-ketligi kalendar rejadan: bitta mavzu bir nechta ma'ruzaga cho'zilishi mumkin (masalan, BI guruhlarida 5-mavzu 5 ta dars).
  - Kuzgi 2026/2027: YUP-125 (2-kurs, Yurisprudensiya, 18/18/12 soat, 1–5-mavzular), BI-224, BI-324, BI-424 (3-kurs, Bojxona ishi, 32/32/20, 1–7-mavzular), BI-524 (rus guruhi).
  - Bahorgi: YUP-124 (6–10-mavzular), BI-223, BI-323, BI-423 (8–10-mavzular), BI-523 (rus). Bahorgi guruh nomlari 2025/26 rejasidan olingan; yangi rejada boshqacha bo'lishi mumkin, Rustamdan aniqlang.
- Mustaqil ta'lim: `data/mustaqil_talim.json` (Simfox simulyatorida qo'l yuki, bagaj va yuk transportini tekshirish mashqlari ham shu yerda).
- Dars jadvali: `data/dars_jadvali.json`.
  - Kuzgi jadval **haqiqiy**: `materials/dars-jadvali/2026-12-07/` dagi 2 va 3-kurs jadvallaridan (07.12.2026 holatiga) U. Ibrohimovning 7 ta haftalik darsi (30.11 da 13 ta edi). Rustam faqat amaliy darslarni o'tadi; jadvalda amaliy/ma'ruza va o'zbek/rus filtri bor. Rus guruhlari jadval sarlavhasida "(rus)": BI-626 (1-kurs), BI-625 (2), BI-524 (3), BI-523 (4). Yangi rasmiy jadval kelganda `data/dars_jadvali.json` dagi `haftalik`, `xona` va `manba` ni yangilang: server ishga tushganda `syncSchedule` manbasi o'zgargan mashg'ulotlarni bazaga yozadi (birinchi dars sanasi o'zgarmaydi). Juftliklar: I 09:00–10:20, II 10:30–11:50, III 12:00–13:20, IV 15:00–16:20, V 16:30–17:00.
  - BI-224, 324, 424 ma'ruzasi potok bo'lib birga o'tadi (201 aud), qolgani 112 mb. YUP-125 da haftasiga bitta "Ma'ruza/Seminar" darsi bor, prototipda ma'ruza va amaliyot navbatma-navbat qo'yilgan.
  - **Taxmin:** fan qaysi sanadan boshlangani jadvalda yo'q. Prototip BI guruhlari uchun 02.11.2026 dan, YUP-125 uchun 14.09.2026 dan hisoblaydi. Rustamdan aniq sanalarni so'rang.
  - Bahorgi jadval namuna, haqiqiysi hali yo'q.
  - Har kuni chiqadigan kunlik jadval ham bor (`materials/dars-jadvali/kunlik_dars_jadvali_04.12.2026.pptx`, rasmlardan iborat).

## Baholash va testlar

TIU'ning HeRo Study tizimi o'rganildi (`docs/hero-tiu-tahlili.md`). Unga moslashtirilgan qoidalar:
- Joriy test: har bir mavzuga 10 ta savol, 60 daqiqa, 2 ta urinish, maksimal 2 ball (savol 0,2 ball), eng yuqori urinish hisoblanadi.
- Oraliq nazorat: 20 ta savol, 60 daqiqa, 1 urinish, 7 kun ochiq.
- Sillabus bo'yicha yakuniy baholash 5 ballik tizimda (2–5).
- Savollar va variantlar har talabaga aralashtirib beriladi. To'g'ri javoblar talaba brauzeriga yuborilmasin, tekshirish faqat serverda bo'lsin.
- Import formati (HeRo bilan bir xil):
  ```
  ?Savol matni
  +To'g'ri javob
  -Noto'g'ri javob
  ```
- `data/testlar_uz.json` dagi 40 ta savol (3, 4, 5, 9-mavzular) o'quv dastur mazmunidan tuzilgan namuna. Rustam hali tekshirmagan. Ma'ruza matnlari kelganda qolgan mavzularga test tuzish uchun `.claude/skills/bntv-test-tuzuvchi` skill'idan foydalaning. Rus guruhlari uchun testlar hali yo'q.

## Keyingi ishlar (Rustam bilan kelishilgan yo'nalish)

1. Haqiqiy ilova: server va umumiy baza, o'qituvchi va talaba loginlari, ma'lumotlar barcha qurilmalarda bir xil.
2. Dars jadvaliga kunlik o'zgarishlar: dars ko'chirildi, bekor qilindi, boshqa xonada. Mavzular tartibi keyingi darsga suriladi.
3. Talabalar ro'yxatini Excel'dan import qilish, natijalarni Excel'ga eksport qilish.
4. Qolgan mavzularga testlar va rus tilidagi testlar (ma'ruza matnlari kelgach).
5. Oraliq nazorat, jurnal (davomat, joriy o'rtacha, imtihonga ruxsat), mustaqil ta'lim topshiriqlarini yuklash.
6. Telefonda tekshirish (Rustam iPhone'da ishlatadi).

Talablarning to'liq ro'yxati: `docs/talablar.md`. Bosqichma-bosqich reja: `docs/reja.md`.

## Ilova (`app/`)

Stek Rustam bilan kelishilgan (05.12.2026): **Node.js + SQLite**. Node 26 o'rnatilgan, baza uchun Node'ning ichki `node:sqlite` moduli ishlatiladi (native kutubxona kerak emas). Server: Hono. Boshqa og'ir kutubxona qo'shishdan oldin Rustam bilan kelishing.

- `src/schema.sql`: barcha jadvallar, keyingi bosqichlar (testlar, urinishlar, jadval o'zgarishlari, mustaqil ta'lim) uchun ham.
- `src/seed.js`: `data/*.json` dan yuklash. O'qituvchi logini `ibrohimov`. `data/testlar_uz.json` testlari `draft` holatida, chunki Rustam hali tekshirmagan.
- `src/auth.js`: scrypt parol xeshi, sessiya tokeni bazada sha256 ko'rinishida, httpOnly cookie, 5 ta xato urinishdan keyin 5 daqiqa blok.
- `src/app.js`: API. Talaba boshqa guruh mavzusini so'rasa 404 qaytadi. O'zgartiruvchi so'rovlar faqat JSON bilan yoki `X-BNTV-Upload: 1` sarlavhasi bilan (CSRF himoyasi). CSP sarlavhasi bor: inline `<script>` ishlamaydi, YouTube faqat `youtube-nocookie.com` orqali.
- `src/files.js`: fayl yuklash (oqim bilan, hajm chegarasi: taqdimot 100 MB, video 1 GB), Range bilan berish (iPhone video uchun shart).
- `src/tests.js`: test moduli. Urinish serverda boshlanadi (savollar `crypto.randomInt` bilan tanlanib aralashtiriladi, tartib `attempt_answers` da), javob darhol saqlanadi, muddat server vaqti bo'yicha (+15 s tarmoq zaxirasi), muddati o'tgan urinish keyingi so'rovda avtomatik baholanadi. `is_correct` talabaga faqat yakunlangan urinishda va `show_answers=1` bo'lsa boradi; aks holda savollar ro'yxati umuman qaytmaydi. Ishlatilgan savol o'chirilsa `archived=1` bo'ladi. Natijalar CSV (BOM, `;`) bilan, Excel ochadi.
- `src/zip.js`: tashqi kutubxonasiz ZIP o'quvchi, `.docx` dan matn.
- `src/sheet.js`: `.xlsx` (birinchi varaq) va `.csv` (`;`, `,` yoki tab) ni qatorlarga o'qiydi. Eski `.xls` qabul qilinmaydi ("`.xlsx` qilib saqlang").
- `src/students.js`: talabalar. Import ikki qadamda: `parse` faylni o'qib ro'yxatni qaytaradi (bazaga hech narsa yozmaydi), o'qituvchi tasdiqlagach yaratiladi. Sarlavha birinchi 15 qatordan topiladi ("F.I.Sh", "ФИО" yoki "Familiya"/"Ism"/"Otasining ismi"; "Login", "Guruh" ixtiyoriy), boshqa guruh qatorlari ogohlantirish bilan tashlanadi. Login `familiya.i` (kirill lotinga o'giriladi, takrorda `2`, `3`). Parol faqat bir marta qaytadi va ko'rsatiladi (CSV yuklab olish yoki chop etish), bazada faqat xesh. Talaba o'chirilmaydi, faolsizlantiriladi (sessiyalari ham o'chadi); "Yangi parol" eski sessiyalarni bekor qiladi.
- `public/`: interfeys (prototip dizayni, kutubxonalarsiz ES modul). `app.js` dagi jadval hisoblash prototipdagi `clsEvents` bilan bir xil.
- Buyruqlar (`app/` ichida): `npm run seed` (yoki `seed:demo`, `seed -- --reset`), `npm start`, `npm test`, `npm run backup` (baza SQLite backup API bilan, server ishlab turganda ham; nusxa tekshiriladi, oxirgi `BNTV_BACKUP_KEEP` tasi qoladi; yangi fayllar `files/` ga), `npm run parol -- <login>` (serverda parol tiklash). Muhit o'zgaruvchilari: `BNTV_STORAGE` (baza ham shu papkada, `BNTV_DB` bilan alohida berish mumkin), `PORT`, `HOST` (serverda `127.0.0.1`), `BNTV_SECURE_COOKIES=1` (HTTPS'da), `BNTV_TEACHER_PASSWORD`, `BNTV_BACKUP_DIR`, `BNTV_BACKUP_KEEP`. `GET /api/health` monitoring uchun.
- Server: **institut serveri** (Rustam qarori, 05.12.2026). IT bo'limiga so'rov `docs/it-bolimiga-sorov.md`, javobi hali yo'q (OS, domen, internetdan ochiqligi, SSH).
- Sinov serveri: Railway (06.12.2026), https://bntv-production.up.railway.app , loyiha `scintillating-unity`, servis `bntv`, GitHub `abdullayevrustam1991uz-cell/bntv` (private, `main` ga push qilinsa o'zi deploy bo'ladi; push Rustam terminalidan, Git Credential Manager bilan). Faqat sinov ma'lumotlari, haqiqiy talabalar ro'yxati yuklanmaydi (serverlar O'zbekistonda emas). Fayllar `bntv/` ildizida: `package.json` (build/start `app/` ga yo'naltiradi), `railway.json`, `.railwayignore`. `BNTV_AUTO_SEED=1` bo'lsa bo'sh bazada birinchi ishga tushishda seed bajariladi, parol `BNTV_TEACHER_PASSWORD` dan (kamida 10 belgi, logga yozilmaydi). Volume `/data`, `BNTV_STORAGE=/data`.
- Serverga joylash: `docs/joylash.md` (Ubuntu + systemd + Caddy, Windows uchun qisqacha), fayllar `app/deploy/`. `@hono/node-server` 2.x da bo'lsin: 1.19.x da `serveStatic` yo'l aylanib o'tish zaifliklari bor (05.12.2026 da yangilandi). Yangi kutubxona versiyasidan keyin `npm audit`.
- Baza va fayllar `app/storage/` da (gitga kirmaydi). Server ishlab turganda `seed --reset` bazani o'chira olmaydi, avval serverni to'xtating.
- 1-bosqich tayyor. 2-bosqich asosiy qismi tayyor: login ekrani, o'qituvchi (jadval va sozlash, mavzu holati, ma'ruza matni, YouTube/MP4, PDF/PPTX yuklash, savollar bankini ko'rish), talaba (mavzular, materiallar, "o'qib chiqdim", progress). 3-bosqich (joriy test) tayyor. Talabalarni Excel'dan import qilish tayyor ("Talabalar" bo'limi). `npm test`: 44 ta sinov. Qolgani `docs/reja.md` da.
- Interfeysni tekshirish: Chrome kengaytmasi ulanmagan bo'lsa, Edge headless + CDP skripti bilan (scratchpad'da edi, loyihada saqlanmagan).

## Manba hujjatlar

`materials/` — Rustam yuborgan asl hujjatlar: kalendar rejalar (.doc), sillabuslar va o'quv dasturlar (.docx, o'zbek va rus), dars jadvallari (PDF, PPTX). Ma'lumot kerak bo'lsa avval shulardan qidiring, taxmin qilmang. `.doc` fayllarni `soffice --headless --convert-to docx` bilan, `.docx` ni `pandoc` bilan o'qish mumkin.

## Skill'lar

- Loyiha ichida: `.claude/skills/bntv-test-tuzuvchi`.
- Rustam akkauntida o'rnatilgan va foydali: Claude Education Skills Library (assessment-design-orchestrator, spaced-practice-scheduler, criterion-referenced-rubric-generator va boshqalar), Study Desk, QuizWrangler, frontend-design. Batafsil: `docs/skill-lar.md`.
