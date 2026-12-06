// Langue du build : le site est construit deux fois à la publication, la seconde avec LANGUE=en
// sous /en (contenu traduit dans l'admin, voir api/app/traduction.py). Ici : les textes de
// l'interface, écrits en français dans les pages et passés par t().
export const LANGUE: 'fr' | 'en' = process.env.LANGUE === 'en' ? 'en' : 'fr';
export const EN_ANGLAIS = LANGUE === 'en';

const EN: Record<string, string> = {
  // navigation et pied
  Accueil: 'Home', Projets: 'Projects', Parcours: 'Background', Passions: 'Passions', Contact: 'Contact',
  Sections: 'Sections', 'Changer de thème': 'Switch theme', 'Version anglaise': 'English version',
  'Version française': 'French version', 'Aller au contenu': 'Skip to content',
  // accueil
  'En ce moment': 'Right now', Activité: 'Activity',
  // projets
  Filtrer: 'Filter', Tout: 'All', BUT: 'University', Lycée: 'High school', Perso: 'Personal', Jeux: 'Games',
  Archives: 'Archive', 'Aucun projet.': 'No project.', projet: 'project', projets: 'projects',
  '← Projets': '← Projects', Journal: 'Log', Période: 'Period', Cadre: 'Context', Plateforme: 'Platform',
  'Mon rôle': 'My role', Avec: 'With', Langages: 'Languages', Outils: 'Tools', Liens: 'Links',
  Site: 'Website', Démo: 'Demo', Vidéo: 'Video', Essayer: 'Try it', 'En cours': 'Ongoing', Terminé: 'Finished',
  'né de': 'born from',
  // sections
  'Lire la vidéo': 'Play video', 'YouTube, chargé seulement au clic': 'YouTube, loaded only when you click',
  'Voir la vidéo ↗': 'Watch the video ↗', Favori: 'Favourite', 'Voir sur Steam ↗': 'View on Steam ↗', Fermer: 'Close',
  // contact et CV
  'E-mail': 'Email', 'page web et PDF': 'web page and PDF', 'Télécharger le PDF': 'Download the PDF',
  Profil: 'Profile', Formation: 'Education', 'Expérience professionnelle': 'Work experience', Compétences: 'Skills',
  'Outils et technologies': 'Tools and technologies', 'Savoir-être': 'Soft skills', Langues: 'Languages',
  "Centres d'intérêt": 'Interests', Rôle: 'Role', Technologies: 'Technologies', 'CV de': 'Resume of', CV: 'Resume',
  // sélections et 404
  'Contacter': 'Contact', 'Tous les projets': 'All projects', 'Page introuvable': 'Page not found',
};

/** Le texte d'interface dans la langue du build. */
export const t = (fr: string): string => (EN_ANGLAIS ? EN[fr] ?? fr : fr);
/** « : » français (espace avant) ou anglais. */
export const deuxPoints = EN_ANGLAIS ? ':' : ' :';
export const pluriel = (n: number, mot: string) => `${n} ${t(mot + (n > 1 ? 's' : ''))}`;

export const MOIS = EN_ANGLAIS
  ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  : ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const AUJOURDHUI = EN_ANGLAIS ? 'present' : "aujourd'hui";
export const AUJ = EN_ANGLAIS ? 'now' : 'auj.';
