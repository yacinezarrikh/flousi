// Flousi / فلوسي — pure logic. No DOM, no storage side effects.
export const LANGS = ['ar', 'fr'];
export const TONES = ['soft', 'normal', 'firm'];
export const STORAGE_KEY = 'flousi.v1.jobs';
export const LANG_KEY = 'flousi.lang';
export const BACKUP_KEY = 'flousi.lastBackup';

/* A single amount above this is a typo, not a price: one extra zero must never make a wrong ledger. */
export const MAX_AMOUNT = 10000000;
export const BACKUP_DAYS = 7;

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* Whole days between a stored day and today, or null when there is no usable day. */
export function daysSince(iso, today = todayISO()) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return null;
  const a = Date.parse(String(iso) + 'T00:00:00Z');
  const b = Date.parse(today + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function normalizePhone(raw) {
  let s = String(raw || '').replace(/[^\d+]/g, '');
  s = s.replace(/^\+/, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('212')) {
    // «+212 06 12 34 56 78» carries the local trunk 0 after the country code; it is not part of the number
    const rest = s.slice(3).replace(/^0+/, '');
    const full = '212' + rest;
    return full.length >= 11 ? full : '';
  }
  if (s.startsWith('0') && s.length === 10) return '212' + s.slice(1);
  if (/^[5-7]\d{8}$/.test(s)) return '212' + s;
  return s.length >= 8 ? s : '';
}

/* A number reads left to right even inside an Arabic sentence: the spaces between
   groups are neutral, so without isolation the paragraph reverses the groups. */
export function isoNum(value) {
  const v = String(value == null ? '' : value);
  return v ? `\u2066${v}\u2069` : '';
}

export function formatPhone(raw) {
  const p = normalizePhone(raw);
  if (/^212\d{9}$/.test(p)) {
    const d = p.slice(3);
    return isoNum(`+212 ${d[0]} ${d.slice(1, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`);
  }
  return isoNum(p);
}

/* Dates are typed and read day/month/year, whatever language the phone is in. */
export function parseDateInput(raw, today = todayISO()) {
  const v = String(raw == null ? '' : raw).trim();
  if (!v) return today;
  let y, mo, d;
  const dmy = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  const ymd = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (dmy) {
    d = +dmy[1]; mo = +dmy[2]; y = +dmy[3];
    if (y < 100) y += 2000;
  } else if (ymd) {
    y = +ymd[1]; mo = +ymd[2]; d = +ymd[3];
  } else {
    return null;
  }
  if (!(y >= 1900 && y <= 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${y}-${pad(mo)}-${pad(d)}`;
}

export function datePlaceholder(lang) {
  return lang === 'fr' ? 'jj/mm/aaaa' : 'نهار/شهر/عام';
}

export function formatMoney(n, lang) {
  const v = Math.round(Number(n) || 0);
  const s = v.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, '\u00a0'); // unbreakable groups
  const isolated = `\u2066${s}\u2069`; // keep digits in reading order inside Arabic text
  // «د.م.» ends on a full stop that reads as a stray dash beside a big number: spell it out
  return lang === 'ar' ? `${isolated} درهم` : `${isolated} DH`;
}

/* Arabic counts days in four shapes: 1 يوم واحد, 2 يومين, 3–10 أيام, 11+ يوم. */
export function daysLabel(n, lang) {
  const v = Math.abs(Math.round(Number(n) || 0));
  if (lang === 'fr') return v === 1 ? '1 jour' : `${v} jours`;
  if (v === 1) return 'يوم واحد';
  if (v === 2) return 'يومين';
  if (v >= 3 && v <= 10) return `${v} أيام`;
  return `${v} يوم`;
}

export function formatDate(iso, _lang) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).split('-');
  if (!y || !m || !d) return '—';
  return `${d}/${m}/${y}`;
}

function daysBetween(fromISO, toISO) {
  const a = Date.parse(fromISO + 'T00:00:00Z');
  const b = Date.parse(toISO + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

export function computeJob(job, today = todayISO()) {
  const price = Number(job.price) || 0;
  const paid = (job.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const remaining = Math.max(0, price - paid);
  let status = 'open';
  if (remaining <= 0) status = 'paid';
  else if (job.dueDate && job.dueDate < today) status = 'overdue';
  else if (job.dueDate && daysBetween(today, job.dueDate) <= 3) status = 'soon';
  return { price, paid, remaining, status };
}

export function createJob(input, opts = {}) {
  const today = opts.today || todayISO();
  const price = Math.max(0, Number(input.price) || 0);
  const deposit = Math.max(0, Number(input.deposit) || 0);
  const payments = deposit > 0 ? [{ amount: deposit, date: today }] : [];
  return {
    id: opts.id || 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    client: String(input.client || '').trim(),
    phone: normalizePhone(input.phone),
    price,
    dueDate: input.dueDate || today,
    photo: input.photo || '',
    payments,
    createdAt: today,
  };
}

export function totalOwed(jobs, today = todayISO()) {
  return jobs.reduce((sum, j) => sum + computeJob(j, today).remaining, 0);
}

const REMINDERS = {
  ar: {
    soft: 'سلام {name}، تذكير صغير: باقي {amount} على الخدمة. ملّي تقدر، الله يخليك. شكراً 🙏',
    normal: 'سلام {name}، باقي {amount} على الخدمة اللي كملت ليك. كان الاتفاق على {due}. عافاك خلصها.',
    firm: 'سلام {name}، {amount} باقيين على الخدمة، والموعد كان {due}. عافاك خلصهم هاد الأسبوع باش نبقاو على خير.',
  },
  fr: {
    soft: 'Bonjour {name}, petit rappel : il reste {amount} sur la prestation. Quand tu peux, merci beaucoup 🙏',
    normal: 'Bonjour {name}, il reste {amount} à régler sur la prestation terminée. L’échéance convenue était le {due}. Merci de régulariser.',
    firm: 'Bonjour {name}, {amount} restent dus sur la prestation, échéance du {due} dépassée. Merci de régler cette semaine.',
  },
};

const SETTLED = {
  ar: 'شكراً {name}، الخدمة تخلصت كاملة. الله يخليك 🙏',
  fr: 'Merci {name}, la prestation est entièrement réglée. 🙏',
};

export function buildReminder(job, tone, lang, today = todayISO()) {
  const t = REMINDERS[lang] || REMINDERS.ar;
  const tpl = t[TONES.includes(tone) ? tone : 'normal'];
  const { remaining } = computeJob(job, today);
  // a settled job must never produce a dunning message for 0 DH
  if (remaining <= 0) return (SETTLED[lang] || SETTLED.ar).replace(/\{name\}/g, job.client || '');
  return tpl
    .replace(/\{name\}/g, job.client || '')
    .replace(/\{amount\}/g, formatMoney(remaining, lang))
    .replace(/\{due\}/g, formatDate(job.dueDate, lang));
}

export function buildLetter(job, lang, today = todayISO()) {
  const { price, paid, remaining } = computeJob(job, today);
  if (lang === 'fr') {
    return {
      dir: 'ltr',
      title: 'Engagement de paiement',
      lines: [
        `Je soussigné(e) ${job.client || '____________'}, m’engage à régler la somme de ${formatMoney(remaining, 'fr')} à l’artisan désigné ci-dessous.`,
        `Prestation : travaux réalisés pour un montant total de ${formatMoney(price, 'fr')}, dont ${formatMoney(paid, 'fr')} déjà réglés.`,
        `Échéance de paiement : ${formatDate(job.dueDate, 'fr')}`,
      ],
      fields: ['Signature du client :', 'Nom de l’artisan :', 'Sa signature :', 'Fait à ____________ le ____________'],
    };
  }
  return {
    dir: 'rtl',
    title: 'تعهد بالأداء',
    lines: [
      `أنا الموقع أسفله، ${job.client || '____________'}، ألتزم بأداء مبلغ ${formatMoney(remaining, 'ar')} لفائدة الصانع المذكور أسفله.`,
      `الخدمة: عمل تم إنجازه بثمن إجمالي ${formatMoney(price, 'ar')}، تم أداء ${formatMoney(paid, 'ar')} منه.`,
      `أجل الأداء: ${formatDate(job.dueDate, 'ar')}`,
    ],
    fields: ['توقيع الزبون:', 'اسم الصانع:', 'توقيعه:', 'حُرّر بـ ____________ بتاريخ ____________'],
  };
}

export function waLink(phone, text) {
  const p = normalizePhone(phone);
  // bidi isolates are for on-screen display only; strip them from what the client receives
  const t = encodeURIComponent(String(text).replace(/[\u2066\u2069]/g, ''));
  return p ? `https://wa.me/${p}?text=${t}` : `https://wa.me/?text=${t}`;
}

/* ---------- backup ---------- */
export const BACKUP_APP = 'flousi';
export const BACKUP_VERSION = 1;

export function buildBackup(jobs, photos = {}, now = new Date()) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    jobs: Array.isArray(jobs) ? jobs : [],
    photos: photos && typeof photos === 'object' ? photos : {},
  };
}

export function backupFileName(dateISO) {
  return `flousi-backup-${dateISO || todayISO()}.json`;
}

const isISODate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(String(text));
  } catch {
    throw new Error('json');
  }
  if (!data || typeof data !== 'object' || data.app !== BACKUP_APP) throw new Error('app');
  if (!Array.isArray(data.jobs)) throw new Error('jobs');
  const today = todayISO();
  const jobs = data.jobs
    .filter((j) => j && typeof j === 'object' && typeof j.id === 'string' && j.id)
    .map((j) => ({
      id: String(j.id).slice(0, 64),
      client: String(j.client || '').slice(0, 120),
      phone: normalizePhone(j.phone),
      price: Math.max(0, Number(j.price) || 0),
      dueDate: isISODate(j.dueDate) ? j.dueDate : today,
      photo: typeof j.photo === 'string' && j.photo.startsWith('data:image/') ? j.photo : '',
      hasPhoto: !!j.hasPhoto,
      payments: (Array.isArray(j.payments) ? j.payments : [])
        .map((p) => ({ amount: Math.max(0, Number(p && p.amount) || 0), date: isISODate(p && p.date) ? p.date : today }))
        .filter((p) => p.amount > 0),
      createdAt: isISODate(j.createdAt) ? j.createdAt : today,
    }));
  if (data.jobs.length && !jobs.length) throw new Error('empty');
  // a file holding an amount above the ceiling is refused, not trimmed silently
  if (jobs.some((j) => j.price > MAX_AMOUNT || j.payments.some((p) => p.amount > MAX_AMOUNT))) throw new Error('cap');
  const photos = {};
  const src = data.photos && typeof data.photos === 'object' ? data.photos : {};
  for (const [key, val] of Object.entries(src)) {
    if (typeof val === 'string' && val.startsWith('data:image/')) photos[String(key).slice(0, 64)] = val;
  }
  return { jobs, photos, exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null };
}
