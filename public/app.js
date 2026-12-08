// Recall Deck frontend
(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
  const api = async (u, method = 'GET', body, raw) => {
    const r = await fetch(u, { method, headers: { 'Content-Type': raw ? 'text/csv' : 'application/json' }, body: raw ? body : body && JSON.stringify(body) });
    const d = r.status === 204 ? {} : await r.json();
    if (!r.ok) throw new Error(d.error || 'Request failed');
    return d;
  };
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); };

  // ---------- Navigation ----------
  function go(view) {
    $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + view));
    $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.nav === view));
    if (view === 'home') loadHome();
    if (view === 'stats') loadStats();
  }
  document.addEventListener('click', e => { const n = e.target.closest('[data-nav]'); if (n) { e.preventDefault(); go(n.dataset.nav); } });

  // ---------- Home ----------
  async function loadHome() {
    const [{ decks }, st] = await Promise.all([api('/api/decks'), api('/api/stats')]);
    $('#streak').textContent = `🔥 ${st.streak}`;
    const due = decks.reduce((a, d) => a + d.counts.new + d.counts.learning + d.counts.review, 0);
    $('#today-line').textContent = due ? `${due} cards waiting across ${decks.length} decks · ${st.reviewsToday} reviewed today` : `All caught up! ${st.reviewsToday} reviews today. Add new cards or come back tomorrow.`;
    $('#decks').innerHTML = decks.map(d => {
      const c = d.counts, tot = c.total || 1, todo = c.new + c.learning + c.review;
      return `<div class="deck" style="--c:${d.color}">
        <h2>${esc(d.name)}</h2><div class="meta">${c.total} cards · ${c.mature} mature · ${d.newPerDay} new/day</div>
        <div class="nums"><div><b class="n-new">${c.new}</b>new</div><div><b class="n-learn">${c.learning}</b>learning</div><div><b class="n-rev">${c.review}</b>review</div></div>
        <div class="bar"><i style="width:${c.mature / tot * 100}%;background:${d.color}"></i><i style="width:${(c.total - c.mature) / tot * 100}%;background:${d.color}44"></i></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" data-study="${d.id}" ${todo ? '' : 'disabled style="opacity:.5"'}>${todo ? `Study ${todo}` : 'Done ✓'}</button><button class="btn" data-browse="${d.id}">Cards</button><button class="btn" data-del="${d.id}" title="Delete deck">🗑</button></div>
      </div>`;
    }).join('') || '<p style="color:var(--muted)">No decks yet. Create one above.</p>';
    $$('[data-study]').forEach(b => b.onclick = () => startStudy(b.dataset.study));
    $$('[data-browse]').forEach(b => b.onclick = () => openBrowse(b.dataset.browse));
    $$('[data-del]').forEach(b => b.onclick = async () => { if (confirm('Delete this deck and all its cards?')) { await api('/api/decks/' + b.dataset.del, 'DELETE'); toast('Deck deleted'); loadHome(); } });
  }
  $('#new-deck').onsubmit = async e => {
    e.preventDefault();
    try { await api('/api/decks', 'POST', { name: e.target.name.value, color: e.target.color.value }); e.target.reset(); toast('Deck created'); loadHome(); }
    catch (err) { toast(err.message); }
  };

  // ---------- Study ----------
  const S = { deckId: null, queue: [], card: null, shownAt: 0, flipped: false, done: 0, total: 0 };
  function renderCloze(text, reveal) {
    return md(text).replace(/\{\{c\d+::(.+?)\}\}/g, (_, a) => `<span class="cloze ${reveal ? '' : 'hidden-c'}">${reveal ? a : ''}</span>`);
  }
  const answerOf = c => c.cloze ? (c.front.match(/\{\{c\d+::(.+?)\}\}/) || [])[1] || '' : c.back;

  async function startStudy(deckId) {
    S.deckId = deckId; S.done = 0;
    const d = await api(`/api/decks/${deckId}/study`);
    S.queue = d.queue; S.total = d.queue.length; S.nextDueAt = d.nextDueAt;
    $('#s-deck').textContent = d.deck.name;
    go('study'); next();
  }

  function updateCounts() {
    const q = S.queue;
    $('#s-new').textContent = q.filter(c => c.phase === 'new').length;
    $('#s-learn').textContent = q.filter(c => c.phase === 'learning' || c.phase === 'relearning').length;
    $('#s-rev').textContent = q.filter(c => c.phase === 'review').length;
    $('#s-bar').style.width = (S.total ? S.done / (S.done + q.length) * 100 : 100) + '%';
  }

  async function next() {
    if (!S.queue.length) {
      // Pull learning cards whose short step has elapsed.
      const d = await api(`/api/decks/${S.deckId}/study`);
      S.queue = d.queue; S.nextDueAt = d.nextDueAt;
    }
    updateCounts();
    if (!S.queue.length) return finish();
    S.card = S.queue.shift(); S.flipped = false; S.shownAt = performance.now();
    $('#card3d').classList.remove('flipped');
    $('#done').classList.add('hidden'); $('#card-zone').classList.remove('hidden');
    const c = S.card;
    setTimeout(() => {
      $('#c-front').innerHTML = c.cloze ? renderCloze(c.front, false) : md(c.front);
      $('#c-back-q').innerHTML = c.cloze ? renderCloze(c.front, true) : md(c.front);
      $('#c-back').innerHTML = c.cloze ? md(c.back) : md(c.back);
      $('#c-diff').innerHTML = '';
    }, 150);
    ['again', 'hard', 'good', 'easy'].forEach(k => $('#p-' + k).textContent = c.preview[k]);
    $('#a-show').classList.remove('hidden'); $('#a-grade').classList.add('hidden');
    const typing = $('#type-mode').checked;
    $('#typed').classList.toggle('hidden', !typing); $('#typed').value = '';
    if (typing) setTimeout(() => $('#typed').focus(), 50);
  }

  function diffHTML(typed, answer) {
    const a = answer.trim().toLowerCase(), t = typed.trim().toLowerCase();
    if (!t) return '';
    if (a === t) return '<span class="ok">✓ Perfect match</span>';
    let out = '';
    for (let i = 0; i < Math.max(a.length, t.length); i++) {
      if (t[i] === a[i]) out += `<span class="ok">${esc(a[i])}</span>`;
      else if (t[i] === undefined) out += `<span class="miss">${esc(a[i])}</span>`;
      else out += `<span class="bad">${esc(t[i])}</span>`;
    }
    return out;
  }

  function flip() {
    if (S.flipped || !S.card) return;
    S.flipped = true;
    $('#card3d').classList.add('flipped');
    if ($('#type-mode').checked) $('#c-diff').innerHTML = diffHTML($('#typed').value, answerOf(S.card).replace(/`/g, ''));
    $('#a-show').classList.add('hidden'); $('#a-grade').classList.remove('hidden');
  }

  async function grade(g) {
    if (!S.flipped) return;
    const c = S.card; S.card = null;
    await api(`/api/cards/${c.id}/review`, 'POST', { grade: g, ms: Math.round(performance.now() - S.shownAt) });
    S.done++;
    next();
  }

  function finish() {
    $('#card-zone').classList.add('hidden'); $('#done').classList.remove('hidden');
    const wait = S.nextDueAt ? Math.max(1, Math.round((S.nextDueAt - Date.now()) / 60000)) : null;
    $('#done-text').textContent = `You reviewed ${S.done} cards.` + (wait ? ` A learning card is due again in ~${wait} min.` : ' Come back tomorrow for your next reviews.');
    updateCounts();
  }

  $('#btn-show').onclick = flip;
  $$('.grade').forEach(b => b.onclick = () => grade(Number(b.dataset.g)));
  $('#typed').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); flip(); } });
  document.addEventListener('keydown', e => {
    if (!$('#v-study').classList.contains('on') || ['TEXTAREA'].includes(e.target.tagName)) return;
    if (e.target.id === 'typed' && !S.flipped) return;
    if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); S.flipped ? grade(4) : flip(); }
    const map = { 1: 1, 2: 3, 3: 4, 4: 5 };
    if (map[e.key] && S.flipped) { e.preventDefault(); grade(map[e.key]); }
  });

  // ---------- Browse ----------
  let browseDeck = null;
  async function openBrowse(deckId) {
    browseDeck = deckId;
    const { decks } = await api('/api/decks');
    $('#b-deck').textContent = decks.find(d => d.id === deckId)?.name || '';
    $('#b-export').href = `/api/decks/${deckId}/export`;
    $('#b-search').value = ''; $('#b-msg').textContent = '';
    go('browse'); loadCards();
  }
  const ivl = c => c.phase === 'new' ? '—' : c.interval ? `${c.interval}d` : '<1d';
  async function loadCards() {
    const { cards } = await api(`/api/decks/${browseDeck}/cards?q=${encodeURIComponent($('#b-search').value)}`);
    $('#b-rows').innerHTML = cards.map(c => `<tr><td>${c.cloze ? renderCloze(c.front, true) : md(c.front)}</td><td>${md(c.back)}</td><td><span class="pill ${c.phase}">${c.phase}</span></td><td>${ivl(c)}</td><td>${Math.round(c.ease * 100)}%</td>
      <td><button class="btn sm" data-edit="${c.id}">Edit</button> <button class="btn sm" data-reset="${c.id}">Reset</button> <button class="btn sm" data-rm="${c.id}">✕</button></td></tr>`).join('') || '<tr><td colspan="6" style="color:var(--muted);text-align:center;padding:30px">No cards yet</td></tr>';
    $$('[data-rm]').forEach(b => b.onclick = async () => { await api('/api/cards/' + b.dataset.rm, 'DELETE'); loadCards(); });
    $$('[data-reset]').forEach(b => b.onclick = async () => { await api(`/api/cards/${b.dataset.reset}/reset`, 'POST'); toast('Card reset to new'); loadCards(); });
    $$('[data-edit]').forEach(b => b.onclick = async () => {
      const c = cards.find(x => x.id === b.dataset.edit);
      const front = prompt('Front', c.front); if (front === null) return;
      const back = prompt('Back', c.back); if (back === null) return;
      try { await api('/api/cards/' + c.id, 'PUT', { front, back }); loadCards(); } catch (e) { toast(e.message); }
    });
  }
  let st; $('#b-search').oninput = () => { clearTimeout(st); st = setTimeout(loadCards, 200); };
  $('#add-card').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try {
      await api(`/api/decks/${browseDeck}/cards`, 'POST', { front: f.front.value, back: f.back.value, tags: f.tags.value.split(/\s+/).filter(Boolean) });
      f.front.value = ''; f.back.value = ''; f.front.focus(); msg('Card added ✓'); loadCards();
    } catch (err) { msg(err.message, true); }
  };
  $('#b-file').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const r = await api(`/api/decks/${browseDeck}/import`, 'POST', await file.text(), true); msg(`Imported ${r.added} cards, skipped ${r.skipped}`); loadCards(); }
    catch (err) { msg(err.message, true); }
    e.target.value = '';
  };
  const msg = (m, err) => { $('#b-msg').textContent = m; $('#b-msg').classList.toggle('err', !!err); };

  // ---------- Stats ----------
  async function loadStats() {
    const s = await api('/api/stats');
    $('#streak').textContent = `🔥 ${s.streak}`;
    $('#kpis').innerHTML = [
      ['Day streak', `🔥 ${s.streak}`], ['Reviews today', s.reviewsToday], ['Total reviews', s.totalReviews],
      ['Retention', s.retention == null ? '—' : s.retention + '%'], ['Avg answer time', s.avgSeconds == null ? '—' : s.avgSeconds + 's']
    ].map(([k, v]) => `<div class="kpi"><small>${k}</small><b>${v}</b></div>`).join('');
    heatmap($('#heat'), s.heatmap); forecast($('#forecast'), s.forecast); maturity($('#maturity'), s.cards, s.grades);
  }

  function heatmap(cv, data) {
    const c = cv.getContext('2d'), size = 18, gap = 4, weeks = 26, left = 36, top = 22;
    c.clearRect(0, 0, cv.width, cv.height);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = new Date(today); start.setDate(start.getDate() - (weeks * 7 - 1) - start.getDay());
    const max = Math.max(1, ...Object.values(data));
    c.font = '12px DM Sans'; c.fillStyle = '#77738a';
    ['Sun', '', 'Tue', '', 'Thu', '', 'Sat'].forEach((d, i) => c.fillText(d, 0, top + i * (size + gap) + 13));
    for (let w = 0; w <= weeks; w++) for (let d = 0; d < 7; d++) {
      const day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
      if (day > today) continue;
      const k = day.toISOString().slice(0, 10), v = data[k] || 0;
      if (d === 0 && day.getDate() <= 7) { c.fillStyle = '#77738a'; c.fillText(day.toLocaleString('en', { month: 'short' }), left + w * (size + gap), 14); }
      c.fillStyle = v ? `rgba(99,102,241,${0.2 + 0.8 * v / max})` : '#f1eff5';
      c.beginPath(); c.roundRect(left + w * (size + gap), top + d * (size + gap), size, size, 4); c.fill();
    }
  }

  function forecast(cv, data) {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, P = 30, bw = (W - P * 2) / data.length;
    c.clearRect(0, 0, W, H);
    const max = Math.max(5, ...data.map(d => d.due));
    data.forEach((d, i) => {
      const h = (d.due / max) * (H - P * 2);
      c.fillStyle = i === 0 ? '#ef4444' : '#10b981';
      c.beginPath(); c.roundRect(P + i * bw + 4, H - P - h, bw - 8, h, 5); c.fill();
      c.fillStyle = '#1f1d2b'; c.font = '12px DM Sans'; c.textAlign = 'center';
      if (d.due) c.fillText(d.due, P + i * bw + bw / 2, H - P - h - 6);
      c.fillStyle = '#77738a'; c.fillText(i === 0 ? 'Today' : `+${i}`, P + i * bw + bw / 2, H - 10);
    });
  }

  function maturity(cv, cards, grades) {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height;
    c.clearRect(0, 0, W, H);
    const segs = [['New', cards.new, '#3b82f6'], ['Learning', cards.learning, '#ef4444'], ['Young', cards.young, '#a7f3d0'], ['Mature', cards.mature, '#10b981']];
    const total = Math.max(1, cards.total); let a = -Math.PI / 2;
    const cx = 110, cy = H / 2, r = 85;
    segs.forEach(([, v, col]) => { const s = (v / total) * Math.PI * 2; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a, a + s); c.fillStyle = col; c.fill(); a += s; });
    c.beginPath(); c.arc(cx, cy, 52, 0, 7); c.fillStyle = '#fff'; c.fill();
    c.fillStyle = '#1f1d2b'; c.font = '28px DM Serif Display'; c.textAlign = 'center'; c.fillText(cards.total, cx, cy + 4); c.font = '12px DM Sans'; c.fillStyle = '#77738a'; c.fillText('cards', cx, cy + 22);
    c.textAlign = 'left'; c.font = '14px DM Sans';
    segs.forEach(([k, v, col], i) => { c.fillStyle = col; c.fillRect(240, 30 + i * 26, 14, 14); c.fillStyle = '#1f1d2b'; c.fillText(`${k}: ${v}`, 262, 42 + i * 26); });
    const gl = ['Again', 'Hard', 'Good', 'Easy'], gc = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6'], gt = Math.max(1, grades.reduce((x, y) => x + y, 0));
    let x = 240; const bwid = W - 260;
    c.fillStyle = '#77738a'; c.fillText('Answer buttons', 240, 150);
    grades.forEach((g, i) => { const w = g / gt * bwid; c.fillStyle = gc[i]; c.fillRect(x, 162, w, 18); x += w; });
    grades.forEach((g, i) => { c.fillStyle = gc[i]; c.font = '12px DM Sans'; c.fillText(`${gl[i]} ${Math.round(g / gt * 100)}%`, 240 + i * 75, 202); });
  }

  go('home');
})();
