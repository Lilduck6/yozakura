// Les huit plans de la nuit, relevés image par image sur le short de référence (youtube.com/shorts/c3-L06xwkDk) :
// 0 l'île de nuit · 1 le portique de pétales · 2 le ruban · 3 le ruban en arc · 4 les lanternes · 5 « aucune fleur ne s'ouvre par hasard »
// · 6 l'aube et son portique · 7 le pied de page. Module pur (sans Three.js), testé par tests/arbre.test.mjs.
// Les couleurs s'écrivent en hexadécimal sRGB et sont converties en RVB linéaire une seule fois (`CHAPITRES`) ;
// `melanger` interpole deux plans nombre à nombre (position, couleur, points du ruban).
//
// Lecture d'un plan :
//   cam / vise / fov   la caméra (position, point visé, ouverture verticale en degrés)
//   ciel               zenith, horizon, lueur (bande de lumière sur l'horizon), etoiles (0 à 1), neb (fumée lumineuse, 0 à 1),
//                      nebCol, onde (la ligne lumineuse qui ondule à l'horizon, 0 à 1), lueurLune (halo large de la lune, avec son intensité)
//   lune               intensité, direction (unitaire à la scène), rayon angulaire (radians), couleur
//   eau                profond (la couleur sans reflet), alpha (0 = on ne voit que le reflet des objets), refl (force du reflet du ciel)
//   lumiere            clé (la lune ou l'aube), ambiance, lanterne de pierre, remplissage rose
//   petales            densité (0 à 1), taille, bokeh (0 = pétale net, 1 = grande tache floue), vitesse, deux couleurs, éclat, sombre (part de points sombres)
//   arbre              teinte (multiplie le rose des fleurs), lum (éclat des fleurs)
//   ile                1 si l'île et son cerisier comptent dans l'image (sert aussi à les cacher quand on est loin)
//   torii              forme (0 = pétales dispersés, 1 = portique), c1/c2 (couleurs des pétales), lum, alpha
//   ruban              vis (0 à 1), pts (points dans le champ de la caméra : x, y de -1 à 1, distance), larg, lum
//   lanternes          0 à 1 (échelle des lanternes de papier)
//   phare              0 ou 1 (le phare lointain à l'horizon, plan 5)
//   branche            0 à 1 (la brindille fleurie en haut à gauche)
//   etoileFilante      0 ou 1 ; bloom : force du halo ; exposition : la lumière générale

const lineaire = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** '#rrggbb' (sRGB) → [r, g, b] linéaires. */
export function hexVersLineaire(h) {
  return [1, 3, 5].map(i => lineaire(parseInt(h.slice(i, i + 2), 16) / 255));
}

const convertir = v => {
  if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return hexVersLineaire(v);
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, convertir(x)]));
  return v;
};

/** Le monde du portique est loin de l'île : les deux se voient sans jamais se gêner. */
export const POS_TORII = [80, 0, -30];

const SANS_RUBAN = { vis: 0, pts: [[-1.2, -0.3, 11], [-0.5, -0.2, 11], [0.2, 0.15, 11], [1.2, 0.5, 12]], larg: 0.55, lum: 1 };

const BRUT = [
  { // 0 — l'île de nuit : lune pleine à cratères, cerisier au tronc pâle, lanterne de pierre, eau ridée
    nom: 'Accueil',
    cam: [0.5, 2.3, 17.2], vise: [0.1, 4.1, 0], fov: 36,
    ciel: { zenith: '#14050f', horizon: '#26101f', lueur: '#1a0510', etoiles: 1, neb: 0, nebCol: '#c8a0d0', onde: 0, lueurLune: '#9a86b8', lueurLuneI: 0.5 },
    lune: { i: 0.9, dir: [0.3, 0.22, -0.93], r: 0.1, col: '#d4c8e0' },
    eau: { profond: '#241018', alpha: 0.5, refl: 0.9 },
    lumiere: { cle: '#c0b0e8', cleI: 1.5, amb: '#6a4a90', ambI: 0.6, sol: '#180812', lanterne: 26, remp: 0.5 },
    petales: { densite: 0.2, taille: 0.2, bokeh: 0, vitesse: 0.5, c1: '#ffc4e0', c2: '#e8b0d8', eclat: 1.1, sombre: 0, allonge: 1.7 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 1,
    torii: { forme: 0, c1: '#e0b8e8', c2: '#c898d8', lum: 1, alpha: 1 },
    ruban: SANS_RUBAN, lanternes: 0, phare: 0, branche: 0, etoileFilante: 0, bloom: 0.55, exposition: 1,
  },
  { // 1 — le portique fait de pétales, tempête de pétales blancs et de points sombres, lune blanche basse à droite
    nom: 'Seuil',
    cam: [78.4, 1.7, -13.5], vise: [80, 4.7, -30], fov: 40,
    ciel: { zenith: '#40233a', horizon: '#5e3a62', lueur: '#8a4a7a', etoiles: 0.25, neb: 0.3, nebCol: '#b890c8', onde: 0, lueurLune: '#f0c4eb', lueurLuneI: 0.38 },
    lune: { i: 0.9, dir: [0.62, 0.1, -0.78], r: 0.045, col: '#fff0fa' },
    eau: { profond: '#4a2d4d', alpha: 0.5, refl: 0.9 },
    lumiere: { cle: '#e8b8e0', cleI: 1.4, amb: '#8a5a9a', ambI: 0.8, sol: '#3a2040', lanterne: 0, remp: 0.5 },
    petales: { densite: 1, taille: 0.36, bokeh: 0, vitesse: 1.2, c1: '#f4d8ec', c2: '#e6bce8', eclat: 1.0, sombre: 0.14, allonge: 2.0 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 1, c1: '#f0cef4', c2: '#d9aae6', lum: 1.35, alpha: 1 },
    ruban: SANS_RUBAN, lanternes: 0, phare: 0, branche: 0, etoileFilante: 0, bloom: 0.6, exposition: 1,
  },
  { // 2 — le ruban : un câble de pétales en diagonale, fumée lumineuse, brindille fleurie en haut à gauche
    nom: 'Ruban',
    cam: [80, 2.2, -14], vise: [56, 3.4, -32], fov: 40,
    ciel: { zenith: '#5c2f4c', horizon: '#6b3758', lueur: '#8a4a74', etoiles: 0.1, neb: 0.75, nebCol: '#c8a0d4', onde: 0, lueurLune: '#b890c0', lueurLuneI: 0.3 },
    lune: { i: 0.4, dir: [-0.5, 0.3, -0.81], r: 0.04, col: '#f0d8ee' },
    eau: { profond: '#4a2748', alpha: 0.5, refl: 0.55 },
    lumiere: { cle: '#d8a8d8', cleI: 1.3, amb: '#8a4a84', ambI: 0.8, sol: '#3a1d40', lanterne: 0, remp: 0.5 },
    petales: { densite: 0.5, taille: 0.2, bokeh: 0, vitesse: 0.7, c1: '#f0d0ec', c2: '#d8a8e0', eclat: 0.9, sombre: 0.05, allonge: 1.9 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 0.6, c1: '#e8c4ee', c2: '#cfa0dc', lum: 1, alpha: 1 },
    ruban: { vis: 1, pts: [[-1.25, -0.4, 11], [-0.5, -0.22, 11], [0.25, 0.16, 11], [1.25, 0.55, 12]], larg: 0.55, lum: 1 },
    lanternes: 0, phare: 0, branche: 1, etoileFilante: 1, bloom: 0.7, exposition: 1,
  },
  { // 3 — le ruban en arc, la ligne lumineuse de l'horizon
    nom: 'Arc',
    cam: [80, 2.0, -14], vise: [52, 4.0, -30], fov: 40,
    ciel: { zenith: '#5a2c4d', horizon: '#7a4268', lueur: '#9a5a86', etoiles: 0.1, neb: 0.7, nebCol: '#cfa8dc', onde: 1, lueurLune: '#b890c0', lueurLuneI: 0.3 },
    lune: { i: 0.35, dir: [-0.5, 0.3, -0.81], r: 0.04, col: '#f0d8ee' },
    eau: { profond: '#46264a', alpha: 0.5, refl: 0.55 },
    lumiere: { cle: '#d8a8d8', cleI: 1.3, amb: '#8a4a84', ambI: 0.8, sol: '#3a1d40', lanterne: 0, remp: 0.5 },
    petales: { densite: 0.6, taille: 0.2, bokeh: 0, vitesse: 0.7, c1: '#f0d0ec', c2: '#d8a8e0', eclat: 0.9, sombre: 0.05, allonge: 1.9 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 0.3, c1: '#e8c4ee', c2: '#cfa0dc', lum: 1, alpha: 1 },
    ruban: { vis: 1, pts: [[-0.9, -0.12, 12], [-0.15, 0.0, 10], [0.45, 0.32, 10], [1.2, 0.62, 12]], larg: 0.5, lum: 1.05 },
    lanternes: 0, phare: 0, branche: 1, etoileFilante: 1, bloom: 0.7, exposition: 1,
  },
  { // 4 — dans la couronne : un nuage de fleurs lilas, sept lanternes de papier
    nom: 'Lanternes',
    cam: [-0.4, 5.5, 8.6], vise: [-0.4, 5.4, 0], fov: 52,
    ciel: { zenith: '#754d79', horizon: '#8a5e8a', lueur: '#a47da7', etoiles: 0, neb: 0, nebCol: '#c8a0d0', onde: 0, lueurLune: '#a47da7', lueurLuneI: 0.2 },
    lune: { i: 0, dir: [0.2, 0.2, -0.96], r: 0.05, col: '#d4c8e0' },
    eau: { profond: '#6f4269', alpha: 0.5, refl: 0.6 },
    lumiere: { cle: '#d8b0e8', cleI: 1.4, amb: '#9a68a0', ambI: 0.9, sol: '#4a2850', lanterne: 8, remp: 0.5 },
    petales: { densite: 0.35, taille: 0.18, bokeh: 0, vitesse: 0.5, c1: '#e8c8f0', c2: '#c898d8', eclat: 0.9, sombre: 0, allonge: 1.8 },
    arbre: { teinte: '#c8b4f4', lum: 1.0 }, ile: 1,
    torii: { forme: 0, c1: '#e0b8e8', c2: '#c898d8', lum: 1, alpha: 1 },
    ruban: SANS_RUBAN, lanternes: 1, phare: 0, branche: 0, etoileFilante: 1, bloom: 0.55, exposition: 1,
  },
  { // 5 — « aucune fleur ne s'ouvre par hasard » : grands pétales flous, eau sombre, horizon lointain
    nom: 'Hasard',
    cam: [-60, 1.4, -30], vise: [-86, 3.4, -58], fov: 44,
    ciel: { zenith: '#4a2a58', horizon: '#3e2448', lueur: '#52305a', etoiles: 0.05, neb: 0.4, nebCol: '#a880c0', onde: 0, lueurLune: '#8a6a96', lueurLuneI: 0.12 },
    lune: { i: 0.5, dir: [-0.7, 0.22, -0.68], r: 0.05, col: '#c8b0d0' },
    eau: { profond: '#4a2a58', alpha: 0.5, refl: 0.45 },
    lumiere: { cle: '#c8a0d8', cleI: 1.2, amb: '#7a4a8a', ambI: 0.7, sol: '#36204a', lanterne: 0, remp: 0.5 },
    petales: { densite: 0.75, taille: 1.05, bokeh: 0.75, vitesse: 0.5, c1: '#e8d0f0', c2: '#d0a8e0', eclat: 0.95, sombre: 0.1, allonge: 1.5 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 0, c1: '#e0b8e8', c2: '#c898d8', lum: 1, alpha: 1 },
    ruban: SANS_RUBAN, lanternes: 0, phare: 1, branche: 1, etoileFilante: 1, bloom: 0.6, exposition: 1,
  },
  { // 6 — l'aube : ciel périwinkle, horizon rose pâle, le portique se reforme, points sombres
    nom: 'Aube',
    cam: [78.2, 1.6, -12.5], vise: [80, 5.0, -30], fov: 42,
    ciel: { zenith: '#6a5ec0', horizon: '#c8a0d8', lueur: '#f6d2e3', etoiles: 0, neb: 0, nebCol: '#c8a0d0', onde: 0, lueurLune: '#e8c8f0', lueurLuneI: 0.3 },
    lune: { i: 0.9, dir: [-0.5, 0.13, -0.86], r: 0.04, col: '#ece4fa' },
    eau: { profond: '#b88cc0', alpha: 0.45, refl: 1.0 },
    lumiere: { cle: '#ffd8ec', cleI: 1.8, amb: '#b890d0', ambI: 1.1, sol: '#7a5aa0', lanterne: 0, remp: 0.5 },
    petales: { densite: 0.6, taille: 0.1, bokeh: 0, vitesse: 0.8, c1: '#3a2540', c2: '#5a3a60', eclat: 0.4, sombre: 0.9, allonge: 1.3 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 1, c1: '#d8b4b8', c2: '#c09098', lum: 0.95, alpha: 1 },
    ruban: SANS_RUBAN, lanternes: 0, phare: 0, branche: 1, etoileFilante: 1, bloom: 0.45, exposition: 1.05,
  },
  { // 7 — le pied de page : crépuscule violet sur une eau noire, portique voilé
    nom: 'Réserver',
    cam: [80, 2.2, -10.5], vise: [80, 4.8, -30], fov: 44,
    ciel: { zenith: '#7a6cc0', horizon: '#4a3a78', lueur: '#55446d', etoiles: 0, neb: 0, nebCol: '#c8a0d0', onde: 0, lueurLune: '#7a62a0', lueurLuneI: 0.2 },
    lune: { i: 0, dir: [-0.5, 0.13, -0.86], r: 0.04, col: '#ece4fa' },
    eau: { profond: '#1f1e2a', alpha: 0.6, refl: 0.22 },
    lumiere: { cle: '#a090d0', cleI: 1.0, amb: '#5a4a88', ambI: 0.7, sol: '#201c2e', lanterne: 0, remp: 0.5 },
    petales: { densite: 0.6, taille: 0.09, bokeh: 0, vitesse: 0.6, c1: '#1a1220', c2: '#2a2030', eclat: 0.3, sombre: 0.95, allonge: 1.3 },
    arbre: { teinte: '#ffffff', lum: 1 }, ile: 0,
    torii: { forme: 1, c1: '#a08aa8', c2: '#806a90', lum: 0.7, alpha: 0.4 },
    ruban: SANS_RUBAN, lanternes: 0, phare: 0, branche: 1, etoileFilante: 1, bloom: 0.35, exposition: 1,
  },
];

export const CHAPITRES = BRUT.map(convertir);
export const N_CHAPITRES = CHAPITRES.length;

const mixer = (a, b, k) => a + (b - a) * k;

/** Interpole deux plans de même forme : nombres, tableaux (positions, couleurs, points) et sous-objets. */
export function melanger(a, b, k) {
  if (typeof a === 'number') return mixer(a, b, k);
  if (Array.isArray(a)) return a.map((v, i) => melanger(v, b[i], k));
  if (a && typeof a === 'object') {
    const o = {};
    for (const cle of Object.keys(a)) o[cle] = typeof a[cle] === 'string' ? a[cle] : melanger(a[cle], b[cle], k);
    return o;
  }
  return a;
}

/** Le plan courant : chapitre i, avancement t vers le suivant (0 à 1). */
export function plan(i, t) {
  const A = CHAPITRES[i], B = CHAPITRES[Math.min(i + 1, CHAPITRES.length - 1)];
  return t <= 0 ? A : melanger(A, B, t);
}
