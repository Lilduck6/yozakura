// Le cerisier : un arbre généré à la graine (mêmes branches à chaque chargement). Module pur, sans Three.js, testé par tests/arbre.test.mjs.
// Rend des segments de branche { a, b, r0, r1 } et des points de floraison { p, s } ; la scène en fait des cylindres et des icosaèdres.

/** Générateur pseudo-aléatoire (mulberry32) : une graine donne toujours la même suite. */
export function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const fois = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const produit = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scalaire = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitaire = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Tourne le vecteur v de `angle` radians autour de l'axe unitaire `axe` (Rodrigues). */
export function tourner(v, axe, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return plus(plus(fois(v, c), fois(produit(axe, v), s)), fois(axe, scalaire(axe, v) * (1 - c)));
}

/**
 * @param {{graine?: number, profondeur?: number, densite?: number}} options
 * @returns {{
 *   branches: {pts: number[][], r0: number, r1: number, prof: number}[],
 *   segments: {a: number[], b: number[], r0: number, r1: number, prof: number}[],
 *   fleurs: {p: number[], s: number, c: number}[]
 * }}  `branches` : les polylignes lissées par la scène ; `segments` : les mêmes, tronçon par tronçon ; `fleurs.c` : 0 au cœur d'un bouquet, 1 au bord
 */
export function creerArbre({ graine = 11, profondeur = 5, densite = 1 } = {}) {
  const alea = hasard(graine);
  const branches = [], segments = [], fleurs = [];

  /** Un bouquet de fleurs autour d'un point. */
  function nuage(centre, n, rayon) {
    for (let i = 0; i < n * densite; i++) {
      // point dans une sphère (rejet), un peu aplati : les cerisiers font des couronnes larges
      let q;
      do { q = [alea() * 2 - 1, (alea() * 2 - 1) * 0.8, alea() * 2 - 1]; } while (scalaire(q, q) > 1);
      fleurs.push({ p: plus(centre, fois(q, rayon)), s: 0.5 + alea() * 0.5, c: Math.sqrt(scalaire(q, q)) });
    }
  }

  function pousser(depart, dir, long, rayon, prof, vrille = 0) {
    // la branche n'est pas droite : 2 ou 3 tronçons, chacun tordu par rapport au précédent ; le tronc fait une vis
    const pas = prof < 2 ? 4 : 2;
    const pts = [depart];
    let p = depart, d = dir;
    for (let j = 0; j < pas; j++) {
      const q = plus(p, fois(d, long / pas));
      segments.push({ a: p, b: q, r0: rayon * (1 - 0.3 * j / pas), r1: rayon * (1 - 0.3 * (j + 1) / pas), prof });
      pts.push(q);
      const axe = unitaire(produit(d, [alea() - 0.5, alea() - 0.5, alea() - 0.5]));
      d = unitaire(tourner(tourner(d, axe, (alea() - 0.5) * (prof < 2 ? 0.45 : 0.4)), [0, 1, 0], vrille));
      p = q;
    }
    branches.push({ pts, r0: rayon, r1: rayon * 0.66, prof });
    const fin = p;
    if (prof >= 3 && alea() < 0.75) nuage(pts[pts.length - 2], 10, 0.8);
    if (prof >= profondeur) { nuage(fin, 52 + Math.floor(alea() * 26), 0.95 + alea() * 0.35); return; }
    const n = prof < 1 ? 3 : 2 + (alea() < 0.35 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const perp = unitaire(produit(d, [alea() - 0.5, alea() - 0.5, alea() - 0.5]));
      let e = tourner(d, perp, 0.45 + alea() * 0.5);
      // la couronne s'étale plus qu'elle ne monte
      e = unitaire([e[0] * 1.02, e[1] * 0.95 + 0.12, e[2] * 1.02]);
      pousser(fin, e, long * (0.66 + alea() * 0.1), rayon * 0.66, prof + 1);
    }
  }

  // deux troncs qui s'enroulent l'un sur l'autre, comme sur le bonsaï de la vidéo : l'un monte à gauche, l'autre à droite
  pousser([0, 0, 0], unitaire([0.3, 1, 0.05]), 2.6, 0.34, 0, 0.32);
  pousser([0.1, 0, 0.1], unitaire([-0.26, 1, 0.14]), 2.3, 0.27, 0, -0.3);
  return { branches, segments, fleurs };
}
