# BNTV platformasini rivojlantirish uchun skill'lar

5-dekabr, 2026 · Rustam

BNTV o'quv platformasini rivojlantirish uchun skill'lar ikki guruhga bo'linadi: hozir ishlaydiganlari (14 ta) va avval o'rnatilishi kerak bo'lganlari (3 ta to'plam). Birinchi navbatda **frontend-design**, **artifact-emulator**, **bntv-test-tuzuvchi** va **xlsx** kerak bo'ladi.

## Hozir mavjud: platformaning o'zi uchun

Bu skill'lar o'rnatilgan va darhol ishlaydi. Ular interfeys, dizayn va platformani tekshirish uchun.

| Skill | Platformada nima uchun |
| --- | --- |
| `frontend-design:frontend-design` | Interfeysni chiroyli va qulay qilish, yangi sahifalarni qurish |
| `design:design-critique` | Hozirgi ko'rinishni tahlil qilib, kamchiliklarini topish |
| `design:accessibility-review` | Telefonda ishlashi, kontrast va ko'zi ojiz foydalanuvchilar uchun tekshiruv |
| `design:ux-copy` | Tugmalar, xabarlar va bo'sh holat matnlarini aniq yozish |
| `design:design-system` | Ranglar, shriftlar va komponentlarni bir tizimga solish |
| `design:user-research` | Talaba va o'qituvchilardan so'rovnoma tuzish, fikr yig'ish |
| `design:research-synthesis` | Yig'ilgan fikrlarni tahlil qilib, ustuvor vazifalarni aniqlash |
| `anthropic-skills:artifact-emulator` | Platforma telefon va kompyuterda qanday ko'rinishini skrinshot qilib tekshirish |
| `dataviz` | Natijalar va statistika grafiklari: guruh o'rtachasi, savollar tahlili |

## Hozir mavjud: material va testlar uchun

Bu skill'lar ma'ruza matnlari, taqdimotlar, jadvallar va testlarni tayyorlaydi.

| Skill | Platformada nima uchun |
| --- | --- |
| `anthropic-skills:bntv-test-tuzuvchi` | Har bir mavzuga 10 ta test, ?/+/- formatida, tayyor .docx |
| `anthropic-skills:docx` | Ma'ruza matnlari va testlarni Word'dan o'qish va Word'ga yozish |
| `anthropic-skills:pptx` | Taqdimotlarni o'qish yoki yaratish |
| `anthropic-skills:xlsx` | Talabalar ro'yxatini Excel'dan import, natijalarni Excel'ga eksport qilish |
| `anthropic-skills:pdf`, `anthropic-skills:pdf-reading` | Dars jadvallari va hujjatlarni PDF'dan o'qish |
| `anthropic-skills:skill-creator` | Yangi skill'lar yaratish va mavjudlarini yaxshilash |

## O'rnatish kerak: Claude Education Skills Library

To'plamda o'qituvchilar uchun 165 ta pedagogik skill bor. Uni kompyuterdagi Claude ilovasi yoki claude.ai saytidan karta orqali o'rnatish kerak. Platforma uchun eng foydalilari:

| Skill | Platformada nima uchun |
| --- | --- |
| `assessment-design-orchestrator` | Joriy, oraliq va yakuniy nazorat tizimini loyihalash |
| `assessment-validity-checker` | Testlar haqiqatan bilimni o'lchayaptimi, shuni tekshirish |
| `hinge-question-designer` | Dars o'rtasida tushunganlikni tekshiradigan savollar |
| `retrieval-practice-generator` | O'tilgan mavzularni takrorlatadigan mashqlar |
| `spaced-practice-scheduler` | Takrorlash jadvali: masalan, 3-mavzu 1 hafta va 1 oydan keyin qayta so'raladi |
| `criterion-referenced-rubric-generator` | Mustaqil ta'lim va Simfox topshiriqlari uchun baholash mezonlari |
| `backwards-design-unit-planner`, `scope-and-sequence-designer` | Mavzular ketma-ketligi va kurs rejasi |
| `learning-analytics-interpretation-guide`, `gap-analysis-from-student-work` | Natijalardan talabalarning zaif joylarini topish |
| `dual-coding-designer` | Ma'ruzaga sxema va rasmlarni (rentgen tasvirlari, qurilma sxemalari) to'g'ri qo'shish |

## O'rnatish kerak: Study Desk va QuizWrangler

Ikkala to'plam ham test bilan ishlashga mo'ljallangan va xuddi shu karta orqali o'rnatiladi.

| To'plam | Skill | Platformada nima uchun |
| --- | --- | --- |
| Study Desk | `study-quiz`, `study-exam`, `study-cards` | Materialdan test, sinov imtihoni va kartochkalar tuzish |
| Study Desk | `study-grade` | Javoblarni tekshirish |
| QuizWrangler | `quizwrangler-qti`, `quizwrangler-csv` | Testlarni boshqa LMS tizimlariga (QTI, CSV) eksport qilish |

## Tavsiya: birinchi navbatdagi to'plam

Platformaning keyingi bosqichi uchun hozir mavjud to'rtta skill yetarli: `frontend-design`, `artifact-emulator`, `bntv-test-tuzuvchi` va `xlsx`. Ular bilan quyidagi ishlarni darhol boshlash mumkin:

- [ ] Dars jadvaliga kunlik o'zgarishlar (ko'chirildi, bekor qilindi, boshqa xona)
- [ ] Talabalar ro'yxatini Excel'dan import, natijalarni Excel'ga eksport
- [ ] Qolgan mavzular uchun 10 tadan test (ma'ruza matnlari kelgach)
- [ ] Platformani telefonda tekshirish

Education Skills Library keyingi bosqichda, ya'ni baholash tizimi va takrorlash mashqlarini loyihalashda kerak bo'ladi.
