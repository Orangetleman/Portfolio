// Copie les polices et images des aperçus (../apercus) dans public/apercus avant chaque build.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../../apercus/', import.meta.url));
const cible = fileURLToPath(new URL('../public/apercus/', import.meta.url));

rmSync(cible, { recursive: true, force: true });
mkdirSync(cible, { recursive: true });
for (const dossier of ['polices', 'img']) {
  cpSync(racine + dossier, cible + dossier, { recursive: true });
}
console.log('aperçus : polices et images copiées dans public/apercus');
