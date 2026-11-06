// Parcours : du défilement à l'état de la scène et des textes. Module pur, testé par tests/parcours.test.mjs.
//
// Les chapitres sont des plages de défilement contiguës : tops[k] = début du chapitre k (px), tops[n] = fin du document.
// Le point de référence est le milieu de la fenêtre (r = y + vh / 2) ; la scène change de forme autour de chaque frontière.

export const borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lisse = t => t * t * (3 - 2 * t);

/**
 * Où en est-on dans la suite de chapitres ?
 * - pos : position fractionnaire (0 à n − 1) ; i : chapitre courant ; t : avancement vers le suivant (0 à 1)
 * - locals[k] : avancement dans le chapitre k (0 à 1), pour les mouvements internes (bille qui roule, caméra qui orbite)
 */
export function situer(y, vh, tops) {
  const n = tops.length - 1;
  const r = y + vh * 0.5;
  let plusPetit = Infinity;
  for (let k = 0; k < n; k++) plusPetit = Math.min(plusPetit, tops[k + 1] - tops[k]);
  const W = Math.max(1, Math.min(vh * 0.5, plusPetit * 0.45));
  let pos = 0;
  for (let k = 1; k < n; k++) pos += lisse(borne((r - (tops[k] - W)) / (2 * W)));
  const i = Math.min(n - 1, Math.floor(pos + 1e-9));
  const t = i >= n - 1 ? 0 : pos - i;
  const locals = Array.from({ length: n }, (_, k) => borne((r - tops[k]) / Math.max(1, tops[k + 1] - tops[k])));
  let courant = 0;
  for (let k = 0; k < n; k++) if (r >= tops[k]) courant = k;
  return { pos, i, t, locals, courant };
}

/**
 * Visibilité de chaque chapitre, pour les textes (articles) et pour le mot géant.
 * Le texte sort avant la frontière et le suivant entre juste après : jamais deux blocs lisibles l'un sur l'autre.
 * Le mot géant entre plus tôt et sort plus tard : il glisse derrière la sculpture pendant la transformation.
 */
export function visibilites(y, vh, tops) {
  const n = tops.length - 1;
  const r = y + vh * 0.5;
  const w = Math.max(1, vh * 0.42);
  return Array.from({ length: n }, (_, k) => {
    const debut = tops[k], fin = tops[k + 1];
    const e = k === 0 ? 1 : lisse(borne((r - (debut - 0.15 * w)) / w));
    const x = k === n - 1 ? 0 : lisse(borne((r - (fin - 0.85 * w)) / (0.9 * w)));
    const em = k === 0 ? 1 : lisse(borne((r - (debut - 0.5 * w)) / (1.6 * w)));
    const xm = k === n - 1 ? 0 : lisse(borne((r - (fin - 0.9 * w)) / (1.1 * w)));
    return { vis: e * (1 - x), e, x, mot: { vis: em * (1 - xm), e: em, x: xm } };
  });
}

/** Début de chaque chapitre à partir des hauteurs (en px) : [0, h0, h0 + h1, …]. */
export function bornes(hauteurs) {
  const tops = [0];
  for (const h of hauteurs) tops.push(tops[tops.length - 1] + h);
  return tops;
}
