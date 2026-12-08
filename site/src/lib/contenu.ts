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

// Filtres de la page Projets : les groupes qui ont un libellé de filtre dans l'admin, dans leur ordre.
// Un projet est dans un filtre s'il est dans le groupe, dans l'un de ses sous-groupes, ou s'il en suit les règles.
function respecte(p: any, r: any): boolean {
  const v = String(r.valeur), op = r.operateur;
  if (r.champ === 'tag' || r.champ === 'categorie_tag') {
    const valeurs: string[] = r.champ === 'tag' ? (p.tags ?? []) : (p.tags ?? []).map((x: string) => tags.find((g) => g.slug === x)?.categorie);
    const dedans = valeurs.includes(v);
    return op === '=' ? dedans : op === '!=' ? !dedans : false;
  }
  const x = String({ statut: p.statut, type_fiche: 'projet', annee: (p.debut ?? '').slice(0, 4) }[r.champ as string] ?? '');
  if (!x) return false;
  return ({ '=': x === v, '!=': x !== v, '>=': x >= v, '<=': x <= v } as Record<string, boolean>)[op] ?? false;
}
function contient(g: any, p: any): boolean {
  if ((p.groupes ?? []).includes(g.slug)) return true;
  if (g.regles?.length && g.regles.every((r: any) => respecte(p, r))) return true;
  return groupes.some((x) => x.parent === g.slug && contient(x, p));
}
const groupesFiltres = groupes.filter((g) => rempli(g.filtre));

/** Les filtres (slugs de groupes) dont fait partie un projet. */
export const familles = (p: any): string[] => groupesFiltres.filter((g) => contient(g, p)).map((g) => g.slug);
export const FILTRES: [string, string][] = [['tout', t('Tout')], ...groupesFiltres.map((g): [string, string] => [g.slug, g.filtre])];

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
