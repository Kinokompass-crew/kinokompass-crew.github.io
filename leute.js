'use strict';
/* ════════════ Kinokompass – Lieblingsleute, Feinschliff & Trefferquote ════════════
   data.people = { <TMDB-ID>: { id, name, photo, ts } } – je Profil, wird mitsynchronisiert (Löschmarke „people:<id>“).
   Alle Titel der Lieblingsleute werden geladen (kino.favcred, 7 Tage) → eigene Kandidaten + deutlicher Bonus.
   Feinschliff: für die besten Kandidaten Themen und Besetzung nachladen (cfeats) und damit neu bewerten.
   Trefferquote: hitStats() (logic.js) rechnet jede Note so nach, als wäre sie noch nicht vergeben. */

/* ─── Lieblingsleute ─── */
const FAV_IDEAS = ["Elyas M'Barek", 'Karoline Herfurth', 'Christoph Maria Herbst', 'Sebastian Fitzek', 'Florian David Fitz', 'Matthias Schweighöfer', 'Jella Haase', 'Frederick Lau', 'Nora Tschirner', 'Moritz Bleibtreu', 'Til Schweiger', 'Wotan Wilke Möhring'];
const FAV_JOBS = /^(Director|Creator|Writer|Screenplay|Novel|Book|Author|Story|Original Story|Characters|Original Concept)$/;
const favPeople = () => Object.values(data.people || {});
const isFav = id => !!data.people?.[id];
let favCred = load('kino.favcred', {});
let favCache = { sig: '', map: new Map(), list: [] };
// Titel → Namen der Lieblingsleute, die dabei sind
function favIndex() {
  const ppl = favPeople(), sig = ppl.map(p => p.id + ':' + (favCred[p.id]?.t || 0)).join();
  if (favCache.sig === sig) return favCache;
  const map = new Map(), titles = new Map();
  for (const p of ppl) for (const m of favCred[p.id]?.l || []) { map.set(m.key, [...(map.get(m.key) || []), p.name]); titles.set(m.key, m); }
  return favCache = { sig, map, list: [...titles.values()] };
}
async function loadFavCredits() {
  const todo = favPeople().filter(p => !(Date.now() - (favCred[p.id]?.t || 0) < 7 * 864e5)); if (!todo.length) return;
  const today = new Date().toISOString().slice(0, 10);
  await pool(todo, 4, async p => {
    try {
      const m = await tmdb(`/person/${p.id}/combined_credits`), l = new Map();
      const cast = (m.cast || []).filter(c => !/\b(self|himself|herself|selbst)\b/i.test(c.character || ''));
      for (const c of [...cast, ...(m.crew || []).filter(c => FAV_JOBS.test(c.job || ''))]) {
        const date = c.release_date || c.first_air_date || '';
        if (!date || date > today || (c.vote_count || 0) < 5 || (c.genre_ids || []).some(g => g === 10763 || g === 10767)) continue; // Nachrichten, Talkshows
        const s = slim(c, c.media_type); l.set(s.key, { ...baseOf(s), backdrop: s.backdrop, lang: s.lang });
      }
      favCred[p.id] = { t: Date.now(), l: [...l.values()] };
    } catch (_) { }
  });
  for (const id in favCred) if (!isFav(id) && Date.now() - favCred[id].t > 30 * 864e5) delete favCred[id];
  try { localStorage.setItem('kino.favcred', JSON.stringify(favCred)); } catch (_) { }
}
function setFav(p, on) {
  data.people = data.people || {};
  if (on) { data.people[p.id] = { id: p.id, name: p.name, photo: p.photo || '', ts: stamp() }; delete data.tomb['people:' + p.id]; }
  else { delete data.people[p.id]; data.tomb['people:' + p.id] = stamp(); }
  recState.fav = true; favRow.sig = ''; save(); vib();
}
async function addFavByName(names) {
  const got = [];
  for (const n of names) {
    try { const x = (await tmdb('/search/person', { query: n })).results?.[0]; if (x) { setFav({ id: x.id, name: x.name, photo: x.profile_path }, true); got.push(x.name); } } catch (_) { }
  }
  toast(got.length ? `⭐ ${got.join(', ')} – Vorschläge werden angepasst` : 'Nicht gefunden – prüf deine Internetverbindung');
  favChanged();
}
const favIdeas = () => { const have = new Set(favPeople().map(p => p.name.toLowerCase())); return FAV_IDEAS.filter(n => !have.has(n.toLowerCase())); };
const favChips = n => favIdeas().slice(0, n).map(x => `<button class="chip" data-fav-name="${esc(x)}">+ ${esc(x)}</button>`).join('');
const favTags = () => favPeople().sort((a, b) => a.name.localeCompare(b.name, 'de')).map(p => `<span class="tag like"><a href="#" data-person="${p.id}">${esc(p.name)}</a> <button data-fav-off="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button></span>`).join('');
function favCard() { // „Meine → Geschmack“
  return `<div class="card"><h3 class="sec">⭐ Lieblingsleute</h3>${favPeople().length ? `<div class="fav-list">${favTags()}</div>` : '<p class="muted small">Noch niemand ausgewählt.</p>'}<button class="btn wide" data-fav-page>Lieblingsleute auswählen</button></div>`;
}
// Eigene Seite: Namen suchen, Ideen antippen, entfernen. Erreichbar über Startseite, „Meine“, Einstellungen.
function openFavs() {
  const p = openPage('⭐ Lieblingsleute'); p.favs = true;
  p.body.innerHTML = `<p class="muted small">Filme und Serien mit diesen Leuten werden dir bevorzugt vorgeschlagen.</p>
    <input id="favQ" class="input" type="search" placeholder="Name eingeben, z. B. Karoline Herfurth" autocomplete="off" enterkeyhint="search"><div id="favHits"></div><div id="favBody"></div>`;
  let timer = 0, seq = 0;
  $('#favQ', p.body).addEventListener('input', e => {
    clearTimeout(timer); const q = e.target.value.trim(), box = $('#favHits', p.body), n = ++seq; if (q.length < 2) { box.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      let l = null; try { l = ((await tmdb('/search/person', { query: q })).results || []).slice(0, 6); } catch (_) { }
      if (n !== seq) return;
      p.hits = l || []; box.innerHTML = !l ? '<p class="muted small">Keine Verbindung zur Filmdatenbank.</p>' : l.length ? l.map(x => `<div class="card fav-hit">${x.profile_path ? `<img src="${poster(x.profile_path, 'w185')}" alt="">` : '<span class="castph">👤</span>'}<div><b>${esc(x.name)}</b><div class="muted small">${esc((x.known_for || []).map(k => k.title || k.name).filter(Boolean).slice(0, 2).join(', '))}</div></div><button class="btn ${isFav(x.id) ? 'on' : 'primary'}" data-fav-hit="${x.id}">${isFav(x.id) ? '✓ Dabei' : '+ Auswählen'}</button></div>`).join('') : '<p class="muted small">Niemanden gefunden.</p>';
    }, 300);
  });
  renderFavs(p);
}
function renderFavs(p) {
  $('#favBody', p.body).innerHTML = `${favPeople().length ? `<h3 class="sec">Deine Auswahl</h3><div class="fav-list">${favTags()}</div>` : ''}<h3 class="sec">Antippen zum Auswählen</h3><div class="fav-ideas">${favChips(12)}</div>`;
}
const favChanged = () => { const p = pages.at(-1); if (p?.favs) renderFavs(p); render(); };
// Leiste „Mit deinen Lieblingsleuten“ – nur, was du noch nicht kennst und schauen kannst
let favRow = { sig: '', mix: null, html: '' };
function favStrip(box) {
  if (!box) return;
  if (!favPeople().length) { box.innerHTML = `<div class="card"><h3 class="sec">⭐ Wen siehst du gern?</h3><p class="muted small">Tipp Leute an, deren Filme du öfter sehen willst.</p><div class="fav-ideas">${favChips(6)}</div><button class="btn primary wide" data-fav-page>🔍 Andere suchen</button></div>`; return; }
  const sig = [profiles.current, favPeople().map(p => p.id), Object.keys(data.films).length, Object.keys(data.watch).length, Object.keys(data.hidden).length, settings.onlyMine].join('|');
  if (favRow.sig === sig && favRow.mix === stripMix) { box.innerHTML = favRow.html; return; } // gleicher Stand → nichts springt
  const mix = stripMix;
  loadFavCredits().then(async () => {
    const { map, list } = favIndex(), { profile, table } = myTaste();
    const l = list.filter(m => !skipRec(m.key) && !isBlocked(m)).map(m => rateCand(m, profile, table)).sort((a, b) => b.match - a.match).slice(0, 60);
    const av = settings.onlyMine ? await Promise.all(l.map(m => getAvail(m.key))) : null;
    const ok = l.filter((m, i) => !av || av[i]?.mine.length); if (!box.isConnected) return;
    const show = sampleBy(ok, 16, m => Math.max(1, m.match - 40)).sort((a, b) => b.match - a.match);
    remember(show);
    const none = ok.length ? '' : '<p class="muted small">Gerade läuft nichts Neues mit ihnen bei deinen Diensten.</p>';
    favRow = { sig, mix, html: `<div class="recs-head"><h3 class="sec">⭐ Mit deinen Lieblingsleuten</h3><button class="mini" data-fav-page>Bearbeiten</button></div><div class="hscroll">${show.map(m => miniPoster(m).replace(/<div class="mp-k">.*?<\/div>/, `<div class="mp-k">${esc(map.get(m.key)[0])}</div>`)).join('')}</div>${none}` };
    box.innerHTML = favRow.html;
  }).catch(() => { });
}

/* ─── Feinschliff: Prozentzahl mit Themen, Besetzung und Lieblingsleuten ─── */
const CF_KEY = 'kino.cfeats';
let cfeats = load(CF_KEY, {}), cfTimer = 0;
const featsOf = key => feats[key] || cfeats[key];
function keepFeats(key, fe) {
  if (feats[key]) return; cfeats[key] = fe;
  clearTimeout(cfTimer); cfTimer = setTimeout(() => {
    const k = Object.keys(cfeats); k.slice(0, Math.max(0, k.length - 500)).forEach(x => delete cfeats[x]);
    try { localStorage.setItem(CF_KEY, JSON.stringify(cfeats)); } catch (_) { }
  }, 800);
}
// Für die besten Kandidaten nachladen; wartet höchstens `budget` ms, der Rest kommt der nächsten Runde zugute
function refineFeats(list, budget = 3500, n = 60) {
  const sh = shownNow(), todo = list.filter(c => !featsOf(c.key) && !isResting(sh[c.key])).slice(0, n); if (!todo.length) return Promise.resolve();
  return Promise.race([pool(todo, 6, c => loadFeats(c.key).then(fe => keepFeats(c.key, fe)).catch(() => { })), new Promise(r => setTimeout(r, budget))]);
}
let fpMemo = { d: null, t: 0, v: null };
function fpNow() {
  if (fpMemo.d !== data || Date.now() - fpMemo.t > 1500) fpMemo = { d: data, t: Date.now(), v: featureProfile(data.films, feats) };
  return fpMemo.v;
}
const groupsOf = c => [c.kind || 'movie', ...(c.genres || []).map(g => 'g' + g), ...((c.lang || featsOf(c.key)?.l) === 'de' ? ['de'] : [])];
// Prozent ohne Selbstkorrektur (raw); forNote = ohne Lieblingsleute-Bonus, daraus wird der Notentipp – auch für die Trefferquote, dort mit einem Profil ohne den Titel selbst
function rawScore(c, profile, table, fp) {
  const fe = featsOf(c.key), favs = favIndex().map.get(c.key) || [];
  const s = scoreCandidate({ ...c, kws: fe?.k.map(x => x[1]) }, profile.byKind?.[c.kind || 'movie'] || profile, table);
  let { bonus, taste, best } = fineBonus(fe, fp, favs);
  if (!fe && c.tags?.length) { // Besetzung noch nicht geladen: Fundstelle zählt
    const b = Math.min(8, c.tags.reduce((a, t) => a + t.w * 6, 0)); bonus += b; taste += b;
    if (!best) { const t = [...c.tags].sort((a, b) => b.w - a.w)[0]; best = { type: t.t, name: t.name }; }
  }
  const why = !best ? '' : best.type === 'fav' ? `⭐ mit ${best.name}` : best.type === 'p' ? `mit ${best.name}` : (best.name.toLowerCase() in KW_TONE) ? `${kwName(best.name)} – das magst du` : `Thema „${kwName(best.name)}“ magst du`;
  return { ...s, raw: clamp(Math.round(s.match + bonus), 1, 99), forNote: clamp(s.match + taste, 1, 99), reasons: [why, ...s.reasons].filter(Boolean).slice(0, 2) };
}
function rateCand(c, profile, table) {
  const s = rawScore(c, profile, table, fpNow()), h = hitsNow();
  return { ...c, ...s, match: h?.on ? clamp(Math.round(s.raw + clamp(biasOf(h.fit, groupsOf(c)) / h.fit.b, -10, 10)), 1, 99) : s.raw };
}

/* ─── Trefferquote ─── */
let hitMemo = { sig: '', v: null };
function hitsNow() {
  const all = Object.values(data.films).filter(f => f.note);
  if (all.length < 5) return null;
  const sig = profiles.current + '|' + all.length + '|' + all.reduce((a, f) => Math.max(a, f.ts || 0), 0) + '|' + fpNow().covered + '|' + favIndex().sig;
  if (hitMemo.sig === sig) return hitMemo.v;
  const list = [...all].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 150);
  // Jeder Titel mit einem Profil ohne ihn selbst – einmal je Mischung aus „alles zusammen“ und „Filme/Serien getrennt“
  const kinds = ['movie', 'tv'].map(k => all.filter(f => (f.kind || 'movie') === k).length), ws = Math.min(...kinds) >= 15 ? SPLIT : [0], rows = ws.map(() => []);
  for (const f of list) {
    const rest = { ...data.films }; delete rest[f.key];
    const p = tasteProfile(rest, Date.now(), data.votes), own = ws.length > 1 ? tasteProfile(onlyKind(rest, f.kind || 'movie'), Date.now(), data.votes) : null, t = genreDimTable(rest), fp = featureProfile(rest, feats);
    ws.forEach((w, i) => rows[i].push({ key: f.key, note: f.note, groups: groupsOf(f), m: rawScore(f, mixProfile(p, own, w), t, fp).forNote }));
  }
  const res = rows.map(hitStats); let bi = 0;
  res.forEach((r, i) => { if (r.errPlain < res[bi].errPlain - (bi ? 0 : 0.02)) bi = i; }); // getrennt nur, wenn es messbar hilft
  hitMemo = { sig, v: { ...res[bi], split: ws[bi], splitTest: ws.length > 1 ? { all: res[0].errPlain, own: Math.min(...res.slice(1).map(r => r.errPlain)) } : null } };
  return hitMemo.v;
}
// Hängt bei Bedarf je ein eigenes Profil für Filme und Serien an (rawScore nimmt das passende)
function splitTaste(profile) {
  const w = hitsNow()?.split; if (!w) return profile;
  const own = k => mixProfile(profile, tasteProfile(onlyKind(data.films, k), Date.now(), data.votes), w);
  return { ...profile, byKind: { movie: own('movie'), tv: own('tv') } };
}
// Mein Tipp für einen Titel, den du noch nicht bewertet hast
function tipFor(item) {
  const h = hitsNow(); if (!h || !item) return null;
  const { profile, table } = myTaste(), r = rateCand(item, profile, table);
  return { m: r.match, p: Math.round(noteOf(h.fit, r.forNote, groupsOf(item), h.on) * 10) / 10 };
}
function tipScore(d, mine) { // Kästchen auf der Filmseite
  if (mine) return mine.pred ? `<div class="score" data-hits><div class="big">${fmtNum(mine.pred.p)}</div><div class="muted small">war mein Tipp ${Math.abs(mine.pred.p - mine.note) <= 1 ? '🎯' : ''}</div></div>` : '';
  if (d.feats && !featsOf(d.key)) keepFeats(d.key, d.feats);
  const t = tipFor(d);
  return t ? `<div class="score" data-hits><div class="big">${t.m} %</div><div class="muted small">passt zu dir · Tipp: ${fmtNum(t.p)}</div></div>` : '';
}
const groupName = g => g === 'movie' ? 'Filme' : g === 'tv' ? 'Serien' : g === 'de' ? 'Deutsche Titel' : GENRES[g.slice(1)] || '';
function hitCard() {
  const h = hitsNow(); if (!h) return '';
  return `<div class="card"><h3 class="sec">🎯 Trefferquote</h3><p>Bei <b>${h.hits} von ${h.n}</b> Titeln liege ich höchstens eine Note daneben.</p><button class="btn wide" data-hits>Genauer ansehen</button></div>`;
}
function openHits() {
  const h = hitsNow(); if (!h) return toast('Dafür brauche ich mindestens 5 Bewertungen');
  const p = openPage('🎯 Trefferquote'), one = v => fmtNum(v.toFixed(1));
  const real = Object.values(data.films).filter(f => f.note && f.pred), realHit = real.filter(f => Math.abs(f.pred.p - f.note) <= 1).length;
  const gs = Object.entries(h.group).filter(([g, x]) => x.n >= 5 && groupName(g)).map(([g, x]) => ({ g, ...x, q: x.hit / x.n })).sort((a, b) => b.q - a.q);
  const miss = [...h.rows].sort((a, b) => Math.abs(b.p - b.note) - Math.abs(a.p - a.note)).filter(r => !r.hit).slice(0, 8);
  p.body.innerHTML = `<div class="card center"><div class="hit-big">${Math.round(h.hits / h.n * 100)} %</div><p>Bei <b>${h.hits} von ${h.n}</b> Titeln liegt mein Tipp höchstens eine Note neben deiner. Im Schnitt sind es ${one(h.err)} Noten.</p>
      <p class="muted small">So gerechnet: Für jeden Titel tue ich so, als hättest du ihn noch nicht bewertet, und tippe dann deine Note.</p></div>
    <div class="card"><h3 class="sec">Echte Tipps</h3>${real.length ? `<p>${realHit} von ${real.length} getroffen, seit ich vor jeder neuen Bewertung tippe.</p>` : '<p class="muted small">Ab jetzt merke ich mir vor jeder neuen Bewertung meinen Tipp. Hier siehst du dann, wie oft er stimmt.</p>'}</div>
    ${gs.length ? `<div class="card"><h3 class="sec">Wo ich gut liege – und wo nicht</h3>${gs.map(x => `<div class="hit-row"><span>${esc(groupName(x.g))}</span><span class="hit-bar"><i style="width:${Math.round(x.q * 100)}%"></i></span><span class="muted small">${x.hit}/${x.n}</span></div>${Math.abs(x.off) >= 0.4 ? `<p class="muted small hit-off">Du bewertest hier im Schnitt ${one(Math.abs(x.off))} ${x.off > 0 ? 'besser' : 'schlechter'}, als ich tippe.</p>` : ''}`).join('')}</div>` : ''}
    <div class="card"><h3 class="sec">Selbstkorrektur</h3><p class="small">${h.on ? `Aktiv: Ich gleiche meine typischen Fehler aus. Das senkt den Fehler von ${fmtNum(h.errPlain.toFixed(2))} auf ${fmtNum(h.errCorr.toFixed(2))} Noten.` : 'Gerade aus: Meine Fehler haben noch kein klares Muster, eine Korrektur würde die Tipps nicht verbessern. Ich prüfe das nach jeder Bewertung neu.'}</p></div>
    <div class="card"><h3 class="sec">Filme und Serien getrennt lernen</h3><p class="small">${!h.splitTest ? 'Dafür brauche ich je 15 bewertete Filme und Serien.' : h.split ? `Aktiv: Dein Geschmack zählt zu ${Math.round(h.split * 100)} % getrennt. Das senkt den Fehler von ${fmtNum(h.splitTest.all.toFixed(2))} auf ${fmtNum(h.splitTest.own.toFixed(2))} Noten.` : `Gerade aus: Getrennt läge ich nicht besser (${fmtNum(h.splitTest.own.toFixed(2))} statt ${fmtNum(h.splitTest.all.toFixed(2))} Noten daneben). Ich prüfe das nach jeder Bewertung neu.`}</p></div>
    ${miss.length ? `<h3 class="sec">Am weitesten daneben</h3>${miss.map(r => { const f = data.films[r.key]; return `<div class="frow card" data-open="${r.key}">${posterImg(f, 'w185')}<div class="frow-main"><div class="ftitle">${esc(f.title)}</div><div class="muted small">${esc(metaLine(f))}</div><div class="frow-meta"><span class="note ${noteClass(f.note)}">Du: ${f.note}</span><span class="tmdb">Tipp: ${one(r.p)}</span></div></div></div>`; }).join('')}` : ''}`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-fav],[data-fav-name],[data-fav-off],[data-fav-page],[data-fav-hit],[data-hits]'); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const d = t.dataset;
  if (d.hits !== undefined) return openHits();
  if (d.favName) { t.disabled = true; return addFavByName([d.favName]); }
  if (d.favPage !== undefined) return openFavs();
  if (d.favHit) {
    const p = pages.at(-1), x = p.hits?.find(h => h.id === +d.favHit); if (!x) return; const on = !isFav(x.id);
    setFav({ id: x.id, name: x.name, photo: x.profile_path }, on); t.textContent = on ? '✓ Dabei' : '+ Auswählen'; t.classList.toggle('primary', !on); t.classList.toggle('on', on); return favChanged();
  }
  if (d.favOff) { const p = data.people[d.favOff]; if (!p) return; setFav(p, false); toast(`${p.name} entfernt`, () => { setFav(p, true); favChanged(); }); return favChanged(); }
  const p = pages.at(-1), m = p?.data?.m; if (!m) return; // Schalter auf der Personen-Seite
  setFav({ id: m.id, name: m.name, photo: m.profile_path }, !isFav(m.id)); toast(isFav(m.id) ? `⭐ ${m.name} – wird bevorzugt vorgeschlagen` : `${m.name} entfernt`); renderPerson(p); render();
}, true);
