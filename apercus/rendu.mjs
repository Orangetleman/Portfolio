// node apercus/rendu.mjs apercus/<projet>.html apercus/png/<projet>.png .og-<classe>
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const [,, page, sortie, sel, largeur = '1200'] = process.argv;
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const p = await b.newPage();
await p.setViewport({ width: Number(largeur), height: 900, deviceScaleFactor: 1 });
await p.goto(pathToFileURL(path.resolve(page)).href, { waitUntil: 'networkidle0' });
await p.evaluate(() => document.fonts.ready);
const el = await p.$(sel);
await el.screenshot({ path: sortie });
await b.close();
console.log('ok', sortie);
