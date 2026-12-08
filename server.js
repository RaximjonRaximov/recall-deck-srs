const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { schedule, preview, newCardState, DAY } = require('./src/sm2');
const { parseCSV, toCSV } = require('./src/csv');
const { createStore } = require('./src/store');
const SEED = require('./src/seed');

const id = () => crypto.randomBytes(5).toString('hex');
const clean = (s, max = 2000) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const isCloze = s => /\{\{c\d+::.+?\}\}/.test(s);
const dayKey = t => new Date(t).toISOString().slice(0, 10);

function createApp({ dataFile, seed = true, now = () => Date.now() } = {}) {
  const { db, save, isEmpty } = createStore(dataFile);
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  function addCard(deckId, front, back, tags = []) {
    const c = { id: id(), deckId, front, back, tags, cloze: isCloze(front), createdAt: now(), ...newCardState() };
    db.cards.push(c); return c;
  }
  function addDeck(name, color = '#6366f1', newPerDay = 20) {
    const d = { id: id(), name, color, newPerDay, createdAt: now() };
    db.decks.push(d); return d;
  }
  if (seed && isEmpty()) {
    for (const s of SEED) { const d = addDeck(s.name, s.color); s.cards.forEach(([f, b]) => addCard(d.id, f, b)); }
    save();
  }

  // New cards introduced today per deck, to honor the daily cap.
  const newToday = deckId => {
    const today = dayKey(now());
    return new Set(db.reviews.filter(r => r.deckId === deckId && r.wasNew && dayKey(r.t) === today).map(r => r.cardId)).size;
  };
  const deckCounts = d => {
    const t = now(), cards = db.cards.filter(c => c.deckId === d.id);
    const newAvail = Math.max(0, d.newPerDay - newToday(d.id));
    return {
      total: cards.length,
      new: Math.min(newAvail, cards.filter(c => c.phase === 'new').length),
      learning: cards.filter(c => (c.phase === 'learning' || c.phase === 'relearning') && c.due <= t).length,
      review: cards.filter(c => c.phase === 'review' && c.due <= t).length,
      mature: cards.filter(c => c.interval >= 21).length
    };
  };
  const findDeck = (req, res) => { const d = db.decks.find(x => x.id === req.params.id); if (!d) res.status(404).json({ error: 'Deck not found' }); return d; };
  const findCard = (req, res) => { const c = db.cards.find(x => x.id === req.params.id); if (!c) res.status(404).json({ error: 'Card not found' }); return c; };

  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'recall-deck-srs', decks: db.decks.length, cards: db.cards.length }));

  // ----- Decks -----
  app.get('/api/decks', (req, res) => res.json({ decks: db.decks.map(d => ({ ...d, counts: deckCounts(d) })) }));
  app.post('/api/decks', (req, res) => {
    const name = clean(req.body?.name, 80);
    if (!name) return res.status(400).json({ error: 'name is required' });
    if (db.decks.some(d => d.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'Deck name already exists' });
    const np = Number.isInteger(req.body.newPerDay) ? Math.min(200, Math.max(0, req.body.newPerDay)) : 20;
    const d = addDeck(name, /^#[0-9a-f]{6}$/i.test(req.body.color) ? req.body.color : '#6366f1', np); save();
    res.status(201).json({ ...d, counts: deckCounts(d) });
  });
  app.patch('/api/decks/:id', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    if (req.body.name !== undefined) { const n = clean(req.body.name, 80); if (!n) return res.status(400).json({ error: 'name is required' }); d.name = n; }
    if (Number.isInteger(req.body.newPerDay)) d.newPerDay = Math.min(200, Math.max(0, req.body.newPerDay));
    if (/^#[0-9a-f]{6}$/i.test(req.body.color || '')) d.color = req.body.color;
    save(); res.json({ ...d, counts: deckCounts(d) });
  });
  app.delete('/api/decks/:id', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    db.decks = db.decks.filter(x => x.id !== d.id); db.cards = db.cards.filter(c => c.deckId !== d.id); save();
    res.status(204).end();
  });

  // ----- Cards -----
  app.get('/api/decks/:id/cards', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    const q = String(req.query.q || '').toLowerCase();
    res.json({ cards: db.cards.filter(c => c.deckId === d.id && (!q || (c.front + ' ' + c.back).toLowerCase().includes(q))) });
  });
  app.post('/api/decks/:id/cards', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    const front = clean(req.body?.front), back = clean(req.body?.back);
    if (!front) return res.status(400).json({ error: 'front is required' });
    if (!back && !isCloze(front)) return res.status(400).json({ error: 'back is required (or use {{c1::cloze}} syntax on the front)' });
    const tags = Array.isArray(req.body.tags) ? req.body.tags.map(t => clean(t, 30)).filter(Boolean).slice(0, 10) : [];
    const c = addCard(d.id, front, back, tags); save();
    res.status(201).json(c);
  });
  app.put('/api/cards/:id', (req, res) => {
    const c = findCard(req, res); if (!c) return;
    const front = clean(req.body?.front), back = clean(req.body?.back);
    if (!front || (!back && !isCloze(front))) return res.status(400).json({ error: 'front and back are required' });
    Object.assign(c, { front, back, cloze: isCloze(front) }); save(); res.json(c);
  });
  app.post('/api/cards/:id/reset', (req, res) => { const c = findCard(req, res); if (!c) return; Object.assign(c, newCardState()); save(); res.json(c); });
  app.delete('/api/cards/:id', (req, res) => { const c = findCard(req, res); if (!c) return; db.cards = db.cards.filter(x => x.id !== c.id); save(); res.status(204).end(); });

  // ----- Study -----
  app.get('/api/decks/:id/study', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    const t = now(), counts = deckCounts(d);
    const cards = db.cards.filter(c => c.deckId === d.id);
    const due = cards.filter(c => c.phase !== 'new' && c.due <= t).sort((a, b) => a.due - b.due);
    const fresh = cards.filter(c => c.phase === 'new').sort((a, b) => a.createdAt - b.createdAt).slice(0, counts.new);
    // Interleave: learning first, then mix reviews and new cards.
    const learning = due.filter(c => c.phase !== 'review'), reviews = due.filter(c => c.phase === 'review');
    const queue = [...learning];
    while (reviews.length || fresh.length) { if (reviews.length) queue.push(reviews.shift()); if (fresh.length) queue.push(fresh.shift()); }
    // Next learning card due later today, so the client can wait instead of ending.
    const nextLearning = cards.filter(c => (c.phase === 'learning' || c.phase === 'relearning') && c.due > t).sort((a, b) => a.due - b.due)[0];
    res.json({ deck: d, counts, queue: queue.slice(0, 200).map(c => ({ ...c, preview: preview(c, t) })), nextDueAt: nextLearning ? nextLearning.due : null });
  });

  app.post('/api/cards/:id/review', (req, res) => {
    const c = findCard(req, res); if (!c) return;
    const grade = req.body?.grade;
    let next;
    try { next = schedule(c, grade, now()); } catch (e) { return res.status(400).json({ error: e.message }); }
    const ms = Number.isFinite(req.body.ms) ? Math.min(600000, Math.max(0, Math.round(req.body.ms))) : null;
    db.reviews.push({ cardId: c.id, deckId: c.deckId, grade, t: now(), ms, wasNew: c.phase === 'new', prevInterval: c.interval, interval: next.interval });
    if (db.reviews.length > 50000) db.reviews.splice(0, db.reviews.length - 50000);
    Object.assign(c, next); save();
    res.json({ card: c, preview: preview(c, now()) });
  });

  // ----- Stats -----
  app.get('/api/stats', (req, res) => {
    const t = now(), deckId = req.query.deck;
    const revs = db.reviews.filter(r => !deckId || r.deckId === deckId);
    const cards = db.cards.filter(c => !deckId || c.deckId === deckId);
    const heat = {};
    revs.forEach(r => { const k = dayKey(r.t); heat[k] = (heat[k] || 0) + 1; });
    let streak = 0;
    // Streak counts consecutive study days ending today (or yesterday if nothing yet today).
    for (let d = heat[dayKey(t)] ? 0 : 1; heat[dayKey(t - d * DAY)]; d++) streak++;
    const matureRevs = revs.filter(r => r.prevInterval >= 1);
    const retention = matureRevs.length ? Math.round(matureRevs.filter(r => r.grade > 1).length / matureRevs.length * 1000) / 10 : null;
    const forecast = Array.from({ length: 14 }, (_, i) => {
      const start = i === 0 ? -Infinity : new Date(dayKey(t + i * DAY)).getTime(), end = new Date(dayKey(t + (i + 1) * DAY)).getTime();
      return { day: dayKey(t + i * DAY), due: cards.filter(c => c.phase !== 'new' && c.due >= start && c.due < end).length };
    });
    const timed = revs.filter(r => r.ms);
    res.json({
      totalReviews: revs.length,
      reviewsToday: heat[dayKey(t)] || 0,
      streak,
      retention,
      avgSeconds: timed.length ? Math.round(timed.reduce((a, r) => a + r.ms, 0) / timed.length / 100) / 10 : null,
      cards: { total: cards.length, new: cards.filter(c => c.phase === 'new').length, learning: cards.filter(c => c.phase === 'learning' || c.phase === 'relearning').length, young: cards.filter(c => c.phase === 'review' && c.interval < 21).length, mature: cards.filter(c => c.interval >= 21).length },
      grades: [1, 3, 4, 5].map(g => revs.filter(r => r.grade === g).length),
      heatmap: heat,
      forecast
    });
  });

  // ----- CSV import / export -----
  app.post('/api/decks/:id/import', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    const text = typeof req.body === 'string' ? req.body : req.body?.csv;
    if (!text) return res.status(400).json({ error: 'CSV body required (front,back[,tags])' });
    let rows = parseCSV(text);
    if (rows[0] && /^front$/i.test(rows[0][0]?.trim())) rows = rows.slice(1);
    const existing = new Set(db.cards.filter(c => c.deckId === d.id).map(c => c.front.toLowerCase()));
    let added = 0, skipped = 0;
    for (const [f = '', b = '', tags = ''] of rows.slice(0, 5000)) {
      const front = clean(f), back = clean(b);
      if (!front || (!back && !isCloze(front)) || existing.has(front.toLowerCase())) { skipped++; continue; }
      addCard(d.id, front, back, tags.split(/[ |]+/).filter(Boolean).slice(0, 10)); existing.add(front.toLowerCase()); added++;
    }
    save(); res.json({ added, skipped });
  });
  app.get('/api/decks/:id/export', (req, res) => {
    const d = findDeck(req, res); if (!d) return;
    const rows = [['front', 'back', 'tags', 'interval_days', 'ease', 'due'], ...db.cards.filter(c => c.deckId === d.id).map(c => [c.front, c.back, c.tags.join(' '), c.interval, c.ease, c.due ? new Date(c.due).toISOString() : ''])];
    res.type('text/csv').attachment(`${d.name.replace(/[^\w-]+/g, '_')}.csv`).send(toCSV(rows));
  });

  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  createApp({ dataFile: process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json') })
    .listen(PORT, () => console.log(`Recall Deck running at http://localhost:${PORT}`));
}
module.exports = { createApp };
