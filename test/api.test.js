const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

let clock = Date.UTC(2026, 5, 1, 9), server, base;
const req = async (u, method = 'GET', body, csv) => {
  const r = await fetch(base + u, { method, headers: { 'Content-Type': csv ? 'text/csv' : 'application/json' }, body: csv ? body : body && JSON.stringify(body) });
  return { status: r.status, body: r.status === 204 ? null : (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() };
};

test.before(async () => { server = createApp({ now: () => clock }).listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

test('seed decks exist with due counts', async () => {
  const { body } = await req('/api/decks');
  assert.equal(body.decks.length, 2);
  assert.equal(body.decks[0].counts.new, 10);
});

test('deck + card validation, cloze cards need no back', async () => {
  assert.equal((await req('/api/decks', 'POST', { name: '' })).status, 400);
  const d = (await req('/api/decks', 'POST', { name: 'Geo', newPerDay: 2 })).body;
  assert.equal((await req('/api/decks', 'POST', { name: 'geo' })).status, 409);
  assert.equal((await req(`/api/decks/${d.id}/cards`, 'POST', { front: 'Only front' })).status, 400);
  const cz = (await req(`/api/decks/${d.id}/cards`, 'POST', { front: 'Capital of UZ is {{c1::Tashkent}}' })).body;
  assert.equal(cz.cloze, true);
});

test('study queue honours new-per-day cap and review updates schedule', async () => {
  const d = (await req('/api/decks')).body.decks.find(x => x.name === 'Geo');
  await req(`/api/decks/${d.id}/import`, 'POST', 'front,back\nFrance,Paris\nJapan,Tokyo\nItaly,Rome\nFrance,dup', true);
  let s = (await req(`/api/decks/${d.id}/study`)).body;
  assert.equal(s.queue.length, 2); // cap = 2 new/day
  const card = s.queue[0];
  assert.ok(card.preview.good);
  let r = (await req(`/api/cards/${card.id}/review`, 'POST', { grade: 4, ms: 3200 })).body;
  assert.equal(r.card.phase, 'learning');
  assert.equal((await req(`/api/cards/${card.id}/review`, 'POST', { grade: 2 })).status, 400);
  s = (await req(`/api/decks/${d.id}/study`)).body;
  assert.equal(s.counts.new, 1); // one new already introduced today
  assert.ok(s.nextDueAt > clock);
  clock += 11 * 60e3; // learning step elapsed
  s = (await req(`/api/decks/${d.id}/study`)).body;
  assert.ok(s.queue.some(c => c.id === card.id));
  r = (await req(`/api/cards/${card.id}/review`, 'POST', { grade: 4 })).body;
  assert.equal(r.card.phase, 'review'); assert.equal(r.card.interval, 1);
});

test('import reports added/skipped and export returns csv', async () => {
  const d = (await req('/api/decks')).body.decks.find(x => x.name === 'Geo');
  const imp = (await req(`/api/decks/${d.id}/import`, 'POST', { csv: 'Spain,Madrid\nJapan,Tokyo\n,empty' })).body;
  assert.deepEqual(imp, { added: 1, skipped: 2 });
  const exp = await req(`/api/decks/${d.id}/export`);
  assert.match(exp.body, /^front,back,tags/); assert.match(exp.body, /Madrid/);
});

test('stats: heatmap, streak, forecast, retention', async () => {
  const s = (await req('/api/stats')).body;
  assert.equal(s.reviewsToday, 2); assert.equal(s.streak, 1);
  assert.equal(s.forecast.length, 14);
  assert.equal(s.forecast[1].due, 1); // graduated card due tomorrow
  assert.equal(s.avgSeconds, 3.2);
  assert.deepEqual(s.grades, [0, 0, 2, 0]);
});

test('card edit, reset, delete and deck delete', async () => {
  const d = (await req('/api/decks')).body.decks.find(x => x.name === 'Geo');
  const cards = (await req(`/api/decks/${d.id}/cards?q=paris`)).body.cards;
  assert.equal(cards.length, 1);
  const ed = (await req(`/api/cards/${cards[0].id}`, 'PUT', { front: 'France?', back: 'Paris' })).body;
  assert.equal(ed.front, 'France?');
  assert.equal((await req(`/api/cards/${cards[0].id}/reset`, 'POST')).body.phase, 'new');
  assert.equal((await req(`/api/cards/${cards[0].id}`, 'DELETE')).status, 204);
  assert.equal((await req(`/api/decks/${d.id}`, 'DELETE')).status, 204);
  assert.equal((await req(`/api/decks/${d.id}/cards`)).status, 404);
});
