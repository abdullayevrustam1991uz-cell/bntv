# BNTV o'quv platformasi uchun server: IT bo'limiga texnik so'rov

**Kimdan:** ____________________ (fan o'qituvchisi: U. Ibrohimov)
**Sana:** ____.12.2026

## Platforma haqida qisqacha

"Bojxona nazoratining texnik vositalari" fani uchun veb-platforma: ma'ruza matnlari, videolar, taqdimotlar va joriy testlar. Foydalanuvchilar: 1 o'qituvchi va taxminan 150–200 talaba (YUP va BI guruhlari). Talabalar kompyuter va telefondan, darsda va uyda kiradi.

Texnik tomondan bitta kichik ilova: Node.js (24 LTS) va SQLite baza (alohida baza serveri kerak emas). Ilova faqat ichki portda (`127.0.0.1:3000`) ishlaydi, tashqariga Caddy veb-serveri orqali HTTPS bilan chiqadi.

## Platformada saqlanadigan ma'lumotlar

Talabalarning F.I.Sh., guruhi, logini, test natijalari va qaysi mavzuni o'qigani. Bu shaxsga doir ma'lumot, shuning uchun platforma institut serverida turishi kerak. Ma'lumotlar uchinchi tomon xizmatlariga yuborilmaydi. Istisno: o'qituvchi YouTube'dagi videoni qo'shsa, talaba brauzeri uni YouTube'dan ochadi, interfeys shrifti esa Google Fonts'dan yuklanadi. Kerak bo'lsa shriftni serverning o'ziga ko'chirsa bo'ladi.

Parollar ochiq saqlanmaydi (scrypt xeshi), sessiyalar xavfsiz cookie bilan.

## So'raladigan resurslar

| Resurs | Talab |
|---|---|
| Server | Virtual mashina yoki alohida server. **Ubuntu Server 24.04 LTS** (afzal) yoki 22.04. Windows Server 2019+ ham mumkin, lekin o'rnatish murakkabroq. |
| Protsessor va xotira | 2 vCPU, 2 GB RAM (1 GB ham ishlaydi, test paytida zaxira kerak) |
| Disk | Kamida 40 GB, kelajakda 100 GB gacha (MP4 videolar: 1 soatlik video 0,5–1 GB). Zaxira nusxalar uchun qo'shimcha joy. |
| Domen | Institut domenida subdomen, masalan `bntv.<institut-domeni>.uz`, A yozuvi server IP manziliga. |
| Tarmoq (kiruvchi) | 443 (HTTPS) va 80 (HTTP, HTTPS ga yo'naltirish va sertifikat olish uchun) internetdan ochiq. Talabalar uydan ham kirishi kerak. 22 (SSH) faqat institut tarmog'idan yoki VPN orqali. |
| Tarmoq (chiquvchi) | Let's Encrypt (sertifikatni avtomatik olish va yangilash uchun), o'rnatish va yangilash paytida `registry.npmjs.org` va `nodejs.org`. |
| Kirish | O'rnatish uchun SSH akkaunt (`sudo` huquqi bilan) yoki IT xodimi bilan birga o'rnatish. |

Agar institut o'z SSL sertifikatini bersa (Let's Encrypt o'rniga), uni ham ishlatsa bo'ladi.

## Zaxira nusxa

Platforma har kuni 02:30 da bazani va yuklangan fayllarni `/var/backups/bntv` papkasiga nusxalaydi (oxirgi 30 kun). Shu papkani institutning umumiy zaxira tizimiga qo'shishni yoki boshqa serverga muntazam ko'chirishni so'raymiz.

## O'rnatish

Batafsil yo'riqnoma tayyor (`docs/joylash.md`), sozlama fayllari `app/deploy/` da: systemd xizmati (ilova cheklangan `bntv` foydalanuvchisi nomidan, faqat o'z papkalariga yoza oladi), Caddy sozlamasi, kunlik zaxira taymeri. O'rnatish taxminan 1 soat oladi.

## IT bo'limiga savollar

1. Server Linux (Ubuntu) bo'ladimi yoki Windows?
2. Subdomen berish mumkinmi va qaysi nom bilan?
3. Server internetdan ochiq bo'ladimi (talabalar uydan kirishi uchun) yoki faqat institut ichki tarmog'ida?
4. SSH kirish beriladimi yoki o'rnatishni IT xodimi bilan birga qilamizmi?
5. Zaxira nusxalar institutning qaysi tizimiga ko'chiriladi?
6. Serverga kim mas'ul bo'ladi (o'chib qolsa, yangilanishlar)?
