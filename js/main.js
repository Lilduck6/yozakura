// Chef d'orchestre : une seule boucle. Le défilement natif (jamais détourné) est lissé ici, pas dans la page :
// c'est lui qui choisit le plan de la scène (caméra, ciel, pétales, ruban), les textes et le HUD (horloge de la nuit, arc, pourcentage).

import { situer, visibilites, bornes, borne } from './lib/parcours.js?v=26';

const html = document.documentElement;
const body = document.body;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const debug = params.has('debug');

const etat = {
  calme: html.classList.contains('calme'),
  vw: innerWidth, vh: innerHeight,
};

const r3 = v => Math.round(v * 1000) / 1000;
const lisser = (v, cible, dt, k) => v + (cible - v) * (1 - Math.exp(-k * dt));
const memoire = new WeakMap();
/** Écrit une propriété CSS seulement si sa valeur change. */
function ecrire(el, prop, val) {
  let m = memoire.get(el);
  if (!m) memoire.set(el, (m = {}));
  if (m[prop] === val) return;
  m[prop] = val;
  el.style.setProperty(prop, val);
}
const ecrireTexte = (el, texte) => { if (el && el.textContent !== texte) el.textContent = texte; };

// ———————————————————————————————————————————— mesures
const articles = $$('.ch');
const spacers = $$('.parcours section');
let tops = bornes(spacers.map(() => 1));
let scene = null;

function mesurer() {
  etat.vw = innerWidth;
  etat.vh = innerHeight;
  tops = bornes(spacers.map(s => s.getBoundingClientRect().height));
  scene?.redimensionner();
}

/** Défilement qui amène le chapitre k à l'écran (un peu après son début, pour que la scène soit posée). */
const cibleChapitre = k => (k === 0 ? 0 : Math.max(0, tops[k] + 0.3 * (tops[k + 1] - tops[k]) - etat.vh / 2));
function aller(k, instantane = false) {
  scrollTo({ top: cibleChapitre(k), behavior: etat.calme || instantane ? 'instant' : 'smooth' });
}
for (const a of $$('[data-aller]')) {
  a.addEventListener('click', e => { e.preventDefault(); aller(+a.dataset.aller); });
}
// un lien d'un chapitre caché reçoit le focus (lecteur d'écran, clavier) : on amène le chapitre
articles.forEach((art, k) => art.addEventListener('focusin', () => { if (!art.hasAttribute('data-actif')) aller(k, true); }));

// ———————————————————————————————————————————— pointeur : parallaxe de la caméra, curseur (anneau + point)
const souris = { x: 0, y: 0, cx: 0, cy: 0 };
const curseur = $('.curseur');
const cur = { x: -100, y: -100, rx: -100, ry: -100 };
addEventListener('pointermove', e => {
  souris.cx = (e.clientX / etat.vw) * 2 - 1;
  souris.cy = -((e.clientY / etat.vh) * 2 - 1);
  cur.x = e.clientX; cur.y = e.clientY;
}, { passive: true });
document.addEventListener('pointerover', e => { if (curseur) curseur.toggleAttribute('data-sur', !!e.target.closest?.('a, button')); });

// ———————————————————————————————————————————— les chambres : la liste désigne une lanterne de papier
const infobulle = $('[data-infobulle]');
const DETAIL = [
  'Sakura · tatami, vue sur le jardin — 240 € la nuit.', 'Tsuki · bain privé, vue sur l’eau — 360 € la nuit.', 'Yoake · pavillon, onsen privé, jardin clos — 520 € la nuit.',
  'Kaze · terrasse ouverte au vent — 240 € la nuit.', 'Mizu · au bord de l’eau — 290 € la nuit.', 'Hoshi · toit ouvrant sur les étoiles — 320 € la nuit.',
  'Kumo · mezzanine sous les nuages — 260 € la nuit.', 'Hana · la grande chambre, face aux cerisiers — 380 € la nuit.',
];
for (const a of $$('.chambre')) {
  const n = +a.dataset.n;
  const sur = () => { scene?.surLampion(n); if (infobulle) { infobulle.hidden = false; infobulle.textContent = DETAIL[n]; } };
  const hors = () => { scene?.surLampion(-1); if (infobulle) infobulle.hidden = true; };
  a.addEventListener('pointerenter', sur);
  a.addEventListener('pointerleave', hors);
  a.addEventListener('focus', sur);
  a.addEventListener('blur', hors);
}

// ———————————————————————————————————————————— HUD : l'horloge de la nuit (21 h → 5 h 47), l'arc et le pourcentage
const hHeure = $('.horloge__h'), hLegende = $('.horloge__l'), hPct = $('.defil__n'), arcLune = $('.arc__lune');
const arc = $('.arc path');
const LEGENDES = ['Nuit de la floraison', 'Le seuil', 'La saison', 'Les tarifs', 'Huit lanternes', 'Le hasard', 'Avant l’aube', 'L’aube est là'];
const deux = n => String(Math.floor(n)).padStart(2, '0');
function majHud(p, courant) {
  const minutes = 21 * 60 + p * ((29 * 60 + 47) - 21 * 60);                       // 21:00 → 05:47 le lendemain
  const m = minutes % 1440, sec = (Date.now() / 1000) % 60;
  ecrireTexte(hHeure, `${deux(m / 60)}:${deux(m % 60)}:${deux(etat.calme ? 0 : sec)}`);
  ecrireTexte(hLegende, LEGENDES[courant] ?? '');
  ecrireTexte(hPct, deux(p * 100));
  if (arc && arcLune) {
    const L = arc.getTotalLength(), pt = arc.getPointAtLength(L * p);
    arcLune.setAttribute('cx', r3(pt.x));
    arcLune.setAttribute('cy', r3(pt.y));
  }
}

// ———————————————————————————————————————————— boucle
let ys = scrollY, ysPrec = scrollY, energie = 0, tAbs = 0, dernier = performance.now();
let intro = etat.calme ? 1 : 0, introDebut = null;
let courantPrec = -1;
const gouv = { n: 0, somme: 0, fait: debug || params.has('qualite') };

const dernierActif = new Map();
function majArticles(v) {
  articles.forEach((a, k) => {
    const c = v[k];
    ecrire(a, '--v', r3(c.vis));
    ecrire(a, '--e', r3(c.e));
    ecrire(a, '--x', r3(c.x));
    const actif = c.vis > 0.4;
    if (actif !== dernierActif.get(a)) {
      dernierActif.set(a, actif);
      a.toggleAttribute('data-actif', actif);
      // seuls les liens d'un chapitre visible se parcourent au clavier
      for (const el of $$('a, button', a)) el.tabIndex = actif ? 0 : -1;
    }
  });
}

/** Une image : tout le calcul. Une erreur ponctuelle ne doit jamais arrêter l'animation (voir `boucle`). */
function image(now) {
  const brut = (now - dernier) / 1000;
  const dt = Math.min(0.05, brut || 0.016);
  dernier = now;
  tAbs += dt;

  // fenêtre de taille nulle (onglet ouvert en arrière-plan) ou redimensionnée sans événement : on remesure, sans rien calculer d'invalide
  if (innerWidth !== etat.vw || innerHeight !== etat.vh) mesurer();
  if (etat.vh < 50 || tops[tops.length - 1] < etat.vh) return;
  const y = scrollY;
  ys = etat.calme ? y : lisser(ys, y, dt, 6.5);
  if (Math.abs(ys - y) < 0.2) ys = y;
  energie = etat.calme ? 0 : lisser(energie, Math.min(1.3, (Math.abs(ys - ysPrec) / Math.max(dt, 1e-3)) / (etat.vh * 1.6)), dt, 4);
  ysPrec = ys;
  souris.x = etat.calme ? 0 : lisser(souris.x, souris.cx, dt, 3);
  souris.y = etat.calme ? 0 : lisser(souris.y, souris.cy, dt, 3);
  if (introDebut != null && intro < 1) intro = borne((now - introDebut) / 3600);

  // curseur : le point suit, l'anneau traîne
  if (curseur) {
    cur.rx = lisser(cur.rx, cur.x, dt, 14);
    cur.ry = lisser(cur.ry, cur.y, dt, 14);
    curseur.style.transform = `translate(${r3(cur.rx)}px, ${r3(cur.ry)}px)`;
    const pt = $('.curseur__point');
    if (pt) pt.style.transform = `translate(${r3(cur.x - cur.rx)}px, ${r3(cur.y - cur.ry)}px)`;
  }

  let s = situer(ys, etat.vh, tops);
  let v = visibilites(ys, etat.vh, tops);
  if (etat.calme) {                                  // mouvement réduit : un état par chapitre, sans glissement
    const k = s.courant;
    s = { ...s, i: k, t: 0, pos: k, locals: s.locals.map(() => 0.5) };
    v = v.map((c, j) => { const on = j === k ? 1 : 0; return { vis: on, e: on, x: 0, mot: { vis: on, e: on, x: 0 } }; });
  }
  majArticles(v);
  // le titre d'accueil attend la fin de l'intro ; le mot fantôme n'apparaît qu'à l'aube et au pied de page
  ecrire(html, '--intro', r3(intro));
  ecrire(html, '--ghost', r3(v[6].vis + v[7].vis));

  const p = borne(ys / Math.max(1, tops[tops.length - 1] - etat.vh));
  if (s.courant !== courantPrec) {
    courantPrec = s.courant;
    html.dataset.chapitre = String(s.courant);
  }
  majHud(p, s.courant);

  if (scene) {
    scene.rendre(dt, tAbs, { i: s.i, t: s.t, locals: s.locals, pos: s.pos, souris, energie, intro });
    // machine qui peine : on allège d'un cran toutes les 60 images si la moyenne dépasse 33 ms (jusqu'à la qualité basse)
    if (!gouv.fait && intro >= 1) {
      gouv.n++;
      if (gouv.n > 20) gouv.somme += brut;
      if (gouv.n === 80) {
        if (gouv.somme / 60 > 0.033 && scene.niveau < 2) scene.plusBas();
        else gouv.fait = true;
        gouv.n = 0;
        gouv.somme = 0;
      }
    }
  }
}

let erreurSignalee = false;
function boucle(now) {
  try { image(now); } catch (e) { if (!erreurSignalee) { erreurSignalee = true; console.error('Image ignorée :', e); } }
  requestAnimationFrame(boucle);
}

// ———————————————————————————————————————————— démarrage : polices, puis scène 3D (si le navigateur suit)
const delai = ms => new Promise(r => setTimeout(r, ms));

async function demarrer() {
  let webgl = false;
  try { webgl = !!document.createElement('canvas').getContext('webgl2'); } catch {}
  // le téléchargement de Three.js part tout de suite, en parallèle des polices
  const chargement = webgl ? import('./scene.js?v=26') : null;
  chargement?.catch(() => {});
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), delai(3000)]);
  if (webgl) {
    try {
      const m = await Promise.race([chargement, delai(30000).then(() => { throw new Error('délai dépassé'); })]);
      const canvas = $('.webgl');
      scene = m.creerScene({ canvas, mobile: matchMedia('(max-width: 899px)').matches, calme: etat.calme });
      // si la carte graphique perd le contexte, le ciel dessiné prend le relais jusqu'à son retour
      // qualité : forcée par ?qualite=haute|moyenne|basse, sinon choisie d'après le coût mesuré d'une image (la sonde ne risque pas la machine)
      const forcee = { haute: 0, moyenne: 1, basse: 2 }[params.get('qualite')];
      if (forcee != null) scene.qualite(forcee);
      else {
        const ms = scene.sonder({ i: 0, t: 0, locals: Array(spacers.length).fill(0), pos: 0, souris: { x: 0, y: 0 }, energie: 0, intro: 1 });
        scene.qualite(ms > 450 ? 2 : ms > 120 ? 1 : 0);
        if (debug) console.info(`Sonde : ${Math.round(ms)} ms estimés par image → qualité ${scene.niveau}`);
      }
      canvas.addEventListener('scene-perdue', () => html.classList.add('sans-3d'));
      canvas.addEventListener('scene-retrouvee', () => html.classList.remove('sans-3d'));
    } catch (e) {
      console.warn('Scène 3D indisponible :', e);
    }
  }
  if (!scene) html.classList.add('sans-3d');
  mesurer();
  body.classList.remove('charge');
  introDebut = performance.now();
}


// ———————————————————————————————————————————— contraste mesuré sur le VRAI rendu (?debug) : image de la scène + voiles CSS, puis le texte par-dessus
// Le texte est caché dans le calque des voiles (copié dans une image SVG avec la feuille de style) ; on lit ensuite, pixel par pixel sous chaque
// bloc de texte, le contraste WCAG du texte contre le fond composite. On garde le 5e centile (le pire cas, sans compter 1 pixel isolé).
const lumRel = (r, g, b) => [r, g, b].reduce((s, c, i) => { c /= 255; c = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return s + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
async function contraste() {
  const art = $('.ch[data-actif]');
  if (!scene || !art) return null;
  const w = innerWidth, h = innerHeight, K = 0.5, cw = Math.round(w * K), chh = Math.round(h * K);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = chh;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(scene.capturer(), 0, 0, cw, chh);
  const css = await (await fetch(`css/styles.css?${Date.now()}`)).text();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="js" style="width:${w}px;height:${h}px;position:relative;overflow:hidden"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style><div class="voile"></div><div class="plan plan--textes"><article class="ch ch--${art.dataset.ch}" style="--v:1;--e:1;--x:0"></article></div></div></foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  g.drawImage(img, 0, 0, cw, chh);
  const feuilles = [...art.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !e.closest('.bouton, .infobulle'));
  const res = [];
  for (const el of feuilles) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) continue;
    const x0 = Math.max(0, Math.floor(r.left * K)), y0 = Math.max(0, Math.floor(r.top * K));
    const x1 = Math.min(cw, Math.ceil(r.right * K)), y1 = Math.min(chh, Math.ceil(r.bottom * K));
    if (x1 <= x0 || y1 <= y0) continue;
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    const cs = getComputedStyle(el);
    const m = cs.color.match(/[\d.]+/g).map(Number), alpha = m[3] ?? 1;
    const gros = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
    const rapports = [];
    for (let i = 0; i < d.length; i += 4) {
      const fond = lumRel(d[i], d[i + 1], d[i + 2]);
      const tx = lumRel(m[0] * alpha + d[i] * (1 - alpha), m[1] * alpha + d[i + 1] * (1 - alpha), m[2] * alpha + d[i + 2] * (1 - alpha));
      rapports.push((Math.max(fond, tx) + 0.05) / (Math.min(fond, tx) + 0.05));
    }
    rapports.sort((a, b) => a - b);
    const p5 = rapports[Math.floor(rapports.length * 0.05)];
    res.push({ texte: el.textContent.trim().slice(0, 28), contraste: Math.round(p5 * 10) / 10, seuil: gros ? 3 : 4.5, ok: p5 >= (gros ? 3 : 4.5) });
  }
  return { chapitre: +art.dataset.ch, pire: res.reduce((a, b) => (b.contraste < a ? b.contraste : a), 99), echecs: res.filter(x => !x.ok), n: res.length };
}

if (debug) {
  window.__yoz = {
    /** Pose immédiatement le défilement y (px) et supprime tout lissage : captures déterministes. */
    aller(y) { scrollTo({ top: y, behavior: 'instant' }); ys = ysPrec = y; energie = 0; intro = 1; },
    tops: () => tops,
    cible: cibleChapitre,
    infos: () => scene?.infos(),
    contraste,
    /** Calcule n images à la main (utile quand la page est masquée et que requestAnimationFrame ne tourne plus). */
    avancer(n = 3) { for (let i = 0; i < n; i++) image(performance.now() + i * 16); },
    /** Mesure les huit chapitres, un à un (chacun posé sans lissage, puis laissé quelques images). */
    async contrasteTout() {
      const out = [];
      for (let k = 0; k < spacers.length; k++) { this.aller(cibleChapitre(k)); this.avancer(6); out.push(await contraste()); }
      return out;
    },
    get scene() { return scene; },
    etat,
  };
}

addEventListener('resize', mesurer);
addEventListener('load', mesurer);
document.fonts?.ready.then(mesurer);
mesurer();
requestAnimationFrame(boucle);
demarrer();
