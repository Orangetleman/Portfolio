// Les aperçus ont une seule source : ../apercus/<slug>.html (voir apercus/README.md).
// On en tire le CSS (tailles en var(--u)) et le bloc HTML, avec les chemins réécrits vers /apercus/.
const fichiers = import.meta.glob('../../../apercus/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const B = import.meta.env.BASE_URL.replace(/\/$/, '');
const chemins = (s: string) => s.replace(/(url\(|src=")(polices|img)\//g, `$1${B}/apercus/$2/`);

const parSlug: Record<string, { css: string; html: string }> = {};
const faces = new Set<string>();
let regles = '';

for (const [chemin, source] of Object.entries(fichiers)) {
  const slug = chemin.split('/').pop()!.replace(/\.html$/, '');
  let css = source.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
  css = css.replace('html,body{margin:0}', '');
  for (const face of css.match(/@font-face\{[^}]*\}/g) ?? []) {
    faces.add(chemins(face).replace('{', '{font-display:swap;'));
    css = css.replace(face, '');
  }
  const html = source.match(/<body>\s*([\s\S]*?)\s*<\/body>/)?.[1] ?? '';
  parSlug[slug] = { css: chemins(css), html: chemins(html) };
  regles += parSlug[slug].css;
}

export const cssApercus = [...faces].join('\n') + regles;
export const apercu = (slug?: string) => (slug ? parSlug[slug]?.html : undefined);
