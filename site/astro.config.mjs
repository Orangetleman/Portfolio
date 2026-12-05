import { defineConfig } from 'astro/config';
import { dirname, resolve } from 'node:path';

// Le contenu : data/contenu.json en V1, l'export de l'admin en V2 (CONTENU_JSON, fixé par l'API).
const contenu = resolve(process.env.CONTENU_JSON ?? '../data/contenu.json');

export default defineConfig({
  site: 'https://myprisme.fr',
  // « /apercu » quand l'admin construit l'aperçu (servi sous admin.myprisme.fr/apercu/)
  base: process.env.BASE_SITE ?? '/',
  trailingSlash: 'never',
  build: { format: 'directory' },
  prefetch: { prefetchAll: true },
  vite: {
    // le contenu et les aperçus vivent à la racine du dépôt, hors de site/
    resolve: { alias: { '@contenu': contenu } },
    server: { fs: { allow: ['..', dirname(contenu)] } },
    // aucun script en ligne : la CSP du serveur peut s'en tenir à script-src 'self'
    build: { assetsInlineLimit: 0 },
  },
});
