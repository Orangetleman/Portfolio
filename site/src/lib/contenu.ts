import brut from '@contenu';
import { AUJOURDHUI, EN_ANGLAIS, MOIS, t } from './i18n';

/** Préfixe des adresses : « / » en ligne, « /apercu » pour l'aperçu de l'admin. */
export const B = import.meta.env.BASE_URL.replace(/\/$/, '');
export const u = (chemin: string) => B + chemin;

const d: any = brut;

/** Un texte à remplir (« A_ECRIRE », « A_FOURNIR ») ne s'affiche jamais. */
export const rempli = (t: unknown): t is string =>
  typeof t === 'string' && t.trim() !== '' && !/^A_(ECRIRE|FOURNIR)/.test(t.trim());

export function date(iso?: string | null): string {
  if (!iso) return '';
  const [a, m] = iso.split('-');
  return m ? `${MOIS[Number(m) - 1]} ${a}` : a;
}
export function periode(debut?: string | null, fin?: string | null): string {
  if (!fin) return `${date(debut)} → ${AUJOURDHUI}`;
  if (debut === fin) return date(debut);
  return `${date(debut)} → ${date(fin)}`;
}
export function annee(p: any): string {
  const a = (p.debut ?? '').slice(0, 4), b = (p.fin ?? '').slice(0, 4);
  if (!b || a === b) return a;
  return `${a}–${b.slice(2)}`;
}

export const moi = d.moi;
export const cv = d.cv;
export const personnes: any[] = d.personnes;
export const organisations: any[] = d.organisations;
export const experiences: any[] = d.experiences;
export const groupes: any[] = d.groupes;
export const passions: any[] = d.passions;
const tags: any[] = d.tags;

// dans l'ordre choisi dans l'admin (glisser-déposer dans Contenu)
export const projets: any[] = d.projets;
export const projet = (slug: string) => projets.find((p) => p.slug === slug);
export const selections: any[] = d.selections ?? [];

export const ORDRE_ONGLETS: string[] = d.onglets;

export function lien(p: any, type: string): string | undefined {
  return p.liens?.find((l: any) => l.type === type)?.url;
}
/** Le site ou la démo qu'on peut essayer. */
// pas de « Essayer » vers le portfolio lui-même : on y est déjà
const ICI = /^https?:\/\/(www\.)?myprisme\.fr(\/|$)/;
export const essai = (p: any) => [lien(p, 'site'), lien(p, 'demo')].find((x) => x && !ICI.test(x));
export const hote = (url: string) => new URL(url).host;

export function etiquettes(p: any) {
  const par = (cat: string) =>
    (p.tags ?? []).map((s: string) => tags.find((t) => t.slug === s)).filter((t: any) => t && t.categorie === cat);
  return { langages: par('langage'), outils: par('techno') };
}

export function personne(id: string) {
  if (id === 'moi') return { nom: `${moi.prenom} ${moi.nom}` };
  const p = personnes.find((x) => x.id === id);
  return { nom: [p?.prenom, p?.nom].filter(Boolean).join(' ') };
}
export const monRole = (p: any) => p.participants?.find((x: any) => x.personne === 'moi')?.role;
export const equipe = (p: any) => (p.participants ?? []).filter((x: any) => x.personne !== 'moi');

const groupe = (slug: string) => groupes.find((g) => g.slug === slug);
export function cadre(p: any): string {
  const g = (p.groupes ?? []).map(groupe).filter(Boolean);
  const nsi = (p.tags ?? []).includes('trophee-nsi') ? 'Trophées NSI · ' : '';
  if (g.length) return nsi + g.map((x: any) => x.titre).join(' · ');
  const ne = p.relations?.find((r: any) => r.type === 'ne_de');
  const nom = passions.find((x) => x.slug === ne?.cible)?.titre ?? ne?.cible;
  if (ne) return `${t('Perso')} · ${t('né de')} ${EN_ANGLAIS ? `“${nom}”` : `« ${nom} »`}`;
  return t('Perso');
}

/** Familles du filtre de la page Projets. */
export function familles(p: any): string[] {
  const f: string[] = [];
  const g = p.groupes ?? [];
  if (g.includes('iut-orsay')) f.push('but');
  if (g.some((x: string) => x.startsWith('nsi-') || x === 'lycee')) f.push('lycee');
  if (!g.length) f.push('perso');
  if ((p.tags ?? []).includes('jeu')) f.push('jeu');
  return f;
}
export const FILTRES = [
  ['tout', t('Tout')], ['but', t('BUT')], ['lycee', t('Lycée')], ['perso', t('Perso')], ['jeu', t('Jeux')],
] as const;

export const enCours = (p: any) => p.statut === 'en_cours';

/** Une section (bloc) qui a de quoi s'afficher. */
export function blocUtile(b: any): boolean {
  switch (b?.type) {
    case 'texte': return rempli(b.contenu);
    case 'galerie': return !!b.elements?.some((e: any) => e?.media);
    case 'collection': return !!b.elements?.some((e: any) => rempli(typeof e === 'string' ? e : e?.titre));
    case 'en_ce_moment': return rempli(b.contenu?.titre) || rempli(b.contenu?.texte);
    case 'citation': return rempli(b.contenu);
    case 'compteur': return rempli(String(b.valeur ?? ''));
    case 'video': return rempli(b.url) && /^(https:\/\/|\/medias\/)/.test(b.url);
    default: return false;
  }
}
