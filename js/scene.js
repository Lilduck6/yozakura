// Scène WebGL unique (Three.js, sans build), refaite d'après le short de référence : un ciel de nuit (shader : dégradé vin, fumée lumineuse, étoiles,
// lune à cratères), une eau qui reflète ce ciel, une île de roche, un cerisier au tronc pâle dont les fleurs sont de vraies fleurs à cinq pétales
// (une InstancedBufferGeometry), une lanterne de pierre, un portique FAIT de pétales qui se rassemblent, un ruban de pétales (le câble qui suit le
// défilement), des lanternes de papier dans la couronne, des pétales qui tombent (nets, flous, ou sombres), une brindille fleurie au premier plan,
// une étoile filante et un halo (bloom). Elle ne décide rien : main.js lui donne l'état (chapitre, avancement, pointeur, intro) à chaque image.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { creerArbre, hasard } from './lib/arbre.js?v=26';
import { plan, CHAPITRES, POS_TORII } from './lib/chapitres.js?v=26';

const mixer = (a, b, k) => a + (b - a) * k;
const lisse = t => t * t * (3 - 2 * t);
const borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hex = h => new THREE.Color(h);

// ——————————————————————————————————— le ciel est une fonction de la direction, partagée par le ciel et l'eau
const CIEL = /* glsl */`
  uniform vec3 uZen, uHor, uLueur, uLuneCol, uLuneDir, uLueurLune, uNebCol;
  uniform float uEtoiles, uLuneI, uLuneR, uT, uNeb, uOnde;

  float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float bruit(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y);
  }
  float fbm(vec2 p) { return .5 * bruit(p) + .25 * bruit(p * 2.03 + 7.1) + .125 * bruit(p * 4.01 + 3.7) + .0625 * bruit(p * 8.07 + 1.3); }

  // cratères : cinq couches de cellules de plus en plus fines, tailles et profondeurs variées, bords brisés par du bruit
  float cratere(vec2 q) {
    float s = 0.;
    for (int i = 0; i < 5; i++) {
      float echelle = 3.2 * pow(1.85, float(i));
      vec2 g = q * echelle + float(i) * 17.3;
      vec2 id = floor(g), f = fract(g) - .5;
      vec2 o = (vec2(h21(id + 1.3), h21(id + 7.7)) - .5) * .7;
      float rad = .12 + .3 * h21(id + 3.1);
      vec2 pf = f - o;
      float d = length(pf) / rad * (1. + .25 * (bruit(pf * 9. + id) - .5));
      float actif = step(.35, h21(id + 9.9));
      s += actif * (-.3 * smoothstep(1., .65, d) + .3 * smoothstep(.62, 1., d) * smoothstep(1.35, 1., d)) / (1. + float(i) * .55);
    }
    return s;
  }

  vec3 ciel(vec3 d) {
    float y = max(d.y, 0.);
    vec3 col = mix(uHor, uZen, pow(y, .5));
    col += uLueur * exp(-y * 7.) * .85;
    float ang = acos(clamp(dot(d, uLuneDir), -1., 1.));
    // le halo large de la lune : c'est lui qui éclaircit un côté du ciel
    col += uLueurLune * (exp(-ang * 3.4) * .3 + exp(-ang * 9.) * .6);
    // fumée lumineuse : de larges bandes en diagonale, plus claires que le ciel
    if (uNeb > .01) {
      float s = d.x * .9 - d.y * 1.7;
      float nb = fbm(vec2(s * 3.4 + uT * .012, d.z * 1.7 + d.y * 2.2));
      float bande = smoothstep(.40, .85, nb) * smoothstep(-.02, .22, d.y) * (1. - smoothstep(.55, .98, d.y));
      col += uNebCol * bande * uNeb * .5;
    }
    // la ligne lumineuse qui ondule à l'horizon
    if (uOnde > .01) {
      float w = d.y - .014 - .012 * sin(d.x * 26. + uT * .8) - .006 * sin(d.x * 61. - uT * 1.3);
      col += vec3(.78, .72, .98) * (exp(-w * w * 9000.) * 1.1 + exp(-abs(d.y) * 16.) * .14) * uOnde;
    }
    // étoiles : des cellules de l'espace, une étoile par cellule sur mille
    vec3 g = d * 150.;
    vec3 id = floor(g), f = fract(g) - .5;
    float h = h31(id);
    vec3 dec = (vec3(h31(id + 1.7), h31(id + 2.9), h31(id + 4.1)) - .5) * .6;
    float etoile = step(.986, h) * smoothstep(.3, 0., length(f - dec)) * (.55 + .45 * sin(uT * 2. + h * 80.));
    col += vec3(.95, .9, 1.) * etoile * uEtoiles * smoothstep(.04, .4, d.y) * 1.6;
    // la lune : un disque texturé (mers sombres, cratères, bord assombri)
    if (ang < uLuneR * 1.25) {
      float disque = 1. - smoothstep(uLuneR * .975, uLuneR, ang);
      vec3 u = normalize(cross(uLuneDir, vec3(0., 1., 0.))), v = cross(u, uLuneDir);
      vec2 q = vec2(dot(d, u), dot(d, v)) / uLuneR;
      float mers = smoothstep(.42, .66, fbm(q * 1.5 + 3.) + .25 * (fbm(q * 4. + 9.) - .5));
      float relief = clamp(mix(.5, 1., mers) + cratere(q) * .55 + (fbm(q * 18.) - .5) * .32, .15, 1.15);
      float bord = sqrt(max(1. - dot(q, q), 0.));
      col += uLuneCol * uLuneI * disque * relief * (.62 + .38 * bord) * vec3(.96, .94, 1.);
      col += uLuneCol * uLuneI * exp(-ang * 38.) * .5;
    }
    return col;
  }`;

const VERT_CIEL = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
    gl_Position = p.xyww;
  }`;
const FRAG_CIEL = /* glsl */`
  ${CIEL}
  varying vec3 vDir;
  void main() { gl_FragColor = vec4(ciel(normalize(vDir)), 1.); }`;

const VERT_EAU = /* glsl */`
  varying vec3 vW;
  void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG_EAU = /* glsl */`
  ${CIEL}
  uniform vec3 uProfond, uLanterne;
  uniform float uAlpha, uRefl, uLanterneI;
  varying vec3 vW;
  void main() {
    vec3 voir = vW - cameraPosition;
    float dist = length(voir);
    vec3 v = voir / dist;
    vec2 p = vW.xz;
    // vagues : la pente est la somme de quelques ondes, atténuée avec la distance (pas de moiré)
    vec2 g = vec2(cos(p.x * .9 + uT * .8), cos(p.y * 1.1 - uT * .6)) * .05
           + vec2(cos(p.x * 2.3 + p.y * 1.7 + uT * 1.3), cos(p.y * 2.6 - p.x * 1.4 + uT * 1.1)) * .03
           + vec2(cos(p.x * 5.1 - p.y * 3.3 + uT * 1.9), cos(p.y * 4.7 + p.x * 2.9 - uT * 1.6)) * .016
           + vec2(cos(p.x * 11. + p.y * 7. + uT * 2.6), cos(p.y * 9.5 - p.x * 6. - uT * 2.2)) * .008;
    g += (vec2(bruit(p * .6 + uT * .05), bruit(p * .6 + 31.7 - uT * .04)) - .5) * .09;
    g *= 1. / (1. + dist * .03);
    vec3 n = normalize(vec3(g.x, 1., g.y));
    vec3 r = reflect(v, n);
    r.y = abs(r.y) + .001;
    r = normalize(r);
    float fres = pow(1. - max(dot(-v, n), 0.), 4.) * .9 + .1;
    vec3 col = mix(uProfond, ciel(r), clamp(fres * uRefl, 0., 1.));
    // le reflet de la lune se brise en paillettes sur les vagues
    float s = max(dot(r, uLuneDir), 0.);
    float pail = pow(bruit(p * 7. + vec2(uT * .5, -uT * .3)), 10.);
    col += uLuneCol * uLuneI * (pow(s, 700.) * 5. + pow(s, 110.) * .45 + pow(s, 22.) * .12 + pow(s, 7.) * pail * 1.8) * fres * uRefl;
    // la lanterne laisse une traînée chaude sur l'eau
    float dl = length(p - uLanterne.xz);
    col += vec3(1., .5, .18) * uLanterneI * exp(-dl * .42) * (.55 + .45 * bruit(p * 3. + uT)) * .4 * fres;
    col = mix(col, uHor + uLueur * .85 + uLueurLune * .25, smoothstep(90., 340., dist));
    gl_FragColor = vec4(col, uAlpha);
  }`;

// ——————————————————————————————————— les fleurs : une InstancedBufferGeometry de petits quads orientés, tout dans le vertex shader
// Servent pour le cerisier, le portique (qui se rassemble) et la brindille du premier plan.
const VERT_FLEUR = /* glsl */`
  attribute vec3 aPos, aNor;
  attribute vec4 aSeed, aCol;
  attribute float aSize;
  uniform float uT, uForm, uSway, uTaille;
  uniform vec3 uLumDir;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vL;
  void main() {
    vUv = uv;
    float inv = 1. - clamp(uForm, 0., 1.);
    vec3 p = aPos;
    // dispersé : un grand tourbillon autour de l'endroit où le portique va se former
    vec3 off = (aSeed.xyz - .5) * 2. * vec3(30., 22., 30.) * inv * inv;
    float a = inv * inv * (aSeed.w * 5. + uT * .45);
    off.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * off.xz;
    p += off;
    p += vec3(sin(uT * 1.1 + aPos.x * .9 + aPos.y * .7), cos(uT * .9 + aPos.z * .8), sin(uT * 1.3 + aPos.y * 1.1)) * .05 * uSway;
    vec3 n = normalize(aNor + .22 * uSway * vec3(sin(uT * 1.3 + aSeed.x * 40.), cos(uT * 1.1 + aSeed.y * 40.), sin(uT * .9 + aSeed.z * 40.)));
    vec3 up = abs(n.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.);
    vec3 t = normalize(cross(up, n));
    vec3 b = cross(n, t);
    float r = aSeed.w * 6.2832 + uT * .15 * uSway * (aSeed.x - .5);
    vec3 t2 = t * cos(r) + b * sin(r);
    vec3 b2 = cross(n, t2);
    vec3 q = (t2 * position.x + b2 * position.y) * aSize * uTaille * (.55 + .45 * (1. - inv));
    vec4 w = modelMatrix * vec4(p + q, 1.);
    vec3 nw = normalize(mat3(modelMatrix) * n);
    vL = .55 + .45 * abs(dot(nw, uLumDir));
    vCol = aCol;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG_FLEUR = /* glsl */`
  uniform sampler2D uTex;
  uniform vec3 uTint, uTint2;
  uniform float uLum, uGlow, uAlpha;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vL;
  void main() {
    vec4 t = texture2D(uTex, vUv);
    if (t.a < .45) discard;
    if (uAlpha < .999 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > uAlpha) discard;
    vec3 c = t.rgb * vCol.rgb * mix(uTint, uTint2, vCol.w) * (vL * uLum + uGlow);
    gl_FragColor = vec4(c, 1.);
  }`;

// ——————————————————————————————————— les pétales qui tombent : nets, flous (bokeh) ou sombres
const VERT_PETALE = /* glsl */`
  attribute vec4 aGraine;
  uniform float uT, uDens, uTaille, uVit, uAllonge;
  uniform vec3 uBoite, uCentre;
  varying vec2 vUv;
  varying float vA;
  varying float vMel;
  void main() {
    vUv = uv;
    float actif = step(aGraine.w, uDens);
    float rot = fract(aGraine.x * 91.7) * 6.2832 + uT * (.4 + aGraine.z) * .6;
    float chute = uT * uVit * (.3 + .7 * aGraine.y);
    vec3 p;
    p.x = mod(aGraine.x * uBoite.x + uT * .22 * uVit * (.4 + aGraine.z) + sin(uT * .5 + aGraine.z * 30.) * .9, uBoite.x) - uBoite.x * .5;
    p.y = mod(aGraine.y * uBoite.y - chute, uBoite.y) - uBoite.y * .5;
    p.z = mod(aGraine.z * uBoite.z + sin(uT * .35 + aGraine.x * 20.) * .7, uBoite.z) - uBoite.z * .5;
    p += uCentre;
    vec4 mv = viewMatrix * vec4(p, 1.);
    float dist = -mv.z;
    float taille = uTaille * (.55 + .9 * fract(aGraine.y * 13.7)) * actif;
    // le pétale se retourne en tombant : sa largeur apparente oscille
    float bascule = .35 + .65 * abs(cos(uT * (1. + aGraine.x) + aGraine.z * 20.));
    vec2 c = position.xy * taille * vec2(.5 * bascule, .5 * uAllonge / 1.7 * 1.4);
    float cs = cos(rot), sn = sin(rot);
    c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
    mv.xy += c;
    gl_Position = projectionMatrix * mv;
    vA = smoothstep(.5, 2.4, dist) * smoothstep(120., 50., dist);
    vMel = fract(aGraine.x * 7.3 + aGraine.z * 3.1);
  }`;
const FRAG_PETALE = /* glsl */`
  uniform vec3 uC1, uC2, uCSombre;
  uniform float uBokeh, uEclat, uSombre;
  varying vec2 vUv;
  varying float vA;
  varying float vMel;
  void main() {
    vec2 c = (vUv - .5) * 2.;
    c.y += c.x * c.x * .3;                                   // un pétale est un peu courbe
    float r = length(c * vec2(1.05, .9));
    float encoche = smoothstep(.22, 0., abs(c.x)) * smoothstep(.55, .95, c.y) * .9 * (1. - uBokeh);
    float bord = mix(.18, .8, uBokeh);
    float a = smoothstep(1., 1. - bord, r) * (1. - encoche) * mix(1., .6, uBokeh) * vA;
    if (a < .01) discard;
    bool sombre = fract(vMel * 13.1) < uSombre;
    vec3 col = sombre ? uCSombre : mix(uC1, uC2, vMel) * (.72 + .5 * (1. - r) + .25 * c.y * .5);
    gl_FragColor = vec4(col * (sombre ? 1. : uEclat), a);
  }`;

// ——————————————————————————————————— le ruban : un câble de pétales qui suit le défilement (la courbe est lue dans une texture)
const VERT_RUBAN = /* glsl */`
  attribute vec4 aGraine;
  uniform sampler2D uChemin;
  uniform float uN, uT, uLarg, uTaille, uVis, uFlux, uEcart;
  varying vec2 vUv;
  varying float vA, vMel, vCoeur;
  vec3 pt(float t) {
    float f = clamp(t, 0., 1.) * (uN - 1.);
    float i = floor(f), k = f - i;
    vec3 a = texelFetch(uChemin, ivec2(int(i), 0), 0).xyz;
    vec3 b = texelFetch(uChemin, ivec2(int(min(i + 1., uN - 1.)), 0), 0).xyz;
    return mix(a, b, k);
  }
  void main() {
    vUv = uv;
    // chaque pétale coule le long du câble ; la queue s'étire quand on défile vite (uEcart)
    float s = fract(aGraine.x + uT * uFlux * (.35 + .65 * aGraine.y) * .05);
    float profil = pow(sin(3.1416 * s), .55);
    vec3 c = pt(s);
    vec3 tg = normalize(pt(s + .006) - pt(s - .006) + vec3(1e-5));
    vec3 n = normalize(cross(tg, vec3(0., 1., 0.)) + vec3(1e-4));
    vec3 b = cross(tg, n);
    float jet = step(.84, aGraine.w);                        // quelques pétales sont projetés loin du câble
    float larg = uLarg * profil * (1. + jet * 2.6 + uEcart * 6.);
    float ang = aGraine.z * 6.2832 + s * 13. + uT * .7;
    float r = larg * pow(aGraine.y, .55);
    vec3 p = c + (n * cos(ang) + b * sin(ang)) * r;
    p += vec3(sin(uT * .7 + aGraine.z * 30.), cos(uT * .6 + aGraine.x * 20.), sin(uT * .5 + aGraine.y * 25.)) * .12;
    vec4 mv = viewMatrix * vec4(p, 1.);
    float dist = -mv.z;
    float bascule = .3 + .7 * abs(cos(uT * (1.2 + aGraine.x) + aGraine.z * 20.));
    vec2 q = position.xy * uTaille * (.6 + .8 * fract(aGraine.y * 13.7)) * (1. - .25 * jet) * vec2(.6 * bascule, .9);
    float rot = aGraine.w * 6.2832 + uT * (.6 + aGraine.z);
    mv.xy += vec2(q.x * cos(rot) - q.y * sin(rot), q.x * sin(rot) + q.y * cos(rot));
    gl_Position = projectionMatrix * mv;
    vA = smoothstep(.4, 2.2, dist) * smoothstep(.0, .1, s) * (1. - smoothstep(.88, 1., s)) * uVis;
    vMel = fract(aGraine.x * 7.3 + aGraine.z * 3.1);
    vCoeur = 1. - pow(aGraine.y, .55);
  }`;
const FRAG_RUBAN = /* glsl */`
  uniform vec3 uC1, uC2;
  uniform float uEclat;
  varying vec2 vUv;
  varying float vA, vMel, vCoeur;
  void main() {
    vec2 c = (vUv - .5) * 2.;
    float r = length(vec2(c.x * 1.3, c.y * .9));
    float encoche = smoothstep(.22, 0., abs(c.x)) * smoothstep(.45, .85, c.y) * .9;
    float a = smoothstep(1., .82, r) * (1. - encoche) * vA;
    if (a < .01) discard;
    vec3 col = mix(uC1, uC2, vMel) * (.65 + .45 * (1. - r)) * (1. + vCoeur * .55);
    gl_FragColor = vec4(col * uEclat, a * .9);
  }`;

const VERT_ETOILE = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FRAG_ETOILE = /* glsl */`
  uniform float uA, uProg;
  varying vec2 vUv;
  void main() {
    // un arc fin : la tête avance le long de la courbe (uProg de 0 à 1), la traînée s'efface derrière elle
    float x = vUv.x;
    float yc = .5 + .24 * sin(x * 3.1416) - .12;
    float d = abs(vUv.y - yc);
    float derriere = clamp((uProg - x) / .55, 0., 1.);
    float trait = smoothstep(.028, .0, d) * (1. - derriere) * step(x, uProg) * smoothstep(0., .08, x);
    vec2 tete = vec2(uProg, .5 + .24 * sin(uProg * 3.1416) - .12);
    float lueur = exp(-length((vUv - tete) * vec2(1., 5.)) * 26.);
    float anneau = smoothstep(.02, .0, abs(length((vUv - tete) * vec2(1., 5.)) - .05)) * .6;
    float a = (trait * .9 + lueur * 1.6 + anneau) * uA;
    gl_FragColor = vec4(vec3(1., .94, 1.) * a * 2.2, a);
  }`;

// la lanterne de papier : un ballon à nervures, rond et lumineux
const VERT_LAMPION = /* glsl */`
  varying vec2 vUv;
  varying vec3 vN, vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG_LAMPION = /* glsl */`
  uniform float uHi, uT;
  varying vec2 vUv;
  varying vec3 vN, vV;
  float ligne(float x, float w) { float f = abs(fract(x) - .5); return smoothstep(.5 - w, .5, f); }
  void main() {
    float nerv = max(ligne(vUv.x * 22., .045), ligne(vUv.y * 9. + .5, .05));
    float haut = vUv.y;
    float cal = smoothstep(.0, .09, haut) * smoothstep(1., .91, haut);           // les calottes sombres, en haut et en bas
    float face = pow(max(dot(normalize(vN), normalize(vV)), 0.), 1.4);         // le papier est plus lumineux au centre
    vec3 coeur = vec3(1., .72, .32), bord = vec3(.9, .22, .03);
    vec3 col = mix(bord, coeur, face) * (.75 + uHi * 1.3 + .12 * sin(uT * 6. + vUv.x * 9.));
    col *= 1. - nerv * (.55 - .25 * face);
    col = mix(vec3(.08, .02, .01), col, cal);
    gl_FragColor = vec4(col, 1.);
  }`;

// ——————————————————————————————————— les textures dessinées au chargement (rien à télécharger)
/** Une fleur de cerisier à cinq pétales échancrés, blanche (la couleur vient de l'instance), cœur plus sombre. */
function texFleur() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  for (let i = 0; i < 5; i++) {
    g.save();
    g.rotate((i * 2 * Math.PI) / 5);
    const gr = g.createRadialGradient(0, -6, 2, 0, -34, 36);
    gr.addColorStop(0, 'rgb(205,170,185)');
    gr.addColorStop(0.45, 'rgb(250,240,246)');
    gr.addColorStop(1, 'rgb(255,255,255)');
    g.beginPath();
    g.moveTo(0, -2);
    g.bezierCurveTo(-30, -18, -27, -56, -7, -59);
    g.lineTo(0, -50);
    g.lineTo(7, -59);
    g.bezierCurveTo(27, -56, 30, -18, 0, -2);
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = 'rgba(160,110,135,.35)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -6); g.lineTo(0, -44); g.stroke();
    g.restore();
  }
  const gc = g.createRadialGradient(0, 0, 0, 0, 0, 17);
  gc.addColorStop(0, 'rgba(90,20,50,1)');
  gc.addColorStop(1, 'rgba(90,20,50,0)');
  g.fillStyle = gc;
  g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Un halo doux (disque dégradé), pour les lueurs de la lanterne. */
function texHalo() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ——————————————————————————————————— le décor, construit une fois
/** Roche : une icosphère aplatie, lissée, déformée, colorée par la pente (violet sombre) et piquetée de points clairs. */
function geometrieIle(graine, rayon, aplat, haut) {
  let g = new THREE.IcosahedronGeometry(rayon, 4);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const alea = hasard(graine);
  const dec = Array.from({ length: 3 }, () => alea() * 100);
  const bruit = (x, y, z) => Math.sin(x * 1.7 + dec[0]) * Math.sin(y * 1.9 + dec[1]) * Math.sin(z * 1.5 + dec[2]);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.2 * bruit(x, y, z) + 0.08 * bruit(x * 2.7, y * 2.7, z * 2.7) + 0.03 * bruit(x * 7.1, y * 7.1, z * 7.1);
    p.setXYZ(i, x * k * aplat, (y > 0 ? y * haut : y * 0.8) * k, z * k * (aplat * 0.82));
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const roche = new THREE.Color('#2e2842'), mousse = new THREE.Color('#5a4e78'), clair = new THREE.Color('#d8cce8'), t = new THREE.Color();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = borne((n.getY(i) - 0.3) * 2.0) * (0.6 + 0.4 * alea());
    t.copy(roche).lerp(mousse, k);
    if (alea() > 0.955) t.lerp(clair, 0.7);                    // les points clairs de la roche
    col.set([t.r, t.g, t.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Un tube lissé le long d'une polyligne, qui s'effile ; `evase` élargit le pied (racines). */
function tube(pts, r0, r1, evase = 0, R = 7) {
  const courbe = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), false, 'centripetal');
  const N = Math.max(5, (pts.length - 1) * 4);
  const cadres = courbe.computeFrenetFrames(N, false);
  const pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, P = courbe.getPointAt(u);
    const r = mixer(r0, r1, u) * (1 + evase * Math.exp(-Math.max(P.y, 0) * 3.5));
    for (let j = 0; j < R; j++) {
      const a = (j / R) * Math.PI * 2;
      const nx = cadres.normals[i].x * Math.cos(a) + cadres.binormals[i].x * Math.sin(a);
      const ny = cadres.normals[i].y * Math.cos(a) + cadres.binormals[i].y * Math.sin(a);
      const nz = cadres.normals[i].z * Math.cos(a) + cadres.binormals[i].z * Math.sin(a);
      pos.push(P.x + nx * r, P.y + ny * r, P.z + nz * r);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * R + j, b = i * R + ((j + 1) % R), c = (i + 1) * R + j, d = (i + 1) * R + ((j + 1) % R);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Une InstancedBufferGeometry de quads : un attribut par instance (position, normale, graine, couleur, taille). */
function geometrieFleurs(n, data) {
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(data.pos, 3));
  g.setAttribute('aNor', new THREE.InstancedBufferAttribute(data.nor, 3));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(data.seed, 4));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(data.col, 4));
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(data.size, 1));
  g.instanceCount = n;
  return g;
}

function materiauFleurs(tex, commun, regl = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT_FLEUR, fragmentShader: FRAG_FLEUR, side: THREE.DoubleSide,
    uniforms: {
      uT: commun.uT, uLumDir: commun.uLumDir, uTex: { value: tex },
      uForm: { value: 1 }, uSway: { value: 1 }, uTaille: { value: 1 },
      uTint: { value: new THREE.Color(1, 1, 1) }, uTint2: { value: new THREE.Color(1, 1, 1) },
      uLum: { value: 1 }, uGlow: { value: 0.12 }, uAlpha: { value: 1 }, ...regl,
    },
  });
}

/** Le cerisier : deux troncs enroulés (tubes lissés, pâles) et des milliers de vraies fleurs. */
function construireCerisier(mobile, tex, commun) {
  const { branches, fleurs } = creerArbre({ graine: 11, profondeur: mobile ? 4 : 5, densite: mobile ? 0.3 : 0.5 });
  const groupe = new THREE.Group();
  const geos = branches.map(b => tube(b.pts, b.r0, b.r1, b.prof === 0 ? 0.9 : 0, b.prof < 2 ? 9 : 6));
  const tronc = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({
    color: 0xd2c2d4, roughness: 0.66, metalness: 0.02, emissive: 0x4a3650, emissiveIntensity: 0.7, envMapIntensity: 1.0,
  }));
  tronc.geometry.computeVertexNormals();
  groupe.add(tronc);

  // les fleurs : normale vers l'extérieur de la couronne (avec du hasard), couleur rose variée, plus sombre au cœur d'un bouquet
  const alea = hasard(5);
  fleurs.sort(() => alea() - 0.5);                  // ordre aléatoire : retirer des fleurs (qualité réduite) éclaircit la couronne sans la trouer
  const n = fleurs.length;
  const data = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), seed: new Float32Array(n * 4), col: new Float32Array(n * 4), size: new Float32Array(n) };
  const centre = new THREE.Vector3(0, 5.2, 0), v = new THREE.Vector3(), c = new THREE.Color();
  const palette = ['#ee91c3', '#ee91c3', '#ee91c3', '#ffc2dc', '#ffc2dc', '#d9468f', '#ffe3ef'].map(hex);
  fleurs.forEach((f, i) => {
    data.pos.set(f.p, i * 3);
    v.set(...f.p).sub(centre).normalize().multiplyScalar(0.8).add(new THREE.Vector3(alea() - 0.5, alea() - 0.5, alea() - 0.5).multiplyScalar(1.1)).normalize();
    data.nor.set([v.x, v.y, v.z], i * 3);
    data.seed.set([alea(), alea(), alea(), alea()], i * 4);
    const ao = mixer(0.5, 1, Math.pow(f.c, 0.8));
    c.copy(palette[Math.floor(alea() * palette.length)]);
    c.offsetHSL((alea() - 0.5) * 0.03, (alea() - 0.5) * 0.12, (alea() - 0.5) * 0.1);
    data.col.set([c.r * ao, c.g * ao, c.b * ao, 0], i * 4);
    data.size[i] = 0.42 * f.s + 0.1;
  });
  const mat = materiauFleurs(tex, commun);
  const nuage = new THREE.Mesh(geometrieFleurs(n, data), mat);
  nuage.frustumCulled = false;
  groupe.add(nuage);
  return { groupe, mat, matTronc: tronc.material, geo: nuage.geometry, n };
}

/** Lanterne de pierre (tōrō) : socle, fût, chambre ambrée, toit — pierre pâle rosée. */
function construireLanterne() {
  const g = new THREE.Group();
  const pierre = new THREE.MeshStandardMaterial({ color: 0xe6d6e2, roughness: 0.7, emissive: 0x4a2a44, emissiveIntensity: 0.5 });
  const feu = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.22).multiplyScalar(2.4), toneMapped: false });
  const ajouter = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
  ajouter(new THREE.CylinderGeometry(0.34, 0.4, 0.14, 8), pierre, 0.07);
  ajouter(new THREE.CylinderGeometry(0.1, 0.13, 0.62, 8), pierre, 0.45);
  ajouter(new THREE.CylinderGeometry(0.3, 0.2, 0.12, 8), pierre, 0.82);
  ajouter(new THREE.BoxGeometry(0.28, 0.3, 0.28), feu, 1.03);
  const pilier = new THREE.BoxGeometry(0.06, 0.32, 0.06);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const p = ajouter(pilier, pierre, 1.03); p.position.x = x * 0.17; p.position.z = z * 0.17; }
  ajouter(new THREE.ConeGeometry(0.5, 0.3, 4), pierre, 1.33).rotation.y = Math.PI / 4;
  ajouter(new THREE.SphereGeometry(0.07, 8, 6), pierre, 1.53);
  return g;
}

/** Le portique : des milliers de pétales posés dans le volume des piliers et des poutres (ils se rassemblent quand `uForm` passe à 1). */
function construireToriiPetales(mobile, tex, commun) {
  const alea = hasard(33);
  const pts = [];                                   // { p: [x,y,z], n: [x,y,z], c: 0..1 }
  const echant = (n, f) => { for (let i = 0; i < n * (mobile ? 0.55 : 1); i++) pts.push(f()); };
  for (const x of [-2.7, 2.7]) {
    echant(1700, () => {
      const y = alea() * 7.7, r = mixer(0.58, 0.42, y / 7.7), a = alea() * 6.2832, q = r * Math.sqrt(0.35 + 0.65 * alea());
      return { p: [x + Math.cos(a) * q, y, Math.sin(a) * q], n: [Math.cos(a), (alea() - 0.5) * 0.6, Math.sin(a)], c: alea() };
    });
  }
  const poutre = (n, cx, cy, lx, ly, lz, courbure = 0) => echant(n, () => {
    const u = (alea() * 2 - 1), x = cx + u * lx, y = cy + (alea() * 2 - 1) * ly + courbure * Math.pow(Math.abs(u), 3), z = (alea() * 2 - 1) * lz;
    return { p: [x, y, z], n: [(alea() - 0.5) * 0.5, alea() > 0.5 ? 1 : -0.4, (alea() - 0.5) * 1.6], c: alea() };
  });
  poutre(2000, 0, 8.05, 4.7, 0.3, 0.5, 0.75);        // kasagi : le chapeau relevé aux bouts
  poutre(650, 0, 7.3, 3.7, 0.22, 0.34);               // shimaki
  poutre(750, 0, 5.75, 3.2, 0.24, 0.26);              // nuki
  poutre(160, 0, 6.5, 0.28, 0.55, 0.26);              // la plaque centrale
  pts.sort(() => alea() - 0.5);
  const n = pts.length;
  const data = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), seed: new Float32Array(n * 4), col: new Float32Array(n * 4), size: new Float32Array(n) };
  pts.forEach((q, i) => {
    data.pos.set(q.p, i * 3);
    const l = Math.hypot(...q.n) || 1;
    data.nor.set([q.n[0] / l, q.n[1] / l, q.n[2] / l], i * 3);
    data.seed.set([alea(), alea(), alea(), alea()], i * 4);
    const ao = 0.72 + 0.28 * alea();
    data.col.set([ao, ao, ao, q.c], i * 4);
    data.size[i] = 0.2 + 0.2 * alea();
  });
  const mat = materiauFleurs(tex, commun, { uForm: { value: 0 }, uSway: { value: 0.8 }, uGlow: { value: 0.1 } });
  const maille = new THREE.Mesh(geometrieFleurs(n, data), mat);
  maille.frustumCulled = false;
  const groupe = new THREE.Group();
  groupe.add(maille);
  return { groupe, mat, geo: maille.geometry, n };
}

/** Les lanternes de papier de la couronne : des ballons ambrés qui flottent, avec leur lueur. */
function construireLampions(tex) {
  const groupe = new THREE.Group();
  // positions dans le champ de la caméra du chapitre 4 : x, y de -1 à 1, distance (relevées sur le short)
  const place = [[-0.38, 0.45, 5.2], [0.42, 0.66, 6.0], [-0.1, 0.0, 4.0], [0.46, 0.24, 4.6], [-0.4, -0.64, 4.8], [-0.28, -0.4, 3.8], [0.08, -0.46, 5.6], [0.7, -0.1, 6.2]];
  const lampions = place.map((q, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 20), new THREE.ShaderMaterial({
      vertexShader: VERT_LAMPION, fragmentShader: FRAG_LAMPION, uniforms: { uHi: { value: 0 }, uT: { value: 0 } },
    }));
    m.scale.set(1, 1.18, 1);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1, 0.55, 0.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    halo.scale.setScalar(2.6);
    const g = new THREE.Group();
    g.add(m, halo);
    groupe.add(g);
    return { g, m, halo, q, graine: i * 1.7 };
  });
  return { groupe, lampions };
}

/** La brindille fleurie du premier plan, accrochée à la caméra (en haut à gauche). */
function construireBrindille(tex, commun) {
  const alea = hasard(91);
  const groupe = new THREE.Group();
  const principale = [[-5.0, 2.9], [-3.9, 2.25], [-2.8, 1.75], [-1.7, 1.15]];
  const fourches = [[[-3.5, 2.1], [-3.0, 1.35], [-2.6, 0.75]], [[-2.5, 1.65], [-2.1, 1.05], [-1.9, 0.5]], [[-1.7, 1.15], [-1.1, 0.9], [-0.7, 0.35]]];
  const z = -6.2;
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a2430, roughness: 0.8, emissive: 0x1a0c18, emissiveIntensity: 0.6, transparent: true });
  const geos = [tube(principale.map(p => [p[0], p[1], z]), 0.1, 0.05, 0, 6), ...fourches.map(f => tube(f.map(p => [p[0], p[1], z]), 0.05, 0.02, 0, 5))];
  groupe.add(new THREE.Mesh(mergeGeometries(geos), mat));
  const n = 44;
  const data = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), seed: new Float32Array(n * 4), col: new Float32Array(n * 4), size: new Float32Array(n) };
  const bouts = [...fourches.map(f => f[f.length - 1]), principale[principale.length - 1], fourches[0][1], fourches[1][1]];
  for (let i = 0; i < n; i++) {
    const b = bouts[i % bouts.length];
    data.pos.set([b[0] + (alea() - 0.5) * 0.7, b[1] + (alea() - 0.5) * 0.6, z + (alea() - 0.5) * 0.3], i * 3);
    data.nor.set([0.15 * (alea() - 0.5), 0.15 * (alea() - 0.5), 1], i * 3);
    data.seed.set([alea(), alea(), alea(), alea()], i * 4);
    const k = 0.85 + 0.15 * alea();
    data.col.set([k, k, k, alea()], i * 4);
    data.size[i] = 0.3 + 0.18 * alea();
  }
  const fl = materiauFleurs(tex, commun, { uTint: { value: hex('#ffc9e2') }, uTint2: { value: hex('#ffe6f2') }, uLum: { value: 1.0 }, uGlow: { value: 0.25 }, uSway: { value: 1.4 } });
  const mesh = new THREE.Mesh(geometrieFleurs(n, data), fl);
  mesh.frustumCulled = false;
  groupe.add(mesh);
  return { groupe, mat, fl };
}

export function creerScene({ canvas, mobile = false, calme = false }) {
  let pr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(pr);
  let perdu = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); perdu = true; canvas.dispatchEvent(new CustomEvent('scene-perdue')); });
  canvas.addEventListener('webglcontextrestored', () => { perdu = false; canvas.dispatchEvent(new CustomEvent('scene-retrouvee')); });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 900);
  scene.add(camera);

  // ——— environnement pour les reflets de la roche et du tronc : un studio lilas et rose
  {
    const env = new THREE.Scene();
    const panneau = (w, h, x, y, z, intensite, teinte) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(teinte).multiplyScalar(intensite), side: THREE.DoubleSide, toneMapped: false }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    panneau(20, 10, -12, 14, 12, 3, 0xe8dcff);
    panneau(3, 26, 16, 2, -6, 8, 0xc9a2ff);
    panneau(22, 5, 0, -14, 10, 1.4, 0xff7ac0);
    panneau(6, 6, 6, 6, 18, 2, 0xffffff);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 0.7;
    pmrem.dispose();
  }

  const texF = texFleur(), texH = texHalo();
  const commun = { uT: { value: 0 }, uLumDir: { value: new THREE.Vector3(0.3, 0.5, 0.8).normalize() } };

  // ——— ciel
  const uCiel = {
    uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLueur: { value: new THREE.Color() },
    uLuneCol: { value: new THREE.Color() }, uLuneDir: { value: new THREE.Vector3(0, 0.2, -1) },
    uLueurLune: { value: new THREE.Color() }, uNebCol: { value: new THREE.Color() },
    uEtoiles: { value: 1 }, uLuneI: { value: 1 }, uLuneR: { value: 0.06 }, uT: commun.uT, uNeb: { value: 0 }, uOnde: { value: 0 },
  };
  const ciel = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), new THREE.ShaderMaterial({
    vertexShader: VERT_CIEL, fragmentShader: FRAG_CIEL, uniforms: uCiel, side: THREE.BackSide, depthWrite: false, depthTest: false,
  }));
  ciel.renderOrder = -10;
  ciel.frustumCulled = false;
  scene.add(ciel);

  // ——— eau (transparente : on devine le reflet des objets, mis la tête en bas, sous le plan)
  const uEau = { ...uCiel, uProfond: { value: new THREE.Color() }, uAlpha: { value: 0.5 }, uRefl: { value: 1 }, uLanterne: { value: new THREE.Vector3(3.2, 1, 1.0) }, uLanterneI: { value: 1 } };
  const eau = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    vertexShader: VERT_EAU, fragmentShader: FRAG_EAU, uniforms: uEau, transparent: true, depthWrite: false,
  }));
  eau.renderOrder = 1;
  scene.add(eau);

  // ——— l'île, son cerisier, sa lanterne (rendus deux fois : à l'endroit, et renversés pour le reflet)
  const ileG = new THREE.Group();
  const matRoche = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.22, envMapIntensity: 1.3 });
  const ile = new THREE.Mesh(geometrieIle(3, 3.6, 1.25, 0.62), matRoche);
  ile.position.y = 0.2;
  ileG.add(ile);
  for (const [x, z, r, s] of [[-4.6, 3.4, 0.9, 1], [3.9, 3.2, 0.7, 4], [-1.5, 5.4, 0.45, 8], [5.4, -1.6, 0.8, 6]]) {
    const caillou = new THREE.Mesh(geometrieIle(s, r, 1.1, 0.8), matRoche);
    caillou.position.set(x, 0.05, z);
    ileG.add(caillou);
  }
  const cerisier = construireCerisier(mobile, texF, commun);
  cerisier.groupe.position.set(-0.5, 1.15, -0.2);
  cerisier.groupe.rotation.y = 0.4;
  cerisier.groupe.scale.setScalar(0.86);
  ileG.add(cerisier.groupe);
  const lanterne = construireLanterne();
  lanterne.position.set(3.2, 1.05, 1.0);
  lanterne.scale.setScalar(1.55);
  ileG.add(lanterne);
  const lueurLanterne = new THREE.Sprite(new THREE.SpriteMaterial({ map: texH, color: new THREE.Color(1, 0.68, 0.72), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
  lueurLanterne.scale.setScalar(2.2);
  lueurLanterne.position.set(3.2, 2.7, 1.0);
  ileG.add(lueurLanterne);
  scene.add(ileG);
  const refletIle = ileG.clone();
  refletIle.scale.y = -1;
  scene.add(refletIle);

  // ——— le portique de pétales, loin de l'île
  const torii = construireToriiPetales(mobile, texF, commun);
  const toriiG = torii.groupe;
  toriiG.position.set(...POS_TORII);
  scene.add(toriiG);
  const refletTorii = toriiG.clone();
  refletTorii.scale.y = -1;
  scene.add(refletTorii);

  // ——— le phare lointain du plan 5 : une digue sombre, un phare, trois lumières chaudes, à l'horizon à droite
  const phareG = new THREE.Group();
  {
    const sombre = new THREE.MeshBasicMaterial({ color: 0x1c1128 });
    const ambreM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.7, 0.3).multiplyScalar(2.5), toneMapped: false });
    const boite = (w, h, d, x, y, z, m = sombre) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); phareG.add(b); return b; };
    boite(46, 1.1, 2.4, 0, 0.55, 0);                                  // la digue
    const tour = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 6.2, 10), sombre);
    tour.position.set(15, 4.2, 0);
    phareG.add(tour);
    boite(1.9, 0.3, 1.9, 15, 7.4, 0);
    boite(1.1, 1.0, 1.1, 15, 8.0, 0, ambreM);                         // la lanterne du phare
    const toit = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 10), sombre);
    toit.position.set(15, 8.9, 0);
    phareG.add(toit);
    boite(3.2, 1.8, 1.6, 7, 1.9, 0);                                  // quelques bâtiments bas
    boite(2.4, 1.3, 1.4, -4, 1.7, 0);
    boite(4.0, 2.4, 1.8, -14, 2.2, 0);
    for (const [x, y] of [[15, 8.0], [7.6, 2.4], [-12.8, 3.0], [-3.4, 2.0]]) {
      const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: texH, color: new THREE.Color(1, 0.72, 0.38), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: x === 15 ? 0.9 : 0.55 }));
      l.scale.setScalar(x === 15 ? 5 : 2.4);
      l.position.set(x, y, 0.8);
      phareG.add(l);
    }
    const c5 = CHAPITRES[5], cam5 = new THREE.Vector3(...c5.cam), vis5 = new THREE.Vector3(...c5.vise);
    const av = vis5.clone().sub(cam5).setY(0).normalize(), dr = new THREE.Vector3().crossVectors(av, new THREE.Vector3(0, 1, 0)).normalize();
    phareG.position.copy(cam5).addScaledVector(av, 150).addScaledVector(dr, 150 * Math.tan(0.34));
    phareG.position.y = 0;
    phareG.rotation.y = Math.atan2(-av.x, -av.z);                     // la digue fait face à la caméra
  }
  scene.add(phareG);
  const reflePhare = phareG.clone();
  reflePhare.scale.y = -1;
  scene.add(reflePhare);

  // ——— lumières
  const cle = new THREE.DirectionalLight(0xa99cff, 1.5);
  cle.position.set(-6, 11, -12);
  scene.add(cle);
  const remplissage = new THREE.DirectionalLight(0xff9cc8, 0.7);
  remplissage.position.set(5, 6, 14);
  scene.add(remplissage);
  const ambiance = new THREE.HemisphereLight(0x5a3d9a, 0x120a22, 0.55);
  scene.add(ambiance);
  const feu = new THREE.PointLight(0xffa24a, 24, 14, 1.5);
  feu.position.set(3.2, 2.7, 1.5);
  scene.add(feu);

  // ——— les lanternes de papier (dans la couronne, autour de la caméra du chapitre 4)
  const lamp = construireLampions(texH);
  scene.add(lamp.groupe);
  {
    // le placement est fait une fois, dans le repère de la caméra du chapitre 4
    const c4 = CHAPITRES[4], cam4 = new THREE.Vector3(...c4.cam), vis4 = new THREE.Vector3(...c4.vise);
    const av = vis4.clone().sub(cam4).normalize(), dr = new THREE.Vector3().crossVectors(av, new THREE.Vector3(0, 1, 0)).normalize(), ha = new THREE.Vector3().crossVectors(dr, av);
    const th = Math.tan((c4.fov * Math.PI) / 360), asp = 1.78;
    for (const l of lamp.lampions) {
      const [x, y, d] = l.q;
      l.base = cam4.clone().addScaledVector(av, d).addScaledVector(dr, x * d * th * asp).addScaledVector(ha, y * d * th);
      l.g.position.copy(l.base);
      l.g.scale.setScalar(0.3 + d * 0.03);
    }
  }

  // ——— pétales qui tombent
  const NP = mobile ? 700 : 1600;
  const geoP = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const alea = hasard(21);
  const graine = new Float32Array(NP * 4);
  for (let i = 0; i < NP; i++) graine.set([alea(), alea(), alea(), alea()], i * 4);
  geoP.setAttribute('aGraine', new THREE.InstancedBufferAttribute(graine, 4));
  geoP.instanceCount = NP;
  const uPet = {
    uT: commun.uT, uDens: { value: 0.2 }, uTaille: { value: 0.2 }, uVit: { value: 0.5 }, uAllonge: { value: 1.7 },
    uBoite: { value: new THREE.Vector3(38, 15, 46) }, uCentre: { value: new THREE.Vector3(0, 4.5, -3) },
    uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uCSombre: { value: hex('#241628') }, uBokeh: { value: 0 }, uEclat: { value: 1.2 }, uSombre: { value: 0 },
  };
  const petales = new THREE.Mesh(geoP, new THREE.ShaderMaterial({
    vertexShader: VERT_PETALE, fragmentShader: FRAG_PETALE, uniforms: uPet, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  petales.frustumCulled = false;
  petales.renderOrder = 2;
  scene.add(petales);

  // ——— le ruban : une courbe recalculée à chaque image dans le champ de la caméra, lue par le shader dans une texture
  const NS = 128;
  const donnees = new Float32Array(NS * 4);
  const texChemin = new THREE.DataTexture(donnees, NS, 1, THREE.RGBAFormat, THREE.FloatType);
  texChemin.needsUpdate = true;
  const NR = mobile ? 3600 : 8200;
  const geoR = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const aleaR = hasard(77);
  const grainesR = new Float32Array(NR * 4);
  for (let i = 0; i < NR; i++) grainesR.set([aleaR(), aleaR(), aleaR(), aleaR()], i * 4);
  geoR.setAttribute('aGraine', new THREE.InstancedBufferAttribute(grainesR, 4));
  geoR.instanceCount = NR;
  const uRub = {
    uChemin: { value: texChemin }, uN: { value: NS }, uT: commun.uT, uLarg: { value: 0.55 }, uTaille: { value: 0.3 }, uVis: { value: 0 }, uFlux: { value: 1 }, uEcart: { value: 0 },
    uC1: { value: hex('#eab8f0') }, uC2: { value: hex('#c890e0') }, uEclat: { value: 0.95 },
  };
  const ruban = new THREE.Mesh(geoR, new THREE.ShaderMaterial({
    vertexShader: VERT_RUBAN, fragmentShader: FRAG_RUBAN, uniforms: uRub, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  ruban.frustumCulled = false;
  ruban.renderOrder = 3;
  scene.add(ruban);
  const courbe = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(2, 0, 0), new THREE.Vector3(3, 0, 0)], false, 'centripetal');
  let teteLisse = 0, teteInit = false;

  // ——— brindille fleurie, accrochée à la caméra
  const brindille = construireBrindille(texF, commun);
  camera.add(brindille.groupe);

  // ——— étoile filante : un trait accroché à la caméra
  const uEtoile = { uA: { value: 0 }, uProg: { value: 0 } };
  const etoile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    vertexShader: VERT_ETOILE, fragmentShader: FRAG_ETOILE, uniforms: uEtoile, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  etoile.renderOrder = 5;
  etoile.frustumCulled = false;
  camera.add(etoile);

  // ——— post-traitement : halo (bloom)
  const w0 = window.innerWidth, h0 = window.innerHeight;
  const cibleRendu = new THREE.WebGLRenderTarget(w0 * pr, h0 * pr, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
  const composer = new EffectComposer(renderer, cibleRendu);
  composer.setPixelRatio(pr);
  composer.setSize(w0, h0);
  composer.addPass(new RenderPass(scene, camera));
  const halo = new UnrealBloomPass(new THREE.Vector2(w0, h0), 0.6, 0.7, 0.85);
  composer.addPass(halo);
  composer.addPass(new OutputPass());

  let halos = true;
  function redimensionner() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
  }
  redimensionner();

  // niveaux de qualité : fraction d'instances gardées (arbre, portique, ruban, pétales), pixel ratio, MSAA, halo
  let niveau = 0;
  const compte = { arbre: [cerisier.geo, cerisier.n], torii: [torii.geo, torii.n], ruban: [geoR, NR], petales: [geoP, NP] };
  const FRACTIONS = [{ arbre: 1, torii: 1, ruban: 1, petales: 1 }, { arbre: 0.6, torii: 0.6, ruban: 0.6, petales: 0.6 }, { arbre: 0.35, torii: 0.4, ruban: 0.4, petales: 0.45 }];
  function appliquerQualite(nv) {
    niveau = Math.max(0, Math.min(2, nv));
    for (const [cle, [geo, n]] of Object.entries(compte)) geo.instanceCount = Math.floor(n * FRACTIONS[niveau][cle]);
    pr = [Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75), Math.min(window.devicePixelRatio || 1, 1.25), 1][niveau];
    renderer.setPixelRatio(pr);
    halos = niveau < 2;
    if (niveau >= 1) for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.samples = 0; rt.dispose(); }
    redimensionner();
  }

  const dir = new THREE.Vector3(), pos = new THREE.Vector3(), vise = new THREE.Vector3();
  const haut = new THREE.Vector3(0, 1, 0), droite = new THREE.Vector3(), hautCam = new THREE.Vector3(), avant = new THREE.Vector3(), tmp = new THREE.Vector3();
  let survolLampion = -1;

  return {
    renderer,
    redimensionner,
    /** Niveau de qualité : 0 haute, 1 moyenne (moins d'instances, pas de MSAA), 2 basse (comme sur mobile, sans halo). */
    qualite(nv) { appliquerQualite(nv); },
    get niveau() { return niveau; },
    /** Allège d'un cran si la machine peine. */
    plusBas() { if (niveau < 2) appliquerQualite(niveau + 1); },
    /**
     * Mesure le coût d'une image sans risquer la machine : deux rendus en petit (le premier compile les shaders),
     * puis une extrapolation à la taille réelle. Rend la durée estimée (ms) d'une image pleine.
     */
    sonder(etat) {
      const k = 0.3, gl = renderer.getContext(), px = new Uint8Array(4);
      const synchro = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // lire un pixel oblige le GPU à finir l'image
      renderer.setPixelRatio(k);
      composer.setPixelRatio(k);
      composer.setSize(window.innerWidth, window.innerHeight);
      this.rendre(0.016, 0, etat);
      synchro();
      const t0 = performance.now();
      this.rendre(0.016, 0.05, etat);
      synchro();
      const dt = performance.now() - t0;
      redimensionner();
      return dt * Math.pow(pr / k, 2);
    },
    /** Rend une image et en rend une copie (canvas 2D) : sert à mesurer les contrastes sur le vrai rendu. */
    capturer() {
      composer.render();
      const c = document.createElement('canvas');
      c.width = renderer.domElement.width;
      c.height = renderer.domElement.height;
      c.getContext('2d').drawImage(renderer.domElement, 0, 0);
      return c;
    },
    infos() { return { ...renderer.info.render, geometries: renderer.info.memory.geometries, pr, halos, niveau }; },
    /** Met en valeur la lanterne de papier n (la liste des chambres la désigne) ; -1 pour rien. */
    surLampion(n) { survolLampion = n; },
    nLampions: lamp.lampions.length,

    /**
     * s : { i, t, locals, pos, souris: {x, y}, energie, intro }
     *   i, t : chapitre courant et avancement vers le suivant ; locals : avancement dans chaque chapitre ;
     *   souris : position lissée (-1 à 1) ; intro : 0 à 1 (la nuit se lève au chargement).
     */
    rendre(dt, tAbs, s) {
      if (perdu) return;
      const e = plan(s.i, s.t);
      const intro = lisse(borne(s.intro));
      const aspect = camera.aspect;
      const etroit = aspect < 1.3;
      commun.uT.value = calme ? 3 : tAbs;

      // caméra : pose du plan + une lente dérive pendant le chapitre + le pointeur ; sur écran étroit on recule pour tout garder
      const k = s.locals[Math.min(s.i, s.locals.length - 1)] ?? 0;
      const derive = calme ? 0 : (k - 0.5);
      vise.set(...e.vise);
      pos.set(e.cam[0], e.cam[1], e.cam[2]);
      dir.copy(vise).sub(pos);
      const long = dir.length();
      dir.divideScalar(long);
      pos.addScaledVector(dir, derive * 1.4 + (1 - intro) * -3.5);
      pos.x += (calme ? 0 : s.souris.x) * 0.4 - derive * 0.4 * (s.i === 0 ? 1 : 0);
      pos.y += (calme ? 0 : s.souris.y) * 0.22;
      if (etroit) pos.sub(vise).multiplyScalar(1 + (1.3 / aspect - 1) * 0.5).add(vise);
      camera.position.copy(pos);
      camera.up.copy(haut);
      camera.lookAt(vise);
      const fov = etroit ? Math.min(e.fov * (1 + (1.3 / aspect - 1) * 0.28), 66) : e.fov;
      if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();

      // ciel
      uCiel.uZen.value.setRGB(...e.ciel.zenith);
      uCiel.uHor.value.setRGB(...e.ciel.horizon);
      uCiel.uLueur.value.setRGB(...e.ciel.lueur);
      uCiel.uEtoiles.value = e.ciel.etoiles * intro;
      uCiel.uNeb.value = e.ciel.neb;
      uCiel.uNebCol.value.setRGB(...e.ciel.nebCol);
      uCiel.uOnde.value = e.ciel.onde;
      uCiel.uLueurLune.value.setRGB(...e.ciel.lueurLune).multiplyScalar(e.ciel.lueurLuneI * (0.3 + 0.7 * intro));
      uCiel.uLuneCol.value.setRGB(...e.lune.col);
      uCiel.uLuneI.value = e.lune.i * (0.3 + 0.7 * intro);
      uCiel.uLuneR.value = e.lune.r;
      // sur écran étroit la lune se rapproche du centre pour rester dans l'image
      const lx = e.lune.dir[0] * (etroit ? Math.max(0.35, aspect / 1.3) : 1);
      uCiel.uLuneDir.value.set(lx, e.lune.dir[1], e.lune.dir[2]).normalize();
      uEau.uProfond.value.setRGB(...e.eau.profond);
      uEau.uAlpha.value = e.eau.alpha;
      uEau.uRefl.value = e.eau.refl;
      uEau.uLanterneI.value = (e.lumiere.lanterne / 26) * e.ile;

      // lumières
      cle.color.setRGB(...e.lumiere.cle);
      cle.intensity = e.lumiere.cleI * (0.4 + 0.6 * intro);
      remplissage.intensity = e.lumiere.remp * (0.7 + 0.5 * (1 - e.ciel.etoiles));
      ambiance.color.setRGB(...e.lumiere.amb);
      ambiance.groundColor.setRGB(...e.lumiere.sol);
      ambiance.intensity = e.lumiere.ambI;
      feu.intensity = e.lumiere.lanterne * (calme ? 1 : 1 + 0.07 * Math.sin(tAbs * 7.3) + 0.05 * Math.sin(tAbs * 13.1 + 1.3)) * intro;
      lueurLanterne.material.opacity = 0.9 * (e.lumiere.lanterne / 26 > 0.05 ? 1 : 0.35) * (calme ? 1 : 1 + 0.06 * Math.sin(tAbs * 7.3));

      phareG.visible = reflePhare.visible = e.phare > 0.01;

      // l'île, le cerisier : seulement quand ils comptent dans l'image (le reflet suit)
      const ileVisible = e.ile > 0.003;
      ileG.visible = refletIle.visible = ileVisible;
      cerisier.mat.uniforms.uTint.value.setRGB(...e.arbre.teinte);
      cerisier.mat.uniforms.uTint2.value.setRGB(...e.arbre.teinte);
      cerisier.mat.uniforms.uLum.value = e.arbre.lum;
      cerisier.mat.uniforms.uSway.value = calme ? 0 : 1;

      // le portique de pétales : il se rassemble avec `forme`, change de couleur avec l'aube
      const tm = torii.mat.uniforms;
      tm.uForm.value = e.torii.forme;
      tm.uTint.value.setRGB(...e.torii.c1);
      tm.uTint2.value.setRGB(...e.torii.c2);
      tm.uLum.value = e.torii.lum;
      tm.uAlpha.value = e.torii.alpha;
      tm.uSway.value = calme ? 0 : 0.8;
      toriiG.visible = refletTorii.visible = e.torii.alpha > 0.003;

      // lanternes de papier : elles flottent, et l'une d'elles s'allume quand la liste la désigne
      lamp.groupe.visible = e.lanternes > 0.01;
      lamp.lampions.forEach((l, i) => {
        const bob = calme ? 0 : Math.sin(tAbs * 0.7 + l.graine) * 0.12;
        l.g.position.set(l.base.x + (calme ? 0 : Math.sin(tAbs * 0.4 + l.graine * 2) * 0.1), l.base.y + bob, l.base.z);
        const echelle = (0.3 + l.q[2] * 0.03) * lisse(borne(e.lanternes * 1.3 - i * 0.04));
        l.g.scale.setScalar(Math.max(0.0001, echelle));
        const hi = survolLampion === i ? 1 : 0;
        l.m.material.uniforms.uHi.value = mixer(l.m.material.uniforms.uHi.value, hi, 1 - Math.exp(-dt * 8));
        l.m.material.uniforms.uT.value = tAbs;
        l.halo.material.opacity = 0.5 + 0.35 * l.m.material.uniforms.uHi.value;
        l.halo.scale.setScalar(2.6 + 1.4 * l.m.material.uniforms.uHi.value);
      });

      // brindille fleurie du premier plan
      brindille.groupe.visible = e.branche > 0.01;
      brindille.mat.opacity = e.branche;
      brindille.fl.uniforms.uAlpha.value = e.branche;
      brindille.groupe.rotation.z = calme ? 0 : Math.sin(tAbs * 0.5) * 0.012;

      // pétales qui tombent
      uPet.uDens.value = e.petales.densite * (calme ? 0.5 : 1);
      uPet.uTaille.value = e.petales.taille;
      uPet.uBokeh.value = e.petales.bokeh;
      uPet.uVit.value = calme ? 0 : e.petales.vitesse * (1 + s.energie * 0.8);
      uPet.uAllonge.value = e.petales.allonge;
      uPet.uSombre.value = e.petales.sombre;
      uPet.uC1.value.setRGB(...e.petales.c1);
      uPet.uC2.value.setRGB(...e.petales.c2);
      uPet.uEclat.value = e.petales.eclat;
      // la boîte des pétales suit la caméra (ils sont toujours autour de nous, où que le plan nous mette)
      uPet.uCentre.value.copy(camera.position).addScaledVector(dir, 8).add(tmp.set(0, 1.5, 0));

      // ruban : la courbe est définie dans le champ de la caméra ; la tête suit le défilement, la queue s'étire quand on défile vite
      uRub.uVis.value = e.ruban.vis;
      uRub.uLarg.value = e.ruban.larg;
      uRub.uEclat.value = e.ruban.lum;
      if (e.ruban.vis > 0.003) {
        avant.set(0, 0, -1).transformDirection(camera.matrixWorld);
        droite.setFromMatrixColumn(camera.matrixWorld, 0);
        hautCam.setFromMatrixColumn(camera.matrixWorld, 1);
        const th = Math.tan((camera.fov * Math.PI) / 360);
        e.ruban.pts.forEach((q, j) => {
          const [x, y, d] = q;
          courbe.points[j].copy(camera.position).addScaledVector(avant, d).addScaledVector(droite, x * d * th * aspect).addScaledVector(hautCam, y * d * th);
        });
        for (let j = 0; j < NS; j++) { courbe.getPoint(j / (NS - 1), tmp); donnees[j * 4] = tmp.x; donnees[j * 4 + 1] = tmp.y; donnees[j * 4 + 2] = tmp.z; donnees[j * 4 + 3] = 1; }
        texChemin.needsUpdate = true;
      }
      const teteCible = borne((s.pos + (calme ? 0 : (k - 0.5) * 0.5)) / (s.locals.length - 1));
      if (!teteInit) { teteLisse = teteCible; teteInit = true; }
      teteLisse += (teteCible - teteLisse) * (1 - Math.exp(-dt * (calme ? 40 : 3.2)));
      uRub.uEcart.value = Math.min(0.08, Math.abs(teteCible - teteLisse));
      uRub.uFlux.value = calme ? 0 : 1 + s.energie * 3;
      ruban.visible = e.ruban.vis > 0.003;

      // étoile filante : un arc fin, la tête le parcourt en 1,6 s toutes les 7 s ; elle repart d'un autre endroit à chaque passage
      const cycle = calme ? 0.15 : (tAbs % 7) / 7, passage = Math.floor(tAbs / 7);
      const p = borne(cycle / 0.23);
      uEtoile.uProg.value = p;
      uEtoile.uA.value = e.etoileFilante * (cycle < 0.23 ? Math.min(1, (1 - p) * 4 + 0.2) * Math.min(1, p * 8) : 0);
      const alea7 = Math.abs(Math.sin(passage * 12.9898)) % 1;
      etoile.position.set(mixer(-6, 5, alea7) * (aspect > 1 ? 1 : 0.5), 12.5 - alea7 * 3, -40);
      etoile.rotation.z = mixer(-0.28, 0.1, alea7);
      etoile.scale.set(12, 2.4, 1);

      halo.strength = e.bloom * (halos ? 1 : 0) * (0.5 + 0.5 * intro);
      halo.enabled = halos;
      renderer.toneMappingExposure = e.exposition * (0.45 + 0.55 * intro);

      composer.render();
    },
  };
}
