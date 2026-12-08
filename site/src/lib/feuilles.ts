// Les feuilles de l'ambiance Automne, dessinées au build (docs/direction-artistique.md).
// Une feuille a sa base en (0, 0) et sa pointe vers le haut, en (0, -longueur) ; sa nervure se courbe,
// ses deux moitiés n'ont pas la même largeur, et son bord peut être lisse, denté ou découpé en plume.
// Chaque feuille est peinte en deux moitiés (une claire, une foncée) : elle paraît pliée le long de la nervure.

export type Forme = 'lisse' | 'dent' | 'plume';
export type Teinte = 'feu' | 'braise' | 'ciel' | 'lilas' | 'or' | 'givre';

/** Couleurs de la base à la pointe. */
export const TEINTES: Record<Teinte, [string, string, string]> = {
  feu: ['#c62a12', '#ff7a1a', '#ffc24d'],
  braise: ['#7d1230', '#dc2f4a', '#ff8a6a'],
  ciel: ['#1f3fb8', '#4d8dff', '#d9edff'],
  lilas: ['#3f238f', '#8a67f0', '#e8deff'],
  or: ['#d65f00', '#ffb12e', '#fff1bd'],
  givre: ['#9fb3ff', '#e9eeff', '#ffffff'],
};

export interface Feuille { longueur: number; largeur: number; courbe: number; forme: Forme; asym?: number; graine?: number }

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Points d'un bord (côté -1 : gauche, +1 : droite), de la base à la pointe. */
function bord(f: Feuille, cote: -1 | 1) {
  const N = 48;
  const { longueur: L, largeur: W, courbe, forme, asym = 0.12, graine = 1 } = f;
  const dents = forme === 'plume' ? 13 : forme === 'dent' ? 9 : 0;
  const prof = forme === 'plume' ? 0.42 : forme === 'dent' ? 0.16 : 0;
  const pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // nervure : x(t) = courbe·L·t(1-t)·1.6, y = -L·t
    const mx = courbe * L * t * (1 - t) * 1.6, my = -L * t;
    const dx = courbe * L * (1 - 2 * t) * 1.6, dy = -L;
    const n = Math.hypot(dx, dy);
    const nx = -dy / n, ny = dx / n; // normale (vers la droite de la nervure)
    // profil : pétiole fin, ventre au tiers, pointe effilée
    let w = t < 0.05 ? W * 0.05 : W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 1.15);
    w *= 1 + cote * asym;
    if (dents && t > 0.12 && t < 0.96) {
      // dents orientées vers la pointe, un peu irrégulières ; décalées d'un côté à l'autre
      const k = t * dents + (cote > 0 ? 0.5 : 0) + Math.sin(graine * 7.3 + i) * 0.04;
      const dent = k - Math.floor(k);
      w *= 1 - prof * Math.pow(1 - dent, 2.2);
    }
    pts.push([mx + cote * nx * w, my + cote * ny * w]);
  }
  return pts;
}

/** Courbe lisse (Catmull-Rom → Bézier) passant par les points. */
function lisser(pts: [number, number][], debut = true) {
  let d = debut ? `M${r1(pts[0][0])} ${r1(pts[0][1])}` : '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}

function nervure(f: Feuille, t: number): [number, number] {
  return [f.courbe * f.longueur * t * (1 - t) * 1.6, -f.longueur * t];
}

/** Les tracés d'une feuille : contour, moitié claire, nervure et nervures secondaires. */
export function feuille(f: Feuille) {
  const g = bord(f, -1), d = bord(f, 1);
  const mid = Array.from({ length: 25 }, (_, i) => nervure(f, i / 24));
  const contour = lisser(g) + lisser([...d].reverse(), false).replace(/^/, `L${r1(d.at(-1)![0])} ${r1(d.at(-1)![1])}`) + 'Z';
  // moitié gauche seule : bord gauche puis retour par la nervure
  const moitie = lisser(g) + `L${r1(mid.at(-1)![0])} ${r1(mid.at(-1)![1])}` + lisser([...mid].reverse(), false) + 'Z';
  const axe = lisser(mid.slice(1, 23));
  const veines = [0.28, 0.42, 0.56, 0.7].flatMap((t) => {
    const [x, y] = nervure(f, t);
    const l = f.largeur * 0.62 * Math.sin(Math.PI * t);
    return [-1, 1].map((c) => `M${r1(x)} ${r1(y)}Q${r1(x + c * l * 0.55)} ${r1(y - l * 0.25)} ${r1(x + c * l)} ${r1(y - l * 0.75)}`);
  }).join('');
  return { contour, moitie, axe, veines };
}

// --- Bouquets : des feuilles qui partent d'un même point d'attache, hors cadre -----------------

export interface Brin { angle: number; f: Feuille; teinte: Teinte; plan: 0 | 1 | 2 }

/** Générateur pseudo-aléatoire stable (le même bouquet à chaque build). */
export function hasard(graine: number) {
  let s = graine >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Un éventail de brins entre deux angles (degrés, 0 = vers le haut, sens horaire). */
export function eventail(graine: number, n: number, de: number, a: number, taille: number, teintes: Teinte[]): Brin[] {
  const h = hasard(graine);
  const FORMES: Forme[] = ['plume', 'dent', 'plume', 'lisse', 'dent'];
  return Array.from({ length: n }, (_, i) => {
    const plan = (i % 3 === 1 ? 0 : i % 3 === 2 ? 2 : 1) as 0 | 1 | 2;
    const echelle = [0.62, 0.85, 1.08][plan] * (0.85 + h() * 0.3);
    const L = taille * echelle;
    return {
      angle: de + ((a - de) * (i + 0.5)) / n + (h() - 0.5) * ((a - de) / n) * 0.9,
      plan,
      teinte: teintes[Math.floor(h() * teintes.length)],
      f: { longueur: L, largeur: L * (0.16 + h() * 0.08), courbe: (h() - 0.5) * 0.5, forme: FORMES[Math.floor(h() * FORMES.length)], asym: 0.05 + h() * 0.15, graine: i + graine },
    };
  });
}
