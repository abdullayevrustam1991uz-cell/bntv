# Platformani serverga joylash

Holat: 05.12.2026. Ilova serverga joylashga tayyor, lekin hali hech qayerga joylanmagan. Sozlama fayllari `app/deploy/` da.

**Qaror (05.12.2026):** platforma institut serverida turadi. IT bo'limiga yuboriladigan texnik so'rov: `docs/it-bolimiga-sorov.md`. Javob kelgach (Linux/Windows, domen, internetdan ochiqligi, SSH) shu yo'riqnoma bo'yicha o'rnatiladi.

## 0. Railway: sinov serveri (faqat sinov ma'lumotlari bilan)

Railway serverlari AQSh, Yevropa va Osiyoda, O'zbekistonda emas. Shuning uchun bu yerga **haqiqiy talabalar ro'yxatini yuklamang**: faqat o'qituvchi akkaunti va 2–3 ta o'ylab topilgan "talaba" bilan sinash uchun. Haqiqiy ish uchun institut serveri (pastda).

Loyihada tayyor: `package.json` va `railway.json` (bntv papkasida: qurish, ishga tushirish, `/api/health` tekshiruvi), `.railwayignore` (`materials/`, `prototype/`, `docs/` yuklanmaydi). Birinchi ishga tushishda baza o'zi yaratiladi (`BNTV_AUTO_SEED=1`).

**1. Railway CLI va kirish** (PowerShell, bir marta):

```powershell
npm install -g @railway/cli
```

```powershell
railway login
```

Brauzer ochiladi, Railway akkauntingiz bilan tasdiqlaysiz.

**2. Loyiha yaratish va yuklash:**

```powershell
cd "D:\Cloude AI\bntv"
```

```powershell
railway init
```

Nomini `bntv-sinov` deb bering. Keyin:

```powershell
railway up
```

**3. Railway saytida (dashboard) sozlash:**
- Servisni oching → **Volume** qo'shing, **Mount path: `/data`**. Baza va yuklangan fayllar shu yerda turadi; volume'siz har yangilanishda hammasi o'chib ketadi.
- **Variables** bo'limida qo'shing:
  - `BNTV_STORAGE` = `/data`
  - `BNTV_AUTO_SEED` = `1`
  - `BNTV_SECURE_COOKIES` = `1`
  - `BNTV_TEACHER_PASSWORD` = o'qituvchi paroli (kamida 10 belgi; o'zingiz o'ylab toping, chatga yozmang)
- **Settings → Networking → Generate Domain**: `...up.railway.app` manzili beriladi, HTTPS o'zi ulanadi.
- O'zgaruvchilar saqlangach Railway qayta ishga tushiradi. **Deployments → Logs** da "Baza birinchi marta yaratildi" chiqishi kerak.

**4. Tekshirish:** berilgan manzilni oching, `ibrohimov` va o'sha parol bilan kiring. iPhone'da ham oching.

**Yangilash:** kod o'zgargach `D:\Cloude AI\bntv` da yana `railway up`. Baza volume'da qoladi, qayta yaratilmaydi.

**Eslatma:** Railway pullik (oylik tarif yoki sinov krediti, narxini saytda tekshiring). Volume hajmi cheklangan: videolarni YouTube'ga qo'yish ma'qul. Bu yerda avtomatik zaxira yo'q, sinov uchun shart emas.

## 1. Avval hal qilinadigan savollar

| Savol | Nima uchun muhim |
|---|---|
| Server qayerda: institut serveri yoki O'zbekistondagi VPS? | "Shaxsga doir ma'lumotlar to'g'risida"gi qonun fuqarolar ma'lumotini (talabalar F.I.Sh. va natijalari) O'zbekistondagi serverlarda saqlashni talab qiladi. Xorijiy bulut (AWS, Hetzner va h.k.) shuning uchun mos emas. Institut IT bo'limi bilan aniqlang. |
| Domen nomi bormi (masalan, `bntv.<institut-domeni>.uz`)? | Domen bo'lsa HTTPS avtomatik ulanadi. Domen bo'lmasa platforma faqat institut ichki tarmog'ida, IP manzil bilan ishlaydi, talabalar uydan kira olmaydi. |
| Server Linux'mi yoki Windows'mi? | Asosiy yo'riqnoma Ubuntu uchun (eng oddiy va arzon). Windows uchun qisqa yo'riqnoma pastda. |

**Server talablari** (1 o'qituvchi, ~200 talaba): 1–2 vCPU, 2 GB RAM, disk 40 GB dan (videolar ko'p joy oladi: 1 soatlik MP4 0,5–1 GB; videolarni YouTube'ga qo'yish diskni tejaydi). Ubuntu 24.04, Node.js 24 yoki yangiroq.

## 2. Ubuntu serverga o'rnatish

Quyidagi buyruqlar serverda, `sudo` huquqi bor foydalanuvchi bilan bajariladi.

**2.1. Node.js va Caddy**

Node.js 24: https://nodejs.org/en/download (Linux, "package manager" bo'limidagi rasmiy yo'riqnoma). Tekshirish: `node -v` → `v24...` yoki yangiroq.

Caddy (HTTPS va reverse proxy): https://caddyserver.com/docs/install , "Debian, Ubuntu" bo'limi.

**2.2. Ilova uchun foydalanuvchi va papkalar**

```bash
sudo useradd --system --home /opt/bntv --shell /usr/sbin/nologin bntv
sudo mkdir -p /opt/bntv /var/lib/bntv /var/backups/bntv /etc/bntv
sudo chown bntv:bntv /var/lib/bntv /var/backups/bntv
sudo chmod 750 /var/lib/bntv /var/backups/bntv
```

**2.3. Fayllarni ko'chirish**

Windows kompyuterda (PowerShell), `D:\Cloude AI\bntv` papkasidan arxiv qilish:

```powershell
tar -czf "$env:USERPROFILE\Desktop\bntv.tgz" --exclude=node_modules --exclude=storage --exclude=backups -C "D:\Cloude AI\bntv" app data
```

Serverga yuborish (`user` va `server` ni o'zingiznikiga almashtiring):

```powershell
scp "$env:USERPROFILE\Desktop\bntv.tgz" user@server:/tmp/
```

Serverda ochish va kutubxonalarni o'rnatish:

```bash
sudo tar -xzf /tmp/bntv.tgz -C /opt/bntv
cd /opt/bntv/app && sudo npm ci --omit=dev
sudo chown -R root:root /opt/bntv && sudo chmod -R a+rX /opt/bntv
```

Ilova kodi `root` niki, `bntv` foydalanuvchisi uni faqat o'qiydi; yozish faqat `/var/lib/bntv` va `/var/backups/bntv` ga.

**2.4. Sozlamalar**

```bash
sudo cp /opt/bntv/app/deploy/bntv.env.example /etc/bntv/bntv.env
sudo chown root:bntv /etc/bntv/bntv.env && sudo chmod 640 /etc/bntv/bntv.env
```

Domen yo'q, faqat ichki tarmoq bo'lsa, `/etc/bntv/bntv.env` da `BNTV_SECURE_COOKIES=0` qiling.

**2.5. Bazani yaratish va o'qituvchi paroli**

```bash
cd /opt/bntv/app
sudo -u bntv node --env-file=/etc/bntv/bntv.env scripts/seed.js
```

Buyruq o'qituvchi (`ibrohimov`) parolini **bir marta** chiqaradi, saqlab qo'ying. `--demo` ni serverda ishlatmang (sinov talabalari yaratadi).

**2.6. Xizmatni ishga tushirish**

```bash
sudo cp /opt/bntv/app/deploy/bntv.service /opt/bntv/app/deploy/bntv-backup.service /opt/bntv/app/deploy/bntv-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now bntv bntv-backup.timer
curl http://127.0.0.1:3000/api/health
```

Oxirgi buyruq `{"ok":true}` qaytarishi kerak.

**2.7. HTTPS (Caddy)**

```bash
sudo cp /opt/bntv/app/deploy/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile      # bntv.example.uz ni haqiqiy domenga almashtiring
sudo mkdir -p /var/log/caddy && sudo chown caddy:caddy /var/log/caddy
sudo systemctl reload caddy
```

Domenning DNS yozuvi (A) server IP manziliga qaragan bo'lishi kerak.

**2.8. Firewall**

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

3000-port ochilmaydi: ilova faqat `127.0.0.1` da tinglaydi, tashqaridan faqat Caddy orqali kiriladi.

## 3. Ishga tushgandan keyin tekshirish

- Brauzerda `https://<domen>` ochiladi, manzil satrida qulf belgisi bor.
- `ibrohimov` bilan kirish, Talabalar bo'limida bitta guruhni Excel'dan import qilish.
- Telefonda (iPhone) talaba sifatida kirish, mavzu va video ochilishi.
- `sudo systemctl start bntv-backup` → `/var/backups/bntv` da `bntv-....db` paydo bo'ladi.

## 4. Kundalik ish

| Vazifa | Buyruq |
|---|---|
| Holat va xatolar | `systemctl status bntv`, `journalctl -u bntv -n 100` |
| Qayta ishga tushirish | `sudo systemctl restart bntv` |
| O'qituvchi parolini tiklash | `cd /opt/bntv/app && sudo -u bntv node --env-file=/etc/bntv/bntv.env scripts/set-password.js ibrohimov` |
| Zaxira qo'lda | `sudo systemctl start bntv-backup` |
| Zaxiralar ro'yxati | `ls -lh /var/backups/bntv` |

Talaba parolini serverga kirmasdan, o'qituvchi o'zi "Talabalar" bo'limida "Yangi parol" bilan beradi.

**Zaxira:** har kuni 02:30 da baza nusxalanadi (oxirgi 30 tasi saqlanadi), yangi yuklangan fayllar `/var/backups/bntv/files` ga ko'chiriladi. Zaxira o'sha serverning o'zida turadi: disk buzilsa, u ham yo'qoladi. Haftada bir marta `/var/backups/bntv` ni boshqa joyga (institutning boshqa serveri yoki tashqi disk) ko'chiring, masalan Windows'dan:

```powershell
scp -r user@server:/var/backups/bntv "D:\BNTV-zaxira"
```

**Zaxiradan tiklash:**

```bash
sudo systemctl stop bntv
sudo -u bntv cp /var/backups/bntv/bntv-2026-12-05_0230.db /var/lib/bntv/bntv.db
sudo -u bntv rm -f /var/lib/bntv/bntv.db-wal /var/lib/bntv/bntv.db-shm
sudo -u bntv cp -rn /var/backups/bntv/files/. /var/lib/bntv/files/
sudo systemctl start bntv
```

## 5. Yangilash (yangi versiya chiqqanda)

Windows'da 2.3 dagi kabi arxiv qilib serverga yuboring, keyin serverda:

```bash
sudo systemctl start bntv-backup             # avval zaxira
sudo rm -rf /opt/bntv/app.old && sudo mv /opt/bntv/app /opt/bntv/app.old
sudo tar -xzf /tmp/bntv.tgz -C /opt/bntv
cd /opt/bntv/app && sudo npm ci --omit=dev
sudo systemctl restart bntv
```

Bazaga yangi ustunlar kerak bo'lsa, server ishga tushganda o'zi qo'shadi (`src/db.js`, `ADDED_COLUMNS`). `seed` ni qayta ishlatmang, `--reset` esa butun bazani o'chiradi. Muammo bo'lsa: `app` ni o'chirib, `app.old` ni qaytarib nomlang va qayta ishga tushiring.

## 6. Windows server bo'lsa

1. Node.js 24 LTS (nodejs.org dan .msi) va Caddy (caddyserver.com dan `caddy.exe`) o'rnatiladi.
2. Fayllar `C:\bntv\app` va `C:\bntv\data` ga, keyin `C:\bntv\app` da `npm ci --omit=dev`.
3. `C:\bntv\bntv.env` (namunasi `deploy\bntv.env.example`), yo'llar Windows uslubida: `BNTV_STORAGE=C:\bntv\storage`, `BNTV_BACKUP_DIR=C:\bntv\backups`.
4. Baza: `node --env-file=C:\bntv\bntv.env scripts\seed.js`.
5. Doimiy ishlashi uchun xizmat qilib ro'yxatdan o'tkazish kerak (Windows o'zi Node ilovasini xizmat qilib ishga tushira olmaydi). IT bo'limi odatda NSSM yoki WinSW dan foydalanadi: buyruq `node --env-file=C:\bntv\bntv.env src\server.js`, ishchi papka `C:\bntv\app`. Caddy ham xuddi shunday xizmat bo'ladi.
6. Zaxira: Task Scheduler'da har kuni `node --env-file=C:\bntv\bntv.env scripts\backup.js` (ishchi papka `C:\bntv\app`).
