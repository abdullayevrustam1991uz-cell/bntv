# BNTV o'quv platformasi: talablar

Rustam bilan kelishilgan talablar. Interfeys to'liq o'zbek tilida (lotin yozuvida).

## Maqsad

O'qituvchi dars materiallarini (ma'ruza matni, video rolik, taqdimot) va testlarni kurslar, guruhlar va mavzular bo'yicha joylaydi. Talabalar faqat o'z guruhiga ochilgan materiallarni ko'radi va test topshiradi.

## Tuzilma

```
Kurs → Guruh → Mavzu → Mashg'ulotlar (sana, ma'ruza yoki amaliy)
                     ├── Ma'ruza matni
                     ├── Video rolik
                     ├── Taqdimot
                     └── Test (10 ta savol)
```

- Bitta mavzu bir nechta guruhga biriktiriladi, material qayta yuklanmaydi.
- Har bir mavzuning o'zbek va rus versiyasi bo'ladi, guruh tiliga qarab ko'rsatiladi.
- Fan pasporti: nomi, kodi, kreditlar, haftalik soatlar, o'qituvchi.

## O'qituvchi

- Kurs, guruh va mavzu yaratish, tahrirlash, o'chirish; mavzularni sudrab tartiblash; "qoralama" yoki "e'lon qilingan" holati
- Material yuklash: ma'ruza (matn muharriri yoki PDF/DOCX), video (MP4 yoki YouTube havolasi), taqdimot (PPTX/PDF, brauzerda slayd ko'rinishida)
- Talabalarni guruhga qo'shish: qo'lda yoki Excel ro'yxat orqali
- Dars jadvali: haftalik ko'rinish, bugungi darslar, kunlik o'zgarishlar
- Statistika: kim qaysi mavzuni ochgan, test natijalari

## Talaba

- Login orqali kiradi, faqat o'z guruhining mavzularini ko'radi
- Ma'ruzani o'qiydi, videoni ko'radi, taqdimotni varaqlaydi, ruxsat bo'lsa yuklab oladi
- Mavzuni "o'qildi" deb belgilaydi, test topshiradi, progressini foizda ko'radi

## Test moduli

O'qituvchi uchun:
- Savol qo'shish: matn, ixtiyoriy rasm (masalan, rentgen tasviri), 4 ta variant, bitta to'g'ri javob
- Word (.docx) yoki Excel'dan ommaviy import, ?/+/- formatida
- Sozlamalar: vaqt, urinishlar soni, ochilish va yopilish sanasi, o'tish bali
- Natijalar jadvali (guruh bo'yicha ball, vaqt, urinishlar), Excel'ga eksport
- Savollar tahlili: qaysi savolga eng ko'p xato javob berilgani

Talaba uchun:
- Savollar va variantlar har talabaga aralashtirilgan
- Har ekranda bitta savol, pastda savollar raqamlari paneli
- Taymer, vaqt tugaganda avtomatik topshirish
- Natija: ball, foiz, (ruxsat bo'lsa) xatolar to'g'risi bilan
- Boshqa oynaga o'tishlar soni qayd etiladi

Nazorat turlari:
1. Joriy test: har mavzuda 10 ta savol, 60 daqiqa, 2 urinish, maksimal 2 ball.
2. Oraliq va yakuniy nazorat: tanlangan mavzular bazasidan har talabaga tasodifiy 20 ta savol, 60 daqiqa, 1 urinish.

Ikkala tur ikki tabda: "Darslar" (joriy) va "Nazorat" (oraliq va yakuniy). Test kartochkasida: nazorat turi, fan, test nomi, ochilish–yopilish vaqti, savollar soni, daqiqa, urinishlar, natija (ball va %).

Jurnal: har bir talaba uchun dars sanalari bo'yicha ballar, qoldirilgan darslar, joriy o'rtacha, oraliq ball, fan reytingi, imtihonga ruxsat. Ruxsat chegarasi o'qituvchi tomonidan sozlanadi.

## Dizayn

- Rasmiy va toza uslub: bojxona yashili (#0e5a3f) asosiy rang, sariq (#f4c21b) urg'u, oq fon
- Telefon, planshet va kompyuterda qulay; yorug' va qorong'i rejim
- Shrift: Golos Text (o'zbek ʻ va kirill harflari uchun)

## Texnik talablar

- Fayllar xavfsiz saqlanadi; talaba boshqa guruh materialiga havola orqali ham kira olmaydi
- To'g'ri javoblar talaba brauzeriga yuborilmaydi, tekshirish faqat serverda
- Katta video yuklashda progress ko'rsatiladi
- Ma'lumotlar bazasi jadvallari: kurslar, guruhlar, mavzular, mashg'ulotlar, materiallar, foydalanuvchilar, progress, savollar, javob variantlari, test sozlamalari, urinishlar, talaba javoblari, dars jadvali va uning kunlik o'zgarishlari
