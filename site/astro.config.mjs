import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://myprisme.fr',
  trailingSlash: 'never',
  build: { format: 'directory' },
  prefetch: { prefetchAll: true },
  vite: {
    // le contenu et les aperçus vivent à la racine du dépôt, hors de site/
    server: { fs: { allow: ['..'] } },
    // aucun script en ligne : la CSP du serveur peut s'en tenir à script-src 'self'
    build: { assetsInlineLimit: 0 },
  },
});
