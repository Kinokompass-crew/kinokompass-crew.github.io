'use strict';
/* ════════════ Kinokompass – Oberfläche ════════════
   Tabs unten: Für dich · Trends · Suchen · Meine · Merkliste. Einstellungen über das Zahnrad.
   Details, Bewerten, Listen, Trailer und Einstellungen öffnen als Vollbild-Seiten (Stapel):
   zurück per Wischen nach rechts oder unten, Zurück-Pfeil, Android-Zurück-Taste oder Esc.
   Jeder Eintrag hat einen Schlüssel „m123“ (Film) bzw. „t456“ (Serie). */

/* ─── Speicher ─── */
const SET_KEY = 'kino.settings', PROF_KEY = 'kino.profiles';
const load = (k, d) => { try { return { ...d, ...(JSON.parse(localStorage.getItem(k)) || {}) }; } catch (_) { return { ...d }; } };
/* ─── Profile („Wer schaut?“) ───
   Jedes Profil hat eigene Bewertungen, Merkliste, Fortschritt (eigener Speicher und eigene Sync-Datei).
   Gemeinsam: Schlüssel, Dienste, Land. Profil „p1“ nutzt die alten Speicherorte (kino.v1, filme.json). */
const profiles = load(PROF_KEY, { list: [{ id: 'p1', name: 'Ich', emoji: '🍿', ts: 0 }], current: 'p1', ask: true });
const liveProfiles = () => profiles.list.filter(p => !p.deleted);
const curProfile = () => profiles.list.find(p => p.id === profiles.current && !p.deleted) || liveProfiles()[0];
if (!curProfile() || curProfile().id !== profiles.current) profiles.current = (curProfile() || { id: 'p1' }).id;
const dataKey = (id = profiles.current) => id === 'p1' ? 'kino.v1' : 'kino.v1.' + id;
function saveProfiles() { try { localStorage.setItem(PROF_KEY, JSON.stringify(profiles)); } catch (_) { } }
const EMPTY = () => ({ v: 1, films: {}, watch: {}, progress: {}, hidden: {}, votes: {}, people: {}, tomb: {} });
function loadData(id) { const d = migrateData(load(dataKey(id), EMPTY())); if (!d.progress) d.progress = {}; if (!d.votes) d.votes = {}; if (!d.people) d.people = {}; return d; }
const settings = load(SET_KEY, { apiKey: '', region: 'DE', onlyMine: true });
if (!Array.isArray(settings.myServices)) { settings.myServices = [...DEFAULT_SERVICES]; settings.onlyMine = true; delete settings.myProviders; }
if (!Array.isArray(settings.block)) settings.block = ['anime', '16']; // Nutzerwunsch: keine Anime, keine Animationsfilme
let data = loadData(profiles.current);
function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (_) { } }
function save() { try { localStorage.setItem(dataKey(), JSON.stringify(data)); } catch (_) { } syncAfterChange(); if (typeof friendsSyncSoon === 'function') friendsSyncSoon(); }
saveSettings(); saveProfiles(); try { localStorage.setItem(dataKey(), JSON.stringify(data)); } catch (_) { }
function replaceData(d) {
  const next = { v: 1, films: {}, watch: {}, progress: {}, hidden: {}, votes: {}, people: {}, tomb: {}, ...migrateData(d) };
  if (JSON.stringify(next) === JSON.stringify(data)) return; // nichts Neues → Ansicht nicht stören
  data = next; try { localStorage.setItem(dataKey(), JSON.stringify(data)); } catch (_) { }
  if (!pages.length && view !== 'suche') render();
}

/* ─── Helfer ─── */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const genreNames = gs => (gs || []).map(g => GENRES[g]).filter(Boolean);
const LEVELS_SHORT = ['nein', 'kaum', 'etwas', 'ziemlich', 'sehr'];
const noteClass = n => n >= 8 ? 'n-top' : n >= 6 ? 'n-gut' : n >= 4 ? 'n-mid' : 'n-low';
const fmtVotes = n => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.', ',') + ' Tsd.' : String(n);
const fmtNum = v => String(v).replace('.', ',');
const parseKey = k => ({ kind: k[0] === 't' ? 'tv' : 'movie', id: +k.slice(1) });
const isNative = () => !!window.Capacitor?.isNativePlatform?.();
const stamp = () => Date.now();
const baseOf = m => ({ key: m.key, id: m.id, kind: m.kind || 'movie', title: m.title, year: m.year, poster: m.poster, genres: m.genres, vote: m.vote, votes: m.votes });
const known = new Map(); // alles, was gerade irgendwo angezeigt wird (für Merken/Bewerten ohne neue Anfrage)
const remember = list => { list.forEach(m => known.set(m.key, m)); return list; };
const lookup = key => known.get(key) || data.films[key] || data.watch[key];
const metaLine = f => [f.kind === 'tv' ? 'Serie' : 'Film', f.year, ...genreNames(f.genres).slice(0, 2)].filter(Boolean).join(' · ');
function posterImg(f, size) {
  return f.poster ? `<img class="poster" loading="lazy" src="${poster(f.poster, size)}" alt="">`
    : `<div class="poster ph"><span>${esc((f.title || '?').slice(0, 2))}</span></div>`;
}
function toast(msg, undo) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Rückgängig</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.remove(); };
  document.body.appendChild(t); requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, undo ? 4500 : 2600);
}
// Vibration: 'light' (Antippen), 'heavy', 'success', 'error' – abschaltbar in den Einstellungen
const vib = (k = 'light') => {
  if (settings.haptics === false) return;
  try {
    const H = window.Capacitor?.Plugins?.Haptics;
    if (H) { if (k === 'success' || k === 'error') H.notification({ type: k === 'success' ? 'SUCCESS' : 'ERROR' }); else H.impact({ style: k === 'heavy' ? 'HEAVY' : 'LIGHT' }); }
    else navigator.vibrate?.(k === 'success' ? [15, 50, 30] : k === 'error' ? [40, 40, 40] : k === 'heavy' ? 30 : 10);
  } catch (_) { }
};
// Mehrere Anfragen, aber höchstens n gleichzeitig
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })); }

/* ─── Verfügbarkeit bei meinen Diensten ─── */
const availCache = new Map();
function getAvail(key) {
  if (!availCache.has(key)) { const { kind, id } = parseKey(key); availCache.set(key, watchProviders(kind, id).then(availability).catch(() => null)); }
  return availCache.get(key);
}
const svcLogo = s => serviceLogo(s) ? `<img class="slogo" src="${logo(serviceLogo(s))}" alt="">` : '';
function availBadge(av) {
  if (!av) return '';
  if (av.mine.length) return `<span class="av yes">✓ ${av.mine.slice(0, 3).map(s => `${svcLogo(s)}${esc(s.name)}`).join(' · ')}</span>`;
  return `<span class="av no">✗ Nicht bei deinen Diensten${av.rent.length || av.buy.length ? ' · nur leihen/kaufen' : ''}</span>`;
}
// Platzhalter [data-avail] (Zeile) und [data-avail-dot] (Häkchen am Poster) befüllen
async function fillAvail(root) {
  const els = [...root.querySelectorAll('[data-avail]:not([data-filled]),[data-avail-dot]:not([data-filled])')];
  els.forEach(el => el.dataset.filled = '1');
  await pool(els, 6, async el => {
    const av = await getAvail(el.dataset.avail || el.dataset.availDot);
    if (el.dataset.avail) el.innerHTML = availBadge(av);
    else if (av?.mine.length) { el.classList.add('yes'); el.title = 'Bei ' + av.mine.map(s => s.name).join(', '); el.textContent = '✓'; }
  });
}

/* ─── Navigation ─── */
const VIEWS = {
  fuerdich: { label: 'Für dich', icon: '✨', render: renderForYou },
  trends: { label: 'Trends', icon: '🔥', render: renderTrends },
  suche: { label: 'Suchen', icon: '🔍', render: renderSearch },
  meine: { label: 'Meine', icon: '🎬', title: 'Meine Filme & Serien', render: renderMine },
  freunde: { label: 'Freunde', icon: '👥', render: el => renderFriendsTab(el) },
  merk: { label: 'Merkliste', icon: '🔖', render: renderWatch }
};
let view = 'fuerdich';
function go(v) { const from = view; if (v !== from) freshUntil = Date.now() + 1200; view = v; render(); window.scrollTo(0, 0); viewMotion(from, v); }
function render() {
  $('#title').textContent = VIEWS[view].title || VIEWS[view].label;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.go === view));
  const el = $('#view'); el.className = 'view v-' + view;
  VIEWS[view].render(el);
}
const kindSeg = (cur, attr) => `<div class="segtabs">${[['alle', 'Alle'], ['movie', 'Filme'], ['tv', 'Serien']].map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-${attr}="${k}">${l}</button>`).join('')}</div>`;

/* ════════════ Vollbild-Seiten mit Wisch-Geste ════════════ */
const pages = [];
function openPage(title, opts = {}) {
  const el = document.createElement('div'); el.className = 'page ' + (opts.cls || '') + (opts.fade ? ' fade' : '');
  el.innerHTML = `<div class="page-bar"><button class="back" aria-label="Zurück">‹</button><div class="page-title">${esc(title)}</div></div><div class="page-body"></div>`;
  $('#pages').appendChild(el);
  const p = { el, body: $('.page-body', el), title: $('.page-title', el), onClose: opts.onClose };
  pages.push(p); pageOpened = Date.now();
  $('.back', el).onclick = () => closePage();
  attachSwipe(p);
  document.body.classList.add('noscroll');
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  return p;
}
function closePage() {
  const p = pages.pop(); if (!p) return false;
  if (!p.el.classList.contains('gone-x') && !p.el.classList.contains('gone-y')) p.el.style.transform = '';
  p.el.classList.remove('in'); p.el.classList.add('out');
  setTimeout(() => p.el.remove(), 420);
  if (!pages.length) document.body.classList.remove('noscroll');
  p.onClose?.();
  return true;
}
function closeAllPages() { while (pages.length) closePage(); }
// Daneben tippen schließt: .page-back liegt als dunkle Fläche hinter der Seite (Handy: Streifen über dem Film, sonst links).
// Kurz nach dem Öffnen nicht reagieren, sonst schließt ein Doppelklick die Seite gleich wieder.
let pageOpened = 0;
document.addEventListener('click', e => {
  if (!e.target.closest?.('.page-back') || !pages.length || Date.now() - pageOpened < 350) return;
  const r = pages.at(-1).rate; // angefangene Bewertung nicht aus Versehen verwerfen
  if (r && r.note !== (data.films[r.item.key]?.note || 0)) return toast('Bewertung noch nicht gespeichert – mit ‹ verwerfen');
  vib(); closeAllPages();
});
// Nach rechts wischen (überall) oder nach unten wischen (wenn ganz oben) schließt die Seite
function attachSwipe(p) {
  const el = p.el; let sx = 0, sy = 0, dx = 0, dy = 0, mode = null, t0 = 0;
  el.addEventListener('touchstart', e => {
    if (e.touches.length > 1 || e.target.closest('.hscroll,.chips,.seg,input,textarea,select,iframe,.noswipe')) { mode = 'off'; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = dy = 0; mode = null; t0 = Date.now();
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (mode === 'off') return;
    dx = e.touches[0].clientX - sx; dy = e.touches[0].clientY - sy;
    if (!mode) {
      if (dx > 14 && dx > Math.abs(dy) * 1.4) mode = 'x';
      else if (dy > 14 && dy > Math.abs(dx) * 1.4 && p.body.scrollTop <= 0) mode = 'y';
      else if (Math.abs(dx) > 14 || Math.abs(dy) > 14) { mode = 'off'; return; }
      else return;
      el.classList.add('drag');
    }
    e.preventDefault();
    el.style.transform = mode === 'x' ? `translateX(${Math.max(0, dx)}px)` : `translateY(${Math.max(0, dy)}px)`;
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (mode !== 'x' && mode !== 'y') { mode = null; return; }
    const d = mode === 'x' ? dx : dy, v = d / Math.max(1, Date.now() - t0);
    el.classList.remove('drag');
    if (d > (mode === 'x' ? 90 : 120) || (d > 40 && v > 0.6)) { el.classList.add(mode === 'x' ? 'gone-x' : 'gone-y'); el.style.transform = ''; vib(); closePage(); }
    else el.style.transform = '';
    mode = null;
  });
}

/* ════════════ Für dich (Vorschläge) ════════════ */
let recState = { sig: '', list: null, err: '', loading: null };
let recFilter = 'alle', recKind = 'alle';
const trendKeys = new Set(); // was diese Woche im Trend ist (für das 🔥-Abzeichen)
function dataSig() {
  return [Object.values(data.films).map(f => f.key + ':' + f.ts).join(','), Object.keys(data.hidden).length, Object.keys(data.watch).join(','), Object.keys(data.people || {}).join(), settings.region, settings.myServices.join('|'), (settings.block || []).join(','), JSON.stringify(settings.years || {})].join('#');
}
// Mein Geschmack aus Noten, Wischen und „Warum nicht?“
const myTaste = () => ({ profile: tasteProfile(data.films, Date.now(), data.votes), table: genreDimTable(data.films) });
// Nicht vorschlagen: bewertet, gemerkt, ausgeblendet oder „gerade keine Lust“ (60 Tage Pause)
const skipRec = key => !!(data.films[key] || data.hidden[key] || data.watch[key] || (data.votes[key]?.why === 'spaeter' && Date.now() - data.votes[key].ts < 60 * 864e5));
const surprise = () => settings.surprise ?? 2;
const orderRecs = l => varietyOrder(l, shownNow(), Date.now(), Math.random, { surprise: surprise(), trend: trendKeys });
async function buildRecs() {
  const films = Object.values(data.films);
  const { profile, table } = myTaste();
  const cands = new Map();
  const add = (m, src, tag) => {
    if (skipRec(m.key) || isBlocked(m)) return;
    let c = cands.get(m.key); if (!c) { c = { ...m, sources: [], tags: [] }; cands.set(m.key, c); }
    if (src && !c.sources.some(x => x.key === src.key)) c.sources.push(src);
    if (tag && !c.tags.some(x => x.name === tag.name)) c.tags.push(tag);
  };
  await ensureFeatures(); // Themen & Personen deiner Titel (beim ersten Mal höchstens 4 s warten)
  await loadFavCredits(); // Titel deiner Lieblingsleute
  favIndex().list.forEach(m => add(m));
  const jobs = [];
  smartCandidates(add, jobs);
  const safe = p => p.catch(() => []);
  const take = (p, src) => jobs.push(safe(p).then(l => l.forEach(m => add(m, src))));
  // Ausgangspunkte: jedes Mal andere deiner guten Titel (bessere Note = öfter dabei), nicht immer dieselben Top 10
  const seeds = sampleBy(films.filter(f => f.note >= 7), 14, f => f.note - 6);
  const neg = films.filter(f => f.note <= 4).sort((a, b) => a.note - b.note).slice(0, 3);
  for (const f of seeds) take(recommendationsFor(f.kind || 'movie', f.id, Math.random() < 0.35 ? 2 : 1), { key: f.key, title: f.title, note: f.note });
  // … und Titel, die dich interessieren (Merkliste, nach rechts gewischt)
  const liked = [...new Map([...Object.values(data.watch), ...Object.values(data.votes).filter(x => x.v > 0 && !data.films[x.key])].map(f => [f.key, f])).values()];
  for (const f of sampleBy(liked, 5, () => 1)) take(recommendationsFor(f.kind || 'movie', f.id), { key: f.key, title: f.title, note: 7, liked: true });
  for (const f of neg) take(recommendationsFor(f.kind || 'movie', f.id), { key: f.key, title: f.title, note: f.note });
  const topGenres = sampleBy(Object.entries(profile.genre).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).slice(0, 7), 4, x => x[1]).map(([g]) => +g);
  const tvGenres = [...new Set(topGenres.map(g => TV_GENRE_OF[g]).filter(Boolean))];
  for (const g of topGenres) take(discoverRandom('movie', { with_genres: g, sort_by: 'vote_average.desc', 'vote_count.gte': 600 }));
  for (const g of tvGenres) take(discoverRandom('tv', { with_genres: g, sort_by: 'vote_average.desc', 'vote_count.gte': 250 }));
  const ids = myServiceIds().join('|');
  if (ids) {
    const mon = { with_watch_monetization_types: 'flatrate|free|ads' }, svc = { with_watch_providers: ids, ...mon };
    for (const kind of ['movie', 'tv']) {
      const tv = kind === 'tv', g = tv ? tvGenres : topGenres, date = tv ? 'first_air_date' : 'primary_release_date';
      // Deine Genres, quer durch den Katalog – nicht nur, was gerade beliebt ist
      for (const sort_by of ['vote_average.desc', 'vote_count.desc', 'popularity.desc']) take(discoverRandom(kind, { ...svc, sort_by, ...(g.length ? { with_genres: g.join('|') } : {}) }, 25));
      take(discoverRandom(kind, { ...svc, sort_by: 'vote_average.desc', 'vote_count.gte': tv ? 200 : 500 }, 25));
      // Geheimtipps: gut bewertet, aber wenig bekannt
      take(discoverRandom(kind, { ...svc, sort_by: 'vote_average.desc', 'vote_average.gte': 6.8, 'vote_count.gte': 80, 'vote_count.lte': tv ? 600 : 1500 }, 25));
      // Neues der letzten zwei Jahre, das gut ankam (eine von vielen Spuren)
      take(discoverRandom(kind, { ...svc, sort_by: 'vote_average.desc', [date + '.gte']: yearAgo(2), 'vote_count.gte': 60 }, 10));
      // jeder Dienst einzeln, damit nicht Netflix und Prime alles füllen
      for (const s of SERVICES.filter(s => settings.myServices.includes(s.key))) take(discoverRandom(kind, { with_watch_providers: s.ids.join('|'), ...mon, sort_by: Math.random() < 0.5 ? 'vote_average.desc' : 'vote_count.desc', 'vote_count.gte': 80 }, 15));
      // zwei zufällige Länder
      for (const land of sampleBy(['DE', 'GB', 'FR', 'ES', 'IT', 'KR', 'DK', 'SE', 'NO'], 2, () => 1)) take(discoverRandom(kind, { ...svc, with_origin_country: land, sort_by: 'vote_average.desc', 'vote_count.gte': 60 }, 10));
    }
    // zwei zufällige Jahrzehnte (im erlaubten Jahresbereich) – bringt auch ältere Perlen
    const from = Math.max(1960, +(settings.years?.from || 1960)), to = Math.min(new Date().getFullYear(), +(settings.years?.to || 9999));
    for (let i = 0; i < 2; i++) {
      const dec = Math.floor((from + Math.random() * Math.max(1, to - from)) / 10) * 10;
      take(discoverRandom('movie', { ...svc, 'primary_release_date.gte': `${dec}-01-01`, 'primary_release_date.lte': `${dec + 9}-12-31`, sort_by: 'vote_average.desc', 'vote_count.gte': 300 }, 10));
    }
  }
  // „Überrasch mich“: Genres außerhalb deiner Favoriten, die du nicht ausdrücklich ablehnst
  const far = Object.keys(GENRES).map(Number).filter(g => g < 10762 && !topGenres.includes(g) && !isBlocked({ genres: [g] }) && (profile.genre[g] || 0) > -0.1);
  for (const g of sampleBy(far, [0, 0, 1, 3, 6][surprise()], () => 1)) take(discoverRandom('movie', { ...(ids ? { with_watch_providers: ids, with_watch_monetization_types: 'flatrate|free|ads' } : {}), with_genres: g, sort_by: 'vote_average.desc', 'vote_count.gte': 300 }));
  await Promise.all(jobs);
  const rate = l => l.map(c => rateCand(c, profile, table)).sort((a, b) => b.match - a.match);
  const first = rate([...cands.values()]);
  await refineFeats(first); // bei den besten genauer hinschauen: Themen und Besetzung
  return remember(rate(first));
}
function ensureRecs() {
  const sig = dataSig();
  if (recState.sig === sig && (recState.list || recState.loading)) return;
  recCount = 40;
  recState = {
    sig, list: null, err: '', loading: buildRecs().then(l => { if (recState.sig === sig) { recState.list = l; recState.loading = null; recOrder = orderRecs(l); if (view === 'fuerdich') render(); } })
      .catch(e => { if (recState.sig === sig) { recState.err = e.message; recState.loading = null; if (view === 'fuerdich') render(); } })
  };
}
// Neu gelernt → Prozente der vorhandenen Vorschläge neu berechnen, ohne alles neu zu laden
function rescoreRecs(keepVisible = true) {
  if (!recState.list) return;
  const { profile, table } = myTaste();
  recState.list = remember(recState.list.filter(c => !skipRec(c.key)).map(c => rateCand(c, profile, table)));
  recState.sig = dataSig();
  const vis = new Set(keepVisible ? recVisible : []);
  recOrder = [...vis, ...orderRecs(recState.list.filter(c => !vis.has(c.key)))];
}
function dropRec(key) { if (recState.list) { recState.list = recState.list.filter(c => c.key !== key); recState.sig = dataSig(); } }
function renderForYou(el) {
  if (!settings.apiKey) return renderSetupKey(el);
  const n = Object.keys(data.films).length;
  ensureRecs();
  const chips = [{ key: 'alle', label: 'Alles', icon: '🎯' }, ...DIMS].map(d => `<button class="chip ${recFilter === d.key ? 'on' : ''}" data-recfilter="${d.key}">${d.icon} ${esc(d.label)}</button>`).join('');
  el.innerHTML = `
    ${updateBanner()}
    ${pwaCard()}
    <div id="heroTip"></div>
    ${forYouTop()}
    ${favHint()}
    <div id="frCard">${inboxCard()}</div>
    ${calendarCard()}
    ${challengeCard()}
    ${n < 3 ? `<div class="card hint-card"><b>Je mehr du bewertest, desto besser passen die Vorschläge.</b><br>Bewerte mindestens 3 Filme oder Serien, die du kennst – am schnellsten über deinen Netflix-Verlauf.<button class="btn primary" data-nf="open">📥 Netflix-Verlauf importieren</button><button class="btn" data-go="suche">🔍 Suchen & bewerten</button></div>` : ''}
    <div id="favStrip"></div>
    <div id="leaveStrip"></div>
    <div class="recs-head"><h3 class="sec">✨ Für dich</h3><button class="btn shuffle" data-act="shuffle">🔀 Neu mischen</button></div>
    ${kindSeg(recKind, 'reckind')}
    <div class="chips">${chips}</div>
    <label class="switch-row"><input type="checkbox" id="onlyMine" ${settings.onlyMine ? 'checked' : ''}><span>Nur was ich bei <b>meinen Diensten</b> schauen kann</span></label>
    ${surpriseRow()}
    <button class="mini rec-last" data-sw="last">🕘 Zuletzt vorgeschlagen</button>
    <div id="recs"></div>
    ${rewatchStrip()}
    ${trendStrip()}`;
  favStrip($('#favStrip', el)); leavingStrip($('#leaveStrip', el));
  $('#onlyMine', el).addEventListener('change', e => { settings.onlyMine = e.target.checked; saveSettings(); render(); });
  const box = $('#recs', el);
  if (recState.err) { box.innerHTML = errorBox(recState.err); return; }
  if (!recState.list) { box.innerHTML = skeleton(4); return; }
  let list = recState.list.filter(c => recKind === 'alle' || c.kind === recKind);
  if (recFilter !== 'alle') list = list.filter(c => fitsDim(c.est, recFilter)).sort((a, b) => (b.match + b.est[recFilter] * 4) - (a.match + a.est[recFilter] * 4));
  if (recOrder) { const pos = new Map(recOrder.map((k, i) => [k, i])); list = [...list].sort((a, b) => (pos.get(a.key) ?? 1e9) - (pos.get(b.key) ?? 1e9)); }
  const show = l => {
    if (!l.length) { box.innerHTML = `<div class="empty">Keine passenden Vorschläge${settings.onlyMine ? ' bei deinen Diensten' : ''}.<br>${recFilter !== 'alle' ? 'Probier eine andere Kategorie' : 'Bewerte noch ein paar Titel'}${settings.onlyMine ? ' oder schalte „Nur meine Dienste“ aus' : ''}.</div>`; return; }
    recVisible = l.slice(0, recCount).map(c => c.key);
    const ht = $('#heroTip'); if (ht && !ht.dataset.filled && recFilter === 'alle' && recKind === 'alle') { ht.dataset.filled = '1'; ht.innerHTML = heroTipHtml(l); fillAvail(ht); }
    box.innerHTML = l.slice(0, recCount).map(recCard).join('') + (l.length > recCount ? '<button class="btn wide" data-act="more">Mehr anzeigen</button>' : '');
    fillAvail(box); watchShown(box);
  };
  if (settings.onlyMine) {
    box.innerHTML = skeleton(3);
    // Der Reihe nach prüfen, bis genug für die Anzeige da ist (Verfügbarkeit ist zwischengespeichert)
    (async () => {
      const ok = [];
      for (let i = 0; i < list.length && ok.length <= recCount; i += 24) {
        const part = list.slice(i, i + 24), avs = await Promise.all(part.map(c => getAvail(c.key)));
        if ($('#recs') !== box) return;
        part.forEach((c, j) => { if (avs[j]) c.off = !avs[j].mine.length; }); // off = läuft nicht bei deinen Diensten
        ok.push(...part.filter((c, j) => avs[j]?.mine.length));
      }
      show(ok);
    })();
  } else show(list);
}
// Startseite: Leiste „Gerade in Deutschland angesagt“ (nur was bei deinen Diensten läuft)
function trendStrip() {
  ensureTrends();
  const d = trendState.data; if (!d) return '';
  const seen = new Set(); const items = [];
  for (const m of [...d.all, ...d.rows.flatMap(r => r.hot)]) {
    if (seen.has(m.key) || data.films[m.key] || data.hidden[m.key] || !d.rows.some(r => r.hot.some(h => h.key === m.key))) continue;
    seen.add(m.key); items.push(m);
  }
  mixStrip(items);
  return items.length ? `<div class="list-sec"><button class="list-head" data-go="trends"><span>🔥 Gerade angesagt – bei dir</span><span class="muted">alle ›</span></button><div class="hscroll">${items.slice(0, 15).map(m => miniPoster(m, { fire: true })).join('')}</div></div>` : '';
}
// Startseite: Lieblinge, die du „nochmal schauen“ würdest und länger als ein halbes Jahr her sind
function rewatchStrip() {
  const cut = new Date(Date.now() - 182 * 864e5).toISOString().slice(0, 10);
  const items = Object.values(data.films).filter(f => f.rewatch === 'ja' && (f.seen || '') < cut);
  mixStrip(items);
  return items.length ? `<div class="list-sec"><button class="list-head" data-list="rewatch"><span>🔁 Mal wieder schauen?</span><span class="muted">alle ›</span></button><div class="hscroll">${items.slice(0, 15).map(f => miniPoster(f, { dot: true })).join('')}</div></div>` : '';
}
// Die Leisten auf der Startseite zeigen nur 15 Titel → bei jedem Start und jedem „Neu mischen“ andere
let stripMix = new Map();
function mixStrip(items) {
  const r = k => { if (!stripMix.has(k)) stripMix.set(k, Math.random()); return stripMix.get(k); };
  return items.sort((a, b) => r(a.key) - r(b.key));
}

/* ─── Abwechslung: was du schon gesehen hast, macht Pause (Regeln: varietyOrder/isResting in logic.js) ─── */
let recOrder = null, recCount = 40, recVisible = [];
const recShown = new Set(); // seit dem Start schon in der Liste gewesen, auch wenn nicht bis dorthin gescrollt
const shownKey = () => 'kino.shown.' + profiles.current;
const readShown = () => { try { return JSON.parse(localStorage.getItem(shownKey())) || {}; } catch (_) { return {}; } };
const shownNow = () => { const s = readShown(), t = Date.now(); recShown.forEach(k => { if (!isResting(s[k], t)) s[k] = { t, n: 1 }; }); return s; };
function markShown(keys) {
  const s = readShown(), now = Date.now();
  // höchstens einmal je halbem Tag zählen
  rememberLast(keys);
  keys.forEach(k => { if (now - shownAt(s[k]) > 12 * 3600e3) s[k] = { t: now, n: (s[k]?.n || (s[k] ? 1 : 0)) + 1 }; });
  for (const k in s) if (now - shownAt(s[k]) > 180 * 864e5) delete s[k];
  try { localStorage.setItem(shownKey(), JSON.stringify(s)); } catch (_) { }
}
// Als „gezeigt“ zählt nur, was wirklich kurz auf dem Bildschirm war
let shownObs = null;
function watchShown(box) {
  shownObs?.disconnect(); if (!('IntersectionObserver' in window)) return markShown(recVisible.slice(0, 12));
  const timers = new Map();
  const obs = shownObs = new IntersectionObserver(es => es.forEach(e => {
    const k = e.target.dataset.open; clearTimeout(timers.get(k));
    if (e.isIntersecting) timers.set(k, setTimeout(() => { if (e.target.isConnected && !pages.length) { markShown([k]); obs.unobserve(e.target); } }, 800));
  }), { threshold: 0.6 });
  box.querySelectorAll('.rec[data-open]').forEach(x => obs.observe(x));
}
// Wie viele gute, noch nicht gezeigte Titel sind übrig?
const unseenRecs = () => { const s = shownNow(); return (recState.list || []).filter(c => c.match >= SURPRISE[surprise()].floor + 8 && !(settings.onlyMine && c.off) && !isResting(s[c.key]) && (recKind === 'alle' || c.kind === recKind) && (recFilter === 'alle' || fitsDim(c.est, recFilter))).length; };
// Nachschub im Hintergrund: weitere Titel suchen und hinten anfügen – was gerade zu sehen ist, bleibt stehen
let growing = null;
function growRecs() {
  const st = recState; if (!st.list) return Promise.resolve();
  if (growing?.st === st) return growing.p;
  const p = buildRecs().then(l => {
    if (recState !== st) return;
    const have = new Set(st.list.map(c => c.key));
    st.list = [...st.list, ...l.filter(c => !have.has(c.key) && !skipRec(c.key))];
    const vis = new Set(recVisible);
    recOrder = [...recVisible, ...orderRecs(st.list.filter(c => !vis.has(c.key)))];
    if (view === 'fuerdich' && !pages.length && recVisible.length < recCount) render();
  }).catch(() => { }).finally(() => { if (growing?.st === st) growing = null; });
  growing = { st, p }; return p;
}
// Neu mischen = andere Titel, nicht dieselben in anderer Reihenfolge
async function shuffleRecs() {
  const st = recState; if (!st.list) return;
  vib(); recVisible.forEach(k => recShown.add(k));
  if (unseenRecs() < 60) { const b = $('#recs'); if (b) b.innerHTML = skeleton(4); await growRecs(); if (recState !== st) return; }
  recOrder = orderRecs(st.list);
  recCount = 40; stripMix = new Map();
  if (view === 'fuerdich' && !pages.length) { render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  if (unseenRecs() < 250) growRecs(); // schon für das nächste Mal
}
function recCard(c) {
  const showMatch = Object.keys(data.films).length >= 3;
  return `<div class="rec card" data-open="${c.key}">
    ${posterImg(c)}
    <div class="rec-main">
      <div class="rec-top">${showMatch ? `<span class="match ${c.match >= 75 ? 'hi' : c.match >= 55 ? 'mid' : ''}">${c.match} %</span>` : ''}<span class="tmdb">★ ${fmtNum(c.vote)}</span>${trendKeys.has(c.key) ? '<span class="fire">🔥 Trend</span>' : ''}</div>
      <div class="ftitle">${esc(c.title)}</div>
      <div class="muted small">${esc(metaLine(c))}</div>
      ${showMatch && c.reasons?.length ? `<div class="why">${esc(c.reasons.join(' · '))}</div>` : ''}
      <div class="avail" data-avail="${c.key}"><span class="av wait">Verfügbarkeit …</span></div>
      <div class="rec-acts">
        <button class="mini" data-act="watch" data-key="${c.key}">🔖 Merken</button>
        <button class="mini" data-act="rate" data-key="${c.key}">✔ Gesehen</button>
        <button class="mini ghost" data-act="hide" data-key="${c.key}" aria-label="Kein Interesse" title="Kein Interesse">✕</button>
      </div>
    </div></div>`;
}
const skeleton = n => Array.from({ length: n }, () => `<div class="rec card skel"><div class="poster ph"></div><div class="rec-main"><div class="sk w60"></div><div class="sk w40"></div><div class="sk w80"></div></div></div>`).join('');
function errorBox(msg) { return `<div class="card error">⚠️ ${esc(msg)}<br><button class="btn" data-act="retry">Nochmal versuchen</button></div>`; }
function renderSetupKey(el) {
  el.innerHTML = `<div class="card setup">
    <h2>Willkommen bei Kinokompass 🎬</h2>
    <p>Für Suche, Cover, Bewertungen und Streaming-Infos nutzt die App die kostenlose Datenbank <b>TMDB</b>. Dafür brauchst du einmalig einen eigenen Schlüssel:</p>
    <ol>
      <li>Kostenlos registrieren auf <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org/signup</a> (E-Mail bestätigen) und dann <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">themoviedb.org/settings/api</a> öffnen → API-Schlüssel anfordern (Typ „Developer“, privat).</li>
      <li>Dort steht dein <b>API-Schlüssel</b> (kurz) und das <b>Lesezugriffstoken</b> (lang). Einen davon kopieren.</li>
      <li>Hier einfügen. Tipp: Am Mac in Kinokompass unter ⚙️ → „Anzeigen“ findest du ihn auch.</li>
    </ol>
    <input id="keyIn" class="input" placeholder="TMDB-Schlüssel einfügen" autocomplete="off" spellcheck="false">
    <button class="btn primary" data-act="savekey">Speichern & testen</button>
    <p class="small muted">Oder alles auf einmal vom Mac übernehmen:</p>
    <button class="btn" data-xact="qrscan">📷 QR-Code vom Mac scannen</button>
  </div>`;
}
async function testAndSaveKey(val) {
  const old = settings.apiKey; settings.apiKey = val.trim();
  try { await tmdb('/configuration'); saveSettings(); toast('Schlüssel funktioniert ✓'); recState.sig = ''; loadBasics(); return true; }
  catch (e) { settings.apiKey = old; toast(e.code === 'badkey' ? 'Schlüssel ungültig – bitte prüfen.' : 'Test fehlgeschlagen: ' + e.message); return false; }
}

/* ════════════ Trends (Fokus Deutschland) ════════════
   TMDB kennt keine Länder-Charts. Darum: weltweite Wochen-Trends, aber nur, was in Deutschland verfügbar ist
   (Abo, gratis, leihen oder kaufen) → „In Deutschland im Trend“; dazu je Dienst, „Neu im Kino“ (Kinostart DE)
   und „Deutsche Produktionen“ (Herkunftsland DE, letzte 2 Jahre). Ausgeblendete Genres/Anime fallen überall raus. */
let trendKind = 'alle', trendState = { sig: '', data: null, err: '' };
const yearAgo = (n = 1) => new Date(Date.now() - n * 365 * 864e5).toISOString().slice(0, 10);
const inGermany = av => !!av && (av.mine.length + av.otherStream.length + av.rent.length + av.buy.length) > 0;
async function loadTrends() {
  const raw = remember((await Promise.all([1, 2, 3, 4].map(p => trending('all', p).catch(() => [])))).flat()).filter(m => !isBlocked(m));
  raw.forEach(m => trendKeys.add(m.key));
  const avs = new Map();
  await pool(raw, 6, async m => avs.set(m.key, await getAvail(m.key)));
  const tr = raw.filter(m => inGermany(avs.get(m.key)));
  const ok = l => remember(l).filter(m => !isBlocked(m));
  const rows = await Promise.all(SERVICES.filter(s => settings.myServices.includes(s.key)).map(async s => {
    const hot = tr.filter(m => avs.get(m.key)?.mine.some(x => x.key === s.key));
    const p = { with_watch_providers: s.ids.join('|'), with_watch_monetization_types: 'flatrate|free|ads', 'vote_count.gte': 20 };
    const [mv, tv] = await Promise.all([
      discover('movie', { ...p, 'primary_release_date.gte': yearAgo() }).catch(() => []),
      discover('tv', { ...p, 'first_air_date.gte': yearAgo() }).catch(() => [])
    ]);
    const fresh = ok([...mv, ...tv].sort((a, b) => b.popularity - a.popularity)).filter(m => !hot.some(h => h.key === m.key));
    return { service: s, hot, fresh };
  }));
  const [kino, deMv, deTv] = await Promise.all([
    nowPlayingDE().catch(() => []),
    discover('movie', { with_origin_country: 'DE', 'primary_release_date.gte': yearAgo(2), 'vote_count.gte': 10 }).catch(() => []),
    discover('tv', { with_origin_country: 'DE', 'first_air_date.gte': yearAgo(2), 'vote_count.gte': 5 }).catch(() => [])
  ]);
  return { all: tr, rows, kino: ok(kino), german: ok([...deMv, ...deTv].sort((a, b) => b.popularity - a.popularity)) };
}
function ensureTrends() {
  const sig = settings.myServices.join('|') + settings.region + (settings.block || []).join(',') + JSON.stringify(settings.years || {});
  if (trendState.sig === sig) return;
  trendState = { sig, data: null, err: '' };
  loadTrends().then(d => { if (trendState.sig === sig) { trendState.data = d; if ((view === 'trends' || view === 'fuerdich') && !pages.length) render(); } })
    .catch(e => { if (trendState.sig === sig) { trendState.err = e.message; if (view === 'trends') render(); } });
}
function renderTrends(el) {
  if (!settings.apiKey) return renderSetupKey(el);
  ensureTrends();
  el.innerHTML = `<p class="muted small intro">🇩🇪 Was gerade in Deutschland angesagt ist – und bei welchem deiner Dienste es läuft. 🔥 = diese Woche im Trend.</p>
    ${kindSeg(trendKind, 'trendkind')}<div id="trows"></div>`;
  const box = $('#trows', el);
  if (trendState.err) { box.innerHTML = errorBox(trendState.err); return; }
  if (!trendState.data) { box.innerHTML = `<div class="loading-note">Trends werden geladen und mit deinen Diensten abgeglichen …</div>` + skeleton(2); return; }
  const k = m => (trendKind === 'alle' || m.kind === trendKind) && !data.hidden[m.key];
  const row = (title, items, o = {}) => items.length ? `<div class="list-sec"><div class="list-head static"><span>${title}</span>${o.right || ''}</div><div class="hscroll">${items.map(m => miniPoster(m, { fire: trendKeys.has(m.key), dot: o.dot })).join('')}</div></div>` : '';
  const d = trendState.data;
  box.innerHTML = row('🇩🇪 In Deutschland im Trend', d.all.filter(k).slice(0, 20), { dot: true, right: '<span class="muted small">✓ = bei dir</span>' })
    + d.rows.map(r => { const hot = r.hot.filter(k); return row(`${svcLogo(r.service)} ${hot.length ? 'Im Trend auf' : 'Neu & beliebt auf'} ${esc(r.service.name)}`, [...hot, ...r.fresh.filter(k)].slice(0, 15), { right: hot.length ? `<span class="muted small">${hot.length}× 🔥</span>` : '' }); }).join('')
    + (trendKind !== 'tv' ? row('🎬 Neu im Kino', d.kino.filter(k).slice(0, 15)) : '')
    + row('🇩🇪 Deutsche Produktionen', d.german.filter(k).slice(0, 15), { dot: true });
  fillAvail(box);
}

/* ════════════ Suchen ════════════ */
let searchPpl = [], searchQ = '', searchRes = null, searchTimer = 0, searchErr = '', searchKind = 'alle', searchSeq = 0;
function renderSearch(el) {
  if (!settings.apiKey) return renderSetupKey(el);
  el.innerHTML = `<div class="searchbar"><div class="search-row"><input id="q" class="input" type="search" placeholder="Film, Serie oder Person …" value="${esc(searchQ)}" autocomplete="off" enterkeyhint="search">${voiceAvailable() ? '<button class="mic" data-voice aria-label="Sprachsuche">🎙️</button>' : ''}</div>${kindSeg(searchKind, 'searchkind')}</div><div id="sres"></div>`;
  const q = $('#q', el);
  q.addEventListener('input', () => { searchQ = q.value; clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 300); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(); q.blur(); } });
  if (!searchQ) setTimeout(() => q.focus(), 50);
  showSearch();
}
async function runSearch() {
  const q = searchQ.trim(), seq = ++searchSeq;
  if (q.length < 2) { searchRes = null; searchErr = ''; return showSearch(); }
  $('#sres') && ($('#sres').innerHTML = skeleton(3));
  try { const [r, ppl] = await Promise.all([searchAll(q, searchKind).then(remember), searchKind === 'alle' ? searchPeople(q) : []]); if (seq === searchSeq) { searchRes = r; searchPpl = ppl; searchErr = ''; if (r.length) rememberSearch(q); } }
  catch (e) { if (seq === searchSeq) { searchErr = e.message; searchRes = null; } }
  if (seq === searchSeq) showSearch();
}
function showSearch() {
  const box = $('#sres'); if (!box) return;
  if (searchErr) { box.innerHTML = errorBox(searchErr); return; }
  if (!searchRes) {
    const recent = Object.values(data.films).sort((a, b) => b.ts - a.ts).slice(0, 6);
    box.innerHTML = findBtn() + searchSuggestHtml() + (recent.length ? `<h3 class="sec">Zuletzt bewertet</h3>${recent.map(f => itemRow(f)).join('')}` : `<div class="empty">Tippe einen Titel ein – z.&nbsp;B. „Fluch der Karibik“, „Breaking Bad“ oder „Haus des Geldes“.</div>`);
    return;
  }
  // Person oben, wenn der Name gut passt (z. B. „Adam Sandler“); sonst nach den ersten Treffern
  const pq = normTitle(searchQ), top = searchPpl.filter(x => normTitle(x.name).includes(pq) || pq.includes(normTitle(x.name)));
  box.innerHTML = searchRes.length || searchPpl.length ? top.map(personRow).join('') + searchRes.slice(0, 30).map((f, i) => (i === 3 ? searchPpl.filter(x => !top.includes(x)).map(personRow).join('') : '') + itemRow(f, true)).join('') : `<div class="empty">Nichts gefunden. Prüf die Schreibweise oder versuch den Originaltitel.</div>${findBtn(searchQ.trim())}`;
  fillAvail(box);
}
function itemRow(f, live) {
  const mine = data.films[f.key];
  return `<div class="frow card" data-open="${f.key}">
    ${posterImg(mine || f, 'w185')}
    <div class="frow-main">
      <div class="ftitle">${esc(f.title)}</div>
      <div class="muted small">${esc(metaLine(f))}${f.orig ? ` · <i>${esc(f.orig)}</i>` : ''}</div>
      <div class="frow-meta">${f.votes ? `<span class="tmdb">★ ${fmtNum(f.vote)} <span class="muted">(${fmtVotes(f.votes)})</span></span>` : '<span class="muted small">noch keine Bewertungen</span>'}
        ${mine ? `<span class="note ${noteClass(mine.note)}">Du: ${mine.note}</span>` : data.watch[f.key] ? '<span class="tag">🔖 gemerkt</span>' : ''}${trendKeys.has(f.key) ? '<span class="fire">🔥</span>' : ''}</div>
      ${live ? `<div class="avail" data-avail="${f.key}"></div>` : ''}
    </div></div>`;
}

/* ════════════ Details ════════════ */
async function openItem(key) {
  const pre = lookup(key);
  const flying = !!(pre && flipSrc && Date.now() - flipSrc.at < 800 && !reducedMotion());
  // Immer nur EINE Detailseite: vorherige (z. B. Arcane → Der Pate) wird ersetzt, „zurück“ führt direkt zur Liste
  const older = pages.filter(x => x.key);
  const p = openPage(pre?.title || '', { cls: 'detail-page', fade: flying });
  p.key = key;
  if (older.length) setTimeout(() => older.forEach(o => { const i = pages.indexOf(o); if (i >= 0) { pages.splice(i, 1); o.el.remove(); } }), 340);
  p.body.innerHTML = `<div class="detail">${pre ? heroHtml(pre) : ''}${skeleton(1)}</div>`;
  if (flying) flipInto(p); else flipSrc = null;
  try {
    const { kind, id } = parseKey(key); const d = await details(kind, id);
    p.item = d; p.title.textContent = d.title; known.set(key, { ...pre, ...d });
    availCache.set(key, Promise.resolve(availability(d.providers)));
    if (pages.includes(p)) renderDetail(p);
  } catch (e) { p.body.innerHTML = errorBox(e.message); }
}
function heroHtml(d) {
  return `<div class="hero ${d.backdrop ? '' : 'none'}">${d.backdrop ? `<img class="backdrop" src="${poster(d.backdrop, 'w780')}" alt="">` : ''}<div class="hero-fade"></div></div>
    <div class="d-head">${posterImg(d)}<div><span class="kind">${d.kind === 'tv' ? 'Serie' : 'Film'}</span><h2>${esc(d.title)}</h2>${d.orig ? `<div class="muted small">${esc(d.orig)}</div>` : ''}</div></div>`;
}
function renderDetail(p) {
  const d = p.item, mine = data.films[d.key], watched = !!data.watch[d.key], av = availability(d.providers);
  const len = d.kind === 'tv' ? [d.seasons ? `${d.seasons} Staffel${d.seasons > 1 ? 'n' : ''}` : '', d.episodes ? d.episodes + ' Folgen' : '', d.status === 'Ended' ? 'abgeschlossen' : d.status === 'Returning Series' ? 'läuft noch' : '']
    : [d.runtime ? Math.floor(d.runtime / 60) + ' h ' + (d.runtime % 60) + ' min' : ''];
  const other = av.otherStream.length + av.rent.length + av.buy.length;
  const plist = (label, list) => list.length ? `<div class="pgroup"><div class="plabel">${label}</div><div class="plist">${list.map(x => `<span class="pitem">${x.logo ? `<img src="${logo(x.logo)}" alt="">` : ''}${esc(x.name)}</span>`).join('')}</div></div>` : '';
  p.body.innerHTML = `<div class="detail">
    ${heroHtml(d)}
    <div class="muted small meta">${[d.year, ...len, d.fsk ? 'FSK ' + d.fsk : ''].filter(Boolean).join(' · ')}<br>${esc(genreNames(d.genres).join(' · '))}</div>
    ${av.mine.length ? `<div class="where yes"><div class="where-h">✓ Kannst du schauen</div><div class="svc-list">${av.mine.map(s => `<span class="svc">${svcLogo(s)}${esc(s.name)}</span>`).join('')}</div>
      <button class="btn primary wide" data-act="play" data-key="${d.key}" data-svc-key="${av.mine[0].key}">▶ Jetzt bei ${esc(av.mine[0].name)} schauen</button></div>`
      : `<div class="where no"><div class="where-h">✗ Nicht bei deinen Diensten</div><div class="small muted">${esc(SERVICES.filter(s => settings.myServices.includes(s.key)).map(s => s.name).join(', '))}</div></div>`}
    ${leavingBadge(d.key)}
    <div class="scores">
      <div class="score"><div class="big">★ ${fmtNum(d.vote)}</div><div class="muted small">allgemein · ${fmtVotes(d.votes)} Stimmen</div></div>
      ${tipScore(d, mine)}
      <div class="score" data-omdb hidden></div>
      ${mine ? `<div class="score"><div class="big ${noteClass(mine.note)}">${mine.note}/10</div><div class="muted small">deine Note ${FEELINGS.find(x => x.key === mine.feeling)?.icon || ''}</div></div>` : ''}
    </div>
    <div class="d-acts">
      <button class="btn primary" data-act="rate" data-key="${d.key}">${mine ? '✎ Ändern' : '⭐ Bewerten'}</button>
      ${mine ? '' : `<button class="btn ${watched ? 'on' : ''}" data-act="${watched ? 'unwatch' : 'watch'}" data-key="${d.key}">${watched ? '✓ Gemerkt' : '🔖 Merken'}</button>`}
      <button class="btn" data-act="trailer" data-key="${d.key}">▶ Trailer</button>
      ${frReady() && friendList().length ? `<button class="btn" data-fr="recommend" data-key="${d.key}">📨 Empfehlen</button>` : ''}
    </div>
    ${friendNotes(d.key)}
    <div data-coll></div>
    ${d.kind === 'tv' ? progressBlock(d) : ''}
    ${mine?.dims ? `<div class="dimchips">${DIMS.filter(x => (mine.dims[x.key] || 0) >= 2).map(x => `<span class="tag">${x.icon} ${x.label}: ${LEVELS[mine.dims[x.key]]}</span>`).join('')}</div>` : ''}
    ${mine?.rewatch ? `<div class="tag rw">${REWATCH.find(x => x.key === mine.rewatch)?.icon} Nochmal schauen: ${REWATCH.find(x => x.key === mine.rewatch)?.label}</div>` : ''}
    ${mine?.comment ? `<p class="mycomment">„${esc(mine.comment)}“</p>` : ''}
    ${d.tagline ? `<p class="tagline">${esc(d.tagline)}</p>` : ''}
    ${d.overview ? `<p>${esc(d.overview)}</p>` : '<p class="muted">Keine deutsche Beschreibung vorhanden.</p>'}
    ${sleepLine(d)}
    ${d.directors.length ? `<p class="small"><b>${d.kind === 'tv' ? 'Erfunden von' : 'Regie'}:</b> ${d.directors.map(x => `<a href="#" data-person="${x.id}">${esc(x.name)}</a>`).join(', ')}</p>` : ''}
    ${d.cast.length ? `<h3 class="sec">Besetzung</h3><div class="hscroll cast">${d.cast.map(c => `<button class="castc" data-person="${c.id}">${c.photo ? `<img src="${poster(c.photo, 'w185')}" alt="" loading="lazy">` : `<span class="castph">${esc(c.name.split(' ').map(x => x[0]).join('').slice(0, 2))}</span>`}<b>${esc(c.name)}</b><span>${esc(c.role)}</span></button>`).join('')}</div>` : ''}
    <button class="btn wide ghost" data-chain="${d.key}">🔗 Wenn dir das gefällt … (Kette)</button>
    ${other ? `<details class="more"><summary>Andere Möglichkeiten (${other})</summary>${plist('Andere Abos / gratis', av.otherStream)}${plist('Leihen', av.rent)}${plist('Kaufen', av.buy)}${av.link ? `<a class="small" href="${esc(av.link)}" target="_blank" rel="noopener">Alle Angebote bei JustWatch ↗</a>` : ''}</details>` : ''}
    ${d.recs.filter(m => !isBlocked(m)).length ? `<h3 class="sec">Ähnlich</h3><div class="hscroll">${remember(d.recs).filter(m => !isBlocked(m)).slice(0, 14).map(m => miniPoster(m, { dot: true })).join('')}</div>` : ''}
    ${mine ? `<button class="btn ghost danger wide" data-act="delete" data-key="${d.key}">Bewertung löschen</button>` : ''}
    ${chatSection(d)}
    <p class="hint-swipe">Zurück: nach rechts oder unten wischen</p>
  </div>`;
  fillAvail(p.body);
  fillChat(p);
  detailExtras(p);
  fillCollection(p);
}
function miniPoster(f, o = {}) {
  const mine = data.films[f.key];
  return `<div class="mp" data-open="${f.key}">${posterImg(mine || f, 'w185')}
    ${mine ? `<span class="note ${noteClass(mine.note)} corner">${mine.note}</span>` : f.vote ? `<span class="corner tmdbc">★ ${fmtNum(f.vote)}</span>` : ''}
    ${o.fire ? '<span class="fire-b">🔥</span>' : ''}${o.dot ? `<span class="dot" data-avail-dot="${f.key}"></span>` : ''}
    <div class="mp-t">${esc(f.title)}</div><div class="mp-k">${f.kind === 'tv' ? 'Serie' : 'Film'}${f.year ? ' · ' + f.year : ''}</div></div>`;
}
// Suchseite des Dienstes öffnen (am Handy meist direkt in dessen App)
function openService(key, svcKey) {
  const b = lookup(key), s = SERVICES.find(x => x.key === svcKey);
  const url = s?.search ? s.search + encodeURIComponent(b?.title || '') : known.get(key)?.providers?.link;
  if (url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
}
/* Trailer: Browser und Mac-App spielen hier ab, Android öffnet YouTube. Lässt sich ein Video nicht abspielen (gesperrt,
   gelöscht), kommt automatisch das nächste; ganz ohne Trailer hilft die YouTube-Suche. */
function openExternal(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
const ytUrl = k => 'https://www.youtube.com/watch?v=' + encodeURIComponent(k);
const ytSearch = d => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${d.title} ${d.year || ''} Trailer deutsch`);
async function openTrailer(key) {
  // Nicht auf „known“ verlassen: Vorschläge, die im Hintergrund nachladen, kennen keine Trailer
  let d = known.get(key);
  if (!d?.trailers) { try { const { kind, id } = parseKey(key); d = { ...d, ...await details(kind, id) }; } catch (e) { return toast(e.message); } }
  const embed = !isNative() && (!window.kinoDesktop || window.kinoDesktop.embed);
  if (!d.trailers.length) { toast('Kein Trailer hinterlegt – suche auf YouTube'); return openExternal(ytSearch(d)); }
  const p = openPage('Trailer', { cls: 'trailer-page' }); p.trailer = { d, i: 0, bad: new Set(), embed };
  renderTrailer(p);
  if (!embed) openExternal(ytUrl(d.trailers[0].key));
}
function renderTrailer(p) {
  const { d, i, bad, embed } = p.trailer, t = d.trailers[i], allBad = bad.size === d.trailers.length;
  // Absender (Referer) muss mit, sonst zeigt YouTube „Fehler 153“
  p.body.innerHTML = `${embed && !allBad ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(t.key)}?autoplay=1&rel=0&hl=de&playsinline=1&enablejsapi=1${/^http/.test(location.origin) ? '&origin=' + encodeURIComponent(location.origin) : ''}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="Trailer"></iframe></div>` : ''}
    <h3 class="sec">${esc(d.title)}</h3>
    ${allBad ? '<p class="small">Diese Trailer lassen sich hier nicht abspielen. Auf YouTube klappt es meistens trotzdem.</p>' : `<p class="small muted">${esc(t.name)}${t.de ? '' : ' (nicht auf Deutsch)'}</p>`}
    <div class="row2"><a class="btn ${embed && !allBad ? '' : 'primary'}" href="${ytUrl(t.key)}" target="_blank" rel="noopener">Auf YouTube öffnen ↗</a><a class="btn" href="${esc(ytSearch(d))}" target="_blank" rel="noopener">🔍 Anderen suchen</a></div>
    ${d.trailers.length > 1 ? `<h3 class="sec">Weitere Trailer</h3><div class="tr-list">${d.trailers.map((x, j) => `<button class="tr-item ${j === i ? 'on' : ''}" data-act="trailer-pick" data-i="${j}">▶ <span>${esc(x.name)}</span><span class="muted small">${bad.has(j) ? 'gesperrt' : x.de ? 'deutsch' : 'englisch'}</span></button>`).join('')}</div>` : ''}`;
  const f = $('iframe', p.body);
  if (f) f.addEventListener('load', () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube-nocookie.com'));
}
// Meldungen des YouTube-Players: 2/5/100/101/150/153 = lässt sich nicht abspielen → nächster Trailer
window.addEventListener('message', e => {
  if (e.origin !== 'https://www.youtube-nocookie.com') return;
  const p = pages.at(-1), f = p?.trailer && $('iframe', p.body); if (!f || e.source !== f.contentWindow) return;
  let m; try { m = JSON.parse(e.data); } catch (_) { return; }
  if (m.event !== 'onError') return;
  const s = p.trailer; s.bad.add(s.i);
  const next = s.d.trailers.findIndex((_, j) => !s.bad.has(j)); if (next >= 0) s.i = next;
  renderTrailer(p);
});

/* ════════════ Bewerten (zwei Schritte) ════════════ */
async function openRate(key) {
  let base = lookup(key);
  if (!base) { try { const { kind, id } = parseKey(key); base = await details(kind, id); } catch (e) { return toast(e.message); } }
  const old = data.films[key];
  const r = { item: baseOf({ ...base, key }), note: old?.note || 0, feeling: old?.feeling || '', comment: old?.comment || '', rewatch: old?.rewatch || '', dims: old?.dims ? { ...old.dims } : suggestDims(base.genres, data.films), step: 1, prefilled: !old?.dims };
  const p = openPage(old ? 'Bewertung ändern' : 'Bewerten', { cls: 'rate-page' }); p.rate = r; renderRate(p);
}
const FEEL_NOTE = { wow: 9, gut: 7, ok: 6, meh: 4, schlecht: 2 };
function renderRate(p) {
  const r = p.rate, f = r.item, was = f.kind === 'tv' ? 'die Serie' : 'der Film';
  if (r.step === 1) {
    p.body.innerHTML = `<div class="rate">
      <div class="rate-head">${posterImg(f, 'w185')}<div><div class="muted small">Schritt 1 von 2</div><h2>Wie hat dir ${was} „${esc(f.title)}“ gefallen?</h2></div></div>
      <div class="feelings">${FEELINGS.map(x => `<button class="feel ${r.feeling === x.key ? 'on' : ''}" data-feel="${x.key}"><span>${x.icon}</span>${x.label}</button>`).join('')}</div>
      <h3 class="sec">Deine Note</h3>
      <div class="notes">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button class="nbtn ${noteClass(n)} ${r.note === n ? 'on' : ''}" data-note="${n}">${n}</button>`).join('')}</div>
      <h3 class="sec">🔁 Würdest du ${f.kind === 'tv' ? 'sie' : 'ihn'} nochmal schauen?</h3>
      <div class="segtabs rewatch">${REWATCH.map(x => `<button class="${r.rewatch === x.key ? 'on' : ''}" data-rewatch="${x.key}">${x.icon} ${x.label}</button>`).join('')}</div>
      <textarea id="cmt" class="input" rows="2" maxlength="280" placeholder="Kurz in eigenen Worten (optional)">${esc(r.comment)}</textarea>
      <div class="sticky-acts"><button class="btn primary wide" data-act="rate-next" ${r.note ? '' : 'disabled'}>${r.note ? 'Weiter zur Kurz-Abfrage →' : 'Erst eine Note wählen'}</button></div>
    </div>`;
    $('#cmt', p.body).addEventListener('input', e => r.comment = e.target.value);
  } else {
    p.body.innerHTML = `<div class="rate">
      <div class="muted small">Schritt 2 von 2 · Note ${r.note}</div><h2>Kurz-Abfrage</h2>
      ${r.prefilled ? '<p class="hint">Schon anhand des Genres vorausgefüllt – tippe nur an, was nicht passt.</p>' : ''}
      ${DIMS.map(d => `<div class="dimq"><div class="dq">${d.icon} ${esc(d.q)}</div><div class="seg">${LEVELS_SHORT.map((l, i) => `<button class="${r.dims[d.key] === i ? 'on' : ''}" data-dim="${d.key}" data-val="${i}">${l}</button>`).join('')}</div></div>`).join('')}
      <div class="sticky-acts row2"><button class="btn" data-act="rate-back">← Zurück</button><button class="btn primary" data-act="rate-save">Speichern ✓</button></div>
    </div>`;
  }
}
function saveRating(p) {
  const r = p.rate, k = r.item.key, old = data.films[k], pred = old ? old.pred : tipFor(r.item); // Tipp VOR der Bewertung festhalten
  data.films[k] = { ...r.item, note: r.note, feeling: r.feeling, comment: r.comment.trim(), dims: r.dims, rewatch: r.rewatch, seen: data.films[k]?.seen || new Date().toISOString().slice(0, 10), ts: stamp(), ...(pred ? { pred } : {}) };
  if (data.watch[k]) { delete data.watch[k]; data.tomb['watch:' + k] = stamp(); }
  delete data.tomb['films:' + k];
  save(); vib(r.note >= 9 ? 'success' : 'light');
  closePage();
  if (r.note >= 9) confetti();
  setTimeout(checkWeekDone, 600);
  toast(!old && pred ? `Gespeichert. Mein Tipp war ${fmtNum(pred.p)}${Math.abs(pred.p - r.note) <= 1 ? ' – getroffen 🎯' : ' – daraus lerne ich'}` : `„${r.item.title}“ gespeichert – Vorschläge werden angepasst`);
  refresh();
}

/* ════════════ Meine Filme & Serien ════════════ */
let mineMode = 'listen', mineSort = 'note', mineFilter = '', mineKind = 'alle';
function renderMine(el) {
  const all = Object.values(data.films);
  if (!all.length && !Object.keys(data.progress).length) { el.innerHTML = `<div class="empty big">Noch nichts bewertet.<br><button class="btn primary" data-go="suche">🔍 Ersten Film oder Serie eintragen</button><br><button class="btn" data-nf="open">📥 Netflix-Verlauf importieren</button></div>`; return; }
  const films = all.filter(f => mineKind === 'alle' || (f.kind || 'movie') === mineKind);
  const prof = myTaste().profile;
  const favG = Object.entries(prof.genre).filter(([g]) => prof.genreCount[g] >= 2).sort((a, b) => b[1] - a[1])[0];
  el.innerHTML = `
    <div class="stats">
      <div><b>${all.filter(f => f.kind !== 'tv').length} / ${all.filter(f => f.kind === 'tv').length}</b><span>Filme / Serien</span></div>
      <div><b>${fmtNum(Math.round(prof.avg * 10) / 10)}</b><span>Ø Note</span></div>
      <div><b>${favG ? esc(GENRES[favG[0]] || '–') : '–'}</b><span>Lieblingsgenre</span></div>
    </div>
    ${mineTools()}
    <div class="segtabs">${[['listen', 'Listen'], ['alle', 'Alle'], ['geschmack', 'Geschmack']].map(([k, l]) => `<button class="${mineMode === k ? 'on' : ''}" data-mine="${k}">${l}</button>`).join('')}</div>
    ${mineMode !== 'geschmack' ? kindSeg(mineKind, 'minekind') : ''}
    <div id="minebody"></div>`;
  const box = $('#minebody', el);
  if (mineMode === 'listen') {
    // Jeder Titel steht in genau EINER Kategorie (seine stärkste Eigenschaft); Lieblinge/Nochmal/Flops sind Filter-Knöpfe
    const sub = Object.fromEntries(films.map(f => [f.key, f]));
    const lists = uniqueCategoryLists(sub);
    const quick = [['top', '🏆', 'Lieblinge', films.filter(f => f.note >= 8).length], ['rewatch', '🔁', 'Nochmal', films.filter(f => f.rewatch === 'ja').length], ['flop', '👎', 'Flops', films.filter(f => f.note <= 4).length]].filter(x => x[3]);
    box.innerHTML = watchingRow()
      + (quick.length ? `<div class="quick-lists">${quick.map(([k, i, l, n]) => `<button class="ql" data-list="${k}"><span>${i}</span><b>${l}</b><span class="muted">${n}</span></button>`).join('')}</div>` : '')
      + (lists.map(l => `<div class="list-sec"><button class="list-head" data-list="${l.key}"><span>${l.icon} ${esc(l.label)} <span class="muted">${l.items.length}</span></span><span class="muted">alle ›</span></button>
      <div class="hscroll">${l.items.slice(0, 15).map(f => miniPoster(f)).join('')}</div></div>`).join('') || '<div class="empty">Hier ist noch nichts.</div>')
      + `<p class="muted small center">Jeder Titel steht nur einmal – in der Kategorie, die am stärksten auf ihn zutrifft (deine Kurz-Abfrage, sonst das Genre).</p>`;
  } else if (mineMode === 'alle') {
    const sorters = { note: (a, b) => b.note - a.note || b.ts - a.ts, neu: (a, b) => b.ts - a.ts, titel: (a, b) => a.title.localeCompare(b.title, 'de') };
    const listHtml = () => { const q = mineFilter.toLowerCase(); return films.filter(f => !q || f.title.toLowerCase().includes(q)).sort(sorters[mineSort]).map(f => itemRow(f)).join(''); };
    box.innerHTML = `<div class="tools"><input id="mf" class="input" placeholder="Filtern …" value="${esc(mineFilter)}"><select id="ms" class="input">${[['note', 'Nach Note'], ['neu', 'Zuletzt'], ['titel', 'A–Z']].map(([k, l]) => `<option value="${k}" ${mineSort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div id="mlist">${listHtml()}</div>`;
    $('#mf', box).addEventListener('input', e => { mineFilter = e.target.value; $('#mlist').innerHTML = listHtml(); });
    $('#ms', box).addEventListener('change', e => { mineSort = e.target.value; render(); });
  } else {
    const dims = DIMS.map(d => ({ ...d, v: prof.dim[d.key] || 0 })).sort((a, b) => b.v - a.v);
    const genres = Object.entries(prof.genre).filter(([g]) => GENRES[g]).sort((a, b) => b[1] - a[1]);
    const bar = (label, v, extra = '') => `<div class="tbar"><span class="tl">${label}</span><span class="tt"><span class="tf ${v < 0 ? 'neg' : ''}" style="${v < 0 ? 'right:50%' : 'left:50%'};width:${Math.abs(v) * 50}%"></span></span>${extra}</div>`;
    box.innerHTML = `<div class="card"><h3 class="sec">Was dir gefällt</h3><p class="muted small">Rechts = hebt deine Note, links = senkt sie. Aus deinen Noten und der Kurz-Abfrage berechnet.</p>
      ${prof.count < 3 ? '<p class="hint">Ab 3 Bewertungen wird das aussagekräftig.</p>' : ''}
      ${dims.map(d => bar(`${d.icon} ${d.label}`, d.v)).join('')}</div>
      ${favCard()}
      ${hitCard()}
      ${tasteExtras()}
      <div class="card"><h3 class="sec">Genres</h3>${genres.map(([g, v]) => bar(esc(GENRES[g]), v, `<span class="muted small">${prof.genreCount[g]}</span>`)).join('') || '<p class="muted">Noch keine Daten.</p>'}</div>`;
  }
}
function openList(key) {
  const films = Object.values(data.films).filter(f => mineKind === 'alle' || (f.kind || 'movie') === mineKind);
  let l;
  if (key === 'top') l = { icon: '🏆', label: 'Lieblinge (8+)', items: films.filter(f => f.note >= 8).sort((a, b) => b.note - a.note) };
  else if (key === 'rewatch') l = { icon: '🔁', label: 'Nochmal schauen', items: films.filter(f => f.rewatch === 'ja').sort((a, b) => b.note - a.note) };
  else if (key === 'flop') l = { icon: '👎', label: 'Flops (bis 4)', items: films.filter(f => f.note <= 4).sort((a, b) => a.note - b.note) };
  else l = uniqueCategoryLists(Object.fromEntries(films.map(f => [f.key, f]))).find(x => x.key === key);
  if (!l) return;
  const p = openPage(`${l.icon} ${l.label}`);
  p.body.innerHTML = l.items.map(f => itemRow(f)).join('')
    + (DIMS.some(d => d.key === key) ? `<button class="btn primary wide" data-act="reclist" data-cat="${key}">✨ Mehr davon: Vorschläge „${esc(l.label)}“</button>` : '');
}

/* ════════════ Merkliste ════════════ */
// Merkliste: Priorität (▶ Als Nächstes / ⏳ Irgendwann / 🎬 Im Kino) + Sortierung; lange Gemerktes zum Aufräumen
const PRIOS = [{ key: 'next', icon: '▶', label: 'Als Nächstes' }, { key: 'later', icon: '⏳', label: 'Irgendwann' }, { key: 'kino', icon: '🎬', label: 'Im Kino schauen' }];
let watchSort = 'prio';
function renderWatch(el) {
  const list = Object.values(data.watch);
  if (!list.length) { el.innerHTML = `<div class="empty big">Deine Merkliste ist leer.<br><span class="small">Tippe bei Vorschlägen, Trends oder in der Suche auf 🔖 Merken – oder halte ein Poster gedrückt.</span></div>`; return; }
  el.innerHTML = skeleton(Math.min(3, list.length));
  Promise.all(list.map(f => getAvail(f.key))).then(avs => {
    if (view !== 'merk') return;
    const { profile, table } = myTaste(), showMatch = Object.keys(data.films).length >= 3;
    const items = list.map((f, i) => ({ f, av: avs[i], sc: rateCand(f, profile, table) }));
    const card = ({ f, av, sc }) => `<div class="rec card" data-open="${f.key}">${posterImg(f)}
      <div class="rec-main"><div class="rec-top">${showMatch ? `<span class="match ${sc.match >= 75 ? 'hi' : sc.match >= 55 ? 'mid' : ''}">${sc.match} %</span>` : ''}<span class="tmdb">★ ${fmtNum(f.vote)}</span></div>
        <div class="ftitle">${esc(f.title)}</div><div class="muted small">${esc(metaLine(f))} · gemerkt ${new Date(f.added || f.ts).toLocaleDateString('de-DE')}</div>
        <div class="avail">${availBadge(av)}</div>${leavingBadge(f.key)}
        <div class="prio-row">${PRIOS.map(p => `<button class="prio ${(f.prio || 'later') === p.key ? 'on' : ''}" data-prio="${p.key}" data-key="${f.key}" title="${p.label}">${p.icon}</button>`).join('')}
          <button class="mini" data-act="rate" data-key="${f.key}">✔ Gesehen</button><button class="mini ghost" data-act="unwatch" data-key="${f.key}" aria-label="Entfernen">✕</button></div>
      </div></div>`;
    const avFirst = (a, b) => (b.av?.mine.length ? 1 : 0) - (a.av?.mine.length ? 1 : 0);
    const sorters = { prio: (a, b) => avFirst(a, b) || b.sc.match - a.sc.match, passung: (a, b) => b.sc.match - a.sc.match, neu: (a, b) => (b.f.added || b.f.ts) - (a.f.added || a.f.ts), alt: (a, b) => (a.f.added || a.f.ts) - (b.f.added || b.f.ts) };
    const stale = list.filter(f => Date.now() - (f.added || f.ts) > 182 * 864e5);
    let html = `<div class="segtabs">${[['prio', 'Priorität'], ['passung', 'Passung'], ['neu', 'Neueste'], ['alt', 'Älteste']].map(([k, l]) => `<button class="${watchSort === k ? 'on' : ''}" data-wsort="${k}">${l}</button>`).join('')}</div>`
      + (stale.length ? `<button class="card stale" data-tool="stale">🧹 ${stale.length} Titel stehen seit über einem halben Jahr drauf – willst du die noch sehen?</button>` : '');
    if (watchSort === 'prio') {
      for (const p of PRIOS) {
        const g = items.filter(x => (x.f.prio || 'later') === p.key).sort(sorters.prio);
        if (g.length) html += `<h3 class="sec">${p.icon} ${p.label} (${g.length})</h3>${g.map(card).join('')}`;
      }
    } else html += items.sort(sorters[watchSort]).map(card).join('');
    el.innerHTML = html;
  });
}

/* ════════════ Einstellungen ════════════ */
function openSettings() { const p = openPage('Einstellungen'); p.settings = true; renderSettings(p); }
function renderSettings(p) {
  const mine = new Set(settings.myServices);
  const tile = s => `<button class="pchk ${mine.has(s.key) ? 'on' : ''}" data-svc="${s.key}">${svcLogo(s) || '<span class="slogo ph"></span>'}<span>${esc(s.name)}</span><b>${mine.has(s.key) ? '✓' : '+'}</b></button>`;
  p.body.innerHTML = `<div class="settings">
    <div class="card"><h3 class="sec">Meine Streamingdienste</h3>
      <p class="small muted">Nur diese zählen bei „✓ Kannst du schauen“. Leihen/Kaufen und Amazon-Zusatzkanäle zählen nicht; YouTube nur, wenn es dort gratis läuft. Antippen zum Entfernen.</p>
      <div class="provgrid">${SERVICES.filter(s => mine.has(s.key)).map(tile).join('')}</div>
      <details class="more"><summary>Weitere Dienste hinzufügen</summary><div class="provgrid">${SERVICES.filter(s => !mine.has(s.key)).map(tile).join('')}</div></details>
    </div>
    ${settingsExtras()}
    <div class="card"><h3 class="sec">Filmdatenbank (TMDB)</h3>
      <p class="small muted">${settings.apiKey ? 'Schlüssel ist eingetragen ✓' : 'Noch kein Schlüssel eingetragen.'}</p>
      ${settings.apiKey ? `<div class="secret"><code id="keyShow">••••••••••••</code><button class="mini" data-act="showkey">👁 Anzeigen</button><button class="mini" data-act="copykey">Kopieren</button></div>` : ''}
      <input id="setKey" class="input" placeholder="${settings.apiKey ? 'Neuen Schlüssel einfügen' : 'TMDB-Schlüssel einfügen'}" autocomplete="off" spellcheck="false">
      <button class="btn" data-act="setkey">Speichern & testen</button>
      <label class="lbl">Land für Streaming-Angebote
        <select id="region" class="input">${[['DE', 'Deutschland'], ['AT', 'Österreich'], ['CH', 'Schweiz']].map(([k, l]) => `<option value="${k}" ${settings.region === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <div class="card"><h3 class="sec">Geräte-Sync (GitHub)</h3>
      <p class="small muted">Bewertungen zwischen Handy, Mac und PC abgleichen (Branch „${esc(syncCfg.branch)}“). Derselbe Token wie bei Obiter geht.</p>
      <p class="small">Status: <span data-syncstate>${esc(syncLabel())}</span></p>
      <p class="small">Ziel: <code>${esc(syncCfg.owner && syncCfg.repo ? `${syncCfg.owner}/${syncCfg.repo} → ${syncCfg.path}` : 'nicht eingerichtet')}</code></p>
      ${!/\.github\.io$/.test(location.hostname) && syncCfg.repo && syncCfg.repo !== 'ClaudeWorkspace' ? `<p class="small warn">⚠️ Dieses Gerät speichert gerade im Freunde-Speicher statt in deinem Workspace. Für dich ist der Workspace richtig (so sehen Handy und Mac dieselben Daten).</p><button class="btn" data-act="syncreset">↩︎ Zurück auf meinen Workspace</button>` : ''}
      ${syncCfg.token ? `<div class="secret"><code id="tokShow">••••••••••••</code><button class="mini" data-act="showtok">👁 Anzeigen</button><button class="mini" data-act="copytok">Kopieren</button></div>` : ''}
      <input id="tok" class="input" placeholder="${syncCfg.token ? 'Neuen Token einfügen' : 'GitHub-Token (github_pat_…)'}" autocomplete="off" spellcheck="false">
      <div class="row2"><button class="btn" data-act="settok">Token speichern</button><button class="btn primary" data-act="syncnow" ${syncReady() ? '' : 'disabled'}>Jetzt synchronisieren</button></div>
    </div>
    <div class="card"><h3 class="sec">Daten</h3>
      <div class="row2"><button class="btn" data-tool="export">📤 Export & Sicherung</button><label class="btn">Importieren<input type="file" id="imp" accept=".json,application/json" hidden></label></div>
      <p class="small muted">${Object.keys(data.films).length} bewertet, ${Object.keys(data.watch).length} auf der Merkliste, ${Object.keys(data.hidden).length} ausgeblendet${Object.keys(data.hidden).length ? ` · <a href="#" data-act="unhide">zurücksetzen</a>` : ''}.</p>
    </div>
    <p class="small muted center">Film-, Serien- und Bilddaten: TMDB. Diese App nutzt die TMDB-API, ist aber weder von TMDB unterstützt noch zertifiziert. Streaming-Angaben: JustWatch. Trailer: YouTube.</p>
  </div>`;
  bindSettingsExtras(p);
  $('#region', p.body).addEventListener('change', e => { settings.region = e.target.value; saveSettings(); tmdbCache.clear(); availCache.clear(); recState.sig = ''; trendState.sig = ''; renderSettings(p); });
  $('#imp', p.body).addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const d = JSON.parse(await file.text()); if (!d.films) throw new Error('keine Kinokompass-Sicherung'); replaceData(mergeData(data, d)); save(); toast('Import zusammengeführt ✓'); renderSettings(p); }
    catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
  });
}
function exportData() {
  const json = JSON.stringify(data, null, 1);
  const name = `kinokompass-${new Date().toISOString().slice(0, 10)}.json`;
  if (isNative() && navigator.share) { navigator.share({ title: name, text: json }).catch(() => { }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function copyText(t, what) { try { await navigator.clipboard.writeText(t); toast(what + ' kopiert'); } catch (_) { toast('Kopieren nicht möglich – bitte „Anzeigen“ und abschreiben'); } }

/* ════════════ Merken ════════════ */
function setWatch(key, on) {
  const base = lookup(key); if (!base) return;
  if (on) { data.watch[key] = { ...baseOf(base), ts: stamp(), added: stamp() }; delete data.tomb['watch:' + key]; }
  else { delete data.watch[key]; data.tomb['watch:' + key] = stamp(); }
  save(); vib();
}
// Nach Änderungen: offene Detailseite und die Ansicht darunter auffrischen
function refresh() { const p = pages.at(-1); if (p?.item) renderDetail(p); if (!pages.length) render(); }

/* ════════════ Klicks (ein Verteiler für alles) ════════════ */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-xact],[data-prio],[data-wsort],[data-act],[data-go],[data-open],[data-rewatch],[data-recfilter],[data-reckind],[data-trendkind],[data-searchkind],[data-minekind],[data-feel],[data-note],[data-dim],[data-mine],[data-list],[data-svc]');
  if (!t || t.dataset.xact) return; // [data-xact] → extras.js
  const page = pages.at(-1);
  if (t.dataset.go) { closeAllPages(); return go(t.dataset.go); }
  if (t.dataset.prio) { const w = data.watch[t.dataset.key]; if (w) { w.added = w.added || w.ts; w.prio = t.dataset.prio; w.ts = stamp(); save(); vib(); render(); } return; } // ts = Änderungszeit (Sync), added = gemerkt am
  if (t.dataset.wsort) { watchSort = t.dataset.wsort; return render(); }
  if (t.dataset.recfilter) { recFilter = t.dataset.recfilter; return render(); }
  if (t.dataset.reckind) { recKind = t.dataset.reckind; return render(); }
  if (t.dataset.trendkind) { trendKind = t.dataset.trendkind; return render(); }
  if (t.dataset.searchkind) { searchKind = t.dataset.searchkind; document.querySelectorAll('[data-searchkind]').forEach(b => b.classList.toggle('on', b === t)); return runSearch(); }
  if (t.dataset.minekind) { mineKind = t.dataset.minekind; return render(); }
  if (t.dataset.mine) { mineMode = t.dataset.mine; return render(); }
  if (t.dataset.list) return openList(t.dataset.list);
  if (t.dataset.svc) {
    const k = t.dataset.svc, i = settings.myServices.indexOf(k);
    if (i >= 0) settings.myServices.splice(i, 1); else settings.myServices.push(k);
    saveSettings(); vib(); recState.sig = ''; trendState.sig = ''; return renderSettings(page);
  }
  if (page?.rate) {
    const r = page.rate;
    if (t.dataset.feel) { r.feeling = t.dataset.feel; if (!r.note) r.note = FEEL_NOTE[r.feeling]; vib(); return renderRate(page); }
    if (t.dataset.note) { r.note = +t.dataset.note; vib(); return renderRate(page); }
    if (t.dataset.rewatch) { r.rewatch = r.rewatch === t.dataset.rewatch ? '' : t.dataset.rewatch; vib(); return renderRate(page); }
    if (t.dataset.dim) { r.dims[t.dataset.dim] = +t.dataset.val; t.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); vib(); return; }
    if (t.dataset.act === 'rate-next') { r.step = 2; renderRate(page); page.body.scrollTop = 0; return; }
    if (t.dataset.act === 'rate-back') { r.step = 1; return renderRate(page); }
    if (t.dataset.act === 'rate-save') return saveRating(page);
  }
  const key = t.dataset.key;
  switch (t.dataset.act) {
    case 'rate': return openRate(key);
    case 'watch': setWatch(key, true); dropRec(key); toast('🔖 Auf die Merkliste gesetzt', () => { setWatch(key, false); refresh(); }); return refresh();
    case 'unwatch': setWatch(key, false); return refresh();
    case 'hide': return hideRec(key);
    case 'unhide': e.preventDefault(); Object.keys(data.hidden).forEach(k => { setHidden(k, false); dropVote(k); }); save(); recState.sig = ''; return renderSettings(page);
    case 'delete': {
      const old = data.films[key]; delete data.films[key]; data.tomb['films:' + key] = stamp(); save();
      toast('Bewertung gelöscht', () => { data.films[key] = { ...old, ts: stamp() }; delete data.tomb['films:' + key]; save(); refresh(); });
      return refresh();
    }
    case 'trailer': return openTrailer(key);
    case 'trailer-pick': page.trailer.i = +t.dataset.i; page.trailer.bad.delete(page.trailer.i); renderTrailer(page); if (!page.trailer.embed) openExternal(ytUrl(page.trailer.d.trailers[page.trailer.i].key)); return;
    case 'play': return openService(key, t.dataset.svcKey);
    case 'shuffle': return shuffleRecs();
    case 'more': recCount += 20; if (unseenRecs() < 60) growRecs(); return render();
    case 'retry': recState.sig = ''; trendState.sig = ''; tmdbCache.clear(); availCache.clear(); if (view === 'suche') return runSearch(); return render();
    case 'savekey': { const v = $('#keyIn')?.value || ''; if (v.trim() && await testAndSaveKey(v)) render(); return; }
    case 'setkey': { const v = $('#setKey')?.value || ''; if (v.trim() && await testAndSaveKey(v)) { renderSettings(page); render(); } return; }
    case 'showkey': { const c = $('#keyShow'); c.textContent = c.textContent.startsWith('•') ? settings.apiKey : '••••••••••••'; return; }
    case 'copykey': return copyText(settings.apiKey, 'TMDB-Schlüssel');
    case 'showtok': { await tokenReady; const c = $('#tokShow'); c.textContent = c.textContent.startsWith('•') ? syncCfg.token : '••••••••••••'; return; }
    case 'copytok': await tokenReady; return copyText(syncCfg.token, 'GitHub-Token');
    case 'settok': { const v = $('#tok')?.value || ''; if (!v.trim()) return; await setToken(v); toast('Token gespeichert'); renderSettings(page); syncNow(); return; }
    case 'syncnow': if (await syncNow()) toast('Synchronisiert ✓'); return;
    case 'syncreset': {
      if (!confirm('Sync wieder auf deinen Workspace (Brownyay/ClaudeWorkspace) umstellen? Deine Bewertungen auf diesem Gerät werden dort zusammengeführt. Den Workspace-Token musst du danach ggf. neu eintragen.')) return;
      let prev = null; try { prev = JSON.parse(localStorage.getItem('kino.sync.prev')); } catch (_) { }
      Object.assign(syncCfg, { owner: 'Brownyay', repo: 'ClaudeWorkspace', branch: 'kinokompass', path: 'kinokompass/filme.json', last: 0 });
      // alten Workspace-Token wiederherstellen; der Freunde-Token passt nicht zum Workspace
      if (prev?.token) await setToken(prev.token); else if (typeof frToken !== 'undefined' && syncCfg.token === frToken) await setToken('');
      localStorage.removeItem('kino.sync.prev');
      saveSyncCfg(); renderSettings(page); if (syncReady()) { await syncNow(); toast('↩︎ Zurück im Workspace – zusammengeführt ✓'); } else toast('Bitte jetzt deinen Workspace-Token eintragen (github_pat_… für ClaudeWorkspace)');
      return;
    }
    case 'export': return exportData();
    case 'reclist': recFilter = t.dataset.cat; closeAllPages(); return go('fuerdich');
    case 'settings': return openSettings();
  }
  if (t.dataset.open) return openItem(t.dataset.open);
});

/* ─── Start ─── */
function loadBasics() {
  if (!settings.apiKey) return;
  loadProviderLogos().then(() => { if (!pages.length) render(); }).catch(() => { });
  trending('all').then(l => { remember(l).forEach(m => trendKeys.add(m.key)); }).catch(() => { });
}
function boot() {
  $('#tabs').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button data-go="${k}"><span class="ti">${v.icon}</span><span>${v.label}</span></button>`).join('');
  if (isNative()) document.documentElement.dataset.platform = 'android';
  const App = window.Capacitor?.Plugins?.App;
  App?.addListener('backButton', () => { if (closePage()) return; if (view !== 'fuerdich') return go('fuerdich'); App.exitApp(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePage(); });
  applyTheme();
  render();
  runSplash();
  loadBasics();
  tokenReady.then(() => syncNow(true));
  extrasBoot();
  profilesBoot();
  friendsBoot();
  toolsBoot();
  pwaBoot();
}
document.addEventListener('DOMContentLoaded', boot); // alle Skripte (auch extras.js) sind dann geladen
