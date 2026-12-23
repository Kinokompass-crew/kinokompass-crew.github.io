'use strict';
/* ════════════ Kinokompass – „Wie hieß der noch?“ & „Bald weg“ ════════════
   Wie hieß der noch: Beschreibung → Volltextsuche in den Film-/Serienartikeln der deutschen Wikipedia (kostenlos, ohne
   Schlüssel) + TMDB-Schlagworte. Zuordnung zu TMDB über die Wikidata-Nummer, sonst Titel + Jahr. Bekannte Titel steigen auf.
   Bald weg: Ablaufdaten von „Streaming Availability“ (Movie of the Night), eigener kostenloser Schlüssel settings.saKey.
   Einmal am Tag, höchstens 8 Seiten → kino.leaving = { t, l: { key: { svc, date, title, rating } } }. */

/* ─── Wie hieß der noch? ─── */
const FIND_STOP = new Set('der die das den dem des ein eine einer eines einem einen und oder mit von vom zum zur bei aus auf für über unter nach vor bis als wie wo was wer den dass dann da so sich sie er es ihr ihre ihren sein seine seinen wird werden wurde war ist sind hat haben hatte kann nicht kein keine noch mal irgendwie irgendwas glaub glaube ich mir man auch nur sehr ganz immer wieder am im in an film filme serie titel hieß heißt geht ging gibt handelt spielt darin drin'.split(' '));
// Wortanfang → [weitere deutsche Wörter für die Suche, TMDB-Schlagwort]
const FIND_SYN = [
  [/^(anwalt|anwält|verteidig|jurist)/, ['Rechtsanwalt', 'Strafverteidiger', 'Anwältin'], 'lawyer'], [/^(gericht|prozess|richter)/, ['Gerichtsverhandlung', 'Prozess'], 'courtroom'],
  [/^(mord|mörder|ermorde|umgebracht)/, ['Mord', 'Mörder', 'ermordet'], 'murder'], [/^(gefängnis|knast|häftling)/, ['Gefängnis', 'Häftling'], 'prison'],
  [/^(bankraub|banküberf|raub|überfall)/, ['Bankraub', 'Überfall'], 'bank robbery'], [/^(entführ|geisel)/, ['Entführung', 'Geisel'], 'kidnapping'],
  [/^(polizist|kommissar|ermittler|bulle)/, ['Polizist', 'Kommissar'], 'police'], [/^(zeitreise|zeitschleife|vergangenheit)/, ['Zeitreise', 'Zeitschleife'], 'time travel'],
  [/^(traum|träume)/, ['Traum', 'Träume'], 'dream'], [/^(gelähmt|rollstuhl)/, ['Rollstuhl', 'querschnittsgelähmt'], 'wheelchair'], [/^(lehrer|schule|schüler)/, ['Lehrer', 'Schule'], 'teacher'],
  [/^(hochzeit|heirat)/, ['Hochzeit'], 'wedding'], [/^(droge|dealer|kartell)/, ['Drogen', 'Drogenhändler'], 'drug dealer'], [/^(insel|gestrandet)/, ['Insel', 'gestrandet'], 'deserted island'],
  [/^(roboter|ki$|android)/, ['Roboter', 'künstliche Intelligenz'], 'robot'], [/^(flugzeug|absturz)/, ['Flugzeug', 'Flugzeugabsturz'], 'airplane crash'], [/^(rache|rächt)/, ['Rache'], 'revenge'],
  [/^(gedächtnis|erinner)/, ['Gedächtnis', 'Amnesie'], 'amnesia'], [/^(zwilling|doppelgänger)/, ['Zwilling', 'Doppelgänger'], 'twins'], [/^(krankheit|krebs|sterb)/, ['krank', 'Krebs'], 'terminal illness']
];
function descWords(text) {
  const raw = String(text).replace(/["()[\]:|~*?\\!<>]/g, ' ').split(/[\s,.;/]+/).filter(w => w.length > 2 && !FIND_STOP.has(w.toLowerCase())).slice(0, 14);
  const words = [...raw], kws = [];
  for (const w of raw) for (const [re, syn, kw] of FIND_SYN) if (re.test(w.toLowerCase())) { words.push(...syn); if (!kws.includes(kw)) kws.push(kw); }
  return { words: [...new Map(words.map(w => [w.toLowerCase(), w])).values()].slice(0, 24), kws: kws.slice(0, 3) };
}
async function wikiFilms(words, kind) {
  const q = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `(${words.join(' OR ')}) hastemplate:"${kind === 'tv' ? 'Infobox Fernsehsendung' : 'Infobox Film'}"`, gsrlimit: 40, gsrnamespace: 0, prop: 'pageprops|description', ppprop: 'wikibase_item', format: 'json', origin: '*' });
  const r = await fetch('https://de.wikipedia.org/w/api.php?' + q);
  if (r.status === 429) throw new Error('Gerade zu viele Anfragen – versuch es in einer halben Minute noch einmal.');
  if (!r.ok) throw new Error('Wikipedia antwortet gerade nicht.');
  return Object.values((await r.json()).query?.pages || {}).sort((a, b) => a.index - b.index)
    .map((p, i) => ({ rank: i, kind, title: p.title.replace(/\s*\([^)]*\)$/, ''), year: ((p.title + ' ' + (p.description || '')).match(/\b(19|20)\d\d\b/) || [''])[0], qid: p.pageprops?.wikibase_item || '' }));
}
async function wikiToTmdb(w) {
  if (w.qid) { const r = await tmdb('/find/' + w.qid, { external_source: 'wikidata_id' }).catch(() => null), m = r && (w.kind === 'tv' ? r.tv_results : r.movie_results)?.[0]; if (m) return slim(m, w.kind); }
  if (w.rank >= 15) return null;
  const l = (await tmdb('/search/' + w.kind, { query: w.title, include_adult: 'false' }).catch(() => null))?.results?.map(m => slim(m, w.kind)) || [];
  return l.find(m => normTitle(m.title) === normTitle(w.title) && (!w.year || Math.abs(m.year - w.year) <= 1)) || l.find(m => w.year && Math.abs(m.year - w.year) <= 1) || null;
}
async function findByDescription(text, kind) {
  const { words, kws } = descWords(text); if (words.length < 2) throw new Error('Beschreib ihn etwas genauer – zwei, drei Stichworte zur Handlung reichen.');
  const kinds = kind === 'alle' ? ['movie', 'tv'] : [kind], hits = new Map();
  const add = (m, s) => { if (!m) return; const h = hits.get(m.key) || { ...m, s: Math.log10((m.votes || 0) + 1) * 14 }; h.s += s; hits.set(m.key, h); };
  let err = null;
  const wiki = Promise.all(kinds.map(k => wikiFilms(words, k).catch(e => { err = e; return []; }))).then(l => pool(l.flat(), 8, async w => add(await wikiToTmdb(w), 100 - w.rank * 1.6)));
  const byKw = Promise.all(kws.map(k => tmdb('/search/keyword', { query: k }).then(r => (r.results || []).find(x => x.name.toLowerCase() === k)?.id).catch(() => null))).then(async ids => {
    ids = ids.filter(Boolean); if (ids.length < 2) return; // ein Schlagwort allein passt auf Tausende
    for (const k of kinds) (await discover(k, { with_keywords: ids.join(','), sort_by: 'vote_count.desc' }).catch(() => [])).forEach((m, i) => add(m, 60 - i * 2));
  }).catch(() => { });
  await Promise.all([wiki, byKw]);
  if (!hits.size && err) throw err;
  return remember([...hits.values()].sort((a, b) => b.s - a.s).slice(0, 25));
}
function openFind(text = '') {
  const p = openPage('🤔 Wie hieß der noch?'); p.find = { kind: 'alle' };
  p.body.innerHTML = `<div class="card"><p>Beschreib, woran du dich erinnerst: Handlung, Orte, Figuren oder wer mitspielt.</p>
      <textarea id="fdText" class="input" rows="3" maxlength="300" placeholder="z. B. Bankräuber wird Lehrer, sein Geld liegt unter der Turnhalle">${esc(text)}</textarea>
      <div class="segtabs">${[['alle', 'Egal'], ['movie', 'Film'], ['tv', 'Serie']].map(([k, l]) => `<button class="${k === 'alle' ? 'on' : ''}" data-fd-kind="${k}">${l}</button>`).join('')}</div>
      <button class="btn primary wide" data-fd-go>Suchen</button>
      <p class="muted small">Deine Beschreibung wird dafür an die Wikipedia-Suche geschickt.</p></div><div id="fdRes"></div>`;
  $('#fdText', p.body).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runFind(p); } });
  if (text) runFind(p); else setTimeout(() => $('#fdText', p.body)?.focus(), 450);
}
async function runFind(p) {
  const box = $('#fdRes', p.body), text = $('#fdText', p.body).value.trim(), seq = p.find.seq = (p.find.seq || 0) + 1;
  $('#fdText', p.body).blur(); box.innerHTML = skeleton(3);
  try {
    const l = await findByDescription(text, p.find.kind); if (p.find.seq !== seq) return;
    box.innerHTML = l.length ? `<h3 class="sec">Könnte es einer davon sein?</h3>${l.map(m => itemRow(m).replace('<div class="frow-meta">', `${m.overview ? `<div class="small fd-ov">${esc(m.overview)}</div>` : ''}<div class="frow-meta">`)).join('')}<p class="muted small center">Nicht dabei? Andere Wörter helfen oft: Beruf, Ort oder ein Schauspieler.</p>`
      : '<div class="empty">Nichts Passendes gefunden. Versuch es mit anderen Wörtern: Beruf, Ort oder ein Schauspieler.</div>';
  } catch (e) { if (p.find.seq === seq) box.innerHTML = `<div class="empty">${esc(e.message === 'Failed to fetch' ? 'Keine Verbindung.' : e.message)}</div>`; }
}
const findBtn = (q = '') => `<button class="btn wide" data-fd-open="${esc(q)}">🤔 Titel vergessen? Beschreib ihn</button>`;

/* ─── Bald weg ─── */
const SA = 'https://api.movieofthenight.com/v4', SA_OF = { netflix: 'netflix', prime: 'prime', disney: 'disney', hbo: 'hbo', max: 'hbo', rtl: 'rtl', rtlplus: 'rtl' };
let leaving = load('kino.leaving', { t: 0, l: {}, svc: null, svcT: 0 });
async function sa(path, params, key = settings.saKey) {
  const r = await fetch(`${SA}${path}?${new URLSearchParams(params)}`, { headers: { 'X-API-Key': key } });
  if (r.status === 401 || r.status === 403) { const e = new Error('Der Schlüssel wird nicht angenommen.'); e.code = 'badkey'; throw e; }
  if (r.status === 429) throw new Error('Das kostenlose Kontingent ist gerade aufgebraucht.');
  if (!r.ok) throw new Error('Der Dienst antwortet mit Fehler ' + r.status);
  return r.json();
}
async function loadLeaving(force) {
  if (!settings.saKey || (!force && Date.now() - leaving.t < 20 * 3600e3)) return;
  if (!leaving.svc || Date.now() - leaving.svcT > 30 * 864e5) { leaving.svc = ((await sa('/countries/de', {})).services || []).map(s => s.id); leaving.svcT = Date.now(); }
  const ids = leaving.svc.filter(id => settings.myServices.includes(SA_OF[id])); if (!ids.length) return;
  const l = {}; let cursor = '';
  for (let i = 0; i < 8; i++) {
    const r = await sa('/changes', { country: 'de', change_type: 'expiring', item_type: 'show', catalogs: ids.join(','), include_unknown_dates: 'true', order_direction: 'asc', ...(cursor ? { cursor } : {}) });
    for (const c of r.changes || []) {
      const s = r.shows?.[c.showId], m = String(s?.tmdbId || '').match(/^(movie|tv)\/(\d+)$/), svc = SA_OF[c.service?.id];
      if (!m || !svc || !['subscription', 'free'].includes(c.streamingOptionType) || c.addon) continue;
      const k = keyOf(m[1], +m[2]); if (!l[k] || (c.timestamp && c.timestamp < (l[k].date || Infinity))) l[k] = { svc, date: c.timestamp || 0, title: s.title, rating: s.rating || 0 };
    }
    if (!r.hasMore || !r.nextCursor) break; cursor = r.nextCursor;
  }
  leaving = { ...leaving, t: Date.now(), l };
  try { localStorage.setItem('kino.leaving', JSON.stringify(leaving)); } catch (_) { }
}
const leavingOf = key => { const x = settings.saKey && leaving.l[key]; return x && settings.myServices.includes(x.svc) && (!x.date || x.date * 1000 > Date.now() - 864e5) ? x : null; };
function leavingText(x) {
  const n = SERVICES.find(s => s.key === x.svc)?.name || x.svc;
  return x.date ? `Nur noch bis ${new Date(x.date * 1000).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} bei ${n}` : `Bald nicht mehr bei ${n}`;
}
const leavingBadge = key => { const x = leavingOf(key); return x ? `<div class="leaving">⏳ ${esc(leavingText(x))}</div>` : ''; };
// Aus checkAlerts(): Merkliste und angefangene Serien, je Titel und Datum einmal
async function checkLeaving(force) {
  try { await loadLeaving(force); } catch (_) { return; }
  for (const f of [...Object.values(data.watch), ...Object.values(data.progress)]) {
    const x = leavingOf(f.key), id = 'x:' + f.key; if (!x || alerts.base[id] === x.svc + x.date) continue;
    alerts.base[id] = x.svc + x.date; addAlert(`⏳ „${f.title}“: ${leavingText(x)}`, f.key);
  }
}
// Startseite: was bald verschwindet und zu dir passt
let leavingRow = { sig: '', html: '' };
function leavingStrip(box) {
  if (!box || !settings.saKey || !settings.apiKey) return;
  const sig = leaving.t + profiles.current; if (leavingRow.sig === sig) box.innerHTML = leavingRow.html;
  loadLeaving().then(async () => {
    const s = leaving.t + profiles.current; if (leavingRow.sig === s) return;
    const keys = Object.entries(leaving.l).filter(([k]) => leavingOf(k) && !data.films[k] && !data.hidden[k]).sort((a, b) => b[1].rating - a[1].rating).slice(0, 40).map(x => x[0]), l = [];
    await pool(keys, 6, async k => { const { kind, id } = parseKey(k); const m = await tmdb(`/${kind}/${id}`).catch(() => null); if (m) l.push(slim(m, kind)); });
    const { profile, table } = myTaste(), show = l.filter(m => !isBlocked(m)).map(m => rateCand(m, profile, table)).sort((a, b) => b.match - a.match).slice(0, 14);
    remember(show);
    const day = k => { const d = leaving.l[k].date; return d ? 'bis ' + new Date(d * 1000).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }) : 'bald weg'; };
    leavingRow = { sig: s, html: show.length ? `<h3 class="sec">⏳ Bald weg – passt zu dir</h3><div class="hscroll">${show.map(m => miniPoster(m).replace(/<div class="mp-k">.*?<\/div>/, `<div class="mp-k">${esc(day(m.key))} · ${esc(SERVICES.find(x => x.key === leaving.l[m.key].svc)?.name || '')}</div>`)).join('')}</div>` : '' };
    if (box.isConnected) box.innerHTML = leavingRow.html;
  }).catch(() => { });
}
function leavingSettings() {
  return `<div class="card"><h3 class="sec">⏳ Bald weg</h3>
    <p class="small muted">${settings.saKey ? `Schlüssel ist eingetragen ✓ – ${leaving.t ? `zuletzt geprüft ${new Date(leaving.t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}, ${Object.keys(leaving.l).length} Titel laufen aus` : 'noch nicht geprüft'}.` : 'Warnt dich, bevor etwas von deiner Merkliste verschwindet. Dafür brauchst du einen eigenen kostenlosen Schlüssel von „Streaming Availability“.'}</p>
    ${settings.saKey ? '' : '<a class="small" href="https://docs.movieofthenight.com/guide/authentication" target="_blank" rel="noopener">Schlüssel holen ↗</a>'}
    <input id="saIn" class="input" type="password" placeholder="${settings.saKey ? 'Neuen Schlüssel einfügen' : 'Schlüssel einfügen'}" autocomplete="off" spellcheck="false">
    <div class="row2"><button class="btn" data-sa-save>Speichern & testen</button>${settings.saKey ? '<button class="btn ghost" data-sa-del>Entfernen</button>' : ''}</div>
    <p class="muted small">Daten: Streaming Availability API von Movie of the Night</p></div>`;
}
async function saveSa(btn) {
  const v = $('#saIn')?.value.trim(); if (!v) return; const old = settings.saKey; btn.disabled = true;
  try { settings.saKey = v; await loadLeaving(true); saveSettings(); toast(`Funktioniert ✓ – ${Object.keys(leaving.l).length} Titel laufen bald aus`); checkLeaving().then(saveAlerts); }
  catch (e) { settings.saKey = old; saveSettings(); toast('Test fehlgeschlagen: ' + (e.message === 'Failed to fetch' ? 'keine Verbindung' : e.message)); btn.disabled = false; return; }
  const p = pages.at(-1); if (p?.settings) renderSettings(p); if (view === 'fuerdich') render();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-fd-open],[data-fd-go],[data-fd-kind],[data-sa-save],[data-sa-del]'); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const d = t.dataset, p = pages.at(-1);
  if (d.fdOpen !== undefined) return openFind(d.fdOpen);
  if (d.fdKind) { p.find.kind = d.fdKind; t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); return; }
  if (d.fdGo !== undefined) return runFind(p);
  if (d.saSave !== undefined) return saveSa(t);
  if (d.saDel !== undefined) { delete settings.saKey; saveSettings(); if (p?.settings) renderSettings(p); }
}, true);
