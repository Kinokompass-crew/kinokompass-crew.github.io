'use strict';
/* ════════════ Kinokompass – Wischen, „Warum nicht?“, Überraschungs-Regler, Zuletzt vorgeschlagen ════════════
   data.votes[key] = { …baseOf, v: 1 | -1 | 0, why: '' | 'genre' | 'alt' | 'spaeter', ts } – wird mitsynchronisiert und
   fließt schwächer als Noten in den Geschmack ein (voteGenres in logic.js). */

/* ─── Merken, was gefällt und was nicht ─── */
function setVote(key, v, why = '') {
  const b = lookup(key) || data.votes[key]; if (!b) return;
  data.votes[key] = { ...baseOf(b), key, v, why, ts: stamp() }; delete data.tomb['votes:' + key];
}
function dropVote(key) { if (data.votes[key]) { delete data.votes[key]; data.tomb['votes:' + key] = stamp(); } }
function setHidden(key, on) {
  if (on) { data.hidden[key] = stamp(); delete data.tomb['hidden:' + key]; }
  else if (data.hidden[key]) { delete data.hidden[key]; data.tomb['hidden:' + key] = stamp(); }
}

/* ─── ✕ mit Nachfrage „Warum nicht?“ ─── */
const WHY = [
  { key: 'seen', label: 'Kenne ich schon', icon: '✔' }, { key: 'genre', label: 'Falsches Genre', icon: '🎭' },
  { key: 'alt', label: 'Zu alt', icon: '📼' }, { key: 'spaeter', label: 'Gerade keine Lust', icon: '⏳' }
];
function hideRec(key) {
  const rec = recState.list?.find(c => c.key === key), title = lookup(key)?.title || 'Titel';
  setHidden(key, true); setVote(key, -1); save(); vib(); dropRec(key);
  const el = !pages.length && document.querySelector(`#recs .rec[data-open="${key}"]`);
  const undo = () => {
    setHidden(key, false); dropVote(key); save();
    if (rec && recState.list && !recState.list.some(c => c.key === key)) recState.list.push(rec);
    if (recState.list) recState.sig = dataSig();
    refresh();
  };
  if (!el) { toast('Ausgeblendet', undo); return refresh(); }
  el.removeAttribute('data-open'); el.classList.add('why-card');
  el.innerHTML = `<div class="why-head"><span>„${esc(title)}“ ist ausgeblendet. <b>Warum nicht?</b></span><button class="mini ghost" data-sw="undo">Rückgängig</button></div>
    <div class="why-chips">${WHY.map(w => `<button class="chip" data-sw="why" data-key="${key}" data-v="${w.key}">${w.icon} ${w.label}</button>`).join('')}</div>`;
  el.undoHide = undo;
}
function answerWhy(el, key, why) {
  if (why === 'seen') { setHidden(key, false); dropVote(key); save(); if (recState.list) recState.sig = dataSig(); el.remove(); return openRate(key); }
  if (why === 'spaeter') { setHidden(key, false); setVote(key, 0, why); } else setVote(key, -1, why);
  save(); vib(); rescoreRecs();
  el.innerHTML = `<div class="why-head"><span>${{ genre: '👍 Davon kommt jetzt weniger.', alt: '👍 Es kommt weniger so Altes.', spaeter: '👍 In zwei Monaten darf er wieder auftauchen.' }[why]}</span></div>`;
  setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 250); }, 1300);
}

/* ─── Regler „Sicher ↔ Überrasch mich“ ─── */
const SURPRISE_TXT = ['Nur, was sehr sicher passt', 'Meist nah an deinem Geschmack', 'Ausgewogen', 'Auch mal etwas anderes', 'Wild gemischt, auch fremde Genres'];
function surpriseRow() {
  return `<div class="surprise"><div class="surprise-l"><span>🎯 Sicher</span><span class="muted small" id="surTxt">${SURPRISE_TXT[surprise()]}</span><span>Überrasch mich 🎁</span></div>
    <input type="range" id="surprise" min="0" max="4" step="1" value="${surprise()}" aria-label="Wie überraschend sollen die Vorschläge sein?"></div>`;
}
document.addEventListener('input', e => { if (e.target.id === 'surprise') $('#surTxt').textContent = SURPRISE_TXT[+e.target.value]; });
document.addEventListener('change', async e => {
  if (e.target.id !== 'surprise') return;
  settings.surprise = +e.target.value; saveSettings(); vib();
  if (!recState.list) return;
  recOrder = orderRecs(recState.list); recCount = REC_START; render();
  if (settings.surprise >= 3 || unseenRecs() < 60) growRecs(); // Titel aus fremden Genres dazuholen
});

/* ─── Zuletzt vorgeschlagen (nur dieses Gerät, höchstens 200 Titel) ─── */
const lastKey = () => 'kino.last.' + profiles.current;
const readLast = () => { try { return JSON.parse(localStorage.getItem(lastKey())) || []; } catch (_) { return []; } };
function rememberLast(keys) {
  const add = keys.map(k => known.get(k)).filter(Boolean).map(c => ({ ...baseOf(c), m: c.match || 0, t: Date.now() }));
  if (!add.length) return;
  const ks = new Set(keys);
  try { localStorage.setItem(lastKey(), JSON.stringify([...add, ...readLast().filter(x => !ks.has(x.key))].slice(0, 200))); } catch (_) { }
}
function openLast() {
  const p = openPage('Zuletzt vorgeschlagen'), l = readLast();
  if (!l.length) { p.body.innerHTML = '<div class="empty big">Noch nichts.<br><span class="small">Hier landet alles, was dir unter „Für dich“ oder im Wisch-Modus gezeigt wurde.</span></div>'; return; }
  l.forEach(x => { if (!known.has(x.key)) known.set(x.key, x); });
  const day = t => new Date(t).toDateString(), today = day(Date.now()), yest = day(Date.now() - 864e5);
  const name = t => day(t) === today ? 'Heute' : day(t) === yest ? 'Gestern' : new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  let cur = '';
  p.body.innerHTML = `<p class="small muted">Diese Titel machen in den Vorschlägen gerade Pause, damit du Neues siehst.</p>` + l.map(x => {
    const n = name(x.t), h = n !== cur ? `<h3 class="sec">${cur = n}</h3>` : '';
    return h + itemRow(x, true);
  }).join('');
  fillAvail(p.body);
}

/* ─── Wisch-Modus ───
   rechts = will ich sehen (Merkliste) · links = nichts für mich · hoch = kenne ich, gleich benoten · Weiter = ohne Wertung */
function openSwipe() {
  const p = openPage('Wisch-Modus', { onClose: () => endSwipe(p) });
  p.sw = { kind: recKind, ready: [], order: null, done: new Set(), hist: [], learned: 0, note: false, end: false };
  renderSwipe(p); fillSwipe(p);
}
function endSwipe(p) {
  if (!p.sw.hist.length) return;
  rescoreRecs(false); recCount = REC_START; render(); growRecs();
  toast(`👆 ${p.sw.hist.length} gewischt – deine Vorschläge sind angepasst`);
}
// Stapel nachfüllen: nur Titel, die (falls eingestellt) bei deinen Diensten laufen
async function fillSwipe(p) {
  const s = p.sw; if (s.filling) return; s.filling = true;
  const fits = c => (s.kind === 'alle' || c.kind === s.kind) && !s.done.has(c.key) && !skipRec(c.key) && !s.ready.includes(c);
  const reorder = () => { const by = new Map(recState.list.map(c => [c.key, c])); s.order = orderRecs(recState.list.filter(fits)).map(k => by.get(k)); };
  try {
    ensureRecs(); if (recState.loading) await recState.loading;
    if (!recState.list) { s.end = true; return; }
    let grown = 0;
    while (s.ready.length < 4 && pages.includes(p)) {
      if (!s.order) reorder();
      const c = s.order.shift();
      if (!c) { if (grown++ >= 2) { s.end = true; break; } await growRecs(); s.order = null; continue; }
      if (!fits(c)) continue;
      if (settings.onlyMine) { const av = await getAvail(c.key); if (av) c.off = !av.mine.length; if (!av?.mine.length) continue; }
      if (!fits(c)) continue; // inzwischen Film/Serie umgestellt
      if (c.poster) new Image().src = poster(c.poster, 'w500');
      s.ready.push(c); if (s.ready.length === 1) renderSwipe(p);
    }
  } finally { s.filling = false; if (pages.includes(p) && !s.ready.length) renderSwipe(p); }
}
function renderSwipe(p) {
  const s = p.sw, c = s.ready[0], likes = s.hist.filter(h => h.what === 'ja').length;
  p.body.innerHTML = `<div class="swipe noswipe">
    <div class="segtabs">${[['alle', 'Alle'], ['movie', 'Filme'], ['tv', 'Serien']].map(([k, l]) => `<button class="${s.kind === k ? 'on' : ''}" data-sw="kind" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="sw-top"><span class="muted small">${s.hist.length ? `${s.hist.length} gewischt · ${likes} gemerkt` : '← nichts für mich · hoch: kenne ich · will ich sehen →'}</span>${s.hist.length ? '<button class="mini ghost" data-sw="back">↶ Zurück</button>' : ''}</div>
    <div class="sw-stack">${c ? swipeCard(c) : s.end ? '<div class="empty big">Gerade nichts Neues mehr.<br><span class="small">Stell oben auf „Alle“ oder schalte „Nur meine Dienste“ aus.</span></div>' : '<div class="loading-note">Mische den Stapel …</div>'}</div>
    ${!c ? '' : s.note ? `<p class="center small muted">Wie gut war ${c.kind === 'tv' ? 'die Serie' : 'der Film'}?</p><div class="notes">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button class="nbtn ${noteClass(n)}" data-sw="note" data-v="${n}">${n}</button>`).join('')}</div><button class="btn ghost wide" data-sw="nonote">Abbrechen</button>`
      : `<div class="sw-acts"><button data-sw="nein" class="sw-no"><b>✕</b>Nein</button><button data-sw="kenne"><b>✔</b>Kenne ich</button><button data-sw="weiter"><b>›</b>Weiter</button><button data-sw="ja" class="sw-yes"><b>🔖</b>Will ich</button></div>`}
  </div>`;
  const el = $('.sw-card', p.body); if (el) { attachCard(p, el); fillAvail(p.body); }
}
function swipeCard(c) {
  const showMatch = Object.keys(data.films).length >= 3;
  return `<div class="sw-card">${c.poster ? `<img src="${poster(c.poster, 'w500')}" alt="" draggable="false">` : `<div class="sw-ph">${esc(c.title)}</div>`}
    <span class="sw-stamp yes">WILL ICH</span><span class="sw-stamp no">NEIN</span><span class="sw-stamp up">KENNE ICH</span>
    <div class="sw-info"><div class="rec-top">${showMatch ? `<span class="match hi">${c.match} %</span>` : ''}<span class="tmdb">★ ${fmtNum(c.vote)}</span></div>
      <h2>${esc(c.title)}</h2><div class="small">${esc(metaLine(c))}</div>
      ${c.overview ? `<p class="small sw-text">${esc(c.overview)}</p>` : ''}
      <div class="avail" data-avail="${c.key}"></div></div></div>`;
}
function attachCard(p, el) {
  let sx = 0, sy = 0, dx = 0, dy = 0, on = false;
  el.addEventListener('pointerdown', e => { if (p.sw.note || p.sw.busy) return; on = true; sx = e.clientX; sy = e.clientY; dx = dy = 0; el.setPointerCapture?.(e.pointerId); el.classList.add('drag'); });
  el.addEventListener('pointermove', e => {
    if (!on) return; dx = e.clientX - sx; dy = Math.min(0, e.clientY - sy);
    const up = -dy > Math.abs(dx);
    el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 22}deg)`;
    el.dataset.dir = up && dy < -40 ? 'up' : dx > 40 ? 'yes' : dx < -40 ? 'no' : '';
  });
  const end = ok => {
    if (!on) return; on = false; el.classList.remove('drag'); el.dataset.dir = '';
    if (ok && -dy > 100 && -dy > Math.abs(dx)) { el.style.transform = ''; return swipe(p, 'kenne'); }
    if (ok && Math.abs(dx) > 90) return swipe(p, dx > 0 ? 'ja' : 'nein');
    el.style.transform = '';
    if (ok && Math.abs(dx) < 6 && dy > -6) openItem(p.sw.ready[0].key); // antippen = Details
  };
  el.addEventListener('pointerup', () => end(true)); el.addEventListener('pointercancel', () => end(false));
}
function swipe(p, what, note) {
  const s = p.sw, c = s.ready[0]; if (!c || s.busy) return;
  if (what === 'kenne' && !note) { s.note = true; vib(); return renderSwipe(p); }
  known.set(c.key, { ...known.get(c.key), ...c });
  s.busy = true; s.note = false; s.done.add(c.key); s.hist.push({ c, what }); markShown([c.key]);
  if (what === 'ja') { setVote(c.key, 1); setWatch(c.key, true); }
  else if (what === 'nein') { setVote(c.key, -1); setHidden(c.key, true); save(); vib(); }
  // Ohne „gesehen“-Datum: wann, wissen wir nicht – sonst stünde es im falschen Kinojahr
  else if (what === 'kenne') { data.films[c.key] = { ...baseOf(c), note, feeling: '', comment: '', seen: '', ts: stamp(), quick: true }; delete data.tomb['films:' + c.key]; save(); vib('success'); }
  else vib();
  dropRec(c.key);
  if (what !== 'weiter' && ++s.learned % 8 === 0) { rescoreRecs(false); s.order = null; } // zwischendurch dazulernen
  const el = $('.sw-card', p.body);
  if (el) { el.dataset.dir = { ja: 'yes', nein: 'no', kenne: 'up' }[what] || ''; el.classList.add('fly'); el.style.transform = { ja: 'translate(130%, 0) rotate(18deg)', nein: 'translate(-130%, 0) rotate(-18deg)', kenne: 'translate(0, -120%)' }[what] || 'translate(60%, 0) scale(.8)'; }
  setTimeout(() => { s.busy = false; s.ready.shift(); if (pages.includes(p)) { renderSwipe(p); fillSwipe(p); } }, reducedMotion() ? 0 : 210);
}
function swipeBack(p) {
  const s = p.sw, h = s.hist.pop(); if (!h || s.busy) return;
  const k = h.c.key;
  if (h.what === 'ja') { dropVote(k); delete data.watch[k]; data.tomb['watch:' + k] = stamp(); }
  if (h.what === 'nein') { dropVote(k); setHidden(k, false); }
  if (h.what === 'kenne') { delete data.films[k]; data.tomb['films:' + k] = stamp(); }
  save(); vib(); s.done.delete(k); s.note = false; s.ready.unshift(h.c);
  if (recState.list) { if (!recState.list.some(c => c.key === k)) recState.list.push(h.c); recState.sig = dataSig(); }
  renderSwipe(p);
}

/* ─── Klicks und Tasten ─── */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-sw]'); if (!t) return;
  const p = pages.at(-1), v = t.dataset.v;
  switch (t.dataset.sw) {
    case 'open': return openSwipe();
    case 'last': return openLast();
    case 'undo': return t.closest('.why-card').undoHide();
    case 'why': return answerWhy(t.closest('.why-card'), t.dataset.key, v);
    case 'kind': p.sw.kind = v; p.sw.ready = []; p.sw.order = null; p.sw.end = false; p.sw.note = false; vib(); renderSwipe(p); return fillSwipe(p);
    case 'back': return swipeBack(p);
    case 'note': return swipe(p, 'kenne', +v);
    case 'nonote': p.sw.note = false; return renderSwipe(p);
    default: return swipe(p, t.dataset.sw);
  }
});
// Mac: Pfeiltasten wischen, Ziffern benoten (0 = 10). Vor den allgemeinen Tastenkürzeln (tools.js), daher capture.
document.addEventListener('keydown', e => {
  const p = pages.at(-1); if (!p?.sw || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^\d$/.test(e.key)) { e.stopImmediatePropagation(); if (p.sw.note) swipe(p, 'kenne', +e.key || 10); return; }
  const what = { ArrowRight: 'ja', ArrowLeft: 'nein', ArrowUp: 'kenne', ArrowDown: 'weiter' }[e.key];
  if (what && !p.sw.note) { e.preventDefault(); swipe(p, what); }
}, true);
