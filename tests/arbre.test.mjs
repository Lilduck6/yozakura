import test from 'node:test';
import assert from 'node:assert/strict';
import { creerArbre, hasard, tourner } from '../js/lib/arbre.js';
import { CHAPITRES, N_CHAPITRES, melanger, plan, hexVersLineaire } from '../js/lib/chapitres.js';

test('le hasard est reproductible', () => {
  const a = hasard(5), b = hasard(5);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test('tourner conserve la longueur et fait un quart de tour', () => {
  const v = tourner([1, 0, 0], [0, 1, 0], Math.PI / 2);
  assert.ok(Math.abs(v[0]) < 1e-9 && Math.abs(v[2] + 1) < 1e-9);
});

test('le cerisier a de quoi fleurir, de la hauteur et rien de non fini', () => {
  const { segments, fleurs } = creerArbre({ graine: 11 });
  assert.ok(segments.length > 60, `${segments.length} branches`);
  assert.ok(fleurs.length > 8000, `${fleurs.length} fleurs`);
  const tout = [...segments.flatMap(s => [...s.a, ...s.b, s.r0, s.r1]), ...fleurs.flatMap(f => [...f.p, f.s])];
  assert.ok(tout.every(Number.isFinite));
  const haut = Math.max(...fleurs.map(f => f.p[1]));
  assert.ok(haut > 5 && haut < 10, `hauteur ${haut}`);
});

test('même graine, même arbre ; autre graine, autre arbre', () => {
  const a = creerArbre({ graine: 3 }), b = creerArbre({ graine: 3 }), c = creerArbre({ graine: 4 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.fleurs[10], c.fleurs[10]);
});

test('les branches sont reliées : chaque segment commence où finit un autre (sauf les deux troncs)', () => {
  const { segments } = creerArbre({ graine: 11 });
  const fins = new Set(segments.map(s => s.b.join()));
  assert.equal(segments.filter(s => !fins.has(s.a.join())).length, 2);
});

test('les polylignes de branches suivent les segments, et la densité règle le nombre de fleurs', () => {
  const t = creerArbre({ graine: 11, densite: 0.5 });
  assert.equal(t.branches.reduce((n, b) => n + b.pts.length - 1, 0), t.segments.length);
  assert.ok(t.branches.every(b => b.r0 > b.r1 && b.pts.length >= 3));
  assert.ok(t.fleurs.length > 5000 && t.fleurs.length < 11000, `${t.fleurs.length} fleurs`);
  assert.ok(t.fleurs.every(f => f.c >= 0 && f.c <= 1 && f.s > 0));
  assert.ok(creerArbre({ graine: 11, densite: 0.25 }).fleurs.length < t.fleurs.length);
});

test('chaque chapitre a les mêmes réglages (le mélange ne perd rien)', () => {
  assert.equal(N_CHAPITRES, 8);
  const cles = o => Object.keys(o).sort().join();
  for (const c of CHAPITRES) {
    assert.equal(cles(c), cles(CHAPITRES[0]));
    assert.equal(cles(c.ciel), cles(CHAPITRES[0].ciel));
    assert.equal(cles(c.petales), cles(CHAPITRES[0].petales));
  }
});

test('melanger : bornes exactes et milieu', () => {
  const a = CHAPITRES[0], b = CHAPITRES[2];
  assert.deepEqual(melanger(a, b, 0).cam, a.cam);
  assert.deepEqual(melanger(a, b, 1).cam, b.cam);
  assert.ok(Math.abs(melanger(a, b, 0.5).torii.forme - 0.3) < 1e-9);
  assert.deepEqual(plan(7, 0.7), CHAPITRES[7]);
  assert.equal(melanger(a, b, 0.5).ruban.pts.length, 4);
});

test('les couleurs sont converties en linéaire', () => {
  assert.deepEqual(hexVersLineaire('#000000'), [0, 0, 0]);
  assert.deepEqual(hexVersLineaire('#ffffff'), [1, 1, 1]);
  assert.ok(hexVersLineaire('#808080')[0] < 0.25);
});
