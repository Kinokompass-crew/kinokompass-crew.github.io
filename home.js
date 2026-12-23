'use strict';
/* ════════════ Kinokompass – Schneller Start & aufgeräumte Startseite ════════════
   Schneller Start: die letzten Vorschläge (kino.recs.<profil>), Verfügbarkeiten (kino.avail, 24 h) und Trends (kino.trends)
   liegen auf dem Gerät. ensureRecs() zeigt sie sofort – Gezeigtes macht trotzdem Pause, es stehen also andere Titel vorne –
   und sucht nur dann im Hintergrund nach, wenn der Vorrat älter als 12 h, fast leer oder durch neue Noten überholt ist.
   Startseite: Bereiche in settings.home = [[id, an], …], Reihenfolge und Sichtbarkeit je Gerät. */

/* ─── Vorrat an Vorschlägen ─── */
const REC_FRESH = 12 * 3600e3;
const recsKey = () => 'kino.recs.' + profiles.current;
const cfgSig = () => [settings.region, settings.myServices.join('|'), settings.block.join(), JSON.stringify(settings.years || {})].join('#');
const ratedCount = () => Object.values(data.films).filter(f => f.note).length;
function saveRecs() {
  if (!recState.list || recState.prof !== profiles.current) return;
  const sh = shownNow(), rest = c => isResting(sh[c.key]) ? 1 : 0;
  const l = [...recState.list].filter(c => !(settings.onlyMine && c.off)).sort((a, b) => rest(a) - rest(b) || b.match - a.match).slice(0, 260)
    .map(c => ({ ...baseOf(c), backdrop: c.backdrop, overview: c.overview, popularity: c.popularity, lang: c.lang, sources: c.sources, tags: c.tags }));
  try { localStorage.setItem(recsKey(), JSON.stringify({ t: recState.t, n: recState.n, cfg: recState.cfg, l })); } catch (_) { }
}
// Vorhandene Vorschläge sofort nutzen; false = nichts Brauchbares da, alles neu laden
function recsFromStore(sig) {
  const live = recState.list && recState.prof === profiles.current;
  const old = live ? { t: recState.t, n: recState.n, cfg: recState.cfg, l: recState.list, fav: recState.fav } : load(recsKey(), { l: [] });
  if (old.cfg !== cfgSig() || old.l.length < 40) return false;
  const { profile, table } = myTaste(), have = new Set(old.l.map(c => c.key));
  const l = [...old.l, ...favIndex().list.filter(m => !have.has(m.key))].filter(c => !skipRec(c.key) && !isBlocked(c)).map(c => rateCand(c, profile, table)).sort((a, b) => b.match - a.match);
  if (l.length < 30) return false;
  const st = recState = { sig, cfg: old.cfg, prof: profiles.current, t: old.t, n: old.n, fav: old.fav, list: remember(l), err: '', loading: null };
  const vis = new Set(live && !st.fav ? recVisible.filter(k => !skipRec(k)) : []);
  recOrder = [...vis, ...orderRecs(l.filter(c => !vis.has(c.key)))];
  if (st.fav || !(Date.now() - st.t < REC_FRESH) || Math.abs(ratedCount() - st.n) >= 3 || unseenRecs() < 100) setTimeout(() => { if (recState === st) growRecs(); }, st.fav ? 0 : 3000);
  return true;
}

/* ─── Verfügbarkeit merken (24 h, höchstens 700 Titel) ─── */
let availStore = load('kino.avail', { r: '', m: {} }), availTimer = 0;
if (availStore.r !== settings.region) availStore = { r: settings.region, m: {} };
function storedAvail(key) {
  const x = availStore.r === settings.region && availStore.m[key]; if (!x || Date.now() - x[0] > 24 * 3600e3) return null;
  [...x[1].flat, ...x[1].free].forEach(p => { if (p.logo) provLogo[p.id] = p.logo; });
  return x[1];
}
function storeAvail(key, p) {
  if (!p) return p;
  if (availStore.r !== settings.region) availStore = { r: settings.region, m: {} };
  availStore.m[key] = [Date.now(), p];
  clearTimeout(availTimer); availTimer = setTimeout(() => {
    const e = Object.entries(availStore.m); if (e.length > 700) availStore.m = Object.fromEntries(e.sort((a, b) => b[1][0] - a[1][0]).slice(0, 700));
    try { localStorage.setItem('kino.avail', JSON.stringify(availStore)); } catch (_) { }
  }, 1500);
  return p;
}
function forgetAvail(key) { availCache.delete(key); delete availStore.m[key]; }

/* ─── Trends merken: bis 6 h gültig, bis 3 Tage als Zwischenstand ─── */
function trendsFromStore(sig) {
  const s = load('kino.trends', { t: 0 }), age = Date.now() - s.t; if (s.sig !== sig || !s.d || age > 3 * 864e5) return null;
  s.d.rows = s.d.rows.map(r => ({ ...r, service: SERVICES.find(x => x.key === r.service.key) })).filter(r => r.service);
  s.d.all.forEach(m => trendKeys.add(m.key)); remember([...s.d.all, ...s.d.kino, ...s.d.german, ...s.d.rows.flatMap(r => [...r.hot, ...r.fresh])]);
  return { d: s.d, fresh: age < 6 * 3600e3 };
}
function saveTrends(sig, d) { try { localStorage.setItem('kino.trends', JSON.stringify({ sig, t: Date.now(), d }, (k, v) => k === 'overview' ? undefined : v)); } catch (_) { } }

/* ─── Startseite ─── */
const HOME = {
  tip: ['✨', 'Tipp des Tages'], quick: ['🎲', 'Schnellstart'], fav: ['⭐', 'Lieblingsleute'], recs: ['🎯', 'Vorschläge'],
  leaving: ['⏳', 'Bald weg'], trends: ['🔥', 'Gerade angesagt'], rewatch: ['🔁', 'Mal wieder schauen']
};
function homeList() {
  const l = (Array.isArray(settings.home) ? settings.home : []).filter(x => HOME[x[0]]);
  for (const id of Object.keys(HOME)) if (!l.some(x => x[0] === id)) l.push([id, true]);
  return l.map(([id, on]) => [id, on || id === 'recs']); // Vorschläge bleiben immer
}
const homeOn = id => homeList().some(x => x[0] === id && x[1]);
let filterOpen = false;
function quickTiles() {
  const ch = weekChallenges().filter(c => c.ok).length;
  ensureCalendar().then(() => { const b = $('#qCal'); if (b) b.textContent = calWeekText(); }).catch(() => { });
  const tile = (attr, icon, label, sub, id) => `<button class="qtile" ${attr}><span class="qi">${icon}</span><b>${label}</b><span class="small"${id ? ` id="${id}"` : ''}>${sub}</span></button>`;
  return `<div class="quick">${tile('data-xact="today"', '🎲', 'Heute', 'Was schauen?')}${tile('data-sw="open"', '👆', 'Wischen', 'Geschmack')}${tile('data-cal="open"', '🗓️', 'Kalender', calWeekText(), 'qCal')}${tile('data-game="challenge"', '🏆', 'Challenge', ch + ' von 3')}</div>`;
}
function calWeekText() {
  const week = addDays(isoDay(), 7), n = (calState.events || []).filter(e => e.date <= week && e.type !== 'tipp').length;
  return n ? n + ' diese Woche' : 'Neues';
}
function recsSection() {
  const active = (recFilter !== 'alle') + !settings.onlyMine + (surprise() !== 2);
  const chips = [{ key: 'alle', label: 'Alles', icon: '🎯' }, ...DIMS].map(d => `<button class="chip ${recFilter === d.key ? 'on' : ''}" data-recfilter="${d.key}">${d.icon} ${esc(d.label)}</button>`).join('');
  return `<div class="recs-head"><h3 class="sec">✨ Für dich</h3><button class="btn shuffle" data-home="filter" aria-expanded="${filterOpen}">🎛️ Filter${active ? ` · ${active}` : ''}</button><button class="btn shuffle" data-act="shuffle">🔀 Neu mischen</button></div>
    ${kindSeg(recKind, 'reckind')}
    ${filterOpen ? `<div class="card rec-filter"><div class="chips">${chips}</div>
      <label class="switch-row"><input type="checkbox" id="onlyMine" ${settings.onlyMine ? 'checked' : ''}><span>Nur was ich bei <b>meinen Diensten</b> schauen kann</span></label>
      ${surpriseRow()}<button class="mini rec-last" data-sw="last">🕘 Zuletzt vorgeschlagen</button></div>` : ''}
    <div id="recs"></div>`;
}
const HOME_HTML = {
  tip: () => '<div id="heroTip"></div>', quick: () => quickTiles(), fav: () => '<div id="favStrip"></div>', recs: () => recsSection(),
  leaving: () => '<div id="leaveStrip"></div>', trends: () => trendStrip(), rewatch: () => rewatchStrip()
};
const homeSections = () => homeList().filter(x => x[1]).map(([id]) => HOME_HTML[id]()).join('') + '<button class="btn ghost wide" data-home="edit">Startseite anpassen</button>';
function openHomeEdit() { const p = openPage('Startseite anpassen'); p.home = true; renderHomeEdit(p); }
function renderHomeEdit(p) {
  const l = homeList();
  p.body.innerHTML = `<p class="muted small">Häkchen weg = ausgeblendet. Mit den Pfeilen änderst du die Reihenfolge.</p>${l.map(([id, on], i) => `<div class="card home-row"><label><input type="checkbox" data-home-on="${id}" ${on ? 'checked' : ''} ${id === 'recs' ? 'disabled' : ''}><span>${HOME[id][0]} ${HOME[id][1]}</span></label>
    <button class="mini" data-home-mv="${i},-1" ${i ? '' : 'disabled'} aria-label="${HOME[id][1]} nach oben">▲</button><button class="mini" data-home-mv="${i},1" ${i < l.length - 1 ? '' : 'disabled'} aria-label="${HOME[id][1]} nach unten">▼</button></div>`).join('')}
    <button class="btn ghost wide" data-home="reset">Standard wiederherstellen</button>`;
}
function setHome(l) { if (l) settings.home = l; else delete settings.home; saveSettings(); vib(); const p = pages.at(-1); if (p?.home) renderHomeEdit(p); if (view === 'fuerdich') render(); }

document.addEventListener('change', e => { const id = e.target.dataset?.homeOn; if (id) setHome(homeList().map(x => x[0] === id ? [id, e.target.checked] : x)); });
document.addEventListener('click', e => {
  const t = e.target.closest('[data-home],[data-home-mv]'); if (!t) return;
  e.stopPropagation();
  if (t.dataset.homeMv) { const [i, d] = t.dataset.homeMv.split(',').map(Number), l = homeList(); [l[i], l[i + d]] = [l[i + d], l[i]]; return setHome(l); }
  if (t.dataset.home === 'edit') return openHomeEdit();
  if (t.dataset.home === 'reset') return setHome(null);
  filterOpen = !filterOpen; render();
}, true);
