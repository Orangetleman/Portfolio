// Le vent de la bannière, dans un canvas : les feuilles peintes une à une (public/peint/atlas.webp)
// sont recomposées en branches d'après leur plan (banniere.json, écrit par outils/peintre.html).
// Un seul vent (un vecteur) fait tout bouger : chaque branche plie comme un ressort, de plus en plus
// vers sa pointe ; chaque feuille pivote sur sa base selon l'angle qu'elle fait avec le vent ;
// les rafales arrachent de la poudre de pigment qui part dans la même direction.
// Au repos, une brise faible et lente ; une rafale vient d'un changement de page ou d'un défilement (Rafale.astro).
import donnees from './banniere.json';

type P = [number, number];
interface Lutin { x: number; y: number; w: number; h: number; px: number; py: number; L: number; couleurs: string[] }
interface Feuille { s: number; k: number; a: number }
interface Branche { pts: P[]; w0: number; w1: number; plan: number; feuilles: Feuille[] }
interface Libre { s: number; x: number; y: number; a: number }
interface Scene { l: number; h: number; coin: 'droite' | 'gauche'; fond: string; branches: Branche[]; libres: Libre[] }
const D = donnees as unknown as { densite: number; lutins: Lutin[]; scenes: Record<string, Scene> };

interface Ressort { a: number; v: number; ph: number }
interface EtatBranche { b: Branche; dir: P; plie: Ressort; pos: P[]; phi: number[]; feuilles: Ressort[]; gain: number }
interface EtatLibre { l: Libre; x: Ressort; y: Ressort; r: Ressort }
interface Grain { x: number; y: number; vx: number; vy: number; vie: number; duree: number; r: number; c: string; gr: number }

const HAUT = 420; // hauteur du canvas (la bannière, plus haute que lui, le rogne)

/**
 * Une rafale monte en 0,2 s puis retombe. Trois sortes :
 * - un coup franc dans la direction (dx, dy) (changement d'onglet, défilement) ;
 * - une plongée, radiale autour du point o : vers l'extérieur quand on entre dans un projet (sgn 1),
 *   vers lui quand on en ressort (sgn -1) ; la bannière s'approche ou s'éloigne un instant ;
 * - un frisson : le vent hésite, les branches tremblent sur place (filtres).
 */
interface Rafale { dx: number; dy: number; t0: number; o?: P; sgn?: number; frisson?: boolean }
const rafales: Rafale[] = [];
const enveloppe = (u: number) => (u < 0.22 ? Math.sin(((u / 0.22) * Math.PI) / 2) : Math.exp(-(u - 0.22) * 1.3));
/** Les plongées en cours : origine et intensité signée. */
function plongees(t: number) {
  return rafales.filter((r) => r.o && t >= r.t0).map((r) => ({ o: r.o!, k: (r.sgn ?? 1) * 1.15 * enveloppe(t - r.t0) }));
}
function vent(t: number): P {
  // brise : faible, lente, plutôt vers la gauche
  let wx = -0.06 + 0.05 * Math.sin(t * 0.31) + 0.03 * Math.sin(t * 0.83 + 1.7);
  let wy = 0.02 * Math.sin(t * 0.57 + 0.4);
  for (let i = rafales.length - 1; i >= 0; i--) {
    const r = rafales[i], u = t - r.t0;
    if (u > 3.5) { rafales.splice(i, 1); continue; }
    if (u < 0 || r.o) continue;
    if (r.frisson) {
      const e = Math.exp(-u * 2.4) * Math.min(1, u / 0.08);
      wx += 0.5 * e * Math.sin(u * 19); wy += 0.3 * e * Math.cos(u * 14 + 1);
      continue;
    }
    const e = enveloppe(u);
    const tourbillon = 1 + 0.3 * Math.sin(u * 13) * e;
    wx += r.dx * e * tourbillon; wy += r.dy * e * tourbillon;
  }
  return [wx, wy];
}

/** Ressort amorti : raideur k, amortissement c, force f. */
function ressort(r: Ressort, f: number, k: number, c: number, dt: number) {
  r.v += (f - k * r.a - c * r.v) * dt;
  r.a += r.v * dt;
}

export function demarrer(canvas: HTMLCanvasElement, sources: { atlas: string; fonds: Record<string, string> }) {
  const ctx = canvas.getContext('2d')!;
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const S = D.densite;
  const charge = (src: string) => { const i = new Image(); i.decoding = 'async'; i.src = src; i.onload = () => dessiner(); return i; };
  const atlas = charge(sources.atlas);
  const fonds: Record<string, HTMLImageElement> = {};
  for (const [nom, src] of Object.entries(sources.fonds)) fonds[nom] = charge(src);

  const hasard = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const scenes = Object.values(D.scenes).map((sc) => ({
    sc,
    fond: { x: { a: 0, v: 0, ph: 0 }, y: { a: 0, v: 0, ph: 0 } },
    branches: [...sc.branches].sort((a, b) => a.plan - b.plan).map((b): EtatBranche => {
      const [a0, a1] = [b.pts[0], b.pts[b.pts.length - 1]];
      const l = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
      return {
        b, dir: [(a1[0] - a0[0]) / l, (a1[1] - a0[1]) / l], plie: { a: 0, v: 0, ph: hasard() * 6 },
        pos: b.pts.map((p) => [p[0], p[1]] as P), phi: b.pts.map(() => 0),
        feuilles: b.feuilles.map(() => ({ a: 0, v: 0, ph: hasard() * 6 })), gain: [0.6, 0.9, 1][b.plan] ?? 1,
      };
    }),
    libres: sc.libres.map((l): EtatLibre => ({ l, x: { a: 0, v: 0, ph: 0 }, y: { a: 0, v: 0, ph: 0 }, r: { a: 0, v: 0, ph: hasard() * 6 } })),
  }));
  const grains: Grain[] = [];

  // mise en page : comme les coins peints d'avant (70 % de la largeur à droite, 32 % à gauche ; plus sur mobile)
  let L = 0, dpr = 1;
  const place = (sc: Scene) => {
    const etroit = L <= 720;
    const larg = sc.coin === 'droite' ? (etroit ? 0.92 * L : Math.min(920, 0.7 * L)) : (etroit ? 0.44 * L : Math.min(440, 0.32 * L));
    const s = larg / sc.l;
    return { s, ox: sc.coin === 'droite' ? L - sc.l * s : 0 };
  };
  const mesurer = () => {
    L = canvas.clientWidth; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(L * dpr); canvas.height = Math.round(HAUT * dpr);
    dessiner();
  };

  let W: P = [0, 0], t = 0, P0: { o: P; k: number }[] = [], zoom = 1, zo: P = [0, 0];
  /** Le vent au point (x, y) du canvas : le vent commun plus les plongées, qui partent de leur origine ou y vont. */
  const ventEn = (x: number, y: number): P => {
    let wx = W[0], wy = W[1];
    for (const p of P0) {
      const dx = x - p.o[0], dy = y - p.o[1], d = Math.hypot(dx, dy) || 1;
      wx += (p.k * dx) / d; wy += (p.k * dy) / d;
    }
    return [wx, wy];
  };
  function avancer(dt: number) {
    W = vent(t); P0 = plongees(t);
    // en plongeant, la bannière vient vers nous (et s'éloigne quand on remonte)
    zoom = 1 + P0.reduce((z, p) => z + p.k * 0.055, 0);
    if (P0.length) zo = P0[P0.length - 1].o;
    const force = Math.hypot(W[0], W[1]) + P0.reduce((m, p) => Math.max(m, Math.abs(p.k)), 0);
    for (const e of scenes) {
      const { s, ox } = place(e.sc);
      const Wf = ventEn(ox + (e.sc.l * s) / 2, (e.sc.h * s) / 2);
      ressort(e.fond.x, Wf[0] * 14 * 12, 12, 5, dt); // le lavis suit le vent, en retard
      ressort(e.fond.y, Wf[1] * 10 * 12, 12, 5, dt);
      for (const br of e.branches) {
        const m = br.b.pts[Math.floor(br.b.pts.length / 2)];
        const W = ventEn(ox + m[0] * s, m[1] * s);
        // la branche plie dans le sens du vent (produit vectoriel : sens de rotation qui la tourne vers lui)
        const bruit = 0.05 * Math.sin(t * (0.9 + br.plie.ph * 0.15) + br.plie.ph * 5);
        const croix = br.dir[0] * W[1] - br.dir[1] * (W[0] + bruit);
        ressort(br.plie, 7 * croix * br.gain, 18, 2.6, dt);
        // courbure : chaque segment tourne un peu plus que le précédent
        const n = br.b.pts.length - 1;
        for (let i = 1; i <= n; i++) {
          const phi = br.plie.a * 1.7 * (i / n), c = Math.cos(phi), s = Math.sin(phi);
          const dx = br.b.pts[i][0] - br.b.pts[i - 1][0], dy = br.b.pts[i][1] - br.b.pts[i - 1][1];
          br.phi[i] = phi;
          br.pos[i][0] = br.pos[i - 1][0] + dx * c - dy * s;
          br.pos[i][1] = br.pos[i - 1][1] + dx * s + dy * c;
        }
        br.b.feuilles.forEach((f, j) => {
          const r = br.feuilles[j], a = f.a + br.phi[f.k] + r.a;
          const cf = Math.sin(a) * W[1] + Math.cos(a) * W[0]; // feuille (sin a, -cos a) × vent
          const frisson = 26 * Math.max(0, force - 0.15) * Math.sin(t * (11 + r.ph) + r.ph * 9);
          ressort(r, 22 * cf * br.gain + frisson, 40, 3.5, dt);
        });
      }
      for (const lb of e.libres) {
        const W = ventEn(ox + lb.l.x * s, lb.l.y * s);
        ressort(lb.x, W[0] * 34 * 6, 6, 2.6, dt);
        ressort(lb.y, W[1] * 34 * 6, 6, 2.6, dt);
        const a = lb.l.a + lb.r.a, cf = Math.sin(a) * W[1] + Math.cos(a) * W[0];
        ressort(lb.r, 10 * cf + 20 * Math.max(0, force - 0.15) * Math.sin(t * 9 + lb.r.ph), 20, 2.5, dt);
      }
    }
    // poudre : la rafale arrache du pigment au bout des feuilles
    if (force > 0.35 && grains.length < 600) {
      let n = (force - 0.35) * 420 * dt;
      while (n > 0 && (n >= 1 || Math.random() < n)) { n--; semer(); }
    }
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i];
      g.vie -= dt / g.duree;
      if (g.vie <= 0) { grains.splice(i, 1); continue; }
      const k = Math.min(1, dt * 1.6), w = P0.length ? ventEn(g.x, g.y) : W;
      g.vx += (w[0] * 280 - g.vx) * k; g.vy += (w[1] * 280 + 14 - g.vy) * k;
      g.x += g.vx * dt; g.y += g.vy * dt;
    }
  }

  function semer() {
    const e = scenes[Math.floor(Math.random() * scenes.length)];
    const brs = e.branches.filter((b) => b.b.plan > 0);
    const br = brs[Math.floor(Math.random() * brs.length)];
    if (!br) return;
    const j = Math.floor(Math.random() * br.b.feuilles.length), f = br.b.feuilles[j], l = D.lutins[f.s];
    const a = f.a + br.phi[f.k] + br.feuilles[j].a, [bx, by] = br.pos[f.k], u = 0.5 + Math.random() * 0.5;
    const { s, ox } = place(e.sc);
    const x = ox + (bx + Math.sin(a) * l.L * u) * s, y = (by - Math.cos(a) * l.L * u) * s, w = ventEn(x, y);
    // en plongée, la poudre grossit en filant (elle vient vers nous) ; en remontant, elle rapetisse
    const p = P0.reduce((m, q) => (Math.abs(q.k) > Math.abs(m) ? q.k : m), 0);
    grains.push({
      x, y, gr: p > 0.2 ? 2.4 : p < -0.2 ? -0.7 : 0,
      vx: w[0] * 120 + (Math.random() - 0.5) * 60, vy: w[1] * 120 + (Math.random() - 0.5) * 60,
      vie: 1, duree: 0.8 + Math.random() * 0.9, r: 0.6 + Math.pow(Math.random(), 2) * 2,
      c: l.couleurs[Math.floor(Math.random() * l.couleurs.length)],
    });
  }

  function feuille(s: number, x: number, y: number, a: number) {
    const l = D.lutins[s];
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.drawImage(atlas, l.x, l.y, l.w, l.h, -l.px / S, -l.py / S, l.w / S, l.h / S);
    ctx.restore();
  }

  function dessiner() {
    if (!L) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const e of scenes) {
      const { s, ox } = place(e.sc);
      const zs = dpr * s * zoom;
      ctx.setTransform(zs, 0, 0, zs, dpr * (ox * zoom + zo[0] * (1 - zoom)), dpr * zo[1] * (1 - zoom));
      const fond = fonds[e.sc.fond];
      if (fond?.complete && fond.naturalWidth) ctx.drawImage(fond, e.fond.x.a, e.fond.y.a, e.sc.l, e.sc.h);
      if (!atlas.complete || !atlas.naturalWidth) continue;
      for (const br of e.branches) {
        // tige : trois tronçons de plus en plus fins
        ctx.strokeStyle = 'rgba(154,58,22,.55)'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        const n = br.pos.length - 1;
        for (let q = 0; q < 3; q++) {
          const i0 = Math.floor((n * q) / 3), i1 = Math.floor((n * (q + 1)) / 3);
          ctx.lineWidth = br.b.w0 + (br.b.w1 - br.b.w0) * ((q + 0.5) / 3);
          ctx.beginPath(); ctx.moveTo(br.pos[i0][0], br.pos[i0][1]);
          for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(br.pos[i][0], br.pos[i][1]);
          ctx.stroke();
        }
        br.b.feuilles.forEach((f, j) => feuille(f.s, br.pos[f.k][0], br.pos[f.k][1], f.a + br.phi[f.k] + br.feuilles[j].a));
      }
      for (const lb of e.libres) feuille(lb.l.s, lb.l.x + lb.x.a, lb.l.y + lb.y.a, lb.l.a + lb.r.a);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const g of grains) {
      ctx.globalAlpha = Math.pow(g.vie, 0.7) * 0.85; ctx.fillStyle = g.c;
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * Math.max(0.25, 1 + g.gr * (1 - g.vie)), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // boucle : seulement quand la bannière est visible et la page au premier plan
  let visible = true, tourne = false, avant = 0;
  function image(ms: number) {
    if (!visible || document.hidden || calme.matches) { tourne = false; return; }
    const dt = Math.min(0.05, (ms - avant) / 1000 || 0.016);
    avant = ms; t += dt;
    avancer(dt); dessiner();
    requestAnimationFrame(image);
  }
  function reveiller() {
    if (tourne || !visible || document.hidden || calme.matches) return;
    tourne = true; avant = performance.now();
    requestAnimationFrame(image);
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; reveiller(); }).observe(canvas);
  document.addEventListener('visibilitychange', reveiller);
  calme.addEventListener('change', () => { reveiller(); dessiner(); });
  new ResizeObserver(mesurer).observe(canvas);

  /** Une rafale dans la direction (dx, dy) : x vers la droite, y vers le bas ; longueur 1 pour un coup franc. */
  function souffle(dx: number, dy: number) {
    rafales.push({ dx, dy, t0: t });
    reveiller();
  }
  /** Une plongée depuis le point (x, y) de l'écran : sgn 1 on entre (le vent en part), -1 on ressort (il y va). */
  function plonge(x: number, y: number, sgn: 1 | -1) {
    const r = canvas.getBoundingClientRect();
    rafales.push({ dx: 0, dy: 0, t0: t, sgn, o: [x - r.left, Math.min(HAUT, Math.max(0, y - r.top))] });
    reveiller();
  }
  /** Le vent hésite : les branches tremblent sur place, sans direction. */
  function frisson() {
    rafales.push({ dx: 0, dy: 0, t0: t, frisson: true });
    reveiller();
  }
  (window as any).vent = { souffle, plonge, frisson };
  mesurer(); reveiller();
}
