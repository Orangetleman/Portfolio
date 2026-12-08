// Brin de trois feuilles qui se glisse dans le coin des cartes au survol (voir global.css).
import { feuillesSvg, reponseSvg } from '../../lib/dessin';

export function GET() {
  const { defs, corps } = feuillesSvg([
    { x: 22, y: 90, rot: 62, L: 58, forme: 'plume', teinte: 'feu' },
    { x: 22, y: 90, rot: 28, L: 70, forme: 'dent', teinte: 'ciel', courbe: -0.15 },
    { x: 22, y: 90, rot: 4, L: 52, forme: 'plume', teinte: 'lilas' },
  ], 'b');
  return reponseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs>${corps}</svg>`);
}
