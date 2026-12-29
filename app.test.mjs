import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone, formatPhone, formatMoney, formatDate, computeJob, createJob, totalOwed,
  buildReminder, buildLetter, waLink, todayISO, TONES, LANGS,
  MAX_AMOUNT, parseBackup, daysSince, daysLabel,
} from './core.js';
import { UI } from './i18n.js';

const plain = (v) => String(v).replace(/[\u2066\u2069]/g, '').replace(/\u00a0/g, ' ');

test('normalizePhone accepts Moroccan formats', () => {
  assert.equal(normalizePhone('0612345678'), '212612345678');
  assert.equal(normalizePhone('06 12 34 56 78'), '212612345678');
  assert.equal(normalizePhone('+212 6 12 34 56 78'), '212612345678');
  assert.equal(normalizePhone('00212612345678'), '212612345678');
  assert.equal(normalizePhone('612345678'), '212612345678');
  assert.equal(normalizePhone('+212 06 12 34 56 78'), '212612345678');
  assert.equal(normalizePhone('00212 061 234 5678'), '212612345678');
  assert.equal(normalizePhone('2120612345678'), '212612345678');
  assert.equal(normalizePhone('ABC'), '');
  assert.equal(normalizePhone('1'), '');
  assert.equal(normalizePhone(''), '');
  assert.equal(normalizePhone('12'), '');
});

test('formatPhone renders a readable Moroccan number', () => {
  assert.equal(plain(formatPhone('0612345678')), '+212 6 12 34 56 78');
  assert.equal(plain(formatPhone('+212 06 12 34 56 78')), '+212 6 12 34 56 78');
  assert.ok(formatPhone('0612345678').includes('\u2066'), 'the number is bidi-isolated inside Arabic text');
  assert.equal(formatPhone(''), '');
});

test('formatMoney and formatDate per language', () => {
  assert.equal(plain(formatMoney(1200, 'ar')), '1 200 درهم');
  assert.ok(!formatMoney(1200, 'ar').includes('.'), 'no full stop beside the amount');
  assert.equal(plain(formatMoney(1200, 'fr')), '1 200 DH');
  assert.equal(plain(formatMoney('450', 'fr')), '450 DH');
  assert.equal(plain(formatMoney(null, 'fr')), '0 DH');
  assert.ok(formatMoney(1200, 'ar').includes('\u2066'), 'arabic amounts are bidi-isolated');
  assert.equal(formatDate('2027-01-05', 'ar'), '05/01/2027');
  assert.equal(formatDate('', 'fr'), '—');
});

test('computeJob statuses', () => {
  const today = '2026-12-27';
  const base = { price: 1000, dueDate: '2027-01-10', payments: [{ amount: 300, date: today }] };
  assert.equal(computeJob(base, today).remaining, 700);
  assert.equal(computeJob(base, today).status, 'open');
  assert.equal(computeJob({ ...base, dueDate: '2026-12-25' }, today).status, 'overdue');
  assert.equal(computeJob({ ...base, dueDate: '2026-12-29' }, today).status, 'soon');
  assert.equal(computeJob({ ...base, payments: [{ amount: 1000, date: today }] }, today).status, 'paid');
  assert.equal(computeJob({ ...base, payments: [{ amount: 1200, date: today }] }, today).remaining, 0);
});

test('createJob records the deposit and defaults the due date', () => {
  const job = createJob({ client: '  Hassan  ', phone: '0612345678', price: '800', deposit: '200' }, { today: '2026-12-27', id: 'x1' });
  assert.equal(job.client, 'Hassan');
  assert.equal(job.phone, '212612345678');
  assert.equal(job.price, 800);
  assert.equal(job.payments.length, 1);
  assert.equal(job.payments[0].amount, 200);
  assert.equal(job.dueDate, '2026-12-27');
  assert.equal(computeJob(job, '2026-12-27').remaining, 600);
  const bare = createJob({ client: 'Ali', price: 500, deposit: 0 }, { today: '2026-12-27' });
  assert.equal(bare.payments.length, 0);
  assert.ok(bare.id);
});

test('totalOwed sums open balances only', () => {
  const jobs = [
    createJob({ client: 'A', price: 1000, deposit: 400 }, { today: '2026-12-27' }),
    createJob({ client: 'B', price: 500, deposit: 500 }, { today: '2026-12-27' }),
    createJob({ client: 'C', price: 300, deposit: 0 }, { today: '2026-12-27' }),
  ];
  assert.equal(totalOwed(jobs, '2026-12-27'), 900);
});

test('reminders exist in both languages for all three tones with no placeholders left', () => {
  const job = createJob({ client: 'Karim', phone: '0612345678', price: 1500, deposit: 500, dueDate: '2027-01-05' }, { today: '2026-12-27' });
  for (const lang of LANGS) {
    for (const tone of TONES) {
      const msg = buildReminder(job, tone, lang, '2026-12-27');
      assert.ok(msg.includes('Karim'), `${lang}/${tone} missing name`);
      assert.ok(plain(msg).includes(plain(formatMoney(1000, lang))), `${lang}/${tone} missing amount`);
      if (tone !== 'soft') assert.ok(msg.includes('05/01/2027'), `${lang}/${tone} missing due date`);
      assert.ok(!/\{\w+\}/.test(msg), `${lang}/${tone} has a leftover placeholder`);
    }
  }
  assert.notEqual(buildReminder(job, 'soft', 'ar'), buildReminder(job, 'firm', 'ar'));
});

test('letter renders in both languages with the balance', () => {
  const job = createJob({ client: 'Fatima', price: 2000, deposit: 500, dueDate: '2027-01-05' }, { today: '2026-12-27' });
  const ar = buildLetter(job, 'ar');
  const fr = buildLetter(job, 'fr');
  assert.equal(ar.dir, 'rtl');
  assert.equal(fr.dir, 'ltr');
  assert.ok(ar.title.includes('تعهد'));
  assert.equal(fr.title, 'Engagement de paiement');
  assert.ok(plain(ar.lines.join(' ')).includes('Fatima'));
  assert.ok(plain(fr.lines.join(' ')).includes('1 500 DH'));
  assert.ok(fr.fields.some((f) => f.includes('Signature')));
});

test('waLink uses the international number and encodes the text', () => {
  const link = waLink('0612345678', 'سلام 1 000 د.م.');
  assert.ok(link.startsWith('https://wa.me/212612345678?text='));
  assert.ok(waLink('+212 06 12 34 56 78', 'x').startsWith('https://wa.me/212612345678?text='), 'a number typed with +212 0 goes to the right recipient');
  assert.ok(!link.includes(' '));
  assert.ok(waLink('', 'x').startsWith('https://wa.me/?text='));
  const isolated = waLink('0612345678', formatMoney(1500, 'ar') + ' باقي');
  assert.ok(!/%E2%81%A6|%E2%81%A9/.test(isolated), 'bidi isolates are stripped from the outgoing text');
  assert.ok(isolated.includes('1%C2%A0150'.replace('1%C2%A0150', '1%C2%A0500')), 'the unbreakable group survives encoding');
});

test('a single amount above the ceiling is refused, not trimmed', () => {
  assert.equal(MAX_AMOUNT, 10000000);
  const ok = { app: 'flousi', version: 1, jobs: [{ id: 'k1', client: 'A', price: MAX_AMOUNT, payments: [{ amount: MAX_AMOUNT, date: '2026-12-01' }] }], photos: {} };
  assert.equal(parseBackup(JSON.stringify(ok)).jobs.length, 1);
  const tooBig = { app: 'flousi', version: 1, jobs: [{ id: 'k2', client: 'B', price: MAX_AMOUNT + 1 }], photos: {} };
  assert.throws(() => parseBackup(JSON.stringify(tooBig)), /cap/);
  const bigPayment = { app: 'flousi', version: 1, jobs: [{ id: 'k3', client: 'C', price: 500, payments: [{ amount: MAX_AMOUNT + 1, date: '2026-12-01' }] }], photos: {} };
  assert.throws(() => parseBackup(JSON.stringify(bigPayment)), /cap/);
});

test('daysSince measures whole days and rejects rubbish', () => {
  assert.equal(daysSince('2026-12-29', '2026-12-29'), 0);
  assert.equal(daysSince('2026-12-22', '2026-12-29'), 7);
  assert.equal(daysSince('2026-12-30', '2026-12-29'), 0);
  assert.equal(daysSince(null, '2026-12-29'), null);
  assert.equal(daysSince('nope', '2026-12-29'), null);
});

test('daysLabel follows the Arabic plural shapes and French ones', () => {
  assert.equal(daysLabel(1, 'ar'), 'يوم واحد');
  assert.equal(daysLabel(2, 'ar'), 'يومين');
  assert.equal(daysLabel(3, 'ar'), '3 أيام');
  assert.equal(daysLabel(9, 'ar'), '9 أيام');
  assert.equal(daysLabel(10, 'ar'), '10 أيام');
  assert.equal(daysLabel(11, 'ar'), '11 يوم');
  assert.equal(daysLabel(25, 'ar'), '25 يوم');
  assert.equal(daysLabel(100, 'ar'), '100 يوم');
  assert.equal(daysLabel(1, 'fr'), '1 jour');
  assert.equal(daysLabel(2, 'fr'), '2 jours');
  assert.equal(daysLabel(11, 'fr'), '11 jours');
});

test('every UI key exists in both languages and is translated', () => {
  const ar = Object.keys(UI.ar).sort();
  const fr = Object.keys(UI.fr).sort();
  assert.deepEqual(ar, fr);
  for (const k of ar) {
    assert.notEqual(UI.ar[k], k, `ar key not translated: ${k}`);
    assert.notEqual(UI.fr[k], k, `fr key not translated: ${k}`);
  }
});

test('no English words leak into the Arabic interface strings', () => {
  const english = /(save|cancel|back|price|client|phone|delete|print|send|new|total)/i;
  for (const [k, v] of Object.entries(UI.ar)) {
    if (typeof v === 'string') assert.ok(!english.test(v), `english leak in ar.${k}: ${v}`);
  }
});
