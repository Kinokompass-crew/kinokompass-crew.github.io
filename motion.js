'use strict';
/* ════════════ Kinokompass – Bewegung & Tiefe ════════════
   Gleitende Markierung in der Tab-Leiste · Tab-Wechsel in Wischrichtung · Karten tauchen beim Erscheinen gestaffelt auf
   · Poster neigen sich zur Maus · Titelbilder bewegen sich beim Scrollen langsamer (Parallaxe).
   Alles abschaltbar (settings.motion === false → Klasse no-motion an <html>) und aus bei „Bewegung reduzieren“ im System.
   Nur transform/opacity, damit es auch auf älteren Handys flüssig bleibt. Das Aussehen dazu steht in styles.css. */

const motionOn = () => settings.motion !== false && !reducedMotion();
const SPRING = 'cubic-bezier(.2, .9, .25, 1.08)', SMOOTH = 'cubic-bezier(.2, .8, .2, 1)';

/* ─── Tab-Leiste: Markierung gleitet zum aktiven Tab ─── */
function moveTabInd() {
  const bar = $('#tabs'), on = bar?.querySelector('button.on'); if (!on) return;
  let ind = bar.querySelector('.tab-ind');
  if (!ind) { ind = document.createElement('i'); ind.className = 'tab-ind'; bar.prepend(ind); }
  Object.assign(ind.style, { width: on.offsetWidth + 'px', height: on.offsetHeight + 'px', transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
  if (!ind.classList.contains('ready')) requestAnimationFrame(() => ind.classList.add('ready')); // beim ersten Mal nicht gleiten
}

/* ─── Tab-Wechsel: neue Ansicht kommt aus der passenden Richtung (Aufruf in go()) ─── */
let freshUntil = 0; // bis dahin dürfen auch Karten ohne Titel (Einstellungen, Knöpfe …) auftauchen
function viewMotion(from, to) {
  if (from === to || !motionOn()) return;
  const order = Object.keys(VIEWS), dir = order.indexOf(to) > order.indexOf(from) ? 1 : -1;
  $('#view').animate([{ transform: `translateX(${dir * 44}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: SMOOTH });
}

/* ─── Karten tauchen auf ─── */
const RISE = '.rec, .mp, .frow, .card, .today-btn, .stats > div, .badge-tile, .detail > :not(.hero, .d-head, .sticky-acts)';
const risen = new Map(); // Titel → zuletzt gezeigt; beim Neuzeichnen derselben Liste nicht noch einmal animieren
let riseIO = null;
function rise(el, i) {
  el.animate([{ opacity: 0, transform: 'translateY(22px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: Math.min(i, 9) * 38, easing: SPRING, fill: 'backwards' });
}
function riseNew(muts) {
  if (!motionOn()) return;
  const now = Date.now(), items = new Set();
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    if (n.matches(RISE)) items.add(n);
    n.querySelectorAll(RISE).forEach(x => items.add(x));
  }
  let i = 0;
  for (const el of items) {
    if (!el.isConnected || el.classList.contains('skel') || el.parentElement.closest(RISE)) continue;
    const key = el.dataset.open;
    if (key) { const last = risen.get(key); risen.set(key, now); if (last && now - last < 8000) continue; }
    else if (now > freshUntil) continue;
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0 && r.left < innerWidth) rise(el, i++);
    else riseIO.observe(el);
  }
  if (risen.size > 800) risen.clear();
}
function initRise() {
  riseIO = new IntersectionObserver(es => {
    let i = 0;
    for (const e of es) if (e.isIntersecting) { riseIO.unobserve(e.target); if (motionOn()) rise(e.target, i++); }
  });
  const mo = new MutationObserver(muts => {
    if (muts.some(m => m.target.id === 'pages' && m.addedNodes.length)) freshUntil = Date.now() + 1200;
    riseNew(muts);
  });
  for (const id of ['#view', '#pages']) mo.observe($(id), { childList: true, subtree: true });
}

/* ─── Poster neigen sich zur Maus (nur mit Maus, nicht beim Tippen) ─── */
function initTilt() {
  const SEL = '.mp, .rec > .poster, .frow > .poster, .d-head .poster, .today-main .poster';
  let cur = null, raf = 0, ev = null;
  const reset = () => { cur?.classList.remove('tilt'); cur = null; };
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    ev = e; if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const el = motionOn() && !ev.buttons ? ev.target.closest?.(SEL) : null;
      if (el !== cur) reset();
      if (!el) return;
      const r = el.getBoundingClientRect(), x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
      cur = el; el.classList.add('tilt');
      el.style.setProperty('--ry', ((x - .5) * 16).toFixed(1) + 'deg'); el.style.setProperty('--rx', ((.5 - y) * 14).toFixed(1) + 'deg');
      el.style.setProperty('--gx', Math.round(x * 100) + '%'); el.style.setProperty('--gy', Math.round(y * 100) + '%');
    });
  }, { passive: true });
  document.addEventListener('pointerdown', reset, { passive: true });
  document.documentElement.addEventListener('pointerleave', reset);
}

/* ─── Parallaxe der Titelbilder, Schatten unter der Kopfzeile ─── */
function initScroll() {
  let raf = 0; const dirty = new Set();
  document.addEventListener('scroll', e => {
    if (e.target !== document && !e.target.classList?.contains('page-body')) return;
    dirty.add(e.target); if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      for (const t of dirty) {
        const main = t === document, y = Math.max(0, main ? scrollY : t.scrollTop);
        (main ? document.documentElement : t.parentElement).classList.toggle('scrolled', y > 8);
        const img = main ? $('#view .hero-tip-bg') : t.querySelector('.hero .backdrop');
        if (img) img.style.translate = motionOn() && y < 600 ? `0 ${(y * .35).toFixed(1)}px` : '';
      }
      dirty.clear();
    });
  }, { passive: true, capture: true });
}

function applyMotion() { document.documentElement.classList.toggle('no-motion', settings.motion === false); }
document.addEventListener('DOMContentLoaded', () => { // läuft nach boot() aus app.js
  freshUntil = Date.now() + 2500;
  applyMotion(); initRise(); initTilt(); initScroll(); moveTabInd();
  new MutationObserver(moveTabInd).observe($('#tabs'), { attributes: true, attributeFilter: ['class'], subtree: true });
  addEventListener('resize', moveTabInd);
});
