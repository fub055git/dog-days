const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

const find = (items, id) => items.find((i) => i.id === id);

test('date helpers', () => {
  assert.equal(L.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(L.diffDays('2026-11-23', '2026-12-01'), 8);
  assert.equal(L.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(L.addMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(L.ageText('2026-10-01', '2026-11-26'), '8 weeks old');
  assert.equal(L.ageText('2026-01-01', '2026-11-23'), '10 months old');
});

test('getting-ready mode until homecoming', () => {
  assert.equal(L.hasDog({}, '2026-11-23'), false);
  assert.equal(L.hasDog({ homeDate: '2026-12-20' }, '2026-11-23'), false);
  assert.equal(L.hasDog({ homeDate: '2026-12-20' }, '2026-12-20'), true);
  assert.deepEqual(L.careSchedule({}, {}, '2026-11-23'), []);
});

test('new 8-week puppy: vet check, worming, vaccine 1, rego dates', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  const items = L.careSchedule(p, {}, '2026-11-26');
  assert.equal(find(items, 'vetcheck').due, '2026-11-29');
  assert.equal(find(items, 'vax1').due, '2026-11-26'); // 8 weeks old
  assert.equal(find(items, 'vax2'), undefined);         // only after dose 1 is logged
  assert.equal(find(items, 'worm').due, '2026-11-26');
  // 12 weeks = 24 Dec, +14 days
  assert.equal(find(items, 'rego').due, '2027-01-07');
  assert.equal(find(items, 'prev').due, '2026-11-26');
});

test('vaccine chain: 4 weeks apart, last not before 16 weeks', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  let items = L.careSchedule(p, { vax1: ['2026-11-20'] }, '2026-11-26');
  assert.equal(find(items, 'vax1').status, 'done');
  assert.equal(find(items, 'vax2').due, '2026-12-18');
  items = L.careSchedule(p, { vax1: ['2026-11-20'], vax2: ['2026-12-01'] }, '2026-12-02');
  // 4 weeks after dose 2 = 29 Dec, but 16 weeks old = 21 Jan
  assert.equal(find(items, 'vax3').due, '2027-01-21');
  items = L.careSchedule(p, { vax1: ['2026-11-20'], vax2: ['2026-12-01'], vax3: ['2027-01-21'] }, '2027-01-22');
  assert.equal(find(items, 'annual').due, '2027-10-01'); // 1 year old
  items = L.careSchedule(p, { vax1: ['2026-11-20'], vax2: ['2026-12-01'], vax3: ['2027-01-21'], annual: ['2027-10-03'] }, '2027-10-04');
  assert.equal(find(items, 'annual').title, 'Yearly health check');
  assert.equal(find(items, 'annual').due, '2028-10-02');
});

test('worming interval follows age at the last dose', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  assert.equal(find(L.careSchedule(p, { worm: ['2026-11-26'] }, '2026-11-27'), 'worm').due, '2026-12-10'); // 8 wks → 2 weeks
  assert.equal(find(L.careSchedule(p, { worm: ['2027-01-10'] }, '2027-01-11'), 'worm').due, '2027-02-10'); // 14 wks → monthly
  assert.equal(find(L.careSchedule(p, { worm: ['2027-05-01'] }, '2027-05-02'), 'worm').due, '2027-08-01'); // 30 wks → 3 months
});

test('registration renewal is the next 31 August', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  assert.equal(find(L.careSchedule(p, { rego: ['2027-01-05'] }, '2027-01-06'), 'rego').due, '2027-08-31');
  assert.equal(find(L.careSchedule(p, { rego: ['2027-08-31'] }, '2027-09-01'), 'rego').due, '2028-08-31');
  assert.equal(find(L.careSchedule(p, { rego: ['2027-09-10'] }, '2027-09-11'), 'rego').due, '2028-08-31');
});

test('preventive interval: monthly by calendar, 3-monthly, or custom days', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  assert.equal(find(L.careSchedule(p, { prev: ['2026-11-30'] }, '2026-12-01'), 'prev').due, '2026-12-30');
  assert.equal(find(L.careSchedule({ ...p, preventiveDays: 90 }, { prev: ['2026-11-30'] }, '2026-12-01'), 'prev').due, '2027-02-28');
  assert.equal(find(L.careSchedule({ ...p, preventiveDays: 14 }, { prev: ['2026-11-30'] }, '2026-12-01'), 'prev').due, '2026-12-14');
});

test('statuses and ordering', () => {
  assert.equal(L.status('2026-11-20', '2026-11-23'), 'overdue');
  assert.equal(L.status('2026-11-26', '2026-11-23'), 'due');
  assert.equal(L.status('2026-12-07', '2026-11-23'), 'soon');
  assert.equal(L.status('2026-12-08', '2026-11-23'), 'later');
  const items = L.careSchedule({ birthday: '2026-10-01', homeDate: '2026-11-26' }, { vetcheck: ['2026-11-27'] }, '2026-12-10');
  const order = { overdue: 0, due: 1, soon: 2, later: 3, done: 4 };
  for (let i = 1; i < items.length; i++) assert.ok(order[items[i - 1].status] <= order[items[i].status]);
  assert.equal(items[items.length - 1].id, 'vetcheck');
});

test('weigh-ins weekly as a puppy, monthly as an adult; desexed dogs skip the desexing item', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  assert.equal(find(L.careSchedule(p, {}, '2026-12-05', { lastWeight: '2026-12-01' }), 'weigh').due, '2026-12-08');
  assert.equal(find(L.careSchedule(p, {}, '2027-12-05', { lastWeight: '2027-12-01' }), 'weigh').due, '2028-01-01');
  assert.equal(find(L.careSchedule({ ...p, desexed: true }, {}, '2026-12-05'), 'desex'), undefined);
});

test('meals and toilet gaps by age', () => {
  assert.equal(L.mealsPerDay(9), 4);
  assert.equal(L.mealsPerDay(16), 3);
  assert.equal(L.mealsPerDay(40), 2);
  assert.equal(L.toiletGapHours(8), 2);   // ~1.8 months → 2 h
  assert.equal(L.toiletGapHours(13), 3);
  assert.equal(L.toiletGapHours(200), 8);
});

test('training: advance after 3 good, step back after 2 hard', () => {
  const s = [
    { plan: 'lead', step: 1, date: '2026-12-01', rating: 'good' },
    { plan: 'lead', step: 1, date: '2026-12-02', rating: 'good' },
  ];
  assert.equal(L.stepAdvice(s, 'lead', 1), 'stay');
  s.push({ plan: 'lead', step: 1, date: '2026-12-03', rating: 'good' });
  assert.equal(L.stepAdvice(s, 'lead', 1), 'next');
  s.push({ plan: 'lead', step: 1, date: '2026-12-04', rating: 'hard' }, { plan: 'lead', step: 1, date: '2026-12-05', rating: 'hard' });
  assert.equal(L.stepAdvice(s, 'lead', 1), 'back');
  assert.equal(L.stepAdvice([{ plan: 'lead', step: 0, date: 'a', rating: 'hard' }, { plan: 'lead', step: 0, date: 'b', rating: 'hard' }], 'lead', 0), 'stay');
});

test('training: puppy basics first while young, then least recently practised', () => {
  const all = L.PLANS.map((p) => p.id);
  const sessions = [{ plan: 'lead', step: 0, date: '2026-12-02', rating: 'ok' }, { plan: 'recall', step: 0, date: '2026-12-01', rating: 'ok' }];
  const t = L.todaysTraining(sessions, { lead: 2 }, all, 10, '2026-12-03');
  assert.equal(t[0].plan, 'basics');
  assert.equal(t.length, 3);
  assert.ok(!t.some((x) => x.plan === 'lead'), 'lead was practised most recently');
  const adult = L.todaysTraining([], { lead: 99 }, ['basics', 'lead'], 80, '2026-12-03');
  assert.deepEqual(adult.map((x) => x.plan), ['lead']);
  assert.equal(adult[0].step, L.PLANS.find((p) => p.id === 'lead').steps.length - 1);
});

test('every plan step has a title, method and goal', () => {
  for (const p of L.PLANS) for (const s of p.steps) assert.ok(s.t && s.how && s.goal, `${p.id}: ${s.t}`);
});

test('fireworks: parse open data records and find nearby ones', () => {
  const recs = [
    { 'Display Date': 'Tuesday, 24 November 2026', 'Times(s)': '19:20', Suburb: 'GOLD COAST', PCode: 4217, 'Display Address': 'Broadwater Parklands', 'Event Type': 'Public', 'Display Type': 'Outdoor Display' },
    { 'Display Date': 'Friday, 27 November 2026', 'Times(s)': '20:00', Suburb: 'Tallebudgera', PCode: 4228, 'Display Address': 'Beach', 'Event Type': 'Private', 'Display Type': 'Outdoor Display' },
    { 'Display Date': 'Friday, 20 November 2026', 'Times(s)': '20:00', Suburb: 'Coolum Beach', PCode: 4573, 'Display Address': 'School Rd' },
    { 'Display Date': 'bad', 'Times(s)': '20:00', Suburb: 'X', PCode: 1 },
  ];
  const list = L.parseFireworks(recs);
  assert.equal(list.length, 3);
  assert.equal(list[0].date, '2026-11-24');
  assert.equal(list[0].suburb, 'Gold Coast');
  const geo = { 'Gold Coast|4217': { lat: -28.0, lon: 153.43 }, 'Tallebudgera|4228': { lat: -28.1, lon: 153.45 } };
  const home = { lat: -28.09, lon: 153.44, postcode: '4220' };
  const near = L.nearbyFireworks(list, home, geo, '2026-11-23', 14, 5);
  assert.deepEqual(near.map((f) => f.suburb), ['Tallebudgera']);
  const wider = L.nearbyFireworks(list, home, geo, '2026-11-23', 14, 15);
  assert.deepEqual(wider.map((f) => f.suburb), ['Gold Coast', 'Tallebudgera']);
  // unknown location falls back to a postcode match
  const pc = L.nearbyFireworks(list, { postcode: '4228' }, {}, '2026-11-23');
  assert.deepEqual(pc.map((f) => f.suburb), ['Tallebudgera']);
});

test('calendar file: valid shape, escaping, fireworks alarm 2 h before', () => {
  const items = L.careSchedule({ birthday: '2026-10-01', homeDate: '2026-11-26' }, {}, '2026-11-26');
  const ics = L.buildICS([...L.careEvents(items, 'Rosie'), ...L.fireworksEvents([{ date: '2026-11-27', time: '20:00', suburb: 'Tallebudgera', postcode: '4228', address: 'Beach, north end' }])], new Date('2026-11-26T00:00:00Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, (ics.match(/END:VEVENT/g) || []).length);
  assert.ok(ics.includes('SUMMARY:Rosie: First vet check'));
  assert.ok(ics.includes('DTSTART:20261127T200000'));
  assert.ok(ics.includes('TRIGGER:-PT120M'));
  assert.ok(ics.includes('Beach\\, north end'));
});

test('sitter sheet includes contacts and poisons line, skips blanks', () => {
  const p = { name: 'Rosie', breed: 'English Staffy', birthday: '2026-10-01', vetPhone: '07 5555 0000', food: '1 cup x3' };
  const t = L.sitterText(p, [], '2026-12-01');
  assert.ok(t.startsWith('Rosie, English Staffy, 8 weeks old'));
  assert.ok(t.includes('Vet: 07 5555 0000'));
  assert.ok(t.includes('1300 869 738'));
  assert.ok(!t.includes('undefined'));
  assert.ok(!t.includes('24-hour vet'));
});

// ---- regression tests for review fixes (23 Nov 2026) ----

test('birthday without a homecoming date gives no schedule (dates would slide daily)', () => {
  assert.deepEqual(L.careSchedule({ birthday: '2026-10-01' }, {}, '2026-11-23'), []);
  assert.deepEqual(L.careSchedule({ birthday: '2026-10-01' }, {}, '2026-11-24'), []);
});

test('step advice ignores ratings from an earlier visit to the same step', () => {
  const s = [
    { plan: 'lead', step: 1, date: '2026-12-01', rating: 'good' },
    { plan: 'lead', step: 1, date: '2026-12-02', rating: 'good' },
    { plan: 'lead', step: 1, date: '2026-12-03', rating: 'good' },
    { plan: 'lead', step: 2, date: '2026-12-04', rating: 'hard' },
    { plan: 'lead', step: 2, date: '2026-12-05', rating: 'hard' },
  ];
  assert.equal(L.stepAdvice(s, 'lead', 2, 3), 'back');
  // stepped back to 1 now: entered at index 5, so the old three goods don't count
  assert.equal(L.stepAdvice(s, 'lead', 1, 5), 'stay');
  s.push({ plan: 'lead', step: 1, date: '2026-12-06', rating: 'good' }, { plan: 'lead', step: 1, date: '2026-12-07', rating: 'good' }, { plan: 'lead', step: 1, date: '2026-12-08', rating: 'good' });
  assert.equal(L.stepAdvice(s, 'lead', 1, 5), 'next');
});

test('fireworks in suburbs that cannot be placed are kept when home has no postcode', () => {
  const list = L.parseFireworks([
    { 'Display Date': 'Friday, 27 November 2026', 'Times(s)': '20:00', Suburb: 'Somewhere Odd', PCode: 4221, 'Display Address': 'Park' },
    { 'Display Date': 'Friday, 27 November 2026', 'Times(s)': '20:00', Suburb: 'Far Town', PCode: 4870, 'Display Address': 'Oval' },
  ]);
  const geo = { 'Somewhere Odd|4221': null, 'Far Town|4870': { lat: -16.9, lon: 145.7 } };
  const near = L.nearbyFireworks(list, { lat: -28.12, lon: 153.47, postcode: '' }, geo, '2026-11-23');
  assert.deepEqual(near.map((f) => [f.suburb, f.km]), [['Somewhere Odd', null]]);
  // with a home postcode, unplaced ones must match it
  assert.equal(L.nearbyFireworks(list, { lat: -28.12, lon: 153.47, postcode: '4220' }, geo, '2026-11-23').length, 0);
  assert.equal(L.nearbyFireworks(list, { lat: -28.12, lon: 153.47, postcode: '4221' }, geo, '2026-11-23').length, 1);
});

test('care calendar UIDs stay the same when a due date moves, and change once done', () => {
  const p = { birthday: '2026-10-01', homeDate: '2026-11-26' };
  const uid = (items, id) => L.careEvents(items, 'R').find((e) => e.uid.startsWith(id + '-')).uid;
  const a = L.careSchedule(p, { vax1: ['2026-11-20'], vax2: ['2027-01-01'] }, '2027-01-02');
  const b = L.careSchedule(p, { vax1: ['2026-11-20'], vax2: ['2027-01-10'] }, '2027-01-11');
  assert.notEqual(a.find((i) => i.id === 'vax3').due, b.find((i) => i.id === 'vax3').due);
  assert.equal(uid(a, 'vax3'), uid(b, 'vax3'));
  const w1 = L.careSchedule(p, { worm: ['2026-11-26'] }, '2026-11-27');
  const w2 = L.careSchedule(p, { worm: ['2026-11-26', '2026-12-10'] }, '2026-12-11');
  assert.notEqual(uid(w1, 'worm'), uid(w2, 'worm'));
  const g1 = L.careSchedule(p, {}, '2026-12-05', { lastWeight: '2026-12-01', weightCount: 2 });
  assert.equal(uid(g1, 'weigh'), 'weigh-n2');
});

test('calendar lines are folded at 75 octets and a later export has a higher SEQUENCE', () => {
  const ev = [{ uid: 'x', date: '2026-12-01', title: 'Rosie: a long title', note: 'é'.repeat(60) + ' ' + 'word '.repeat(40) }];
  const ics = L.buildICS(ev, new Date('2026-11-26T00:00:00Z'));
  const enc = new TextEncoder();
  for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, `too long: ${line.slice(0, 30)}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('DESCRIPTION:' + 'é'.repeat(60) + ' word'));
  const seq = (s) => Number(s.match(/SEQUENCE:(\d+)/)[1]);
  assert.ok(seq(L.buildICS(ev, new Date('2026-11-27T00:00:00Z'))) > seq(ics));
});

// ---- photos ----

// Builds a minimal JPEG with an APP1 EXIF block: IFD0 (optionally DateTime + ExifIFD pointer) and an
// Exif IFD with DateTimeOriginal. Offsets follow the TIFF spec; `le` picks byte order.
function fakeJpeg({ original, modified, le = false, junkFirst = false }) {
  const tiff = [];
  const w16 = (n) => (le ? tiff.push(n & 255, n >> 8) : tiff.push(n >> 8, n & 255));
  const w32 = (n) => (le ? tiff.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24) : tiff.push(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255));
  const str = (s) => [...s, '\0'].map((c) => c.charCodeAt(0));
  const ifd0Count = (modified ? 1 : 0) + (original ? 1 : 0);
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifIfdAt = 8 + ifd0Size;
  const exifIfdSize = original ? 2 + 12 + 4 : 0;
  let dataAt = exifIfdAt + exifIfdSize;
  tiff.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d])); w16(42); w32(8);
  w16(ifd0Count);
  const data = [];
  if (modified) { w16(0x0132); w16(2); w32(20); w32(dataAt); data.push(...str(modified)); dataAt += 20; }
  if (original) { w16(0x8769); w16(4); w32(1); w32(exifIfdAt); }
  w32(0);
  if (original) { w16(1); w16(0x9003); w16(2); w32(20); w32(dataAt); w32(0); data.push(...str(original)); }
  const body = [...[0x45, 0x78, 0x69, 0x66, 0, 0], ...tiff, ...data];
  const app1 = [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const junk = junkFirst ? [0xff, 0xe0, 0, 6, 0x4a, 0x46, 0x49, 0x46] : [];
  return new Uint8Array([0xff, 0xd8, ...junk, ...app1, 0xff, 0xda, 0, 2]).buffer;
}

test('exifDate reads DateTimeOriginal, falls back to DateTime, handles both byte orders', () => {
  assert.equal(L.exifDate(fakeJpeg({ original: '2026:12:05 09:14:00' })), '2026-12-05');
  assert.equal(L.exifDate(fakeJpeg({ original: '2026:12:05 09:14:00', le: true })), '2026-12-05');
  assert.equal(L.exifDate(fakeJpeg({ original: '2026:12:05 09:14:00', modified: '2027:01:01 00:00:00', junkFirst: true })), '2026-12-05');
  assert.equal(L.exifDate(fakeJpeg({ modified: '2027:01:02 10:00:00', le: true })), '2027-01-02');
});

test('exifDate returns null for non-JPEG, no EXIF, blank dates and truncated files', () => {
  assert.equal(L.exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null);
  assert.equal(L.exifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer), null);
  assert.equal(L.exifDate(fakeJpeg({ original: '0000:00:00 00:00:00' })), null);
  const full = new Uint8Array(fakeJpeg({ original: '2026:12:05 09:14:00' }));
  assert.equal(L.exifDate(full.slice(0, 30).buffer), null);
  assert.equal(L.exifDate(new ArrayBuffer(0)), null);
});

test('fitSize scales the longest side down, never up', () => {
  assert.deepEqual(L.fitSize(4032, 3024, 1600), { w: 1600, h: 1200 });
  assert.deepEqual(L.fitSize(3024, 4032, 1600), { w: 1200, h: 1600 });
  assert.deepEqual(L.fitSize(800, 600, 1600), { w: 800, h: 600 });
  assert.deepEqual(L.fitSize(10000, 10, 300), { w: 300, h: 1 });
});

test('nearestWeight picks the closest weigh-in within the window', () => {
  const log = [
    { type: 'weight', t: '2026-12-01T09:00', kg: 5.2 },
    { type: 'weight', t: '2026-12-08T09:00', kg: 6.1 },
    { type: 'wee', t: '2026-12-06T09:00' },
  ];
  assert.equal(L.nearestWeight(log, '2026-12-06'), 6.1);
  assert.equal(L.nearestWeight(log, '2026-12-03'), 5.2);
  assert.equal(L.nearestWeight(log, '2026-12-30'), null);
  assert.equal(L.nearestWeight([], '2026-12-01'), null);
});

test('sortPhotos: newest date first, then most recently added', () => {
  const s = L.sortPhotos([{ id: 'a', date: '2026-12-01', added: 1 }, { id: 'b', date: '2026-12-05', added: 2 }, { id: 'c', date: '2026-12-01', added: 3 }]);
  assert.deepEqual(s.map((p) => p.id), ['b', 'c', 'a']);
});

// ---------- health log and documents ----------
const entry = (o = {}) => ({ id: 'h1', type: 'vet', date: '2027-01-10', title: 'Check-up', note: '', ...o });
test('validHealth accepts good entries and rejects damaged ones', () => {
  assert.ok(L.validHealth(entry()));
  assert.ok(L.validHealth(entry({ type: 'med', until: '2027-01-10' })));
  for (const bad of [null, entry({ id: 5 }), entry({ type: 'nope' }), entry({ type: 'toString' }), entry({ date: '2027-02-31' }), entry({ date: '2027-99-99' }),
    entry({ title: ' ' }), entry({ note: undefined }), entry({ type: 'med', until: '2027-01-09' }), entry({ until: '2027-01-20' })]) {
    assert.equal(L.validHealth(bad), false, JSON.stringify(bad));
  }
});

test('healthTimeline merges care items that were ticked off, newest first', () => {
  const t = L.healthTimeline([entry(), entry({ id: 'h2', date: '2027-03-01', title: 'Limp' })], { worm: ['2027-01-20', '2027-02-03'], unknown: ['2027-01-01'] });
  assert.deepEqual(t.map((e) => e.title), ['Limp', 'Intestinal wormer', 'Intestinal wormer', 'Check-up']);
  assert.deepEqual(t.map((e) => !!e.care), [false, true, true, false]);
});

test('every care schedule item that can be ticked off has a history title', () => {
  const ids = new Set();
  const done = {};
  for (let i = 0; i < 6; i++) {
    for (const it of L.careSchedule({ birthday: '2026-11-01', homeDate: '2026-12-27' }, done, '2027-06-01', { insurance: { renews: '2027-12-01' } })) {
      if (it.id === 'weigh' || it.bh) continue; // C-BARQ checks are done by saving scores, not ticked off
      ids.add(it.id); done[it.id] ||= ['2027-03-01'];
    }
  }
  assert.ok(ids.has('annual') && ids.has('insure'));
  for (const id of ids) assert.ok(L.CARE_TITLES[id], id);
});

test('currentMeds: started, and not past the last day', () => {
  const m = (id, date, until) => entry({ id, type: 'med', date, ...(until ? { until } : {}) });
  const list = [m('ongoing', '2027-01-01'), m('lastday', '2027-01-01', '2027-01-10'), m('over', '2027-01-01', '2027-01-09'), m('future', '2027-01-11'), entry({ id: 'vet' })];
  assert.deepEqual(L.currentMeds(list, '2027-01-10').map((e) => e.id), ['ongoing', 'lastday']);
});

test('docFileType goes by the bytes for PDFs and refuses anything else that is not an image', () => {
  const b = (s) => [...Buffer.from(s)];
  assert.equal(L.docFileType('', b('%PDF-1.7')), 'pdf');
  assert.equal(L.docFileType('image/png', [0x89, 0x50]), 'image');
  assert.equal(L.docFileType('application/pdf', b('<html>')), null);
  assert.equal(L.docFileType('text/html', b('<html>')), null);
  assert.equal(L.docFileType('', []), null);
});

const doc = (o = {}) => ({ id: 'd1', kind: 'Insurance', title: 'Policy', date: '2027-01-10', note: '', added: 1, healthId: null, type: 'application/pdf', data: Buffer.from('%PDF-1.7 hello').toString('base64'), ...o });
test('validDoc: a backup cannot smuggle in a web page or broken data', () => {
  assert.ok(L.validDoc(doc()));
  assert.ok(L.validDoc(doc({ type: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64') })));
  const html = Buffer.from('<script>alert(1)</script>').toString('base64');
  for (const bad of [null, doc({ type: 'text/html', data: html }), doc({ data: html }), doc({ type: 'image/svg+xml' }), doc({ type: 'constructor' }), doc({ data: 'JVBERi!!' }), doc({ data: 'JVBERi0' }),
    doc({ data: '' }), doc({ kind: 'Nope' }), doc({ title: '' }), doc({ date: 'x' }), doc({ added: 'x' }), doc({ healthId: 3 })]) {
    assert.equal(L.validDoc(bad), false, JSON.stringify(bad));
  }
});

test('fileName is safe for a phone file system', () => {
  assert.equal(L.fileName(doc({ title: 'C5: shot/2 "Dr O\'Neil"' })), 'C5 shot 2 Dr O Neil 2027-01-10.pdf');
  assert.equal(L.fileName(doc({ title: '../..', type: 'image/jpeg' })), '2027-01-10.jpg');
});

// ---------- emergency guide and tick check ----------
test('every emergency card is complete and sends you to the vet', () => {
  assert.deepEqual(L.EMERGENCY.map((e) => e.id), ['cpr', 'tick', 'snake', 'heat', 'toad', 'poison', 'fight']);
  for (const e of L.EMERGENCY) {
    assert.ok(e.title && e.icon && e.src, e.id);
    assert.ok((e.signs || e.check).length >= 2 && e.steps.length >= 3 && e.dont.length >= 1, e.id);
    assert.ok([...e.steps, ...(e.after || [])].some((t) => /\bvet\b/i.test(t)), `${e.id}: no vet step`);
    for (const t of e.dont) assert.match(t, /^Don't /, `${e.id}: ${t}`);
  }
});

test('emergency cards keep the safety-critical lines', () => {
  const card = (id) => L.EMERGENCY.find((e) => e.id === id);
  const has = (id, part, re) => assert.ok(card(id)[part].some((t) => re.test(t)), `${id} ${part} ${re}`);
  has('heat', 'dont', /ice-cold/); has('heat', 'steps', /even if they seem better/);
  has('snake', 'dont', /tourniquet/); has('snake', 'dont', /wash/);
  has('tick', 'steps', /no food, water/);
  has('toad', 'dont', /hose/); assert.match(card('toad').steps[0], /seizure or unconscious.*straight to an emergency vet/i);
  has('poison', 'steps', /even if they look well/);
  has('cpr', 'check', /breathing, don't do CPR/); has('cpr', 'steps', /third to a half/); has('cpr', 'steps', /2 pushes a second/); has('cpr', 'steps', /After 30 pushes.*2 breaths/);
  has('fight', 'check', /hands, face and body out/); has('fight', 'steps', /only if neither dog is holding on/); has('fight', 'steps', /won't let go, don't pull/); has('fight', 'dont', /collars/);
  assert.match(card('fight').list, /badly injure the dog.*from a trainer first/); assert.ok(!card('fight').steps.some((t) => /chok/i.test(t)));
});

test('tickCheck counts calendar days since the last check', () => {
  const log = [{ type: 'tick', t: '2027-01-08T23:50' }, { type: 'wee', t: '2027-01-10T08:00' }, { type: 'tick', t: '2027-01-05T08:00' }];
  assert.equal(L.tickCheck(log, '2027-01-08').days, 0);
  assert.equal(L.tickCheck(log, '2027-01-09').days, 1);
  assert.equal(L.tickCheck(log, '2027-01-12').days, 4);
  assert.equal(L.tickCheck([{ type: 'wee', t: '2027-01-10T08:00' }], '2027-01-10').days, null);
  assert.equal(L.tickCheck([{ type: 'tick', t: '2027-01-11T08:00' }], '2027-01-10').days, null); // future entry ignored
});

// ---------- lump tracker and vet sheet ----------
const check = (date, mm = null, o = {}) => ({ id: 'c' + date + mm, date, mm, note: '', docId: null, ...o });
const spot = (checks, o = {}) => ({ id: 's1', title: 'Lump, left shoulder', gone: false, vetSeen: null, checks, ...o });

test('spotInfo: size change in date order, and monthly recheck', () => {
  const i = L.spotInfo(spot([check('2027-02-10', 9), check('2027-01-11', 6), check('2027-02-12')]), '2027-02-20');
  assert.deepEqual(i, { last: '2027-02-12', size: '6 mm → 9 mm over 30 days', bigger: true, recheck: false });
  assert.equal(L.spotInfo(spot([check('2027-01-11', 6)]), '2027-02-10').recheck, true);
  assert.equal(L.spotInfo(spot([check('2027-01-11', 6)]), '2027-02-09').recheck, false);
  assert.equal(L.spotInfo(spot([check('2027-01-11', 6)], { gone: true }), '2027-06-01').recheck, false);
  assert.equal(L.spotInfo(spot([check('2027-01-11')]), '2027-01-11').size, '');
  assert.equal(L.spotInfo(spot([check('2027-01-11', 6), check('2027-01-12', 6)]), '2027-01-12').size, '6 mm, same size over 1 day');
  assert.equal(L.spotInfo(spot([check('2027-01-11', 9), check('2027-01-21', 6)]), '2027-01-21').bigger, false);
});

test('validSpot rejects damaged records', () => {
  assert.ok(L.validSpot(spot([check('2027-01-11', 6.5)], { vetSeen: '2027-01-12' })));
  for (const bad of [null, spot([]), spot(null), spot([null]), spot([check('nope')]), spot([check('2027-01-11', -1)]), spot([check('2027-01-11', '6')]),
    spot([check('2027-01-11')], { title: ' ' }), spot([check('2027-01-11')], { vetSeen: 'x' }), spot([check('2027-01-11')], { gone: 'no' }), spot([check('2027-01-11', 1, { docId: 4 })])]) {
    assert.equal(L.validSpot(bad), false, JSON.stringify(bad));
  }
  assert.equal(L.validAsk({ id: 'a', text: 'Ok?' }), true);
  assert.equal(L.validAsk({ id: 'a', text: '' }), false);
});

test('validDoc accepts lump photos, but they are not a pickable document type', () => {
  const data = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
  assert.ok(L.validDoc(doc({ kind: L.SPOT_PHOTO, type: 'image/jpeg', data })));
  assert.ok(!L.DOC_KINDS.includes(L.SPOT_PHOTO));
});

const sheetData = (o = {}) => ({ profile: { name: 'Biscuit', breed: 'English Staffy', birthday: '2026-10-10', chip: '900' }, done: {}, log: [], health: [], spots: [], asks: [], ...o });
test('vetSheet covers what has happened since the last vet visit', () => {
  const t = L.vetSheet(sheetData({
    done: { vax1: ['2026-12-05'], prev: ['2027-01-01', '2027-02-01'] },
    log: [{ type: 'weight', t: '2027-02-01T09:00', kg: 7.2 }, { type: 'weight', t: '2027-02-15T09:00', kg: 8 }, { type: 'wee', t: '2027-02-15T09:00' }],
    health: [entry({ date: '2027-01-10' }), entry({ id: '2', type: 'symptom', date: '2027-01-05', title: 'Old cough' }), entry({ id: '3', type: 'symptom', date: '2027-02-10', title: 'Itchy paws', note: 'after the park' }),
      entry({ id: '4', type: 'med', date: '2027-02-11', title: 'Cream' }), entry({ id: '5', type: 'med', date: '2027-01-11', until: '2027-01-20', title: 'Antibiotic' }), entry({ id: '6', date: '2027-02-20', title: 'Today visit' })],
    spots: [spot([check('2027-02-01', 4), check('2027-02-15', 6)]), spot([check('2027-02-01')], { id: 's2', title: 'Old scab', gone: true })],
    asks: [{ id: 'q', text: 'Is the lump ok?' }],
  }), '2027-02-20');
  for (const want of ['Biscuit, English Staffy, 4 months old, not desexed', '- Is the lump ok?', 'since 10 Jan 2027 (last vet visit)', '- 10 Feb 2027: Itchy paws (after the park)', 'Lump, left shoulder: first noted 1 Feb 2027, 4 mm → 6 mm over 14 days, not yet seen by a vet',
    'Cream, since 11 Feb 2027', 'Antibiotic, 11 Jan 2027 to 20 Jan 2027', '15 Feb 2027: 8 kg', 'Puppy vaccination 1 of 3: 5 Dec 2026', 'Flea, tick and heartworm: last 1 Feb 2027', 'Intestinal wormer: none logged']) assert.ok(t.includes(want), `missing: ${want}\n${t}`);
  for (const no of ['Old cough', 'Old scab', 'undefined', 'null', 'NaN']) assert.ok(!t.includes(no), `should not have: ${no}\n${t}`);
});

test('vetSheet with nothing logged still reads cleanly', () => {
  const t = L.vetSheet(sheetData({ profile: {} }), '2027-02-20');
  assert.ok(t.startsWith('My dog, not desexed'));
  assert.ok(!/undefined|null|NaN|Questions|Symptoms/.test(t), t);
});

// ---------- insurance and local rules ----------
test('nextRenewal rolls a past date forward by whole years', () => {
  assert.equal(L.nextRenewal({ renews: '2027-03-10' }, '2027-03-10'), '2027-03-10');
  assert.equal(L.nextRenewal({ renews: '2027-03-10' }, '2027-03-11'), '2028-03-10');
  assert.equal(L.nextRenewal({ renews: '2028-02-29' }, '2031-06-01'), '2032-02-29'); // leap day comes back
  assert.equal(L.nextRenewal({}, '2027-03-10'), null);
  assert.equal(L.nextRenewal(undefined, '2027-03-10'), null);
});

test('insuranceWaits uses only the waits that were typed in', () => {
  const ins = { start: '2027-01-31', illDays: 30, kneeMonths: 6 };
  assert.deepEqual(L.insuranceWaits(ins, '2027-03-02').map((w) => [w.from, w.active]), [['2027-03-02', true], ['2027-07-31', false]]);
  assert.deepEqual(L.insuranceWaits({ start: '2027-01-31' }, '2027-03-02'), []);
  assert.deepEqual(L.insuranceWaits({ illDays: 30 }, '2027-03-02'), []);
  assert.equal(L.insuranceWaits({ start: '2027-01-31', illDays: 0 }, '2027-01-31')[0].active, true);
  assert.deepEqual(L.insuranceEvents(ins, 'Biscuit', '2027-03-02').map((e) => e.date), ['2027-07-31']);
});

test('the care schedule nudges 3 weeks before renewal, then moves to next year', () => {
  const at = (today, done = {}, insurance = { renews: '2027-12-01' }) => find(L.careSchedule({ birthday: '2026-11-01', homeDate: '2026-12-27' }, done, today, { insurance }), 'insure');
  assert.equal(at('2027-06-01').due, '2027-11-10');
  assert.equal(at('2027-11-20').status, 'overdue');
  assert.equal(at('2027-11-20', { insure: ['2027-11-12'] }).due, '2028-11-10');
  assert.equal(at('2027-12-02').due, '2028-11-10'); // renewed without comparing
  assert.equal(at('2028-11-12', { insure: ['2027-11-12'] }).due, '2028-11-10');
  assert.equal(at('2027-06-01', {}, {}), undefined);
});

test('validInsurance rejects damaged records', () => {
  assert.ok(L.validInsurance({}));
  assert.ok(L.validInsurance({ insurer: 'A', start: '2027-01-31', illDays: 30, kneeMonths: 6, renews: '2028-01-31' }));
  for (const bad of [null, [], 'x', { start: 'soon' }, { illDays: '30' }, { illDays: -1 }, { kneeMonths: 1.5 }, { renews: '2027-02-30' }, { phone: 5 }]) assert.equal(L.validInsurance(bad), false, JSON.stringify(bad));
});

test('every rules section has an official link', () => {
  assert.ok(L.RULES.length >= 4);
  for (const r of L.RULES) {
    assert.ok(r.items.length && r.links.length, r.title);
    for (const [label, url] of r.links) assert.match(url, /^https:\/\/www\.(goldcoast\.qld|qld|business\.qld|rspcaqld)\.(gov|org)\.au\//, label);
  }
});

// ---------- expenses ----------
test('parseMoney reads plain dollar amounts exactly and refuses the rest', () => {
  for (const [t, c] of [['12', 1200], ['12.5', 1250], ['0.07', 7], ['$1,234.56', 123456], [' 19.99 ', 1999], ['1.15', 115], ['100000', 10000000]]) assert.equal(L.parseMoney(t), c, t);
  for (const t of ['', '0', '-5', '1.234', '12,34', 'abc', '1e3', '5 dollars', '100000.01', '.5', '1.2.3']) assert.equal(L.parseMoney(t), null, t);
});
test('fmtMoney adds commas, cents and a minus sign', () => {
  assert.deepEqual([7, 1250, 123456, 10000000, -5000, 0].map(L.fmtMoney), ['$0.07', '$12.50', '$1,234.56', '$100,000.00', '−$50.00', '$0.00']);
});
const cost = (date, cents, cat = 'vet', o = {}) => ({ id: date + cents, date, cents, cat, note: '', ...o });
test('costTotals: month, last 12 months, all time, and money back', () => {
  const t = L.costTotals([cost('2027-03-01', 10000), cost('2027-03-15', -4000), cost('2027-02-28', 10), cost('2027-01-05', 20, 'food'), cost('2026-03-15', 999, 'gear'), cost('2026-03-16', 500, 'gear'), cost('2027-03-20', 70, 'food')], '2027-03-15');
  assert.equal(t.month, 6000);
  assert.equal(t.year, 6000 + 10 + 20 + 500); // 15 Mar 2026 is just over 12 months ago; 20 Mar 2027 hasn't happened
  assert.equal(t.all, 6000 + 10 + 20 + 500 + 999 + 70);
  assert.deepEqual(t.cats, [{ cat: 'vet', cents: 6010 }, { cat: 'gear', cents: 500 }, { cat: 'food', cents: 20 }]);
  assert.equal(L.costTotals(Array.from({ length: 10 }, () => cost('2027-03-01', 10)), '2027-03-15').all, 100);
  assert.deepEqual(L.costTotals([], '2027-03-15'), { month: 0, year: 0, all: 0, cats: [] });
});
test('validCost rejects damaged records', () => {
  assert.ok(L.validCost(cost('2027-03-01', -50)));
  for (const bad of [null, cost('x', 1), cost('2027-03-01', 0), cost('2027-03-01', 1.5), cost('2027-03-01', '5'), cost('2027-03-01', 99999999), cost('2027-03-01', 5, 'toString'), cost('2027-03-01', 5, 'vet', { note: null })]) assert.equal(L.validCost(bad), false, JSON.stringify(bad));
});

test('after-hours vets: confirmed 24/7 clinic first, dialable numbers, limited hours spelled out', () => {
  assert.deepEqual(L.ER_VETS.map((v) => v.phone), ['07 5584 7300', '07 5593 4544', '07 5559 1599']);
  for (const v of L.ER_VETS) {
    assert.match(v.phone, /^07 \d{4} \d{4}$/);
    assert.ok(v.name && v.address && v.hours);
  }
  assert.match(L.ER_VETS[0].hours, /24 hours, every day/);
  assert.match(L.ER_VETS[1].hours, /call first/);
  assert.match(L.ER_VETS[2].hours, /Closed weekdays in the day/);
});

// ---------- treat recipes ----------
test('recipes are complete, and nothing toxic to dogs is in the ingredients', () => {
  const bad = /onion|garlic|chive|leek|grape|raisin|sultana|currant|chocolate|cocoa|macadamia|avocado|mushroom|nutmeg|coffee|yeast|alcohol|salt\b/i;
  assert.equal(new Set(L.RECIPES.map((r) => r.id)).size, L.RECIPES.length);
  for (const r of L.RECIPES) {
    assert.ok(r.title && r.items.length && r.steps.length && r.notes.length, r.id);
    assert.match(r.meta, /\d+°C/);
    assert.match(r.link[1], /^https:\/\//);
    for (const i of [...r.items, ...r.steps]) assert.doesNotMatch(i, bad, r.title);
    for (const i of r.items.filter((x) => /peanut butter|applesauce/i.test(x))) assert.match(i, /no xylitol/, r.title);
    assert.ok(r.steps.some((s) => s.includes(r.meta.match(/\d+°C/)[0])), r.title + ': oven temperature differs');
  }
  for (const i of L.DINNER_EXTRAS.filter((x) => /chicken|sardines/i.test(x))) assert.match(i, /no bones/);
  for (const t of L.TREAT_DONTS) assert.match(t, /^Don't /);
});

test('every adult dinner carries the oils and supplement, with nothing toxic in it', () => {
  const bad = /onion|garlic|chive|leek|grape|raisin|sultana|currant|chocolate|macadamia|avocado|mushroom|nutmeg/i;
  assert.equal(L.DINNERS.length, 3);
  assert.equal(new Set([...L.RECIPES, ...L.DINNERS].map((r) => r.id)).size, L.RECIPES.length + L.DINNERS.length);
  for (const d of L.DINNERS) {
    const all = d.items.join('\n');
    for (const need of [/^500 g /, /3 mL fish oil/, /3 teaspoons hemp seed oil/, /15 g CompleteMe Canine/]) assert.match(all, need, d.title);
    assert.doesNotMatch(all, bad, d.title);
    const cool = d.steps.findIndex((s) => /cool, then stir in the CompleteMe/.test(s));
    assert.ok(cool > d.steps.findIndex((s) => /^Gently cook/.test(s)), d.title + ': supplement goes in after cooling');
  }
  assert.match(L.DINNER_DONTS.join(' '), /puppies, pregnant or nursing dogs/);
});
test('dinners warn until the birthday shows 12 months', () => {
  assert.equal(L.tooYoungForDinners('', '2026-12-12'), true);
  assert.equal(L.tooYoungForDinners(undefined, '2026-12-12'), true);
  assert.equal(L.tooYoungForDinners('2025-12-13', '2026-12-12'), true);
  assert.equal(L.tooYoungForDinners('2025-12-12', '2026-12-12'), false);
  assert.equal(L.tooYoungForDinners('2020-01-01', '2026-12-12'), false);
});

// ---------- Today page ----------
test('dayJobs: due and overdue care first, then ticks, then training; finished jobs drop off', () => {
  const care = [{ id: 'b', due: '2026-12-12', status: 'due' }, { id: 'a', due: '2026-12-01', status: 'overdue' }, { id: 'c', due: '2026-12-13', status: 'due' }, { id: 'd', due: '2026-12-01', status: 'done' }];
  const training = [{ plan: 'x', done: true }, { plan: 'y', done: false }];
  const names = (jobs) => jobs.map((j) => j.item ? j.item.id || j.item.plan : j.kind);
  assert.deepEqual(names(L.dayJobs(care, { days: null }, training, '2026-12-12')), ['a', 'b', 'tick', 'y']);
  assert.deepEqual(names(L.dayJobs([], { days: 0 }, [{ plan: 'x', done: true }], '2026-12-12')), []);
});
test('timeline: splits past, today and next, and keeps daily jobs out of the past', () => {
  const t = '2026-12-12', profile = { name: 'Rosie', birthday: '2026-09-19', homeDate: '2026-11-14' };
  const log = [{ t: '2026-12-11T07:00', type: 'feed' }, { t: '2026-12-11T08:00', type: 'weight', kg: 5.2 }, { t: t + 'T07:00', type: 'feed' }, { t: t + 'T12:00', type: 'feed' }, { t: t + 'T13:00', type: 'wee' }, { t: t + 'T18:00', type: 'tick' }];
  const done = { vax1: ['2026-11-15'] };
  const r = L.timeline({ profile, log, sessions: [{ plan: 'basics', date: t }], health: [{ id: '1', type: 'vet', date: '2026-12-20', title: 'Vet booked', note: '' }], done,
    care: L.careSchedule(profile, done, t), insurance: {}, fireworks: [{ date: '2026-12-13', time: '18:15', suburb: 'Carrara' }] }, t);
  assert.deepEqual(r.past.map((e) => e.text), ['Rosie came home', 'Puppy vaccination 1 of 3', 'Weighed 5.2 kg']);
  assert.deepEqual(r.now.map((e) => e.text), ['Fed ×2', 'Tick check', 'Training']);
  assert.equal(r.next.length, 5);
  assert.ok(r.next.some((e) => e.text === 'Fireworks in Carrara' && e.time === '18:15'));
  assert.ok(r.next.every((e) => e.date > t));
  assert.deepEqual(r.next.map((e) => e.date), r.next.map((e) => e.date).sort());
});
test('timeline: before homecoming, on a birthday, and with nothing saved', () => {
  const base = { log: [], sessions: [], health: [], done: {}, care: [], insurance: {} };
  assert.deepEqual(L.timeline({ ...base, profile: {} }, '2026-12-12'), { past: [], now: [], next: [] });
  assert.deepEqual(L.timeline({ ...base, profile: { homeDate: '2027-01-10' } }, '2026-12-12').next, [{ date: '2027-01-10', text: 'Your dog comes home' }]);
  const bday = L.timeline({ ...base, profile: { name: 'Rosie', birthday: '2024-12-12' } }, '2026-12-12');
  assert.deepEqual(bday.now.map((e) => e.text), ['Rosie turns 2']);
  assert.deepEqual(L.timeline({ ...base, profile: { name: 'Rosie', birthday: '2024-12-11' } }, '2026-12-12').next, [{ date: '2027-12-11', text: 'Rosie turns 3' }]);
});

test('training stops at three a day instead of bringing in another plan', () => {
  const all = L.PLANS.map((p) => p.id), t = '2026-12-12', sessions = [];
  assert.ok(all.length > 3);
  for (let left = 3; left > 0; left--) {
    const todo = L.todaysTraining(sessions, {}, all, 12, t).filter((x) => !x.done);
    assert.equal(todo.length, left);
    sessions.push({ plan: todo[0].plan, step: 0, date: t, rating: 'good' });
  }
  assert.deepEqual(L.todaysTraining(sessions, {}, all, 12, t).filter((x) => !x.done), []);
  assert.equal(L.todaysTraining(sessions, {}, all, 12, '2026-12-13').filter((x) => !x.done).length, 3);
});
