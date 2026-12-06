// BNTV platformasi interfeysi. Prototip (prototype/index.html) mantig'i asosida,
// ma'lumotlar localStorage o'rniga server API'sidan olinadi.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);

// ---------- API ----------
class AuthError extends Error {}

async function api(method, path, body) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body ?? {});
  }
  const res = await fetch(path, opts);
  let data = null;
  try { data = await res.json(); } catch { /* bo'sh javob */ }
  if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
    S.me = null;
    renderLogin('Sessiya tugadi, qaytadan kiring');
    throw new AuthError();
  }
  if (!res.ok) throw new Error(data?.error || `Xatolik (${res.status})`);
  return data;
}

const uploadFile = (file, kind, { onProgress }) =>
  uploadTo(`/api/topics/${S.cur}/files?kind=${kind}&lang=${grp().lang}`, file, onProgress);

// ---------- Holat ----------
// Jadvalda qaysi darslar ko'rinadi: 'a' amaliy, 'm' ma'ruza, 'all' hammasi. O'qituvchi faqat amaliy o'tadi.
function savedTy() {
  try { const v = localStorage.getItem('bntv-ty'); return ['a', 'm', 'all'].includes(v) ? v : 'a'; } catch { return 'a'; }
}
// Guruh tili bo'yicha: 'uz', 'ru' yoki 'all'.
function savedLang() {
  try { const v = localStorage.getItem('bntv-lang'); return ['uz', 'ru', 'all'].includes(v) ? v : 'all'; } catch { return 'all'; }
}
const S = {
  me: null,
  groups: [], topics: [], sched: null, tests: [],
  gi: 0, view: 'jad', cur: null, tab: 'lec', wk: null, onlyG: false, tyF: savedTy(), lgF: savedLang(),
  detail: null, qbank: null, results: null, flash: '', stuTopic: null, uploading: false, imgv: 1,
  run: null, // talaba yechayotgan yoki natijasini ko'rayotgan urinish
  stu: null, imp: null, creds: null, // talabalar ro'yxati, import ko'rib chiqish, bir martalik parollar
};

const DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const isTeacher = () => S.me?.role === 'teacher';
const grp = () => (isTeacher()
  ? S.groups[S.gi]
  : { name: S.me.group_name, lang: S.me.group_lang });
const PARA = () => S.sched.pairs.map((p) => [p.start_time, p.end_time]);
const topicById = (id) => S.topics.find((t) => t.id === id);
const schedTopic = (id) => S.sched.topics.find((t) => t.id === id);
const titleIn = (t, lang) => (lang === 'ru' ? t.title_ru || t.title_uz : t.title_uz);
const ttl = (t) => t.title ?? titleIn(t, grp().lang);

// ---------- Sanalar ----------
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const monday = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addD(x, -((x.getDay() + 6) % 7)); };
const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
const semOf = (id) => S.sched.semesters.find((s) => s.id === id);
const semStart = (sm) => parseD(semOf(sm).start_date);

// ---------- Jadvaldan darslar hisoblash ----------
// "Maʼruza/Seminar" (YUP) darslarida ma'ruza va amaliy navbatma-navbat keladi.
const alternating = (slot) => slot.kind.includes('/');
const slotType = (slot) => (slot.kind.startsWith('Amaliy') ? 'a' : 'm');
const slotTimes = (slot) => slot.times.map((t) => [t.weekday - 1, t.pair - 1]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const firstDay = (slot) => (slot.first_date ? parseD(slot.first_date) : semStart(slot.semester_id));

function lessonItems(slot) {
  const g = slot.groups.map((n) => S.sched.groups[n]).find(Boolean);
  const seq = g ? g.lessons : [];
  return alternating(slot) ? seq.flatMap((t) => [{ tid: t, ty: 'm' }, { tid: t, ty: 'a' }]) : seq.map((t) => ({ tid: t, ty: slotType(slot) }));
}

function slotEvents(slot) {
  const its = lessonItems(slot);
  const sl = slotTimes(slot);
  if (!sl.length) return [];
  const f = firstDay(slot);
  const out = [];
  const cnt = { m: 0, a: 0 };
  let w = monday(f);
  for (let k = 0; out.length < its.length && k < 60; k++, w = addD(w, 7)) {
    for (const [wd, p] of sl) {
      const d = addD(w, wd);
      if (d < f || out.length >= its.length) continue;
      const x = its[out.length];
      cnt[x.ty]++;
      out.push({ slot, tid: x.tid, ty: x.ty, n: cnt[x.ty], date: d, p });
    }
  }
  return out;
}

const semEvents = (sm) => S.sched.slots.filter((s) => s.semester_id === sm).flatMap(slotEvents);

function sessions(ty) {
  const name = grp().name;
  return S.sched.slots.filter((s) => s.groups.includes(name)).flatMap(slotEvents).filter((e) => e.ty === ty);
}

const chips = (tid) => sessions('m').filter((s) => s.tid === tid).map((s) => `<span class="chip">${s.n}-maʼruza · ${fmt(s.date)}</span>`).join('')
  + sessions('a').filter((s) => s.tid === tid).map((s) => `<span class="chip am">${s.n}-amaliy · ${fmt(s.date)}</span>`).join('');

function groupTopicIds() {
  const g = S.sched.groups[grp().name];
  return g ? [...new Set(g.lessons)] : [];
}

// ---------- Sarlavha ----------
function header() {
  const ctl = $('ctl');
  const info = $('ginfo');
  if (!S.me) { ctl.innerHTML = ''; info.hidden = true; return; }
  if (isTeacher()) {
    ctl.innerHTML = `<label class="sr" for="gSel">Guruh</label><select id="gSel">${S.groups.map((g, i) => `<option value="${i}" ${i === S.gi ? 'selected' : ''}>${esc(g.name)} · ${esc(g.semester_name)}</option>`).join('')}</select>
      <span class="who"><b>Oʻqituvchi</b></span><button class="out" id="logout">Chiqish</button>`;
    const g = grp();
    info.hidden = false;
    info.innerHTML = `<span><b>${esc(g.direction)}</b>, ${g.course}-kurs</span><span>Semestr: <b>${esc(g.semester_name)}</b></span><span>Maʼruza <b>${g.hours_lecture}</b> · Amaliy <b>${g.hours_practice}</b> · MT <b>${g.hours_independent}</b> soat</span><span>Taʼlim tili: <b>${g.lang === 'ru' ? 'rus' : 'oʻzbek'}</b></span><span>Talabalar: <b>${g.students}</b></span>`;
  } else {
    ctl.innerHTML = `<span class="who"><b>${esc(S.me.full_name)}</b>${esc(S.me.group_name)} guruhi</span><button class="out" id="logout">Chiqish</button>`;
    info.hidden = true;
  }
}

function render() {
  header();
  if (!S.me) return;
  if (isTeacher()) renderTeacher(); else renderStudent();
}

function showError(err) {
  if (err instanceof AuthError) return;
  S.flash = '';
  const el = $('msg');
  if (el) { el.className = 'err'; el.textContent = err.message; } else alert(err.message);
}

// ---------- Kirish ----------
function renderLogin(message = '') {
  header();
  $('app').innerHTML = `<form class="login" id="loginForm" novalidate>
    <h2>Tizimga kirish</h2>
    <p class="note" style="margin:0">Login va parolni oʻqituvchingiz beradi.</p>
    <div class="f"><label class="lbl" for="lg">Login</label><input type="text" id="lg" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
    <div class="f"><label class="lbl" for="pw">Parol</label><input type="password" id="pw" autocomplete="current-password" required></div>
    <p class="err" id="lgErr" role="alert">${esc(message)}</p>
    <button class="btn" type="submit" id="lgBtn">Kirish</button>
  </form>`;
  $('lg').focus();
}

async function doLogin(e) {
  e.preventDefault();
  const btn = $('lgBtn');
  btn.disabled = true;
  try {
    const { user } = await api('POST', '/api/login', { login: $('lg').value, password: $('pw').value });
    S.me = user;
    await loadAll();
  } catch (err) {
    $('lgErr').textContent = err.message;
    btn.disabled = false;
  }
}

async function loadAll() {
  if (isTeacher()) {
    const [g, t, s] = await Promise.all([api('GET', '/api/groups'), api('GET', '/api/topics'), api('GET', '/api/schedule')]);
    S.groups = g.groups; S.topics = t.topics; S.sched = s;
    const today = new Date();
    const cur = S.groups.findIndex((x) => semStart(x.semester_id) <= today && S.sched.slots.some((sl) => sl.groups.includes(x.name)));
    S.gi = Math.max(0, cur);
  } else {
    const [t, s, ts] = await Promise.all([api('GET', '/api/topics'), api('GET', '/api/schedule'), api('GET', '/api/tests')]);
    S.topics = t.topics; S.sched = s; S.tests = ts.tests;
  }
  render();
}

async function refreshTopics() {
  S.topics = (await api('GET', '/api/topics')).topics;
}

// ---------- O'qituvchi ----------
const subnav = () => `<nav class="subnav noprint" aria-label="Oʻqituvchi boʻlimlari"><button data-view="jad" aria-current="${S.view === 'jad'}">Dars jadvali</button><button data-view="top" aria-current="${S.view === 'top'}">Mavzular va materiallar</button><button data-view="stu" aria-current="${S.view === 'stu'}">Talabalar</button></nav>`;

// ---------- Talabalar (o'qituvchi) ----------
function renderStudents() {
  const g = grp();
  if (!S.stu || S.stu.groupId !== g.id) {
    $('app').innerHTML = `${subnav()}<p class="empty">Yuklanmoqda…</p>`;
    loadStudents();
    return;
  }
  const list = S.stu.students;
  const active = list.filter((s) => s.active);
  const msg = `<span class="okm" id="msg" role="status">${esc(S.flash)}</span>`;
  S.flash = '';

  const creds = S.creds ? `<section class="creds" id="creds"><div class="jh"><div><h2 style="font-size:22px">Login va parollar · ${esc(g.name)}</h2><p class="note" style="margin:2px 0 0">Parollar faqat hozir koʻrinadi, serverda ochiq holda saqlanmaydi. Yuklab oling yoki chop eting va talabalarga tarqating.</p></div><div class="bar noprint" style="margin:0"><button class="btn" id="credCsv">Yuklab olish (CSV)</button><button class="btn gh" id="credPrint">Chop etish</button><button class="btn gh" id="credClose">Yopish</button></div></div>
    <div class="scroll"><table><thead><tr><th>F.I.Sh</th><th>Login</th><th>Parol</th></tr></thead><tbody>${S.creds.map((c) => `<tr><td>${esc(c.full_name)}</td><td><code>${esc(c.login)}</code></td><td><code>${esc(c.password)}</code></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Platforma manzili: <b>${esc(location.origin)}</b>. Talaba birinchi kirishda parolni oʻzgartira olmaydi (keyingi bosqich), parolni yoʻqotsa «Yangi parol» bilan qayta beriladi.</p></section>` : '';

  const preview = S.imp ? `<section class="box" style="margin-bottom:18px"><h3 style="margin:0 0 6px;font-size:18px">Import: ${esc(S.imp.fileName)}</h3>
    ${S.imp.warnings.map((w) => `<p class="err">${esc(w)}</p>`).join('')}
    <p class="note">${S.imp.students.length} ta talaba topildi. Belgini olib tashlasangiz, u qoʻshilmaydi. «Bor» deb belgilanganlar ${esc(g.name)} guruhida allaqachon mavjud va qayta qoʻshilmaydi.</p>
    <div class="scroll" style="margin-top:10px"><table><thead><tr><th></th><th>F.I.Sh</th><th>Login</th></tr></thead><tbody>${S.imp.students.map((s, i) => `<tr><td><input type="checkbox" data-impchk="${i}" ${s.exists ? 'disabled' : s.skip ? '' : 'checked'} aria-label="${esc(s.full_name)} qoʻshilsin"></td><td>${esc(s.full_name)}${s.exists ? ' <span class="stat off">bor</span>' : ''}</td><td>${s.login ? `<code>${esc(s.login)}</code>` : '<span class="note">avtomatik</span>'}</td></tr>`).join('')}</tbody></table></div>
    <div class="bar"><button class="btn y" id="impSave">Tanlanganlarni qoʻshish (${S.imp.students.filter((s) => !s.exists && !s.skip).length})</button><button class="btn gh" id="impCancel">Bekor qilish</button></div></section>` : '';

  $('app').innerHTML = `${subnav()}<div class="noprint"><div class="jh"><div><h2>Talabalar</h2><p class="note" style="margin:2px 0 0">${esc(g.name)} · faol: ${active.length}${list.length > active.length ? ` · faolsiz: ${list.length - active.length}` : ''}</p></div>
    <div class="bar" style="margin:0">${list.length ? '<button class="btn gh" id="stuDelAll">Barchasini oʻchirish</button>' : ''}<label class="btn y" for="stuFile">Excel'dan import</label><input type="file" id="stuFile" accept=".xlsx,.csv" hidden></div></div>
    <p class="note" style="margin:0 0 14px">Excel (.xlsx) yoki CSV fayl: «F.I.Sh» (yoki «Familiya», «Ism») sarlavhali ustun boʻlsin. «Login» va «Guruh» ustunlari ixtiyoriy. Login boʻlmasa, familiya va ism harfidan yasaladi (masalan <code>abdullayev.s</code>).</p>
    ${msg}</div>
    ${creds}<div class="noprint">${preview}
    <div class="bar" style="margin:0 0 14px"><label class="sr" for="newStu">Yangi talaba F.I.Sh</label><input type="text" id="newStu" placeholder="Familiya Ism Otasining ismi" style="max-width:420px"><button class="btn gh" id="addStu">Talaba qoʻshish</button></div>
    ${list.length ? `<div class="scroll"><table><thead><tr><th>F.I.Sh</th><th>Login</th><th class="r">Oʻqilgan mavzu</th><th class="r">Testlar</th><th>Holat</th><th></th></tr></thead><tbody>${list.map((s) => `<tr${s.active ? '' : ' class="off"'}><td>${esc(s.full_name)}</td><td><code>${esc(s.login)}</code></td><td class="r">${s.completed}</td><td class="r">${s.attempts}</td><td>${s.active ? (s.last_session ? 'Kirgan' : '<span class="note">Hali kirmagan</span>') : '<span class="stat off">Faolsiz</span>'}</td><td><span class="fa"><button class="btn gh sm" data-resetpw="${s.id}">Yangi parol</button><button class="btn gh sm" data-active="${s.id}|${s.active ? 0 : 1}">${s.active ? 'Faolsizlantirish' : 'Faollashtirish'}</button><button class="btn gh sm" data-delstu="${s.id}">Oʻchirish</button></span></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${esc(g.name)} guruhida hali talaba yoʻq. Excel roʻyxatini import qiling yoki bittadan qoʻshing.</p>`}</div>`;
}

async function loadStudents() {
  const g = grp();
  try {
    const d = await api('GET', `/api/groups/${g.id}/students`);
    if (grp().id !== g.id) return;
    S.stu = { groupId: g.id, students: d.students };
    if (S.view === 'stu') render();
  } catch (err) { showError(err); }
}

async function afterStudentsChange(flash) {
  S.stu = null;
  S.results = null;
  S.groups = (await api('GET', '/api/groups')).groups;
  S.flash = flash;
  await loadStudents();
}

function downloadCreds() {
  const cell = (v) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ['F.I.Sh;Login;Parol;Manzil', ...S.creds.map((c) => [c.full_name, c.login, c.password, location.origin].map(cell).join(';'))];
  const blob = new Blob([`﻿${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${grp().name}_loginlar.csv`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function renderTeacher() {
  if (S.view === 'jad') return renderSchedule();
  if (S.view === 'stu') return renderStudents();
  const ids = groupTopicIds();
  const tops = ids.map(topicById).filter(Boolean);
  if (!tops.length) { $('app').innerHTML = `${subnav()}<p class="empty">Bu guruhga mavzular biriktirilmagan.</p>`; return; }
  if (!S.cur || !ids.includes(S.cur)) { S.cur = tops[0].id; S.detail = null; }
  const ss = sessions('m');
  const sa = sessions('a');
  const lang = grp().lang;
  const dots = (t) => {
    const c = t.content[lang] ?? {};
    return `<span class="dot ${c.lecture ? 'on' : ''}">Matn</span><span class="dot ${c.video ? 'on' : ''}">Video</span><span class="dot ${c.slides ? 'on' : ''}">Taqdimot</span><span class="dot ${c.questions >= 10 ? 'on' : c.questions ? 'half' : ''}">Test ${c.questions || 0}/10</span>${t.status === 'draft' ? '<span class="dot half">Qoralama</span>' : ''}`;
  };
  const tasks = grp().tasks.map((m) => `<li>${esc(m.title)} <small>· ${m.hours} soat${m.after_topic ? ` · ${m.after_topic}-mavzudan keyin` : ''}</small></li>`).join('');
  $('app').innerHTML = `${subnav()}<div class="grid"><aside class="side"><h2>Mavzular</h2><ul class="tl">${tops.map((t) => {
    const c = ss.filter((s) => s.tid === t.id).length;
    const ca = sa.filter((s) => s.tid === t.id).length;
    return `<li><button data-t="${t.id}" aria-current="${t.id === S.cur}"><span class="n">${t.num}</span><span class="t">${esc(ttl(t))}</span><span class="m"><span>${c} maʼruza · ${ca} amaliy</span>${dots(t)}</span></button></li>`;
  }).join('')}</ul>
  ${tasks ? `<div class="mt"><h3>Mustaqil taʼlim topshiriqlari</h3><ol>${tasks}</ol></div>` : ''}</aside>
  <section class="main" id="editor">${editor()}</section></div>`;
  if (!S.detail || S.detail.topic.id !== S.cur) loadDetail();
  const needBank = (S.tab === 'test' || S.tab === 'res') && (!S.qbank || S.qbank.key !== `${S.cur}-${lang}`);
  if (needBank) loadQbank();
  else if (S.tab === 'res' && S.qbank?.test && S.results?.key !== `${S.qbank.test.id}-${grp().id}`) loadResults();
}

async function loadDetail() {
  const id = S.cur;
  try {
    const d = await api('GET', `/api/topics/${id}`);
    if (S.cur !== id) return;
    S.detail = d;
    const ed = $('editor');
    if (ed && !S.uploading) ed.innerHTML = editor();
  } catch (err) { showError(err); }
}

async function loadQbank() {
  const key = `${S.cur}-${grp().lang}`;
  try {
    const d = await api('GET', `/api/topics/${S.cur}/questions?lang=${grp().lang}`);
    S.qbank = { key, ...d };
    const ed = $('editor');
    if (ed && S.tab === 'test') ed.innerHTML = editor();
    if (S.tab === 'res') {
      if (ed) ed.innerHTML = editor();
      loadResults();
    }
  } catch (err) { showError(err); }
}

const mats = (kind) => (S.detail?.materials ?? []).filter((m) => m.kind === kind && m.lang === grp().lang);
const fileUrl = (m, download) => `/api/materials/${m.id}/file${download ? '?download=1' : ''}`;
const sizeTx = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function youtubeId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(embed|shorts|live)\/([\w-]+)/);
      return m ? m[2] : null;
    }
  } catch { /* */ }
  return null;
}

function videoView(m) {
  if (!m) return '';
  if (m.has_file) return `<video controls playsinline preload="metadata" src="${fileUrl(m)}"></video>`;
  const id = youtubeId(m.url);
  if (id && /^[\w-]{6,20}$/.test(id)) {
    return `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="Video" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  }
  return `<p><a class="btn" href="${esc(m.url)}" target="_blank" rel="noopener">Videoni ochish</a></p><p class="note">${esc(m.url)}</p>`;
}

const uploadBox = () => `<div class="up" id="up" hidden><div class="meter"><i id="upBar" style="width:0"></i></div><span class="note" id="upTx"></span></div>`;

function editor() {
  const t = topicById(S.cur);
  if (!t) return '';
  const g = grp();
  const loaded = S.detail && S.detail.topic.id === S.cur;
  const tabs = [['lec', 'Maʼruza matni'], ['vid', 'Video'], ['sl', 'Taqdimot'], ['test', 'Test'], ['res', 'Natijalar']];
  const ruNote = g.lang === 'ru' ? ' (rus tilida)' : '';
  let body = '';
  const msg = `<span class="okm" id="msg" role="status">${esc(S.flash)}</span>`;
  if (!loaded && S.tab !== 'res') body = '<p class="empty">Yuklanmoqda…</p>';
  else if (S.tab === 'lec') {
    const lec = mats('lecture')[0];
    body = `${t.summary_uz ? `<div class="dastur"><b>Oʻquv dasturdagi mazmun</b>${esc(t.summary_uz)}</div>` : ''}<label class="lbl" for="lecTx">Maʼruza matni${ruNote}</label><textarea id="lecTx" placeholder="Maʼruza matnini shu yerga joylang yoki Word (.docx) fayldan yuklang">${esc(lec?.body ?? '')}</textarea><div class="bar"><button class="btn" id="lecSave">Saqlash</button><label class="btn gh" for="lecFile">Word yoki .txt fayldan</label><input type="file" id="lecFile" accept=".docx,.txt,.doc,.pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>${lec ? `<button class="btn gh" data-del="${lec.id}">Matnni oʻchirish</button>` : ''}${msg}</div><p class="note">Word (.docx) faylning matni maydonga tushadi, rasmlar va jadval chegaralari olinmaydi. Tekshirib, <b>Saqlash</b> ni bosing. PDF fayllarni «Taqdimot» tabiga yuklang.</p>`;
  } else if (S.tab === 'vid') {
    const v = mats('video')[0];
    body = `<label class="lbl" for="vidUrl">YouTube havolasi${ruNote}</label><input type="url" id="vidUrl" value="${esc(v?.url ?? '')}" placeholder="https://youtu.be/..."><div class="bar"><button class="btn" id="vidSave">Saqlash</button><label class="btn gh" for="vidFile">MP4 fayl yuklash</label><input type="file" id="vidFile" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" hidden>${v ? `<button class="btn gh" data-del="${v.id}">Videoni oʻchirish</button>` : ''}${msg}</div>${uploadBox()}
      ${v?.has_file ? `<p class="note">Fayl: ${esc(v.original_name)} · ${sizeTx(v.size)}</p>` : ''}${videoView(v)}
      <p class="note">Katta videolarni YouTube'ga yopiq havola bilan joylab, shu yerga faqat havolasini qoʻyish serverni yengillashtiradi. Yangi video eskisining oʻrniga yoziladi.</p>`;
  } else if (S.tab === 'sl') {
    const list = mats('slides');
    body = `<div class="box"><label class="lbl" for="slFile">Taqdimot fayli${ruNote} (PDF yoki PPTX)</label><input type="file" id="slFile" accept=".pptx,.ppt,.pdf"><p class="note">PDF brauzerning oʻzida ochiladi. PPTX hozircha yuklab olinadi; uni slayd koʻrinishida ochish keyingi bosqichda.</p>${uploadBox()}${msg}</div>
      <ul class="flist">${list.map((m) => `<li><span>${esc(m.original_name)} <small class="note">· ${sizeTx(m.size)}</small></span><span class="fa"><a class="btn gh sm" href="${fileUrl(m)}" target="_blank" rel="noopener">Ochish</a><label class="chk"><input type="checkbox" data-dl="${m.id}" ${m.downloadable ? 'checked' : ''}> Talaba yuklab olsin</label><button class="btn gh sm" data-del="${m.id}">Oʻchirish</button></span></li>`).join('') || '<li class="empty">Hali fayl yuklanmagan</li>'}</ul>`;
  } else if (S.tab === 'test') body = testView();
  else if (S.tab === 'res') body = resultsView();

  S.flash = '';
  const pub = t.status === 'published';
  return `<div class="panel"><div class="ph"><div class="num"><span>${t.num}-mavzu · ${esc(g.name)}</span><button class="stat ${pub ? 'on' : 'off'}" id="pubT" title="Holatni almashtirish">${pub ? 'Eʼlon qilingan' : 'Qoralama: talabalar koʻrmaydi'}</button></div><h2>${esc(ttl(t))}</h2><div class="sess">${chips(t.id)}</div></div><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join('')}</div><div class="pb">${body}</div></div>`;
}

// ISO vaqtni <input type="datetime-local"> qiymatiga (mahalliy vaqt) aylantiradi va aksincha.
const toLocalInput = (isoStr) => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
const fmtDT = (isoStr) => { const d = new Date(isoStr); return `${fmt(d)}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function testView() {
  const key = `${S.cur}-${grp().lang}`;
  if (!S.qbank || S.qbank.key !== key) return '<p class="empty">Yuklanmoqda…</p>';
  const { questions } = S.qbank;
  const t = S.qbank.test ?? { minutes: 60, attempts: 2, max_score: 2, question_count: 10, show_answers: 0, status: 'draft' };
  const pub = t.status === 'published';
  const perQ = (t.max_score / Math.max(1, Math.min(t.question_count, questions.length || t.question_count))).toFixed(2);
  const ru = grp().lang === 'ru' ? 'rus tilidagi ' : '';
  const msg = `<span class="okm" id="msg" role="status">${esc(S.flash)}</span>`;
  return `<div class="sets">
      <label>Vaqt (daqiqa)<input type="number" id="tMin" min="1" max="300" value="${t.minutes}"></label>
      <label>Urinishlar soni<input type="number" id="tAtt" min="1" max="10" value="${t.attempts}"></label>
      <label>Maksimal ball<input type="number" id="tMax" min="0.5" max="100" step="0.1" value="${t.max_score}"></label>
      <label>Har talabaga savol<input type="number" id="tCnt" min="1" max="200" value="${t.question_count}"></label>
      <label>Ochilish vaqti<input type="datetime-local" id="tOpen" value="${toLocalInput(t.opens_at)}"></label>
      <label>Yopilish vaqti<input type="datetime-local" id="tClose" value="${toLocalInput(t.closes_at)}"></label>
    </div>
    <label class="chk"><input type="checkbox" id="tShow" ${t.show_answers ? 'checked' : ''}> Natijada toʻgʻri javoblarni koʻrsatish</label>
    <div class="bar"><button class="btn gh" id="tSave">Saqlash</button><button class="btn ${pub ? 'gh' : 'y'}" id="tPub">${pub ? 'Eʼlondan olish' : 'Saqlash va eʼlon qilish'}</button><span class="stat ${pub ? 'on' : 'off'}">${pub ? 'Eʼlon qilingan' : 'Qoralama'}</span>${msg}</div>
    <p class="note" style="margin:10px 0 14px">Bankda <b>${questions.length}</b> ta ${ru}savol · har talabaga ${Math.min(t.question_count, questions.length) || t.question_count} tasi tasodifiy tanlanadi · har savol ${perQ} ball. Savollar va variantlar har talabaga aralashtiriladi, toʻgʻri javob talaba brauzeriga yuborilmaydi. Ochilish/yopilish boʻsh boʻlsa, test eʼlon qilingan paytdan doim ochiq.</p>
    ${questions.length ? `<div class="bar" style="margin:0 0 12px"><button class="btn gh sm" id="qDelAll">Barcha savollarni oʻchirish (${questions.length})</button></div>` : `<div class="box empty">Bu mavzu uchun ${ru}savollar hali yoʻq. Quyida qoʻlda qoʻshing yoki Word'dan import qiling.</div>`}
    <ol class="ql">${questions.map((q) => `<li><div class="qh"><p>${esc(q.text)}</p><span class="fa"><label class="btn gh sm" for="qi${q.id}">${q.has_image ? 'Rasmni almashtirish' : 'Rasm qoʻshish'}</label><input type="file" id="qi${q.id}" data-qimg="${q.id}" accept="image/png,image/jpeg,image/webp" hidden>${q.has_image ? `<button class="btn gh sm" data-qimgdel="${q.id}">Rasmni olib tashlash</button>` : ''}<button class="btn gh sm" data-dq="${q.id}">Oʻchirish</button></span></div>${q.has_image ? `<img class="qimg" src="/api/questions/${q.id}/image?v=${S.imgv}" alt="Savol rasmi">` : ''}<ul>${q.options.map((o) => `<li class="${o.is_correct ? 'c' : ''}">${esc(o.text)}${o.is_correct ? ' ✓' : ''}</li>`).join('')}</ul></li>`).join('')}</ol>
    <details ${questions.length < 10 ? 'open' : ''}><summary>Savol qoʻshish</summary>
      <label class="lbl" for="nq" style="margin-top:10px">Savol matni</label><textarea id="nq" style="min-height:80px"></textarea>
      <div class="opts4">${[0, 1, 2, 3].map((j) => `<label><input type="radio" name="nc" value="${j}" ${j === 0 ? 'checked' : ''} aria-label="${j + 1}-variant toʻgʻri"><input type="text" id="no${j}" placeholder="${j + 1}-variant${j === 0 ? ' (toʻgʻri javobni chapdan belgilang)' : ''}"></label>`).join('')}</div>
      <div class="bar"><button class="btn" id="addQ">Qoʻshish</button></div></details>
    <details><summary>Word formatidan import (?/+/-)</summary>
      <p class="note">Har savol <b>?</b> bilan, toʻgʻri javob <b>+</b> bilan, notoʻgʻrilari <b>−</b> bilan boshlanadi (HeRo bilan bir xil). Matnni nusxalab qoʻying yoki .docx faylni tanlang. Bitta xato boʻlsa, hech qaysi savol qoʻshilmaydi va xato qatori koʻrsatiladi.</p>
      <textarea id="imp" style="min-height:140px;margin-top:8px" placeholder="?Radioaktivlikni kim kashf etgan?&#10;+Anri Bekkerel&#10;-Vilgelm Rentgen&#10;-Nils Bor&#10;-Isaak Nyuton"></textarea>
      <div class="bar"><button class="btn y" id="impB">Import qilish</button><label class="btn gh" for="impF">.docx fayldan</label><input type="file" id="impF" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden></div></details>`;
}

function resultsView() {
  const test = S.qbank?.test;
  if (!S.qbank || S.qbank.key !== `${S.cur}-${grp().lang}`) return '<p class="empty">Yuklanmoqda…</p>';
  if (!test) return '<p class="empty">Bu mavzu uchun test hali sozlanmagan. «Test» boʻlimida savollar qoʻshib, eʼlon qiling.</p>';
  const key = `${test.id}-${grp().id}`;
  if (!S.results || S.results.key !== key) return '<p class="empty">Yuklanmoqda…</p>';
  const { rows, analysis } = S.results;
  const done = rows.filter((r) => r.best_score !== null);
  const avg = done.length ? done.reduce((s, r) => s + r.best_score, 0) / done.length : 0;
  const csv = `/api/tests/${test.id}/results.csv?group=${grp().id}`;
  if (!rows.length) return `<p class="empty">${esc(grp().name)} guruhida hali talabalar yoʻq. Talabalarni qoʻshish keyingi bosqichda (Excel import).</p>`;
  return `<p class="note" style="margin:0 0 12px">${esc(grp().name)} · topshirdi: <b>${done.length}/${rows.length}</b> · oʻrtacha: <b>${avg.toFixed(2)}</b> / ${test.max_score} ball${test.status !== 'published' ? ' · test qoralama holatida' : ''}</p>
    <div class="bar" style="margin:0 0 12px"><a class="btn gh sm" href="${csv}" download>Excel uchun yuklab olish (CSV)</a><span class="okm" id="msg" role="status">${esc(S.flash)}</span></div>
    <div class="scroll"><table><thead><tr><th>Talaba</th><th class="r">Urinish</th><th class="r">Eng yuqori ball</th><th class="r">%</th><th>Urinishlar</th><th class="r">Oynadan chiqish</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.full_name)}<br><small class="note">${esc(r.login)}</small></td><td class="r">${r.used}/${test.attempts}</td><td class="r">${r.best_score !== null ? r.best_score.toFixed(2) : '—'}</td><td class="r">${r.percent !== null ? `${r.percent}%` : '—'}</td><td>${r.attempts.map((a, i) => `<div class="att">${i + 1}) ${a.submitted_at ? `${a.score.toFixed(2)} ball · ${a.minutes} daq · ${fmtDT(a.submitted_at)}` : 'yechilmoqda'} <button class="btn gh sm" data-delatt="${a.id}" title="Urinishni bekor qilish: talabaga yana bitta imkon beriladi">Bekor qilish</button></div>`).join('') || '—'}</td><td class="r">${r.tab_switches || 0}</td></tr>`).join('')}</tbody></table></div>
    <h3 style="margin:22px 0 8px;font-size:17px">Savollar tahlili</h3>
    ${analysis.length ? `<div class="scroll"><table><thead><tr><th>Savol</th><th class="r">Tushgan</th><th class="r">Xato</th><th class="r">Javobsiz</th></tr></thead><tbody>${analysis.map((q) => `<tr><td>${esc(q.text)}${q.archived ? ' <small class="note">(oʻchirilgan)</small>' : ''}</td><td class="r">${q.shown}</td><td class="r"><b>${q.wrong_percent}%</b></td><td class="r">${q.skipped}</td></tr>`).join('')}</tbody></table></div><p class="note">Eng koʻp xato qilingan savollar yuqorida. Bu savollarni darsda qayta tushuntirish yoki savol matnini tekshirish kerak boʻlishi mumkin.</p>` : '<p class="empty">Yakunlangan urinishlar hali yoʻq.</p>'}`;
}

async function loadResults() {
  const test = S.qbank?.test;
  if (!test) return;
  const key = `${test.id}-${grp().id}`;
  try {
    const d = await api('GET', `/api/tests/${test.id}/results?group=${grp().id}`);
    S.results = { key, ...d };
    const ed = $('editor');
    if (ed && S.tab === 'res') ed.innerHTML = editor();
  } catch (err) { showError(err); }
}

function readTestForm(status) {
  return {
    lang: grp().lang,
    minutes: Number($('tMin').value), attempts: Number($('tAtt').value), max_score: Number($('tMax').value),
    question_count: Number($('tCnt').value), opens_at: fromLocalInput($('tOpen').value), closes_at: fromLocalInput($('tClose').value),
    show_answers: $('tShow').checked, status,
  };
}

async function qbankAction(fn, okText) {
  try {
    const r = await fn();
    S.qbank = null;
    S.results = null;
    await Promise.all([refreshTopics(), loadQbank()]);
    // Xabar oxirgi chizishda ko'rinishi uchun yuklashlardan keyin qo'yiladi.
    S.flash = typeof okText === 'function' ? okText(r) : okText;
    render();
  } catch (err) { showError(err); }
}

function uploadTo(url, file, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('X-BNTV-Upload', '1');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data?.error || `Yuklashda xatolik (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Tarmoq xatosi. Internetni tekshiring'));
    xhr.send(file);
  });
}

// ---------- Dars jadvali ----------
function renderSchedule() {
  const g = grp();
  const sm = g.semester_id;
  const s0 = semStart(sm);
  const slotLang = (s) => S.sched.groups[s.groups[0]]?.lang ?? 'uz';
  const kurs = (s) => { const k = S.sched.groups[s.groups[0]]?.course; return k ? `${k}-kurs · ` : ''; };
  const all = semEvents(sm).filter((e) => (S.tyF === 'all' || e.ty === S.tyF) && (S.lgF === 'all' || slotLang(e.slot) === S.lgF));
  const today = new Date();
  const P = PARA();
  const last = all.reduce((m, e) => (e.date > m ? e.date : m), s0);
  if (!S.wk || S.wk < monday(s0) || S.wk > monday(last)) S.wk = today >= s0 && today <= addD(last, 6) ? monday(today) : monday(s0);
  const wk = S.wk;
  const we = addD(wk, 5);
  const wkNo = Math.round((wk - monday(s0)) / 6048e5) + 1;
  const wkTot = Math.round((monday(last) - monday(s0)) / 6048e5) + 1;
  const ev = all.filter((e) => e.date >= wk && e.date <= addD(we, 1) && (!S.onlyG || e.slot.groups.includes(g.name)));
  const used = [...new Set(ev.map((e) => e.p))].sort((a, b) => a - b);
  const rows = used.length ? used : [0, 1, 2];
  const card = (e) => {
    const t = schedTopic(e.tid);
    const lang = S.sched.groups[e.slot.groups[0]]?.lang ?? 'uz';
    const sel = e.slot.groups.includes(g.name);
    return `<button class="ev ${e.ty} ${sel ? 'sel' : ''}" data-ev="${esc(e.slot.groups[0])}|${e.tid}"><span class="et">${e.ty === 'm' ? 'Maʼruza' : 'Amaliy'} · ${e.n}-${e.ty === 'm' ? 'maʼruza' : 'mashgʻulot'}${alternating(e.slot) ? ' (navbatma-navbat)' : ''}</span><span class="eg">${esc(kurs(e.slot) + e.slot.groups.join(', '))}</span><span class="es">${t ? `${t.num}-mavzu. ${esc(titleIn(t, lang))}` : ''}</span><span class="er">${esc(e.slot.room)}</span></button>`;
  };
  const isT = (i) => same(addD(wk, i), today);
  const grid = `<div class="tt" style="grid-template-columns:76px repeat(6,minmax(0,1fr))"><div class="hd"></div>${DAYS.map((d, i) => `<div class="hd ${isT(i) ? 'now' : ''}">${d}<b>${fmt(addD(wk, i))}</b></div>`).join('')}${rows.map((p) => `<div class="pt"><b>${P[p]?.[0] ?? ''}</b>${P[p]?.[1] ?? ''}<small>${p + 1}-juftlik</small></div>${DAYS.map((_, i) => `<div class="cell ${isT(i) ? 'now' : ''}">${ev.filter((e) => e.p === p && same(e.date, addD(wk, i))).map(card).join('')}</div>`).join('')}`).join('')}</div>`;
  const list = `<div class="tl2">${DAYS.map((d, i) => {
    const de = ev.filter((e) => same(e.date, addD(wk, i))).sort((a, b) => a.p - b.p);
    return de.length ? `<section><h3 class="${isT(i) ? 'now' : ''}">${d}, ${fmt(addD(wk, i))}${isT(i) ? ' · bugun' : ''}</h3>${de.map((e) => `<div class="li"><span class="lt"><b>${P[e.p]?.[0] ?? ''}</b>${P[e.p]?.[1] ?? ''}</span>${card(e)}</div>`).join('')}</section>` : '';
  }).join('') || '<p class="empty">Bu haftada dars yoʻq.</p>'}</div>`;
  const tod = all.filter((e) => same(e.date, today)).sort((a, b) => a.p - b.p);
  const nm = ev.filter((e) => e.ty === 'm').length;
  const slotsSem = S.sched.slots.filter((s) => s.semester_id === sm);
  const cfgT = `<details><summary>Jadvalni sozlash</summary><div class="scroll" style="margin-top:10px"><table><thead><tr><th>Mashgʻulot</th><th>Guruh</th><th>Haftalik darslar</th><th>Birinchi dars</th></tr></thead><tbody>${slotsSem.map((s) => `<tr><td>${esc(s.kind)}${s.source === 'namuna' ? ' <small class="note">(namuna)</small>' : ''}</td><td>${esc(kurs(s) + s.groups.join(', '))}<br><small class="note">${esc(s.room)}</small></td><td>${slotTimes(s).map(([wd, p], k) => `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:2px 0"><select data-sw="${s.id}|${k}" aria-label="Kun">${DAYS.map((d, i) => `<option value="${i}" ${i === wd ? 'selected' : ''}>${d}</option>`).join('')}</select><select data-sp="${s.id}|${k}" aria-label="Juftlik">${P.map((pp, i) => `<option value="${i}" ${i === p ? 'selected' : ''}>${ROMAN[i]} · ${pp[0]}</option>`).join('')}</select></div>`).join('')}</td><td><input type="date" data-fd="${s.id}" value="${iso(firstDay(s))}" aria-label="Birinchi dars sanasi" style="min-width:150px"></td></tr>`).join('')}</tbody></table></div><p class="note">Birinchi dars sanasini oʻzgartirsangiz, mavzular tartibi va dars sanalari shunga qarab qayta hisoblanadi. Oʻzgarishlar serverda saqlanadi.</p><p class="err" id="jErr"></p></details>`;
  $('app').innerHTML = `${subnav()}<div class="jh"><div><h2>Dars jadvali</h2><p class="note" style="margin:2px 0 0">${esc(semOf(sm).name)} · ${wkNo}-hafta / ${wkTot} · ${fmt(wk)} – ${fmt(we)}</p></div><div class="bar" style="margin:0"><button class="btn gh sm" id="wPrev" aria-label="Oldingi hafta">← Oldingi</button><button class="btn gh sm" id="wNow">Joriy hafta</button><button class="btn gh sm" id="wNext" aria-label="Keyingi hafta">Keyingi →</button></div></div>
  <div class="jsum"><div class="today"><b>Bugun, ${fmt(today)}</b>${tod.length ? tod.map((e) => `<span>${P[e.p]?.[0] ?? ''} · ${e.ty === 'm' ? 'maʼruza' : 'amaliy'} · ${esc(kurs(e.slot) + e.slot.groups.join(', '))} ·${schedTopic(e.tid)?.num ?? ''}-mavzu</span>`).join('') : `<span>${today >= s0 && today <= addD(last, 6) ? 'Bugun dars yoʻq' : 'Bu semestr hali boshlanmagan yoki tugagan'}</span>`}</div><div class="wst"><span><b>${ev.length}</b> mashgʻulot</span><span><b>${ev.length * 2}</b> soat</span><span><b>${nm}</b> maʼruza · <b>${ev.length - nm}</b> amaliy</span></div><div class="bar" style="margin:0;gap:12px"><select id="tyF" aria-label="Dars turi" style="width:auto">${[['a', 'Faqat amaliy'], ['m', 'Faqat maʼruza'], ['all', 'Maʼruza va amaliy']].map(([v, l]) => `<option value="${v}" ${S.tyF === v ? 'selected' : ''}>${l}</option>`).join('')}</select><select id="lgF" aria-label="Guruh tili" style="width:auto">${[['all', 'Barcha guruhlar'], ['uz', 'Oʻzbek guruhlar'], ['ru', 'Rus guruhlar']].map(([v, l]) => `<option value="${v}" ${S.lgF === v ? 'selected' : ''}>${l}</option>`).join('')}</select><label class="chk"><input type="checkbox" id="onlyG" ${S.onlyG ? 'checked' : ''}> Faqat ${esc(g.name)}</label></div></div>
  ${grid}${list}<p class="note">Darsni bossangiz, oʻsha guruh va mavzuning materiallari ochiladi. Kuzgi kunlar, juftliklar va auditoriyalar 2 va 3-kurs dars jadvalidan (07.12.2026 holatiga), mavzular tartibi kalendar rejadan. Birinchi dars sanalari taxminiy, «Jadvalni sozlash»da aniqlashtiring. Bahorgi jadval namuna.</p>${cfgT}`;
}

async function saveSlot(slotId, patch) {
  try {
    await api('PUT', `/api/schedule/slots/${slotId}`, patch);
    S.sched = await api('GET', '/api/schedule');
    render();
  } catch (err) {
    if (err instanceof AuthError) return;
    const el = $('jErr');
    if (el) el.textContent = err.message;
  }
}

// ---------- Talaba ----------
// ---------- Test yechish (talaba) ----------
let timerId = null;
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
// Taymer server vaqtiga qarab: kompyuter soati noto'g'ri bo'lsa ham to'g'ri ishlaydi.
const runLeft = () => Date.parse(S.run.a.deadline_at) - (Date.now() + S.run.offset);

function setRun(attempt, idx = 0) {
  S.run = { a: attempt, i: idx, offset: Date.parse(attempt.server_now) - Date.now(), saving: 0, err: '' };
  clearInterval(timerId);
  if (!attempt.submitted_at) {
    timerId = setInterval(() => {
      if (!S.run || S.run.a.submitted_at) { clearInterval(timerId); return; }
      const left = runLeft();
      const el = $('tmr');
      if (el) el.textContent = mmss(left);
      if (left <= 0) { clearInterval(timerId); finishRun(true); }
    }, 1000);
  }
}

async function startTest(testId) {
  try {
    const { attempt } = await api('POST', `/api/tests/${testId}/start`);
    const firstEmpty = attempt.questions.findIndex((q) => !q.chosen);
    setRun(attempt, Math.max(0, firstEmpty));
    render();
    try { scrollTo(0, 0); } catch { /* */ }
  } catch (err) {
    if (err instanceof AuthError) return;
    alert(err.message);
    await reloadStudentTests();
  }
}

async function reviewAttempt(id) {
  try {
    const { attempt } = await api('GET', `/api/attempts/${id}`);
    setRun(attempt);
    render();
  } catch (err) { showError(err); }
}

async function pickAnswer(optionId) {
  const r = S.run;
  const q = r.a.questions[r.i];
  const prev = q.chosen;
  q.chosen = q.chosen === optionId ? null : optionId; // qayta bossa javob olib tashlanadi
  r.err = '';
  renderRun();
  try {
    await api('PUT', `/api/attempts/${r.a.id}/answer`, { position: q.position, option_id: q.chosen });
  } catch (err) {
    if (err instanceof AuthError) return;
    if (/Vaqt tugadi|yakunlangan/.test(err.message)) { await finishRun(true); return; }
    q.chosen = prev;
    r.err = `Javob saqlanmadi: ${err.message}. Qayta bosib koʻring.`;
    renderRun();
  }
}

async function finishRun(auto = false) {
  const r = S.run;
  if (!r || r.a.submitted_at) return;
  if (!auto) {
    const empty = r.a.questions.filter((q) => !q.chosen).length;
    if (!confirm(empty ? `${empty} ta savolga javob berilmagan. Testni yakunlaysizmi?` : 'Testni yakunlaysizmi?')) return;
  }
  clearInterval(timerId);
  try {
    const { attempt } = await api('POST', `/api/attempts/${r.a.id}/submit`);
    setRun(attempt);
    await reloadStudentTests(false);
    render();
  } catch (err) {
    if (err instanceof AuthError) return;
    r.err = `Yakunlashda xatolik: ${err.message}. Qayta urinib koʻring.`;
    renderRun();
  }
}

async function reloadStudentTests(draw = true) {
  const [ts, tp] = await Promise.all([api('GET', '/api/tests'), api('GET', '/api/topics')]);
  S.tests = ts.tests;
  S.topics = tp.topics;
  if (draw) render();
}

function renderRun() {
  const r = S.run;
  const a = r.a;
  const L = 'ABCDEF';
  if (a.submitted_at) {
    const pct = a.total ? Math.round((a.correct_count / a.total) * 100) : 0;
    $('app').innerHTML = `<div class="res"><p class="note" style="margin:0 0 8px">${esc(a.title)}</p><div class="big">${Number(a.score).toFixed(2)} <span style="font-size:20px;color:var(--mut)">/ ${a.max_score} ball</span></div>
      <p>${a.correct_count} ta toʻgʻri javob, ${a.total} ta savoldan (${pct}%).${a.tab_switches ? ` Boshqa oynaga oʻtishlar: ${a.tab_switches}.` : ''}</p>
      ${a.show_answers ? `<ul class="rv">${a.questions.map((q, i) => {
        const chosen = q.options.find((o) => o.id === q.chosen);
        const right = q.options.find((o) => o.correct);
        return `<li><b>${i + 1}.</b> ${esc(q.text)}${q.has_image ? `<img class="qimg" src="/api/questions/${q.question_id}/image" alt="Savol rasmi">` : ''}<br>${q.is_right ? `<span class="v">✓ ${esc(chosen?.text)}</span>` : `<span class="x">✗ ${chosen ? esc(chosen.text) : 'Javob berilmagan'}</span><br><span class="v">Toʻgʻri: ${esc(right?.text)}</span>`}</li>`;
      }).join('')}</ul>` : '<p class="note">Toʻgʻri javoblar koʻrsatilmaydi (oʻqituvchi sozlamasi).</p>'}
      <div class="bar"><button class="btn" id="rDone">Mavzuga qaytish</button></div></div>`;
    return;
  }
  const q = a.questions[r.i];
  const answered = a.questions.filter((x) => x.chosen).length;
  $('app').innerHTML = `<div class="run"><div class="rh"><div><div class="note" style="margin:0">${esc(a.title)}</div><b>${r.i + 1}-savol / ${a.questions.length}</b></div><span class="timer" id="tmr" aria-live="off">${mmss(runLeft())}</span></div>
    <div class="qbox"><h3>${esc(q.text)}</h3>${q.has_image ? `<img class="qimg" src="/api/questions/${q.question_id}/image" alt="Savol rasmi">` : ''}<div class="ans">${q.options.map((o, j) => `<button data-pick="${o.id}" aria-pressed="${q.chosen === o.id}"><b>${L[j]}</b><span>${esc(o.text)}</span></button>`).join('')}</div></div>
    ${r.err ? `<p class="err" role="alert">${esc(r.err)}</p>` : ''}
    <div class="qnav" aria-label="Savollar">${a.questions.map((x, i) => `<button data-go="${i}" class="${x.chosen ? 'd' : ''} ${i === r.i ? 'cur' : ''}" aria-label="${i + 1}-savol${x.chosen ? ', javob berilgan' : ''}">${i + 1}</button>`).join('')}</div>
    <div class="bar"><button class="btn gh" id="prev" ${r.i ? '' : 'disabled'}>Oldingi</button><button class="btn gh" id="next" ${r.i < a.questions.length - 1 ? '' : 'disabled'}>Keyingi</button><button class="btn y" id="fin">Testni yakunlash (${answered}/${a.questions.length})</button></div>
    <p class="note">Javoblar darhol serverga saqlanadi. Internet uzilsa yoki sahifa yopilsa, «Testni davom ettirish» bilan qaytishingiz mumkin; vaqt toʻxtamaydi.</p></div>`;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.run && !S.run.a.submitted_at) {
    api('POST', `/api/attempts/${S.run.a.id}/blur`).catch(() => {});
  }
});
window.addEventListener('beforeunload', (e) => {
  if (S.run && !S.run.a.submitted_at) e.preventDefault();
});

function renderStudent() {
  if (S.run) return renderRun();
  const tops = S.topics;
  if (S.stuTopic && !tops.find((t) => t.id === S.stuTopic)) S.stuTopic = null;
  if (!S.stuTopic) {
    const done = tops.filter((t) => t.completed_at).length;
    const pct = tops.length ? Math.round((done / tops.length) * 100) : 0;
    const testOf = (id) => S.tests.find((x) => x.topic_id === id);
    $('app').innerHTML = `<h2 style="font-size:24px;margin:0 0 4px">Mening mavzularim</h2><p class="note" style="margin:0 0 6px">${esc(S.me.group_name)} guruhi · ${done}/${tops.length} mavzu oʻqildi (${pct}%)</p><div class="meter" style="max-width:420px"><i style="width:${pct}%"></i></div>
    ${tops.length ? `<div class="cards" style="margin-top:16px">${tops.map((t) => {
      const c = t.content;
      const ts = testOf(t.id);
      return `<button class="card ${t.completed_at ? 'done' : ''}" data-st="${t.id}"><span class="n">${t.num}-mavzu${t.completed_at ? ' · oʻqildi ✓' : ''}</span><span class="t">${esc(t.title)}</span><span class="m"><span class="dot ${c.lecture ? 'on' : ''}">Matn</span><span class="dot ${c.video ? 'on' : ''}">Video</span><span class="dot ${c.slides ? 'on' : ''}">Taqdimot</span></span><span class="sc">${ts ? (ts.best_score !== null ? `Test: <b>${ts.best_score}</b> / ${ts.max_score} ball` : 'Test topshirilmagan') : 'Test hali eʼlon qilinmagan'}</span></button>`;
    }).join('')}</div>` : '<p class="empty" style="margin-top:16px">Hozircha eʼlon qilingan mavzu yoʻq.</p>'}`;
    return;
  }
  const t = tops.find((x) => x.id === S.stuTopic);
  const tabs = [['lec', 'Maʼruza'], ['vid', 'Video'], ['sl', 'Taqdimot'], ['test', 'Test']];
  const loaded = S.detail && S.detail.topic.id === t.id;
  const m = (kind) => (S.detail?.materials ?? []).filter((x) => x.kind === kind);
  let body = '';
  if (!loaded) body = '<p class="empty">Yuklanmoqda…</p>';
  else if (S.tab === 'lec') {
    const lec = m('lecture')[0];
    const summary = S.me.group_lang === 'uz' && S.detail.topic.summary_uz ? `<div class="dastur"><b>Mavzu mazmuni</b>${esc(S.detail.topic.summary_uz)}</div>` : '';
    body = lec ? `<div class="lec">${esc(lec.body)}</div>` : `${summary}<p class="empty">Oʻqituvchi maʼruza matnini hali joylamagan.</p>`;
    body += `<div class="bar">${t.completed_at ? '<span class="okm">Bu mavzu oʻqildi deb belgilangan ✓</span>' : '<button class="btn" id="markDone">Oʻqib chiqdim</button>'}</div>`;
  } else if (S.tab === 'vid') {
    const v = m('video')[0];
    body = v ? videoView(v) : '<p class="empty">Video hali joylanmagan.</p>';
  } else if (S.tab === 'sl') {
    const list = m('slides');
    body = list.length ? `<ul class="flist">${list.map((x) => `<li><span>${esc(x.original_name)} <small class="note">· ${sizeTx(x.size)}</small></span><span class="fa"><a class="btn sm" href="${fileUrl(x)}" target="_blank" rel="noopener">Ochish</a>${x.downloadable ? `<a class="btn gh sm" href="${fileUrl(x, true)}">Yuklab olish</a>` : ''}</span></li>`).join('')}</ul>${list.filter((x) => x.mime === 'application/pdf').slice(0, 1).map((x) => `<iframe class="pdf" src="${fileUrl(x)}" title="${esc(x.original_name)}"></iframe>`).join('')}` : '<p class="empty">Taqdimot hali joylanmagan.</p>';
  } else if (S.tab === 'test') {
    const ts = S.tests.find((x) => x.topic_id === t.id);
    if (!ts) body = '<p class="empty">Bu mavzu uchun test hali eʼlon qilinmagan.</p>';
    else {
      const now = new Date();
      const notYet = ts.opens_at && now < new Date(ts.opens_at);
      const closed = ts.closes_at && now > new Date(ts.closes_at);
      const left = ts.attempts - ts.used_attempts;
      let action;
      if (ts.active_attempt) action = `<button class="btn y" data-start="${ts.id}">Testni davom ettirish</button>`;
      else if (notYet) action = `<span class="note">Test ${fmtDT(ts.opens_at)} da ochiladi.</span>`;
      else if (closed) action = '<span class="note">Test yopilgan.</span>';
      else if (left > 0) action = `<button class="btn y" data-start="${ts.id}">${ts.used_attempts ? 'Qayta topshirish' : 'Testni boshlash'}</button>`;
      else action = '<span class="note">Urinishlar tugagan.</span>';
      const lastBtn = ts.last_attempt ? `<button class="btn gh" data-review="${ts.last_attempt}">Oxirgi natija</button>` : '';
      body = `<div class="tc"><div><div class="note" style="margin:0">Savollar</div><div class="big">${ts.question_count}</div></div><div><div class="note" style="margin:0">Vaqt</div><div class="big">${ts.minutes}<small style="font-size:15px"> daq</small></div></div><div><div class="note" style="margin:0">Urinishlar</div><div class="big">${ts.used_attempts}/${ts.attempts}</div></div><div><div class="note" style="margin:0">Natija</div><div class="big">${ts.best_score ?? '—'}<small style="font-size:15px"> / ${ts.max_score}</small></div></div></div>
        <div class="bar">${action}${lastBtn}</div>
        <p class="note">${ts.closes_at ? `Test ${fmtDT(ts.closes_at)} gacha ochiq. ` : ''}Eng yuqori natija hisobga olinadi. Har ekranda bitta savol, javoblar darhol saqlanadi. Vaqt tugasa test avtomatik yakunlanadi. Boshqa oynaga oʻtishlar qayd etiladi.</p>`;
    }
  }
  $('app').innerHTML = `<button class="back" id="bk">← Mavzular roʻyxati</button><div class="panel"><div class="ph"><div class="num">${t.num}-mavzu</div><h2>${esc(t.title)}</h2><div class="sess">${chips(t.id)}</div></div><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join('')}</div><div class="pb">${body}</div></div>`;
  if (!loaded) loadStudentTopic(t.id);
}

async function loadStudentTopic(id) {
  try {
    const d = await api('GET', `/api/topics/${id}`);
    if (S.stuTopic !== id) return;
    S.detail = d;
    const tt = S.topics.find((x) => x.id === id);
    if (tt && !tt.opened_at) tt.opened_at = new Date().toISOString();
    render();
  } catch (err) { showError(err); }
}

// ---------- Hodisalar ----------
async function withMsg(fn, okText = 'Saqlandi') {
  try {
    await fn();
    S.flash = okText;
    await refreshTopics();
    S.detail = await api('GET', `/api/topics/${S.cur}`);
    render();
  } catch (err) { showError(err); }
}

async function handleUpload(file, kind) {
  const box = $('up');
  if (box) box.hidden = false;
  S.uploading = true;
  try {
    await uploadFile(file, kind, {
      onProgress: (p) => {
        const bar = $('upBar');
        const tx = $('upTx');
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
        if (tx) tx.textContent = `${file.name}: ${Math.round(p * 100)}% (${sizeTx(file.size)})`;
      },
    });
    S.uploading = false;
    await withMsg(async () => {}, `${file.name} yuklandi`);
  } catch (err) {
    S.uploading = false;
    if (box) box.hidden = true;
    showError(err);
  }
}

document.addEventListener('submit', (e) => {
  if (e.target.id === 'loginForm') doLogin(e);
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button,[data-st]');
  if (!b || b.disabled) return;
  if (b.id === 'logout') {
    try { await api('POST', '/api/logout'); } catch { /* */ }
    clearInterval(timerId);
    Object.assign(S, { me: null, detail: null, qbank: null, results: null, run: null, stu: null, imp: null, creds: null, stuTopic: null, cur: null, view: 'jad', tab: 'lec' });
    renderLogin();
    return;
  }
  if (b.dataset.view) { S.view = b.dataset.view; render(); return; }
  if (b.dataset.ev) {
    const [gname, tid] = b.dataset.ev.split('|');
    if (isTeacher()) {
      S.gi = Math.max(0, S.groups.findIndex((x) => x.name === gname));
      S.cur = Number(tid); S.tab = 'lec'; S.view = 'top';
      render();
      try { scrollTo(0, 0); } catch { /* */ }
    }
    return;
  }
  if (b.id === 'wPrev') { S.wk = addD(S.wk, -7); render(); return; }
  if (b.id === 'wNext') { S.wk = addD(S.wk, 7); render(); return; }
  if (b.id === 'wNow') { S.wk = null; render(); return; }
  if (b.dataset.t) { S.cur = Number(b.dataset.t); render(); return; }
  if (b.dataset.tab) { S.tab = b.dataset.tab; render(); return; }
  if (b.dataset.st) { S.stuTopic = Number(b.dataset.st); S.tab = 'lec'; S.detail = null; render(); try { scrollTo(0, 0); } catch { /* */ } return; }
  if (b.id === 'bk') { S.stuTopic = null; render(); return; }
  // --- Test yechish ---
  if (b.dataset.start) { await startTest(Number(b.dataset.start)); return; }
  if (b.dataset.review) { await reviewAttempt(Number(b.dataset.review)); return; }
  if (b.dataset.pick && S.run) { await pickAnswer(Number(b.dataset.pick)); return; }
  if (b.dataset.go !== undefined && S.run) { S.run.i = Number(b.dataset.go); renderRun(); return; }
  if (b.id === 'prev' && S.run) { S.run.i--; renderRun(); return; }
  if (b.id === 'next' && S.run) { S.run.i++; renderRun(); return; }
  if (b.id === 'fin' && S.run) { await finishRun(); return; }
  if (b.id === 'rDone') { S.run = null; S.tab = 'test'; render(); return; }
  // --- Talabalar (o'qituvchi) ---
  if (b.id === 'impCancel') { S.imp = null; render(); return; }
  if (b.id === 'impSave') {
    const students = S.imp.students.filter((s) => !s.exists && !s.skip).map((s) => ({ full_name: s.full_name, login: s.login || undefined }));
    if (!students.length) { showError(new Error('Qoʻshiladigan talaba tanlanmagan')); return; }
    b.disabled = true;
    try {
      const r = await api('POST', `/api/groups/${grp().id}/students`, { students });
      S.imp = null;
      S.creds = r.created;
      await afterStudentsChange(`${r.created.length} ta talaba qoʻshildi${r.skipped.length ? `, ${r.skipped.length} tasi oldindan bor edi` : ''}`);
    } catch (err) { b.disabled = false; showError(err); }
    return;
  }
  if (b.id === 'addStu') {
    const full = $('newStu').value.trim();
    if (!full) { showError(new Error('Talabaning F.I.Sh ini kiriting')); return; }
    try {
      const r = await api('POST', `/api/groups/${grp().id}/students`, { students: [{ full_name: full }] });
      if (!r.created.length) { showError(new Error('Bu talaba guruhda allaqachon bor')); return; }
      S.creds = r.created;
      await afterStudentsChange('Talaba qoʻshildi');
    } catch (err) { showError(err); }
    return;
  }
  if (b.dataset.resetpw) {
    if (!confirm('Talabaga yangi parol berilsinmi? Eski parol ishlamay qoladi.')) return;
    try {
      const r = await api('POST', `/api/users/${b.dataset.resetpw}/reset-password`);
      S.creds = [r];
      S.flash = 'Yangi parol yaratildi';
      render();
      try { scrollTo(0, 0); } catch { /* */ }
    } catch (err) { showError(err); }
    return;
  }
  if (b.dataset.active) {
    const [uid, val] = b.dataset.active.split('|');
    if (val === '0' && !confirm('Talaba faolsizlantirilsinmi? U tizimga kira olmaydi, natijalari saqlanib qoladi.')) return;
    try {
      await api('PATCH', `/api/users/${uid}`, { active: val === '1' });
      await afterStudentsChange(val === '1' ? 'Faollashtirildi' : 'Faolsizlantirildi');
    } catch (err) { showError(err); }
    return;
  }
  if (b.dataset.delstu) {
    const s = S.stu?.students?.find((x) => String(x.id) === b.dataset.delstu);
    const who = s ? `${s.full_name} (${s.login})` : 'Talaba';
    if (!confirm(`${who} butunlay oʻchirilsinmi?\n\nUning test natijalari va oʻqigan mavzulari ham oʻchadi, buni qaytarib boʻlmaydi. Natijalarni saqlab qolish uchun «Faolsizlantirish» ni ishlating.`)) return;
    try {
      await api('DELETE', `/api/users/${b.dataset.delstu}`);
      await afterStudentsChange('Talaba oʻchirildi');
    } catch (err) { showError(err); }
    return;
  }
  if (b.id === 'stuDelAll') {
    const g = grp();
    const n = S.stu?.students?.length ?? 0;
    const typed = prompt(`${g.name} guruhidagi barcha ${n} ta talaba, ularning test natijalari va progressi butunlay oʻchiriladi. Buni qaytarib boʻlmaydi.\n\nTasdiqlash uchun guruh nomini yozing: ${g.name}`);
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== g.name.toUpperCase()) { alert('Guruh nomi mos kelmadi, hech narsa oʻchirilmadi.'); return; }
    try {
      const r = await api('DELETE', `/api/groups/${g.id}/students`);
      S.creds = null;
      await afterStudentsChange(`${r.deleted} ta talaba oʻchirildi`);
    } catch (err) { showError(err); }
    return;
  }
  if (b.id === 'qDelAll') {
    const n = S.qbank?.questions?.length ?? 0;
    if (!confirm(`Bu mavzuning barcha ${n} ta savoli oʻchirilsinmi?\n\nTalabalar yechgan savollar natijalarda saqlanib qoladi. Test qoralamaga qaytadi.`)) return;
    await qbankAction(() => api('DELETE', `/api/topics/${S.cur}/questions?lang=${grp().lang}`), (r) => `${r.deleted} ta savol oʻchirildi${r.unpublished ? ', test qoralamaga qaytdi' : ''}`);
    return;
  }
  if (b.id === 'credCsv') { downloadCreds(); return; }
  if (b.id === 'credPrint') { window.print(); return; }
  if (b.id === 'credClose') {
    if (!confirm('Parollar boshqa koʻrsatilmaydi. Yuklab olgan yoki chop etgan boʻlsangiz, yoping.')) return;
    S.creds = null; render(); return;
  }
  // --- Test muharriri (o'qituvchi) ---
  if (b.id === 'tSave' || b.id === 'tPub') {
    const cur = S.qbank?.test?.status ?? 'draft';
    const status = b.id === 'tSave' ? cur : (cur === 'published' ? 'draft' : 'published');
    const okText = b.id === 'tSave' ? 'Saqlandi' : (status === 'published' ? 'Test eʼlon qilindi' : 'Test qoralamaga olindi');
    await qbankAction(() => api('PUT', `/api/topics/${S.cur}/test`, readTestForm(status)), okText);
    return;
  }
  if (b.id === 'addQ') {
    const text = $('nq').value.trim();
    const correct = Number(document.querySelector('input[name=nc]:checked').value);
    const options = [0, 1, 2, 3].map((j) => ({ text: $(`no${j}`).value.trim(), correct: j === correct })).filter((o) => o.text);
    if (!options.some((o) => o.correct)) { showError(new Error('Toʻgʻri deb belgilangan variant boʻsh')); return; }
    await qbankAction(() => api('POST', `/api/topics/${S.cur}/questions`, { lang: grp().lang, text, options }), 'Savol qoʻshildi');
    return;
  }
  if (b.id === 'impB') {
    const text = $('imp').value;
    await qbankAction(() => api('POST', `/api/topics/${S.cur}/questions/import`, { lang: grp().lang, text }), (r) => `${r.added} ta savol qoʻshildi`);
    return;
  }
  if (b.dataset.dq) {
    if (!confirm('Savol oʻchirilsinmi? Agar talabalar uni yechgan boʻlsa, natijalar saqlanib qoladi.')) return;
    await qbankAction(() => api('DELETE', `/api/questions/${b.dataset.dq}`), 'Savol oʻchirildi');
    return;
  }
  if (b.dataset.qimgdel) {
    await qbankAction(() => api('DELETE', `/api/questions/${b.dataset.qimgdel}/image`), 'Rasm olib tashlandi');
    return;
  }
  if (b.dataset.delatt) {
    if (!confirm('Bu urinish bekor qilinsinmi? Natijasi oʻchadi va talabaga yana bitta imkon beriladi.')) return;
    try {
      await api('DELETE', `/api/attempts/${b.dataset.delatt}`);
      S.flash = 'Urinish bekor qilindi';
      S.results = null;
      await loadResults();
    } catch (err) { showError(err); }
    return;
  }
  if (b.id === 'markDone') {
    try {
      await api('POST', `/api/topics/${S.stuTopic}/complete`);
      await refreshTopics();
      render();
    } catch (err) { showError(err); }
    return;
  }
  if (b.id === 'pubT') {
    const t = topicById(S.cur);
    await withMsg(() => api('PATCH', `/api/topics/${S.cur}`, { status: t.status === 'published' ? 'draft' : 'published' }), '');
    return;
  }
  if (b.id === 'lecSave') {
    const body = $('lecTx').value;
    await withMsg(() => api('PUT', `/api/topics/${S.cur}/lecture`, { lang: grp().lang, body }));
    return;
  }
  if (b.id === 'vidSave') {
    const url = $('vidUrl').value.trim();
    await withMsg(() => api('PUT', `/api/topics/${S.cur}/video-url`, { lang: grp().lang, url }));
    return;
  }
  if (b.dataset.del) {
    if (!confirm('Material oʻchirilsinmi? Bu amalni qaytarib boʻlmaydi.')) return;
    await withMsg(() => api('DELETE', `/api/materials/${b.dataset.del}`), 'Oʻchirildi');
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'gSel') {
    if (S.creds && !confirm('Koʻrsatilgan parollar yopiladi va qayta koʻrsatilmaydi. Davom etilsinmi?')) { el.value = String(S.gi); return; }
    S.creds = null;
    S.imp = null;
    const old = grp().semester_id;
    S.gi = Number(el.value);
    if (grp().semester_id !== old) S.wk = null;
    S.tab = 'lec';
    render();
    return;
  }
  if (el.id === 'onlyG') { S.onlyG = el.checked; render(); return; }
  if (el.id === 'tyF' || el.id === 'lgF') {
    S[el.id] = el.value;
    try { localStorage.setItem(el.id === 'tyF' ? 'bntv-ty' : 'bntv-lang', el.value); } catch { /* shaxsiy rejim */ }
    render();
    return;
  }
  if (el.dataset.sw || el.dataset.sp) {
    const [id, k] = (el.dataset.sw || el.dataset.sp).split('|').map(Number);
    const slot = S.sched.slots.find((s) => s.id === id);
    const times = slotTimes(slot);
    times[k][el.dataset.sw ? 0 : 1] = Number(el.value);
    await saveSlot(id, { times: times.map(([wd, p]) => ({ weekday: wd + 1, pair: p + 1 })) });
    return;
  }
  if (el.dataset.fd) { await saveSlot(Number(el.dataset.fd), { first_date: el.value || null }); return; }
  if (el.dataset.dl) {
    try { await api('PATCH', `/api/materials/${el.dataset.dl}`, { downloadable: el.checked }); } catch (err) { showError(err); el.checked = !el.checked; }
    return;
  }
  if (el.id === 'lecFile' && el.files[0]) {
    const f = el.files[0];
    el.value = '';
    if (/\.txt$/i.test(f.name)) {
      const r = new FileReader();
      r.onload = () => { $('lecTx').value = r.result; };
      r.readAsText(f);
      return;
    }
    const tx = $('lecTx');
    if (tx.value.trim() && !confirm('Maydondagi matn fayl matni bilan almashtiriladi. Davom etasizmi?')) return;
    try {
      const r = await uploadTo(`/api/topics/${S.cur}/lecture/extract`, f);
      tx.value = r.text;
      tx.focus();
      tx.setSelectionRange(0, 0);
      tx.scrollTop = 0;
      const m = $('msg');
      if (m) { m.className = 'okm'; m.textContent = `${f.name}: matn olindi. Tekshirib, «Saqlash» ni bosing (hali saqlanmagan)`; }
    } catch (err) { showError(err); }
    return;
  }
  if (el.id === 'stuFile' && el.files[0]) {
    const f = el.files[0];
    try {
      const r = await uploadTo(`/api/groups/${grp().id}/students/parse`, f);
      S.imp = { fileName: f.name, students: r.students, warnings: r.warnings };
      render();
    } catch (err) { showError(err); }
    el.value = '';
    return;
  }
  if (el.dataset.impchk !== undefined) {
    S.imp.students[Number(el.dataset.impchk)].skip = !el.checked;
    const btn = $('impSave');
    if (btn) btn.textContent = `Tanlanganlarni qoʻshish (${S.imp.students.filter((s) => !s.exists && !s.skip).length})`;
    return;
  }
  if (el.id === 'impF' && el.files[0]) {
    const f = el.files[0];
    await qbankAction(() => uploadTo(`/api/topics/${S.cur}/questions/import?lang=${grp().lang}`, f), (r) => `${f.name}: ${r.added} ta savol qoʻshildi`);
    return;
  }
  if (el.dataset.qimg && el.files[0]) {
    const f = el.files[0];
    S.imgv++;
    await qbankAction(() => uploadTo(`/api/questions/${el.dataset.qimg}/image`, f), 'Rasm qoʻshildi');
    return;
  }
  if (el.id === 'slFile' && el.files[0]) { await handleUpload(el.files[0], 'slides'); return; }
  if (el.id === 'vidFile' && el.files[0]) await handleUpload(el.files[0], 'video');
});

// ---------- Boshlash ----------
(async () => {
  try {
    const { user } = await api('GET', '/api/me');
    S.me = user;
    await loadAll();
  } catch (err) {
    if (!(err instanceof AuthError)) renderLogin();
  }
})();
