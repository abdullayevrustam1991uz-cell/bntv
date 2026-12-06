---
name: "bntv-test-tuzuvchi"
description: "Ma'ruza matni yoki o'quv dastur mazmunidan har bir mavzu/darsga 10 ta test savolini ?/+/- formatida tuzib, HeRo va BNTV platformasiga tayyor .docx qilib beradi."
---

# BNTV test tuzuvchi

"Bojxona nazorati texnik vositalari" (BNTV) fani va shunga o'xshash texnik fanlar uchun ma'ruza materialidan joriy nazorat testlarini tuzadi.

## Qachon ishlatiladi
- Foydalanuvchi ma'ruza matni, taqdimot, darslik bo'limi yoki o'quv dastur mazmunini berib, test so'raganda.
- "Har bir darsga 10 ta test", "test tuz", "savollar tayyorla" kabi so'rovlarda.

## Kirish ma'lumotlari
1. Material: .docx, .pdf, .pptx yoki matn. Avval to'liq o'qing.
2. Mavzu raqami va nomi (kalendar rejadagi kabi).
3. Til: o'zbek (lotin) yoki rus. Rus guruhlari (BI-524, BI-523) uchun savollar rus tilida.
4. Agar aytilmasa: har bir mavzuga 10 ta savol, 4 ta variant, bitta to'g'ri javob.

## Savol tuzish qoidalari
- Har bir savol FAQAT berilgan materialdagi faktga asoslansin. Materialda yo'q fakt, model raqami yoki raqamli qiymatni o'ylab topmang. Material yetarli bo'lmasa, kamroq savol tuzing va buni ochiq ayting.
- Savollarni mavzu bo'yicha teng taqsimlang: tushunchalar, qurilma vazifasi, qo'llash sharoiti, xavfsizlik talablari.
- Bitta to'g'ri javob; qolgan uchtasi ishonarli, ammo aniq noto'g'ri bo'lsin. "Barchasi to'g'ri" / "Hech biri" variantlaridan qoching.
- To'g'ri javob uzunligi va joyi bo'yicha ajralib turmasin (platforma variantlarni aralashtiradi, lekin uzunlik baribir sezilmasin).
- Savollar bir-birini takrorlamasin va bir savol boshqasining javobini oshkor qilmasin.
- O'zbek lotin imlosi: oʻ, gʻ va tutuq belgisi (ʼ) to'g'ri yozilsin.
- Har bir savol yonida (alohida kalit jadvalida) materialdagi manba joyini qayd eting: bo'lim yoki slayd raqami.

## Chiqish formati
HeRo va BNTV platformasi import qiladigan matn formati:

```
?Savol matni
+To'g'ri javob
-Noto'g'ri javob
-Noto'g'ri javob
-Noto'g'ri javob
```

- Har bir savol `?` bilan, to'g'ri javob `+` bilan, noto'g'rilari `-` bilan boshlanadi; belgidan keyin bo'sh joy qo'ymang.
- Savollar orasida bitta bo'sh qator.

## Fayl
1. docx skill'ini yuklang va .docx fayl yarating: sarlavha "N-mavzu. Mavzu nomi — test savollari", ostida guruh(lar) va til.
2. Asosiy qism: yuqoridagi ?/+/- formatidagi 10 ta savol (oddiy matn, raqamlarsiz, ro'yxat formatlashsiz — import buzilmasin).
3. Oxirida alohida sahifa: "Kalit va manbalar" jadvali — №, to'g'ri javob, material ichidagi manba.
4. Fayl nomi: `NN-mavzu_test_uz.docx` yoki `NN-mavzu_test_ru.docx`.
5. Faylni foydalanuvchiga yuboring va bir jumlada: nechta savol, qaysi mavzu, qaysi joylarni tekshirish kerakligini ayting.

## Tekshiruv
Yuborishdan oldin:
- Har bir savolda aynan bitta `+` borligini va 4 ta variant borligini tekshiring.
- Har bir to'g'ri javobni materialdagi manba bilan solishtiring.
- Faylni ochib, formatlash ?/+/- qatorlarini buzmaganini ko'ring.

Testlar o'qituvchi tekshirib chiqishi uchun qoralama ekanini foydalanuvchiga eslating.