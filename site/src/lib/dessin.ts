// Feuilles en SVG autonome (favicon, brin des cartes) : mêmes tracés que les bouquets (lib/feuilles.ts).
import { feuille, TEINTES, type Teinte, type Forme } from './feuilles';

export interface Pose { x: number; y: number; rot: number; L: number; forme: Forme; teinte: Teinte; courbe?: number; largeur?: number }

export function feuillesSvg(poses: Pose[], prefixe: string) {
  let defs = '', corps = '';
  poses.forEach((p, i) => {
    const t = feuille({ longueur: p.L, largeur: p.L * (p.largeur ?? 0.26), courbe: p.courbe ?? 0.18, forme: p.forme, graine: i + 3 });
    const [c0, c1, c2] = TEINTES[p.teinte];
    const id = `${prefixe}${i}`;
    defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${-p.L}"><stop offset="0" stop-color="${c0}"/><stop offset=".55" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`;
    corps += `<g transform="translate(${p.x} ${p.y}) rotate(${p.rot})"><path d="${t.contour}" fill="url(#${id})"/><path d="${t.moitie}" fill="#fff" opacity=".22"/><path d="${t.axe}" fill="none" stroke="${c2}" stroke-opacity=".6" stroke-width="${Math.max(0.5, p.L * 0.012)}"/></g>`;
  });
  return { defs, corps };
}

export const reponseSvg = (svg: string) => new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
