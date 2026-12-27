// Flousi / فلوسي — pure logic. No DOM, no storage side effects.
export const LANGS = ['ar', 'fr'];
export const TONES = ['soft', 'normal', 'firm'];
export const STORAGE_KEY = 'flousi.v1.jobs';
export const LANG_KEY = 'flousi.lang';

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function normalizePhone(raw) {
  let s = String(raw || '').replace(/[^\d+]/g, '');
  s = s.replace(/^\+/, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('212')) return s.length >= 11 ? s : '';
  if (s.startsWith('0') && s.length === 10) return '212' + s.slice(1);
  if (/^[5-7]\d{8}$/.test(s)) return '212' + s;
  return s.length >= 8 ? s : '';
}

export function formatPhone(raw) {
  const p = normalizePhone(raw);
  if (/^212\d{9}$/.test(p)) {
    const d = p.slice(3);
    return `+212 ${d[0]} ${d.slice(1, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
  }
  return p;
}

export function formatMoney(n, lang) {
  const v = Math.round(Number(n) || 0);
  const s = v.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, '\u00a0'); // unbreakable groups
  const isolated = `\u2066${s}\u2069`; // keep digits in reading order inside Arabic text
  return lang === 'ar' ? `${isolated} د.م.` : `${isolated} DH`;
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
