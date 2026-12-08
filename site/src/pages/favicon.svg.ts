// Favicon : une feuille bleue et une feuille braise sur le champ orange de la bannière.
import { feuillesSvg, reponseSvg } from '../lib/dessin';

export function GET() {
  const { defs, corps } = feuillesSvg([
    { x: 9, y: 26.5, rot: 18, L: 16, forme: 'lisse', teinte: 'braise', largeur: 0.3 },
    { x: 9.5, y: 27, rot: 42, L: 25, forme: 'dent', teinte: 'ciel', courbe: 0.12, largeur: 0.3 },
  ], 'f');
  return reponseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><radialGradient id="o" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="#ffa24a"/><stop offset=".6" stop-color="#ff6a1a"/><stop offset="1" stop-color="#e2480a"/></radialGradient>${defs}</defs><rect width="32" height="32" rx="8" fill="url(#o)"/>${corps}</svg>`);
}
