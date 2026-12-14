// C-BARQ behaviour scores: schedule, checks, trends and the no-question-text rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../logic.js');

const profile = { birthday: '2026-11-15', homeDate: '2027-01-10' };
const find = (items, id) => items.find((i) => i.id === id);
const sched = (today, behaviour = [], yearly = false) => L.careSchedule(profile, {}, today, { behaviour, cbarqYearly: yearly });
const asmt = (o) => ({ id: o.id || o.date, instrument: 'cbarq', date: o.date, ageDays: L.ageDaysAt(profile.birthday, o.date), rater: 'alan', notes: '', docId: null, task: o.task ?? null, scores: o.scores || {} });

test('baseline at 183 days and follow-up at 365 days', () => {
  const items = sched('2027-02-01');
  assert.equal(find(items, 'cbarq1').due, '2027-05-17');
  assert.equal(find(items, 'cbarq2').due, '2027-11-15');
  assert.equal(find(items, 'cbarq2').late, L.addDays('2026-11-15', 540));
  assert.equal(find(items, 'cbarqY'), undefined);
});

test('completing the baseline leaves the follow-up', () => {
  const items = sched('2027-05-20', [asmt({ date: '2027-05-18', task: 'cbarq1' })]);
  assert.equal(find(items, 'cbarq1').status, 'done');
  assert.equal(find(items, 'cbarq1').doneOn, '2027-05-18');
  assert.equal(find(items, 'cbarq2').status, 'later');
});

test('scores that complete nothing leave both checks open', () => {
  const items = sched('2027-05-20', [asmt({ date: '2027-05-18' })]);
  assert.notEqual(find(items, 'cbarq1').status, 'done');
});

test('follow-up is due through its window and overdue only after 540 days', () => {
  assert.equal(find(sched('2027-11-15'), 'cbarq2').status, 'due');
  assert.equal(find(sched('2028-05-07'), 'cbarq2').status, 'due'); // day 539
  assert.equal(find(sched('2028-05-08'), 'cbarq2').status, 'due'); // day 540
  assert.equal(find(sched('2028-05-09'), 'cbarq2').status, 'overdue');
});

test('yearly is off by default and follows the follow-up when on', () => {
  const done = [asmt({ date: '2027-05-18', task: 'cbarq1' }), asmt({ date: '2027-12-01', task: 'cbarq2' })];
  assert.equal(find(sched('2028-01-01', done), 'cbarqY'), undefined);
  const y = find(sched('2028-01-01', done, true), 'cbarqY');
  assert.equal(y.due, '2028-12-01');
  const y2 = find(sched('2029-01-01', [...done, asmt({ date: '2028-12-03', task: 'cbarqY' })], true), 'cbarqY');
  assert.equal(y2.due, '2029-12-03');
  assert.equal(y2.occ, 1);
});

test('the follow-up waits behind other jobs on Today until overdue', () => {
  const care = [{ id: 'cbarq2', status: 'due', due: '2027-11-15', late: '2028-05-08' }, { id: 'worm', status: 'due', due: '2027-12-01' }];
  const jobs = L.dayJobs(care, { days: 0 }, [], '2027-12-01');
  assert.deepEqual(jobs.map((j) => j.item.id), ['worm', 'cbarq2']);
});

test('age in days at the date completed', () => {
  assert.equal(L.ageDaysAt('2026-11-15', '2027-05-17'), 183);
  assert.equal(L.ageDaysAt('2026-11-15', '2026-11-15'), 0);
  assert.equal(L.ageDaysAt('2026-11-15', '2026-11-01'), null);
  assert.equal(L.ageDaysAt(undefined, '2027-05-17'), null);
  assert.equal(L.ageMonths(183), 6);
});

test('score checks', () => {
  const f = L.behaviourFactors()[0];
  for (const bad of ['-0.1', '4.01', 'abc', '1.234', '', '  ', '1e2', '2,5']) assert.ok(L.checkScore(bad, f).error, bad);
  for (const [txt, v] of [['0', 0], ['4', 4], ['2.25', 2.25], ['.5', 0.5], [' 3.1 ', 3.1]]) assert.deepEqual(L.checkScore(txt, f), { value: v });
  assert.match(L.checkScore('1.234', f).error, /2 decimal/);
  assert.match(L.checkScore('4.01', f).error, /Between 0 and 4/);
});

test('edited ranges are respected', () => {
  const fs2 = L.behaviourFactors({ factors: { trainability: { min: 1, max: 5, label: 'Training' } } });
  const t = fs2.find((f) => f.key === 'trainability');
  assert.equal(t.label, 'Training');
  assert.deepEqual(L.checkScore('5', t), { value: 5 });
  assert.ok(L.checkScore('0.5', t).error);
  assert.ok(L.checkScore('5', fs2[0]).error); // others keep 0 to 4
});

test('factor setup checks', () => {
  assert.ok(L.validBehaviourSetup({}));
  assert.ok(L.validBehaviourSetup({ yearly: true, factors: { energy: { active: false }, chasing: { label: 'Chasing things', min: 1, max: 5 } } }));
  assert.ok(!L.validBehaviourSetup({ factors: { energy: { min: 4, max: 1 } } }));
  assert.ok(!L.validBehaviourSetup({ factors: { energy: { min: 5 } } })); // above the default max of 4
  assert.ok(!L.validBehaviourSetup({ factors: { made_up: { active: false } } }));
  assert.ok(!L.validBehaviourSetup({ factors: { energy: { label: '' } } }));
  assert.ok(!L.validBehaviourSetup({ factors: { energy: { question: 'x' } } }));
  assert.ok(!L.validBehaviourSetup({ yearly: 'yes' }));
  assert.ok(!L.validBehaviourSetup([]));
});

test('assessment checks (what a backup may restore)', () => {
  const a = asmt({ date: '2027-05-18', task: 'cbarq1', scores: { energy: 2.5, trainability: 3 } });
  assert.ok(L.validAssessment(a));
  assert.ok(!L.validAssessment({ ...a, scores: { made_up: 1 } }));
  assert.ok(!L.validAssessment({ ...a, scores: { energy: '2' } }));
  assert.ok(!L.validAssessment({ ...a, ageDays: -1 }));
  assert.ok(!L.validAssessment({ ...a, instrument: 'other' }));
  assert.ok(!L.validAssessment({ ...a, task: 'worm' }));
  assert.ok(!L.validAssessment({ ...a, date: '2027-02-30' }));
});

test('trends: change, direction and colour', () => {
  const list = [
    asmt({ date: '2027-12-01', scores: { stranger_fear: 1.2, trainability: 3, energy: 2, chasing: 1 } }),
    asmt({ date: '2027-05-18', scores: { stranger_fear: 0.5, trainability: 2.5, energy: 2.5 } }), // out of order on purpose
  ];
  const t = Object.fromEntries(L.behaviourTrends(list, L.behaviourFactors()).map((x) => [x.factor.key, x]));
  assert.equal(t.stranger_fear.baseline, 0.5);
  assert.equal(t.stranger_fear.latest, 1.2);
  assert.equal(t.stranger_fear.change, 0.7);
  assert.equal(t.stranger_fear.dir, 'up');
  assert.equal(t.stranger_fear.tone, 'bad');
  assert.equal(t.stranger_fear.flag, true);
  assert.deepEqual(t.stranger_fear.points.map((p) => p.months), [6, 12.5]);
  assert.equal(t.trainability.tone, 'good');
  assert.equal(t.trainability.flag, false);
  assert.equal(t.energy.dir, 'down');
  assert.equal(t.energy.tone, null); // neutral factor: no good/bad colour
  assert.equal(t.chasing.change, null); // only one score
  assert.equal(t.owner_aggression.points.length, 0);
});

test('vet note shows only for a worse factor rising by the threshold or more', () => {
  const two = (key, a, b) => L.behaviourTrends([asmt({ date: '2027-05-18', scores: { [key]: a } }), asmt({ date: '2027-12-01', scores: { [key]: b } })], L.behaviourFactors())
    .find((x) => x.factor.key === key).flag;
  assert.equal(L.BEHAVIOUR_ALERT, 0.5);
  assert.equal(two('separation', 1.1, 1.6), true); // exactly 0.5, despite floating point
  assert.equal(two('separation', 1.1, 1.59), false);
  assert.equal(two('separation', 2, 1), false); // a fall
  assert.equal(two('excitability', 1, 3), false); // neutral
  assert.equal(two('trainability', 3, 1), false); // better factor falling: coloured, but no note
  const hidden = L.behaviourTrends([asmt({ date: '2027-05-18', scores: { separation: 0 } }), asmt({ date: '2027-12-01', scores: { separation: 3 } })],
    L.behaviourFactors({ factors: { separation: { active: false } } }));
  assert.equal(hidden.some((x) => x.flag), false); // switched-off factors aren't shown
});

test('C-BARQ seed holds only keys, labels, ranges and direction', () => {
  for (const f of L.CBARQ_FACTORS) {
    assert.deepEqual(Object.keys(f).sort(), ['higher', 'key', 'label', 'max', 'min']);
    assert.match(f.key, /^[a-z_]+$/);
    assert.ok(f.label.length <= 40, f.label);
    assert.doesNotMatch(f.label, /[?]/);
    assert.ok(['better', 'worse', 'neutral'].includes(f.higher));
  }
  assert.equal(new Set(L.CBARQ_FACTORS.map((f) => f.key)).size, L.CBARQ_FACTORS.length);
});

test('no C-BARQ question text anywhere in the app', () => {
  // Questionnaire items are numbered prompts or rating-scale wording. The app only ever names factors,
  // so none of these patterns should appear near "C-BARQ" in any app file.
  const root = path.join(__dirname, '..');
  const files = fs.readdirSync(root).filter((f) => /\.(js|html|css|json)$/.test(f) && f !== 'package.json' && f !== 'package-lock.json');
  const scale = /\b(never|seldom|sometimes|usually|always)\b.*\b(never|seldom|sometimes|usually|always)\b/i;
  const asks = /how (often|would you)|when (approached|a stranger|left alone|on a walk)|in the (recent|past) (past|few)/i;
  for (const f of files) {
    const lines = fs.readFileSync(path.join(root, f), 'utf8').split('\n');
    lines.forEach((line, i) => {
      const near = lines.slice(Math.max(0, i - 15), i + 16).join('\n');
      if (!/C-BARQ|cbarq/i.test(near)) return;
      assert.doesNotMatch(line, scale, `${f}:${i + 1}`);
      assert.doesNotMatch(line, asks, `${f}:${i + 1}`);
    });
  }
});
