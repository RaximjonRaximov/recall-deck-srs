// SuperMemo-2 scheduler with Anki-style tweaks (learning steps, hard/easy multipliers, lapse handling).
const DAY = 864e5;
const MIN_EASE = 1.3;
const LEARNING_STEPS_MIN = [1, 10]; // minutes for new / lapsed cards
const GRADES = { again: 1, hard: 3, good: 4, easy: 5 };

function newCardState() {
  return { ease: 2.5, interval: 0, reps: 0, lapses: 0, step: 0, phase: 'new', due: 0 };
}

function schedule(state, grade, now = Date.now()) {
  if (![1, 3, 4, 5].includes(grade)) throw new Error('grade must be 1 (again), 3 (hard), 4 (good) or 5 (easy)');
  const s = { ...newCardState(), ...state };
  // SM-2 ease update: EF' = EF + (0.1 - (5-q)*(0.08 + (5-q)*0.02))
  const q = grade;
  const easeDelta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);

  if (s.phase === 'new' || s.phase === 'learning' || s.phase === 'relearning') {
    if (grade === 1) { s.step = 0; s.phase = s.phase === 'new' ? 'learning' : s.phase; s.due = now + LEARNING_STEPS_MIN[0] * 60e3; }
    else if (grade === 5) { const relearn = s.phase === 'relearning'; s.phase = 'review'; s.step = 0; s.interval = relearn ? Math.max(2, s.interval) : 4; s.reps++; s.ease = Math.max(MIN_EASE, s.ease + 0.15); s.due = now + s.interval * DAY; }
    else {
      const nextStep = s.step + (grade === 3 ? 0 : 1);
      if (nextStep >= LEARNING_STEPS_MIN.length) {
        const wasRelearning = s.phase === 'relearning';
        s.phase = 'review'; s.step = 0; s.reps++;
        s.interval = wasRelearning ? Math.max(1, s.interval) : 1;
        s.due = now + s.interval * DAY;
      } else {
        if (s.phase === 'new') s.phase = 'learning';
        s.step = nextStep;
        // Hard repeats the current step, waiting halfway toward the next one (Anki-style).
        const cur = LEARNING_STEPS_MIN[nextStep], nxt = LEARNING_STEPS_MIN[nextStep + 1] ?? cur * 1.5;
        s.due = now + (grade === 3 ? (cur + nxt) / 2 : cur) * 60e3;
      }
    }
    return round(s);
  }

  // Review phase
  if (grade === 1) {
    s.lapses++; s.phase = 'relearning'; s.step = LEARNING_STEPS_MIN.length - 1;
    s.ease = Math.max(MIN_EASE, s.ease - 0.2);
    s.interval = Math.max(1, Math.round(s.interval * 0.5));
    s.due = now + LEARNING_STEPS_MIN[1] * 60e3;
    return round(s);
  }
  s.ease = Math.max(MIN_EASE, s.ease + easeDelta);
  const mult = grade === 3 ? 1.2 : grade === 5 ? s.ease * 1.3 : s.ease;
  s.interval = Math.min(36500, Math.max(s.interval + 1, Math.round(s.interval * mult)));
  s.reps++;
  s.due = now + s.interval * DAY;
  return round(s);
}

function round(s) { s.ease = Math.round(s.ease * 1000) / 1000; return s; }

// Human-readable preview of the next interval for each button.
function preview(state, now = Date.now()) {
  const out = {};
  for (const [k, g] of Object.entries(GRADES)) out[k] = humanize(schedule(state, g, now).due - now);
  return out;
}

function humanize(ms) {
  const m = ms / 60e3;
  if (m < 60) return `${Math.max(1, Math.round(m))}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  const d = m / 1440;
  if (d < 30) return `${Math.round(d)}d`;
  if (d < 365) return `${Math.round(d / 30 * 10) / 10}mo`;
  return `${Math.round(d / 365 * 10) / 10}y`;
}

module.exports = { schedule, preview, humanize, newCardState, GRADES, DAY };
