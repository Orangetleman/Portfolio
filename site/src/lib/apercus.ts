// Les aperçus ont une seule source : ../apercus/<slug>.html (voir apercus/README.md).
// On en tire le CSS (tailles en var(--u)) et le bloc HTML, avec les chemins réécrits vers /apercus/.
const fichiers = import.meta.glob('../../../apercus/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const B = import.meta.env.BASE_URL.replace(/\/$/, '');
const chemins = (s: string) => s.replace(/(url\(|src=")(polices|img)\//g, `$1${B}/apercus/$2/`);

// Les classes de l'aperçu reçoivent le préfixe « ap- » : sans lui, une règle du site (.tete, .carte, .fiche…)
// s'appliquerait aussi à l'intérieur de l'aperçu et le déformerait.
// Chaque sélecteur est aussi placé sous .ap, pour l'emporter sur les règles du site qui visent les balises (.pj h1…).
const prefixe = (sel: string) =>
  sel.includes('.')
    ? sel.split(/,(?![^(]*\))/).map((x) => '.ap ' + x.trim().replace(/\.(-?[a-zA-Z_][\w-]*)/g, '.ap-$1')).join(',')
    : sel;
const isoleCss = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}]+)\{/g, (m, sel: string) => (sel.trim().startsWith('@') ? m : prefixe(sel) + '{'));
const isoleHtml = (html: string) => html.replace(/class="([^"]*)"/g, (_, c: string) => `class="${c.trim().split(/\s+/).map((x) => 'ap-' + x).join(' ')}"`);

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
  parSlug[slug] = { css: chemins(isoleCss(css)), html: chemins(isoleHtml(html)) };
  regles += parSlug[slug].css;
}

export const cssApercus = [...faces].join('\n') + regles;
export const apercu = (slug?: string) => (slug ? parSlug[slug]?.html : undefined);
