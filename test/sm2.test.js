const test = require('node:test');
const assert = require('node:assert/strict');
const { schedule, preview, humanize, newCardState, DAY } = require('../src/sm2');
const { parseCSV, toCSV } = require('../src/csv');

const T = Date.UTC(2026, 0, 1);

test('new card goes through learning steps then graduates to 1 day', () => {
  let s = schedule(newCardState(), 4, T);
  assert.equal(s.phase, 'learning'); assert.equal(s.due - T, 10 * 60e3);
  s = schedule(s, 4, T);
  assert.equal(s.phase, 'review'); assert.equal(s.interval, 1); assert.equal(s.due - T, DAY);
});

test('easy on a new card graduates immediately to 4 days', () => {
  const s = schedule(newCardState(), 5, T);
  assert.equal(s.phase, 'review'); assert.equal(s.interval, 4); assert.ok(s.ease > 2.5);
});

test('review intervals grow by ease; hard grows slower; easy faster', () => {
  const base = { ...newCardState(), phase: 'review', interval: 10, reps: 3 };
  const good = schedule(base, 4, T), hard = schedule(base, 3, T), easy = schedule(base, 5, T);
  assert.equal(good.interval, 25);
  assert.ok(hard.interval < good.interval && easy.interval > good.interval);
  assert.ok(hard.ease < 2.5);
});

test('lapse halves interval, lowers ease, enters relearning', () => {
  const s = schedule({ ...newCardState(), phase: 'review', interval: 20, ease: 2.5 }, 1, T);
  assert.equal(s.phase, 'relearning'); assert.equal(s.lapses, 1); assert.equal(s.interval, 10); assert.equal(s.ease, 2.3);
  const back = schedule(s, 4, T);
  assert.equal(back.phase, 'review'); assert.equal(back.interval, 10);
});

test('ease never drops below 1.3 and invalid grades throw', () => {
  let s = { ...newCardState(), phase: 'review', interval: 5, ease: 1.35 };
  for (let i = 0; i < 5; i++) s = schedule({ ...s, phase: 'review' }, 1, T);
  assert.equal(s.ease, 1.3);
  assert.throws(() => schedule(newCardState(), 2, T));
});

test('preview and humanize', () => {
  const p = preview(newCardState(), T);
  assert.deepEqual(p, { again: '1m', hard: '6m', good: '10m', easy: '4d' });
  assert.equal(humanize(45 * DAY), '1.5mo');
});

test('csv parses quotes, commas, newlines and round-trips', () => {
  const rows = parseCSV('front,back\n"Hello, world","say ""hi""\nthere"\r\nsalom;hello\n');
  assert.deepEqual(rows, [['front', 'back'], ['Hello, world', 'say "hi"\nthere'], ['salom', 'hello']]);
  assert.deepEqual(parseCSV(toCSV(rows)), rows);
});
