import { UI, t } from './i18n.js';
import {
  STORAGE_KEY, LANG_KEY, createJob, computeJob, totalOwed, formatMoney, formatDate,
  formatPhone, buildReminder, buildLetter, waLink, todayISO,
  buildBackup, parseBackup, backupFileName, parseDateInput, datePlaceholder,
} from './core.js';
import { putPhoto, getPhoto, delPhoto, migratePhotos, allPhotos } from './photos.js';

const $ = (sel, root = document) => root.querySelector(sel);
const params = new URLSearchParams(location.search);

const state = {
  lang: null,
  jobs: [],
  view: 'home',
  jobId: null,
  tone: 'soft',
  msgLang: 'ar',
  photo: '',
  focusSel: null,
};

/* ---------- storage ---------- */
function loadJobs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    state.jobs = Array.isArray(parsed) ? parsed.filter((j) => j && typeof j === 'object') : [];
  } catch {
    state.jobs = [];
  }
}
function saveJobs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.jobs));
    return true;
  } catch {
    // last resort: never lose the job because of a picture
    let dropped = false;
    for (const job of state.jobs) {
      if (typeof job.photo === 'string' && job.photo.startsWith('data:')) {
        job.photo = '';
        dropped = true;
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.jobs));
      toast(t(state.lang, dropped ? 'photoSkipped' : 'storageFull'));
      return true;
    } catch {
      toast(t(state.lang, 'storageFull'));
      return false;
    }
  }
}
function currentJob() {
  return state.jobs.find((j) => j.id === state.jobId) || null;
}

/* ---------- helpers ---------- */
function ccy() {
  return state.lang === 'ar' ? 'د.م.' : 'DH';
}
function statusText(status) {
  return t(state.lang, { paid: 'statusPaid', overdue: 'statusOverdue', soon: 'statusSoon', open: 'statusOpen' }[status]);
}
function sortedJobs() {
  const rank = { overdue: 0, soon: 1, open: 2, paid: 3 };
  return [...state.jobs].sort((a, b) => {
    const ca = computeJob(a), cb = computeJob(b);
    if (rank[ca.status] !== rank[cb.status]) return rank[ca.status] - rank[cb.status];
    return String(a.dueDate).localeCompare(String(b.dueDate));
  });
}
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/* ---------- views ---------- */
function homeView() {
  const jobs = sortedJobs();
  const total = totalOwed(jobs);
  const cards = jobs.map((job) => {
    const c = computeJob(job);
    return `<li>
      <button class="job-card" type="button" data-action="open" data-id="${job.id}"
        aria-label="${esc(job.client)} — ${esc(formatMoney(c.remaining, state.lang))} — ${esc(statusText(c.status))}">
        <span class="job-main">
          <span class="job-name">${esc(job.client)}</span>
          <span class="job-meta">${esc(formatDate(job.dueDate, state.lang))}
            <span class="status s-${c.status}">${esc(statusText(c.status))}</span>
          </span>
        </span>
        <span class="job-amount">${esc(formatMoney(c.remaining, state.lang))}</span>
      </button>
    </li>`;
  }).join('');

  const empty = `<div class="empty"><h2>${esc(t(state.lang, 'emptyTitle'))}</h2><p>${esc(t(state.lang, 'emptyBody'))}</p></div>`;

  return `
    <section class="hero">
      <p class="hero-label">${esc(t(state.lang, 'totalLabel'))}</p>
      <p class="hero-total">${esc(formatMoney(total, state.lang))}</p>
      <p class="hero-sub">${esc(UI[state.lang].jobsCount(jobs.length))}</p>
    </section>
    ${jobs.length ? `<ul class="jobs">${cards}</ul>` : empty}
    <div class="panel backup">
      <h2>${esc(t(state.lang, 'backupTitle'))}</h2>
      <p class="hint">${esc(t(state.lang, 'backupHint'))}</p>
      <div class="btn-row">
        <button class="btn" type="button" data-action="export">${esc(t(state.lang, 'backupExport'))}</button>
        <button class="btn" type="button" data-action="restore">${esc(t(state.lang, 'backupRestore'))}</button>
      </div>
      <input id="restoreInput" type="file" accept="application/json,.json" hidden>
    </div>
    <button class="fab" type="button" data-action="new">+ ${esc(t(state.lang, 'newJob'))}</button>
  `;
}

function newView() {
  const L = (k) => esc(t(state.lang, k));
  return `
    <form id="jobForm" class="panel" novalidate>
      <h2>${L('newJob')}</h2>
      <div class="field">
        <label for="client">${L('client')}</label>
        <input id="client" name="client" type="text" autocomplete="off" required>
      </div>
      <div class="field">
        <label for="phone">${L('phone')}</label>
        <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="06 12 34 56 78">
      </div>
      <div class="field">
        <label for="price">${L('price')} (${ccy()})</label>
        <input id="price" name="price" type="number" inputmode="numeric" min="0" step="1" required>
      </div>
      <div class="field">
        <label for="deposit">${L('deposit')} (${ccy()})</label>
        <input id="deposit" name="deposit" type="number" inputmode="numeric" min="0" step="1" value="0">
      </div>
      <div class="field">
        <label for="dueDate">${L('dueDate')}</label>
        <input id="dueDate" name="dueDate" type="text" inputmode="numeric" autocomplete="off" dir="ltr"
          placeholder="${esc(datePlaceholder(state.lang))}" value="${esc(formatDate(todayISO(), state.lang))}">
        <p class="hint">${L('dateHint')}</p>
      </div>
      <div class="field">
        <label for="photoInput">${L('photo')}</label>
        <input id="photoInput" type="file" accept="image/*" capture="environment" hidden>
        <button class="btn" type="button" data-action="photo">${esc(state.photo ? t(state.lang, 'photoChange') : t(state.lang, 'photoTake'))}</button>
        <img id="photoPrev" class="photo" alt="" ${state.photo ? `src="${state.photo}"` : 'hidden'}>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" type="submit">${L('save')}</button>
        <button class="btn" type="button" data-action="back">${L('back')}</button>
      </div>
    </form>
  `;
}

function jobView() {
  const job = currentJob();
  if (!job) return homeView();
  const c = computeJob(job);
  const L = (k) => esc(t(state.lang, k));
  const payments = (job.payments || []).map((p) => `<li><span>${esc(formatDate(p.date, state.lang))}</span><b>${esc(formatMoney(p.amount, state.lang))}</b></li>`).join('');

  return `
    <div class="panel">
      <h2>${esc(job.client)} <span class="status s-${c.status}">${esc(statusText(c.status))}</span></h2>
      ${job.phone ? `<p class="hint">${esc(formatPhone(job.phone))}</p>` : ''}
      <div class="grid3">
        <div class="stat"><span>${L('price')}</span><b>${esc(formatMoney(c.price, state.lang))}</b></div>
        <div class="stat"><span>${L('paid')}</span><b>${esc(formatMoney(c.paid, state.lang))}</b></div>
        <div class="stat"><span>${L('remaining')}</span><b>${esc(formatMoney(c.remaining, state.lang))}</b></div>
      </div>
      <p class="hint">${esc(t(state.lang, 'dueDate'))}: ${esc(formatDate(job.dueDate, state.lang))}</p>
      ${(job.hasPhoto || job.photo) ? `<img class="photo" data-photo-id="${job.id}" alt="${esc(job.client)}" ${job.photo ? `src="${job.photo}"` : 'hidden'}>` : ''}
    </div>

    <div class="panel">
      <h2>${L('paymentsTitle')}</h2>
      ${payments ? `<ul class="pay-list">${payments}</ul>` : `<p class="hint">${L('noPayments')}</p>`}
      <form id="payForm" novalidate>
        <div class="field" style="margin-top:12px">
          <label for="payAmount">${L('addPayment')} (${ccy()})</label>
          <input id="payAmount" name="amount" type="number" inputmode="numeric" min="1" step="1">
        </div>
        <button class="btn btn-primary btn-block" type="submit">${L('addPayment')}</button>
      </form>
    </div>

    ${c.remaining <= 0 ? `<div class="panel">
      <h2>${L('settledTitle')}</h2>
      <p class="hint">${L('settledNote')}</p>
    </div>` : `<div class="panel">
      <h2>${L('remind')}</h2>
      <div class="seg" role="group" aria-label="${L('remind')}">
        ${['soft', 'normal', 'firm'].map((tone) => `<button type="button" data-action="tone" data-tone="${tone}" aria-pressed="${state.tone === tone}">${esc(t(state.lang, 'tone' + tone[0].toUpperCase() + tone.slice(1)))}</button>`).join('')}
      </div>
      <div class="seg" role="group" aria-label="${L('language')}">
        <button type="button" data-action="msglang" data-lang="ar" aria-pressed="${state.msgLang === 'ar'}">${L('msgAr')}</button>
        <button type="button" data-action="msglang" data-lang="fr" aria-pressed="${state.msgLang === 'fr'}">${L('msgFr')}</button>
      </div>
      <textarea id="msg" dir="${state.msgLang === 'ar' ? 'rtl' : 'ltr'}" aria-label="${L('remind')}">${esc(buildReminder(job, state.tone, state.msgLang))}</textarea>
      ${job.phone ? '' : `<p class="hint">${L('phoneMissing')}</p>`}
      <div class="btn-row">
        <button class="btn btn-primary" type="button" data-action="send">${L('sendWhatsapp')}</button>
      </div>
    </div>`}

    <div class="btn-row">
      <button class="btn" type="button" data-action="letter">${L('letter')}</button>
      <button class="btn btn-danger" type="button" data-action="delete">${L('del')}</button>
    </div>
    <div class="btn-row">
      <button class="btn" type="button" data-action="back">${L('back')}</button>
    </div>
  `;
}

function letterView() {
  const job = currentJob();
  if (!job) return homeView();
  const letter = buildLetter(job, state.lang);
  return `
    <div class="sheet" dir="${letter.dir}">
      <h2>${esc(letter.title)}</h2>
      ${letter.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
      ${letter.fields.map((f) => `<p class="sign-label">${esc(f)}</p><div class="sign-line"></div>`).join('')}
    </div>
    <div class="btn-row no-print">
      <button class="btn btn-primary" type="button" data-action="print">${esc(t(state.lang, 'print'))}</button>
      <button class="btn" type="button" data-action="back">${esc(t(state.lang, 'back'))}</button>
    </div>
  `;
}

/* ---------- render ---------- */
let lastView = null;

function render() {
  if (!state.lang) {
    $('#overlay').hidden = false;
    return;
  }
  $('#overlay').hidden = true;
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t(state.lang, 'name');
  $('#appName').textContent = t(state.lang, 'name');
  $('#tagline').textContent = t(state.lang, 'tagline');
  const langBtn = $('#langBtn');
  langBtn.textContent = state.lang === 'ar' ? 'FR' : 'ع';
  langBtn.setAttribute('aria-label', `${t(state.lang, 'language')}: ${state.lang === 'ar' ? 'Français' : 'العربية'}`);

  const main = $('#main');
  const html = state.view === 'new' ? newView()
    : state.view === 'job' ? jobView()
      : state.view === 'letter' ? letterView()
        : homeView();
  main.innerHTML = html;
  hydratePhotos();
  if (state.focusSel) {
    const target = document.querySelector(state.focusSel);
    state.focusSel = null;
    if (target) target.focus();
  }
  if (state.view !== lastView) {
    lastView = state.view;
    window.scrollTo(0, 0);
  }
}

async function hydratePhotos() {
  const imgs = document.querySelectorAll('img[data-photo-id]');
  for (const img of imgs) {
    if (img.getAttribute('src')) continue;
    try {
      const src = await getPhoto(img.dataset.photoId);
      if (src) { img.src = src; img.hidden = false; }
    } catch { /* no photo */ }
  }
}

function setLang(lang) {
  state.lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode */ }
  if (state.msgLang === 'ar' && lang === 'fr') state.msgLang = 'fr';
  render();
}

/* ---------- photo ---------- */
async function compress(file) {
  const max = 900;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.62);
}

/* ---------- events ---------- */
document.addEventListener('click', async (ev) => {
  const pick = ev.target.closest('[data-pick]');
  if (pick) { setLang(pick.dataset.pick); return; }

  if (ev.target.closest('#langBtn')) { setLang(state.lang === 'ar' ? 'fr' : 'ar'); return; }

  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'new') { state.view = 'new'; state.photo = ''; render(); $('#client')?.focus(); }
  else if (action === 'back') { state.view = state.view === 'letter' ? 'job' : 'home'; render(); }
  else if (action === 'open') { state.jobId = el.dataset.id; state.view = 'job'; state.tone = 'soft'; state.msgLang = state.lang; render(); }
  else if (action === 'tone') { state.focusSel = `[data-action="tone"][data-tone="${el.dataset.tone}"]`; state.tone = el.dataset.tone; render(); }
  else if (action === 'msglang') { state.focusSel = `[data-action="msglang"][data-lang="${el.dataset.lang}"]`; state.msgLang = el.dataset.lang; render(); }
  else if (action === 'send') {
    const job = currentJob();
    const text = $('#msg').value;
    window.open(waLink(job.phone, text), '_blank', 'noopener');
  } else if (action === 'letter') { state.view = 'letter'; render(); }
  else if (action === 'print') { window.print(); }
  else if (action === 'delete') {
    if (confirm(t(state.lang, 'confirmDelete'))) {
      delPhoto(state.jobId).catch(() => {});
      state.jobs = state.jobs.filter((j) => j.id !== state.jobId);
      saveJobs();
      state.view = 'home';
      render();
    }
  } else if (action === 'photo') {
    $('#photoInput')?.click();
  } else if (action === 'export') {
    el.disabled = true;
    exportLedger().finally(() => { el.disabled = false; });
  } else if (action === 'restore') {
    $('#restoreInput')?.click();
  }
});

async function exportLedger() {
  try {
    const photos = await allPhotos();
    const data = buildBackup(state.jobs, photos);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName(todayISO());
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t(state.lang, 'backupExported')(state.jobs.length));
  } catch {
    toast(t(state.lang, 'backupBad'));
  }
}

async function restoreLedger(file) {
  let parsed;
  try {
    parsed = parseBackup(await file.text());
  } catch {
    toast(t(state.lang, 'backupBad'));
    return;
  }
  const n = parsed.jobs.length;
  if (!confirm(t(state.lang, 'backupConfirm')(n))) return;
  state.jobs = parsed.jobs;
  saveJobs();
  for (const [id, src] of Object.entries(parsed.photos)) {
    try { await putPhoto(id, src); } catch { /* photo skipped */ }
  }
  await migratePhotos(state.jobs).catch(() => {});
  saveJobs();
  state.view = 'home';
  state.jobId = null;
  render();
  toast(t(state.lang, 'backupRestored')(n));
}

document.addEventListener('change', async (ev) => {
  if (ev.target.id === 'restoreInput') {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (file) await restoreLedger(file);
    return;
  }
  if (ev.target.id !== 'photoInput') return;
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  try {
    state.photo = await compress(file);
  } catch {
    state.photo = '';
  }
  const prev = $('#photoPrev');
  const btn = $('[data-action="photo"]');
  if (prev && state.photo) { prev.src = state.photo; prev.hidden = false; }
  if (btn) btn.textContent = t(state.lang, 'photoChange');
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (ev.target.id === 'jobForm') {
    const fd = new FormData(ev.target);
    const client = String(fd.get('client') || '').trim();
    const price = Number(fd.get('price'));
    if (!client) { toast(t(state.lang, 'errClient')); $('#client')?.focus(); return; }
    if (!(price > 0)) { toast(t(state.lang, 'errPrice')); $('#price')?.focus(); return; }
    const due = parseDateInput(fd.get('dueDate'));
    if (due === null) { toast(t(state.lang, 'dateBad')); $('#dueDate')?.focus(); return; }
    const job = createJob({
      client,
      phone: fd.get('phone'),
      price,
      deposit: fd.get('deposit'),
      dueDate: due,
      photo: state.photo,
    });
    const pendingPhoto = state.photo;
    state.jobs.unshift(job);
    if (saveJobs()) {
      state.jobId = job.id;
      state.view = 'job';
      state.msgLang = state.lang;
      state.tone = 'soft';
      render();
      if (pendingPhoto) {
        putPhoto(job.id, pendingPhoto).then(() => {
          job.hasPhoto = true;
          job.photo = ''; // the bytes now live in IndexedDB only
          saveJobs();
          render();
        }).catch(() => toast(t(state.lang, 'photoSkipped')));
      }
      $('#msg')?.focus();
    }
  } else if (ev.target.id === 'payForm') {
    const job = currentJob();
    const amount = Number(new FormData(ev.target).get('amount'));
    if (!job || !(amount > 0)) { $('#payAmount')?.focus(); return; }
    job.payments = job.payments || [];
    job.payments.push({ amount, date: todayISO() });
    if (saveJobs()) {
      render();
      $('#payAmount')?.focus();
    }
  }
});

/* ---------- boot ---------- */
function boot() {
  loadJobs();
  const fromUrl = params.get('lang');
  let stored = null;
  try { stored = localStorage.getItem(LANG_KEY); } catch { stored = null; }
  const lang = (fromUrl === 'ar' || fromUrl === 'fr') ? fromUrl : (stored === 'ar' || stored === 'fr' ? stored : null);
  if (lang) setLang(lang); else render();

  // migration runs after the first paint: opening IndexedDB must not delay the cards
  migratePhotos(state.jobs)
    .then((changed) => { if (changed) { saveJobs(); render(); } })
    .catch(() => {});

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

boot();
