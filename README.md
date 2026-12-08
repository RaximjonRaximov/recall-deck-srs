# 🧠 Recall Deck — Spaced-Repetition Flashcards

A self-hosted, Anki-style flashcard app that schedules every card with the **SM-2 algorithm**, so you review things right before you'd forget them. Vanilla JS frontend + Node.js/Express backend, zero build step.

![Node](https://img.shields.io/badge/node-%3E%3D20-339933) ![License](https://img.shields.io/badge/license-MIT-blue) ![Tests](https://img.shields.io/badge/tests-13%20passing-brightgreen)

## ✨ Features

- **SM-2 scheduler** with Anki-style learning steps (1m → 10m), relearning after lapses, ease floor of 130%, hard/easy multipliers
- **Interval previews** on every button (Again · Hard · Good · Easy) so you know what each answer means
- **3D flip cards** with keyboard flow: `Space` to reveal, `1`–`4` to grade
- **Type-the-answer mode** with a character-level diff (correct / wrong / missing)
- **Cloze deletions** — write `The capital of Uzbekistan is {{c1::Tashkent}}` and the blank is hidden on the front
- **Daily new-card cap** per deck; learning, review and new cards are interleaved
- **Stats dashboard** (Canvas): 26-week study heatmap, 14-day review forecast, card maturity donut, answer-button breakdown, streak, retention and average answer time
- **CSV import / export** (comma, semicolon or tab; quoted fields; duplicates skipped)
- Seeded decks: *English → O‘zbek* vocabulary and *JavaScript Essentials* (incl. cloze cards)
- JSON-file persistence with atomic writes

## 🚀 Quick start

```bash
git clone https://github.com/RaximjonRaximov/recall-deck-srs.git
cd recall-deck-srs
npm install
npm test
npm start          # → http://localhost:3000
```

### Docker

```bash
docker build -t recall-deck .
docker run -p 3000:3000 -v recall-data:/app/data recall-deck
```

| Env var | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_FILE` | `./data/db.json` | Where decks, cards and review log are stored |

## 🔌 REST API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Service health + counts |
| GET / POST | `/api/decks` | List decks with due counts / create (`name`, `color`, `newPerDay`) |
| PATCH / DELETE | `/api/decks/:id` | Update / delete deck (and its cards) |
| GET / POST | `/api/decks/:id/cards` | List (`?q=` search) / add card (`front`, `back`, `tags`) |
| PUT / DELETE | `/api/cards/:id` | Edit / delete card |
| POST | `/api/cards/:id/reset` | Reset card to *new* |
| GET | `/api/decks/:id/study` | Today's queue with interval previews |
| POST | `/api/cards/:id/review` | Grade a card: `{ "grade": 1\|3\|4\|5, "ms": 4200 }` |
| GET | `/api/stats` | Heatmap, streak, retention, forecast, maturity (`?deck=` filter) |
| POST | `/api/decks/:id/import` | CSV body (`text/csv`) or `{ "csv": "..." }` → `{ added, skipped }` |
| GET | `/api/decks/:id/export` | Download deck as CSV with scheduling data |

## 🧮 How scheduling works

| Answer | Learning card | Review card |
|---|---|---|
| **Again** (1) | back to step 1 (1 min) | lapse: interval × 0.5, ease −0.20, relearn in 10 min |
| **Hard** (3) | repeat step, halfway to next | interval × 1.2, ease −0.14 |
| **Good** (4) | next step → graduates at 1 day | interval × ease |
| **Easy** (5) | graduate now at 4 days | interval × ease × 1.3, ease +0.15 |

## 📁 Structure

```
server.js          Express app + REST API
src/sm2.js         SM-2 scheduler, previews
src/csv.js         CSV parser/serializer
src/store.js       JSON persistence
src/seed.js        Starter decks
public/            index.html, style.css, app.js (study, browse, stats UI)
test/              node:test suites (scheduler + API)
```

## License

MIT © Raximjon Raximov
