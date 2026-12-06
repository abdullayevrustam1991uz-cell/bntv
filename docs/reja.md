# Prototipdan haqiqiy ilovaga: reja

Asos: `CLAUDE.md`, `docs/talablar.md`, `prototype/index.html`, `data/*.json`. Holat: 05.12.2026, stek kelishildi (Node.js + SQLite), 1-bosqich asosiy qismi `app/` da tayyor. Server joyi va talabalar logini hali ochiq savol.

## 0. Avval hal qilinadigan savollar (Rustam)

| Savol | Nima uchun muhim |
|---|---|
| Server qayerda turadi: institut serveri, O'zbekistondagi VPS yoki xorijiy bulut xizmati? | "Shaxsga doir ma'lumotlar to'g'risida"gi qonun fuqarolar ma'lumotini O'zbekistondagi serverlarda saqlashni talab qiladi. Talabalar ro'yxati shunday ma'lumot. Institut IT bo'limi bilan aniqlash kerak. |
| Talabalar qanday kiradi? | Variantlar: o'qituvchi Excel'dan akkaunt yaratadi va login/parolni tarqatadi (eng oddiy), yoki HEMIS ID bilan. |
| Domen va HTTPS | Telefondan ochish va xavfsizlik uchun kerak. |
| Fan boshlanish sanalari, bahorgi guruh nomlari | Jadval va mavzular tartibi shunga bog'liq. |
| Video qayerda saqlanadi? | YouTube (yopiq havola) serverga yuk tushirmaydi. MP4 uchun disk va trafik kerak. |

## 1. Texnologiya (taklif)

Foydalanuvchilar kam: 1 o'qituvchi va ~150–200 talaba. Shuning uchun yengil, bitta serverli stek:

- **Server:** Node.js + Hono (yoki Express), bitta jarayon.
- **Baza:** SQLite (Node'ning ichki `node:sqlite` moduli). Shu hajm uchun yetarli, zaxira nusxasi bitta faylni ko'chirishdan iborat. Keyin kerak bo'lsa PostgreSQL'ga o'tkazsa bo'ladi.
- **Fayllar:** serverdagi papka, faqat ruxsat tekshiruvi orqali beriladi (to'g'ridan-to'g'ri havola yo'q).
- **Frontend:** prototipning o'zi (kutubxonalarsiz JS), modullarga bo'linadi va `localStorage` o'rniga API'ga ulanadi. Dizayn va mantiq qayta yozilmaydi.
- **Telefon:** PWA (iPhone'da "Bosh ekranga qo'shish").
- **Excel va Word:** tashqi kutubxonasiz o'z ZIP o'quvchimiz (`app/src/zip.js`, `sheet.js`): .xlsx/.csv import, .docx dan matn. Eksport hozircha CSV.

Muqobil: Supabase (baza, login va fayllar tayyor, server yozish shart emas). Kamchiligi: ma'lumot xorijda turadi.

## 2. Bosqichlar

### 1-bosqich. Poydevor (serverga joylashdan tashqari tayyor)
- Baza sxemasi (`talablar.md` dagi jadvallar ro'yxati asosida).
- `data/*.json` dan bazaga boshlang'ich ma'lumot yuklovchi skript.
- Login, rollar (o'qituvchi, talaba), sessiyalar, parol xeshlash.
- Har bir so'rovda guruh tekshiruvi: talaba faqat o'z guruhini ko'radi.
- Serverga erta joylash, shunda Rustam iPhone'da boshidan tekshirib boradi. Joylashga tayyor (`docs/joylash.md`, `app/deploy/`: systemd, Caddy bilan HTTPS, kunlik zaxira, parol tiklash skripti), toza o'rnatish lokal sinovdan o'tdi. Server: institut serveri (05.12.2026 qaror), IT bo'limi javobi kutilmoqda (`docs/it-bolimiga-sorov.md`).

### 2-bosqich. Mavzular va materiallar (asosiy qismi tayyor)
- Tayyor: login ekrani; qoralama/e'lon qilingan; o'zbek va rus versiyasi guruh tiliga qarab; ma'ruza matni; YouTube va MP4 (progress bilan yuklash, iPhone uchun Range); PDF/PPTX yuklash, talabaga yuklab olishga ruxsat; jadval sozlamalari serverda; talaba "o'qib chiqdim" va progress.
- Qolgan: yangi mavzu yaratish/o'chirish, guruhga mavzu biriktirish va sudrab tartiblash; Word/PDF dan ma'ruza matnini olish; PPTX ni brauzerda slayd ko'rinishida ochish (serverda LibreOffice kerak); talabaning o'z parolini o'zgartirishi.
- Talabalar (tayyor): .xlsx/.csv dan import (ko'rib chiqib tasdiqlash), login `familiya.i`, parollar bir marta ko'rsatiladi (CSV yoki chop etish), qo'lda qo'shish, yangi parol, faolsizlantirish.

### 3-bosqich. Testlar (joriy test tayyor)
- Tayyor: savollar banki (qo'shish, o'chirish/arxivlash, rasm), `?/+/-` import matn va .docx dan; sozlamalar (vaqt, urinishlar, ball, savollar soni, ochilish/yopilish, to'g'ri javoblarni ko'rsatish), e'lon qilish; talaba yechadi (server aralashtiradi va baholaydi, taymer server vaqti bo'yicha, avtomatik yakunlash, davom ettirish, oynadan chiqishlar hisobi); natijalar jadvali, savollar tahlili, CSV eksport, urinishni bekor qilish.
- Qolgan: Excel'dan savol import; savolni tahrirlash (hozir o'chirib, qayta qo'shiladi); haqiqiy .xlsx eksport (hozir Excel ochadigan CSV).

**MVP shu yerda tugaydi** (05.12.2026 holatida tayyor, faqat serverga joylash qolgan): 1–3-bosqichlar va talabalarni Excel'dan import qilish bilan platformani real darsda ishlatsa bo'ladi.

### 4-bosqich. Dars jadvali
- Haftalik setka, bugungi darslar (prototipdagidek).
- Kunlik o'zgarishlar: ko'chirildi, bekor qilindi, boshqa xona. Bekor qilinsa mavzu keyingi darsga suriladi.

### 5-bosqich. Nazorat va jurnal
- Oraliq va yakuniy nazorat: tanlangan mavzulardan 20 ta tasodifiy savol, 1 urinish, ochilish/yopilish sanasi.
- "Darslar" va "Nazorat" tablari.
- Jurnal: davomat, joriy o'rtacha, oraliq ball, reyting, imtihonga ruxsat (chegara sozlanadi), 5 ballik yakuniy baho.
- Mustaqil ta'lim topshiriqlarini yuklash.

### 6-bosqich. Pardozlash va ishga tushirish
- Qorong'i rejim, Golos Text shrifti, telefon va planshetda tekshirish.
- Kunlik avtomatik zaxira nusxa (tayyor: `npm run backup`, systemd timer). Qolgan: zaxirani boshqa serverga avtomatik ko'chirish.
- Statistika: kim qaysi mavzuni ochgan.
- Rus tilidagi testlar va qolgan mavzular testlari (ma'ruza matnlari kelgach, `bntv-test-tuzuvchi` skill'i bilan).

## 3. Xavflar

- **Test xavfsizligi:** javoblar faqat serverda. Prototipda ular brauzerda turadi, bu qism to'liq qayta yoziladi.
- **Video hajmi:** MP4 diskni tez to'ldiradi. Imkon qadar YouTube.
- **Yagona o'qituvchi, yagona server:** zaxira nusxasiz ma'lumot yo'qolishi mumkin. Zaxira 1-bosqichdan boshlab.
- **Taxminiy ma'lumotlar:** fan boshlanish sanalari va bahorgi guruh nomlari hali tasdiqlanmagan.
