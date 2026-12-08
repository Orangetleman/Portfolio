// Écrit les images peintes par outils/peintre.html dans public/peint/ et le plan de la bannière
// dans src/lib/banniere.json (Chrome sans fenêtre).
// Usage : node outils/peindre.mjs   (CHROME=chemin/vers/chrome si besoin)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const page = new URL('./peintre.html#export', import.meta.url).href;
const dossier = fileURLToPath(new URL('../public/peint/', import.meta.url));
const profil = mkdtempSync(join(tmpdir(), 'peintre-'));
try {
  const dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${profil}`, '--allow-file-access-from-files', '--virtual-time-budget=60000', '--dump-dom', page], { maxBuffer: 1 << 28 }).toString();
  const m = dom.match(/<pre id="sortie"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m || !m[1].trim()) throw new Error('rien de peint');
  const images = JSON.parse(m[1]);
  mkdirSync(dossier, { recursive: true });
  for (const [nom, url] of Object.entries(images)) {
    if (nom.endsWith('.json')) { // le plan de la bannière vivante, lu par le site au build
      writeFileSync(fileURLToPath(new URL(`../src/lib/${nom}`, import.meta.url)), url);
      console.log(`${nom}  ${(url.length / 1024).toFixed(0)} ko`);
      continue;
    }
    const octets = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(join(dossier, `${nom}.webp`), octets);
    console.log(`${nom}.webp  ${(octets.length / 1024).toFixed(0)} ko`);
  }
} finally {
  rmSync(profil, { recursive: true, force: true });
}
