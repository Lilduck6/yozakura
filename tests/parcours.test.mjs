import test from 'node:test';
import assert from 'node:assert/strict';
import { situer, visibilites, bornes } from '../js/lib/parcours.js';

const vh = 900;
const tops = bornes([1800, 1620, 1800, 1620, 1980, 1170]);       // 6 chapitres
const fin = tops.at(-1);
const pas = Array.from({ length: Math.floor((fin - vh) / 20) + 1 }, (_, k) => k * 20);

test('la position avance sans jamais reculer, de 0 jusqu’au dernier chapitre', () => {
  let prec = -1;
  for (const y of pas) {
    const { pos } = situer(y, vh, tops);
    assert.ok(pos >= prec - 1e-9, `recul à y=${y}`);
    assert.ok(pos >= 0 && pos <= 5 + 1e-9);
    prec = pos;
  }
  assert.equal(situer(0, vh, tops).pos, 0);
  assert.ok(Math.abs(situer(fin - vh, vh, tops).pos - 5) < 1e-6);
});

test('i et t découpent pos ; t reste dans [0, 1] ; le dernier chapitre n’a pas de suivant', () => {
  for (const y of pas) {
    const { pos, i, t } = situer(y, vh, tops);
    assert.ok(t >= 0 && t <= 1 + 1e-9);
    assert.ok(Math.abs(i + t - pos) < 1e-6 || i === 5);
  }
  assert.equal(situer(fin - vh, vh, tops).i, 5);
  assert.equal(situer(fin - vh, vh, tops).t, 0);
});

test('au milieu d’un chapitre la scène est entièrement dans ce chapitre', () => {
  for (let k = 0; k < 6; k++) {
    const y = (tops[k] + tops[k + 1]) / 2 - vh / 2;
    const s = situer(Math.max(0, y), vh, tops);
    assert.equal(s.i, k);
    assert.ok(s.t < 0.02 || k === 5, `chapitre ${k} : t = ${s.t}`);
  }
});

test('à la frontière, la scène est à mi-chemin entre les deux chapitres', () => {
  for (let k = 1; k < 6; k++) {
    const s = situer(tops[k] - vh / 2, vh, tops);
    assert.equal(s.i, k - 1);
    assert.ok(Math.abs(s.t - 0.5) < 0.02, `frontière ${k} : t = ${s.t}`);
  }
});

test('les avancements locaux sont dans [0, 1] et croissent avec le défilement', () => {
  let prec = Array(6).fill(0);
  for (const y of pas) {
    const { locals } = situer(y, vh, tops);
    locals.forEach((l, k) => { assert.ok(l >= 0 && l <= 1); assert.ok(l >= prec[k] - 1e-9); prec[k] = l; });
  }
});

test('visibilités : bornées, et jamais deux textes lisibles en même temps', () => {
  for (const y of pas) {
    const v = visibilites(y, vh, tops);
    for (const c of v) for (const x of [c.vis, c.e, c.x, c.mot.vis]) assert.ok(x >= -1e-9 && x <= 1 + 1e-9);
    const lisibles = v.filter(c => c.vis > 0.45).length;
    assert.ok(lisibles <= 1, `y=${y} : ${lisibles} textes lisibles`);
    const total = v.reduce((a, c) => a + c.vis, 0);
    assert.ok(total <= 1.05, `y=${y} : somme ${total}`);
  }
});

test('visibilités : au centre d’un chapitre, son texte est pleinement visible', () => {
  for (let k = 0; k < 6; k++) {
    const y = Math.max(0, (tops[k] + tops[k + 1]) / 2 - vh / 2);
    const v = visibilites(y, vh, tops);
    assert.ok(v[k].vis > 0.99, `chapitre ${k}`);
    assert.ok(v[k].mot.vis > 0.99, `mot du chapitre ${k}`);
  }
});

test('le premier chapitre est visible dès le haut de page ; le dernier le reste jusqu’en bas', () => {
  assert.equal(visibilites(0, vh, tops)[0].vis, 1);
  assert.ok(visibilites(fin - vh, vh, tops)[5].vis > 0.99);
});

test('robustesse : un écran de taille nulle (onglet en arrière-plan) ne produit jamais de valeur invalide', () => {
  for (const [y, h, t] of [[0, 0, [0, 0, 0, 0, 0, 0, 0]], [500, 0, [0, 0, 0, 0, 0, 0, 0]], [0, 900, [0, 0, 0, 0, 0, 0, 0]], [7000, 800, [0, 0, 0, 0, 0, 0, 0]]]) {
    const s = situer(y, h, t);
    const v = visibilites(y, h, t);
    for (const x of [s.pos, s.t, s.i, s.courant, ...s.locals]) assert.ok(Number.isFinite(x), `situer(${y}, ${h}) : ${x}`);
    assert.ok(Number.isInteger(s.i) && s.i >= 0 && s.i <= 5);
    for (const c of v) for (const x of [c.vis, c.e, c.x, c.mot.vis, c.mot.e, c.mot.x]) assert.ok(Number.isFinite(x), `visibilites(${y}, ${h}) : ${x}`);
  }
});
