// Admin du portfolio : une page, quatre espaces (Bureau, Contenu, Organisation, Partage).
// Les fiches se lisent et s'écrivent au format de data/contenu.json (voir api/app/donnees.py).

const $app = document.getElementById('app');
const etat = { refs: null, bureau: null, modifie: false, publication: null };

// --- outils ----------------------------------------------------------------------------------

function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const e of enfants.flat(Infinity)) if (e != null && e !== false) el.append(e.nodeType ? e : String(e));
  return el;
}

async function api(methode, chemin, corps) {
  const r = await fetch(chemin, {
    method: methode, credentials: 'same-origin',
    headers: corps !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: corps !== undefined ? JSON.stringify(corps) : undefined,
  });
  if (r.status === 401) { porte(); throw new Error('Connexion nécessaire.'); }
  const d = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw new Error(d?.detail || `Erreur ${r.status}`);
  return d;
}

let minuteur;
function toast(texte, erreur = false, action = null) {
  const t = document.getElementById('toast');
  t.replaceChildren(texte);
  if (action) t.append(h('button', { type: 'button', onclick: () => { t.className = ''; action.faire(); } }, action.texte));
  t.className = 'vu' + (erreur ? ' erreur' : '') + (action ? ' avec-action' : '');
  clearTimeout(minuteur);
  minuteur = setTimeout(() => (t.className = ''), erreur ? 5000 : action ? 6000 : 2200);
}
const essayer = (f) => async (...a) => { try { await f(...a); } catch (e) { toast(e.message, true); } };

const slugifier = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const aEcrire = (v) => typeof v === 'string' && /^A_(ECRIRE|FOURNIR)/.test(v.trim());
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function quand(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  return `${d.getDate()} ${MOIS[d.getMonth()]} à ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function transition(f) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return f();
  document.startViewTransition(f);
}

// --- navigation ---------------------------------------------------------------------------------

const ESPACES = [['/', 'Bureau'], ['/contenu', 'Contenu'], ['/medias', 'Médias'], ['/organisation', 'Organisation'], ['/partage', 'Partage']];

function aller(chemin, remplacer = false) {
  if (etat.modifie && !confirm('Des modifications ne sont pas enregistrées. Les abandonner ?')) return;
  etat.modifie = false;
  history[remplacer ? 'replaceState' : 'pushState']({}, '', chemin);
  transition(rendre);
}
addEventListener('popstate', () => transition(rendre));
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-nav]');
  if (!a || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  aller(a.getAttribute('href'));
});
addEventListener('beforeunload', (e) => { if (etat.modifie) e.preventDefault(); });

function entete() {
  const ici = location.pathname;
  const n = etat.bureau?.a_publier.length ?? 0;
  return h('header', { class: 'top' },
    h('a', { class: 'marque', href: '/', 'data-nav': true }, h('i'), h('span', {}, 'Admin')),
    h('nav', { class: 'espaces' }, ESPACES.map(([href, libelle]) =>
      h('a', { href, 'data-nav': true, 'aria-current': (href === '/' ? ici === '/' : ici.startsWith(href)) ? 'page' : null }, libelle))),
    h('div', { class: 'droite' },
      h('button', { class: 'btn cherche', onclick: palette, title: 'Rechercher ou lancer une action' }, 'Rechercher', h('kbd', {}, 'Ctrl K')),
      h('a', { class: 'btn', href: 'https://myprisme.fr', target: '_blank', rel: 'noopener' }, 'Site ↗'),
      h('button', { class: 'btn plein', id: 'publier', onclick: essayer(publier), disabled: !!etat.publication },
        etat.publication ? 'Publication…' : 'Publier', n && !etat.publication ? h('span', { class: 'n' }, n) : null)));
}

async function rafraichir() {
  etat.bureau = await api('GET', '/api/bureau');
  const ancien = document.querySelector('.top');
  if (ancien) ancien.replaceWith(entete());
}

async function rendre() {
  const p = location.pathname;
  etat.surModif = null;
  document.querySelector('.panneau-apercu')?.remove();
  document.body.classList.remove('avec-apercu');
  let vue;
  if (p === '/') vue = vueBureau;
  else if (p === '/contenu') vue = vueContenu;
  else if (p.startsWith('/contenu/')) vue = () => vueFiche(decodeURIComponent(p.slice(9)));
  else if (p === '/organisation' || p.startsWith('/organisation/')) vue = () => vueOrganisation(p.slice(14));
  else if (p === '/medias') vue = vueMedias;
  else if (p === '/partage') vue = vuePartage;
  else return aller('/', true);
  try {
    const main = h('main', {}, await vue());
    $app.replaceChildren(entete(), main);
  } catch (e) {
    if (e.message !== 'Connexion nécessaire.') $app.replaceChildren(entete(), h('main', {}, h('p', { class: 'vide' }, e.message)));
  }
}

// --- connexion par passkey ---------------------------------------------------------------------------

const b64 = {
  vers: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0)).buffer,
  depuis: (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
};
function optionsCreation(o) {
  if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o);
  return { ...o, challenge: b64.vers(o.challenge), user: { ...o.user, id: b64.vers(o.user.id) },
    excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64.vers(c.id) })) };
}
function optionsRequete(o) {
  if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o);
  return { ...o, challenge: b64.vers(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64.vers(c.id) })) };
}
function enJSON(cred) {
  if (cred.toJSON) return cred.toJSON();
  const r = cred.response, sortie = { id: cred.id, rawId: b64.depuis(cred.rawId), type: cred.type, clientExtensionResults: {}, response: {
    clientDataJSON: b64.depuis(r.clientDataJSON) } };
  if (r.attestationObject) { sortie.response.attestationObject = b64.depuis(r.attestationObject); sortie.response.transports = r.getTransports?.() || []; }
  if (r.authenticatorData) Object.assign(sortie.response, { authenticatorData: b64.depuis(r.authenticatorData),
    signature: b64.depuis(r.signature), userHandle: r.userHandle ? b64.depuis(r.userHandle) : null });
  return sortie;
}
const appareil = () => (navigator.userAgentData?.platform || navigator.platform || 'Appareil') + ' · ' + new Date().toLocaleDateString('fr-FR');

async function inscrirePasskey(code) {
  const { defi, options } = await api('POST', '/api/auth/inscription/options', { code });
  const cred = await navigator.credentials.create({ publicKey: optionsCreation(options) });
  await api('POST', '/api/auth/inscription', { defi, code, reponse: enJSON(cred), appareil: appareil() });
}

async function porte(avecCode = false) {
  const e = await fetch('/api/auth/etat').then((r) => r.json());
  if (e.connecte) return demarrer();
  // Sans passkey sur cet appareil : un code (créé depuis un appareil déjà connecté, ou sur le Pi).
  const parCode = avecCode || e.passkeys === 0;
  const code = h('input', { type: 'text', placeholder: 'XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', required: true, maxLength: 9 });
  const bouton = h('button', { class: 'btn plein', type: 'submit' }, parCode ? 'Créer la passkey de cet appareil' : 'Se connecter avec une passkey');
  const form = h('form', {
    onsubmit: essayer(async (ev) => {
      ev.preventDefault();
      bouton.disabled = true;
      try {
        if (parCode) await inscrirePasskey(code.value);
        else {
          const { defi, options } = await api('POST', '/api/auth/connexion/options', {});
          const cred = await navigator.credentials.get({ publicKey: optionsRequete(options) });
          await api('POST', '/api/auth/connexion', { defi, reponse: enJSON(cred) });
        }
        demarrer();
      } finally { bouton.disabled = false; }
    }),
  }, h('h1', {}, 'Portfolio'),
  parCode ? [
    h('p', { class: 'doux' }, e.passkeys === 0
      ? 'Code d\'installation, à créer sur le Pi :'
      : 'Code affiché sur un appareil déjà connecté (Partage → Ajouter un appareil) :'),
    e.passkeys === 0 ? h('p', { class: 'mono pale' }, 'python -m app.outils code') : null,
    code] : null,
  bouton,
  e.passkeys > 0 ? h('button', { type: 'button', class: 'lien', style: 'justify-self:center', onclick: () => porte(!parCode) },
    parCode ? 'J\'ai déjà une passkey sur cet appareil' : 'Nouvel appareil ? Utiliser un code') : null);
  $app.replaceChildren(h('div', { class: 'porte' }, form));
  if (parCode) code.focus(); else bouton.focus();
}

async function demarrer() {
  [etat.refs, etat.bureau] = await Promise.all([api('GET', '/api/referentiels'), api('GET', '/api/bureau')]);
  const p = etat.bureau.publication;
  if (p?.statut === 'en_cours') suivrePublication();
  rendre();
}

// --- publication --------------------------------------------------------------------------------

async function publier() {
  if (etat.modifie && !confirm('La fiche ouverte n\'est pas enregistrée : publier quand même ?')) return;
  await api('POST', '/api/publier');
  suivrePublication();
}

async function suivrePublication() {
  etat.publication = true;
  await rafraichir();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const p = await api('GET', '/api/publier');
    if (p.statut === 'en_cours') continue;
    etat.publication = null;
    await rafraichir();
    if (p.statut === 'reussie') toast('Publié sur myprisme.fr');
    else toast('Publication ratée : voir le Bureau', true);
    if (location.pathname === '/') transition(rendre);
    return;
  }
}

// --- Bureau -----------------------------------------------------------------------------------------

const TYPES = { projet: 'Projet', passion: 'Passion', experience: 'Expérience', groupe: 'Groupe' };

async function vueBureau() {
  const b = etat.bureau = await api('GET', '/api/bureau');
  const lienFiche = (x, ...suite) => x.slug
    ? h('a', { class: 'ligne', href: `/contenu/${x.slug}`, 'data-nav': true }, h('b', {}, x.titre), ...suite)
    : h('a', { class: 'ligne', href: '/organisation', 'data-nav': true }, h('b', {}, x.titre), ...suite);
  const pub = b.publication;
  return [
    h('div', { class: 'vh' }, h('h1', {}, 'Bureau'),
      h('span', { class: 'mono pale' }, b.derniere_publication ? `Dernière publication le ${quand(b.derniere_publication)}` : 'Jamais publié depuis l\'admin')),
    pub?.statut === 'ratee' ? h('section', { class: 'section st' }, h('h2', {}, 'La dernière publication a échoué'),
      h('pre', { class: 'journal' }, pub.journal || '')) : null,
    h('section', { class: 'section st', style: '--i:1' }, h('h2', {}, 'À publier', h('span', { class: 'mono' }, b.a_publier.length)),
      h('ul', { class: 'liste' }, b.a_publier.length ? b.a_publier.map((x) => h('li', {}, lienFiche(x,
        h('span', { class: 'meta' }, h('span', { class: 'puce' }, TYPES[x.type] || 'Réglages'), x.modifie_le ? h('span', { class: 'mono pale' }, quand(x.modifie_le)) : null))))
        : h('li', { class: 'vide' }, 'Rien de nouveau depuis la dernière publication.'))),
    h('section', { class: 'section st', style: '--i:2' }, h('h2', {}, 'À compléter', h('span', { class: 'mono' }, b.a_completer.length)),
      h('ul', { class: 'liste' }, b.a_completer.map((x) => h('li', {}, lienFiche(x, h('span', { class: 'meta' }, h('span', { class: 'puce brouillon' }, x.champ))))))),
    b.a_traduire ? h('a', { class: 'ligne rappel-trad st', href: '/organisation/anglais', 'data-nav': true, style: '--i:2' },
      h('b', {}, 'Version anglaise'), h('span', { class: 'meta' }, h('span', { class: 'puce attente' }, `${b.a_traduire} texte${b.a_traduire > 1 ? 's' : ''} à traduire`))) : null,
    b.rappels.length ? h('section', { class: 'section st', style: '--i:3' }, h('h2', {}, 'Sans nouvelles depuis 60 jours'),
      h('ul', { class: 'liste' }, b.rappels.map((x) => h('li', {}, lienFiche(x))))) : null,
    depotsGitHub(),
    frequentation(),
  ];
}

// Dépôts GitHub publics sans fiche (api/app/github.py) : en créer une pré-remplie, ou ignorer.
function depotsGitHub() {
  const boite = h('section', { class: 'section st', style: '--i:3' });
  api('GET', '/api/github').then((g) => {
    if (!g.compte || (!g.depots.length && !g.erreur)) return boite.remove();
    const creer = (x) => essayer(async () => {
      const slug = slugifier(x.nom);
      const tag = etat.refs.tags.find((t) => x.langage && t.libelle.toLowerCase() === x.langage.toLowerCase());
      const d = {
        slug, titre: x.nom.replace(/[-_]+/g, ' '), accroche: x.description || '',
        statut: x.maj < new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10) ? 'termine' : 'en_cours',
        debut: x.cree_le.slice(0, 7), participants: [{ personne: 'moi', role: '' }], tags: tag ? [tag.slug] : [],
        liens: [...(x.site ? [{ type: 'site', url: x.site }] : []), { type: 'github', url: x.url }],
      };
      await api('POST', '/api/fiches', { type: 'projet', donnees: d });
      etat.refs = await api('GET', '/api/referentiels');
      rafraichir();
      aller(`/contenu/${slug}`);
    });
    const ignorer = (x, li) => essayer(async () => {
      await api('POST', '/api/github/ignorer', { nom: x.nom });
      li.classList.add('part');
      setTimeout(() => (li.remove(), boite.querySelector('li') || boite.remove()), 250);
    });
    boite.replaceChildren(...[h('h2', {}, 'Dépôts GitHub sans fiche', h('span', { class: 'mono' }, g.depots.length)),
      g.erreur ? h('p', { class: 'pale' }, `GitHub ne répond pas (${g.erreur}).`) : null,
      h('ul', { class: 'liste' }, g.depots.map((x) => {
        const li = h('li', { class: 'depot' },
          h('div', { class: 'depot-t' }, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, h('b', {}, x.nom)),
            x.description ? h('span', { class: 'doux' }, x.description) : null),
          h('span', { class: 'meta' }, x.langage ? h('span', { class: 'puce' }, x.langage) : null, h('span', { class: 'mono pale' }, x.maj)),
          h('button', { class: 'btn', onclick: creer(x) }, 'Créer la fiche'));
        li.append(h('button', { class: 'lien', onclick: ignorer(x, li) }, 'Ignorer'));
        return li;
      }))].filter(Boolean));
  }, () => boite.remove());
  return boite;
}

// Fréquentation du site : compteur sans cookie (api/app/stats.py).
function frequentation(jours = etat.jours || 30) {
  const boite = h('section', { class: 'section st frequentation', style: '--i:4' });
  const nombre = (n) => n.toLocaleString('fr-FR');
  const remplir = (f) => {
    const max = Math.max(1, ...f.serie.map((x) => x.vues));
    const jourCourt = (j) => new Date(j + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const top = (titre, liste, nom = (x) => x.nom) => h('div', { class: 'classement' }, h('h3', {}, titre),
      liste.length ? h('ol', {}, liste.map((x) => h('li', {}, h('span', {}, nom(x)), h('b', { class: 'mono' }, nombre(x.vues)))))
        : h('p', { class: 'pale' }, '—'));
    boite.replaceChildren(
      h('div', { class: 'vh' }, h('h2', {}, 'Fréquentation'),
        h('div', { class: 'sous-onglets' }, [7, 30, 90, 365].map((n) => h('a', {
          href: '#', class: n === f.jours ? 'actif' : null,
          onclick: (e) => { e.preventDefault(); etat.jours = n; boite.replaceWith(frequentation(n)); },
        }, n === 365 ? '1 an' : `${n} j`)))),
      h('div', { class: 'chiffres-f' },
        h('div', {}, h('b', {}, nombre(f.vues)), h('span', {}, 'pages vues')),
        h('div', {}, h('b', {}, nombre(f.visiteurs)), h('span', {}, 'visiteurs')),
        f.appareils.length ? h('div', {}, h('b', {}, `${Math.round(100 * (f.appareils.find((a) => a.nom === 'mobile')?.vues || 0) / Math.max(1, f.vues))} %`), h('span', {}, 'sur mobile')) : null),
      h('div', { class: 'histo', style: `--n:${f.serie.length}` }, f.serie.map((x, i) => h('div', {
        class: 'barre-j', style: `--h:${(100 * x.vues / max).toFixed(1)}%;--d:${(i * 12) / f.serie.length}ms`,
        title: `${jourCourt(x.jour)} : ${x.vues} vue${x.vues > 1 ? 's' : ''}, ${x.visiteurs} visiteur${x.visiteurs > 1 ? 's' : ''}`,
      }))),
      h('div', { class: 'axe mono pale' }, h('span', {}, jourCourt(f.serie[0].jour)), h('span', {}, "aujourd'hui")),
      h('div', { class: 'tops' },
        top('Pages', f.pages),
        top('Venus de', f.referents),
        f.selections.length ? top('Sélections ouvertes', f.selections.map((s) => ({ nom: s.titre, vues: s.ouvertures }))) : null),
      h('a', { class: 'mono pale pas-moi', href: 'https://myprisme.fr/#pas-moi', target: '_blank', rel: 'noopener',
        title: 'Ouvre le site une fois depuis chaque appareil à exclure' }, 'Ne plus compter mes visites sur un appareil ↗'));
  };
  boite.append(h('h2', {}, 'Fréquentation'), h('p', { class: 'pale' }, '…'));
  api('GET', `/api/frequentation?jours=${jours}`).then(remplir, () => boite.remove());
  return boite;
}

// --- Contenu : la liste ----------------------------------------------------------------------------------

let filtreType = 'projet';

function triable(ul, fin) {
  let tenu = null;
  ul.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li');
    if (!li || li.parentNode !== ul) return;  // un glisser à l'intérieur d'un élément (arbre des groupes) ne réordonne pas la liste
    tenu = li;
    tenu.classList.add('glisse');
    e.dataTransfer.effectAllowed = 'move';
  });
  ul.addEventListener('dragover', (e) => {
    e.preventDefault();
    const sur = e.target.closest('li');
    if (!tenu || !sur || sur === tenu || sur.parentNode !== ul) return;
    const r = sur.getBoundingClientRect();
    ul.insertBefore(tenu, e.clientY > r.top + r.height / 2 ? sur.nextSibling : sur);
  });
  ul.addEventListener('dragend', () => { if (!tenu) return; tenu.classList.remove('glisse'); tenu = null; fin([...ul.children]); });
}

const NOMS_GROUPES = { etablissement: 'établissement', formation: 'formation', equipe: 'équipe', evenement: 'événement', collection: 'collection' };

/** Les groupes en arbre : sous-groupes, puis les fiches qu'ils contiennent. */
async function arbreGroupes(horsOuvert = false) {
  const { groupes, hors_groupe } = await api('GET', '/api/arborescence');
  // Glisser un projet sans groupe sur un groupe l'y range (sauf les groupes à règles, qui se remplissent seuls).
  let porte = null;
  const nommes = new Set();  // un nom de transition par projet, même s'il est dans plusieurs groupes
  const nommer = (slug) => (nommes.has(slug) ? null : (nommes.add(slug), `view-transition-name:f-${slug}`));
  const deposer = essayer(async (slug, g, boite) => {
    const { donnees: d, version } = await api('GET', `/api/fiches/${slug}`);
    await api('PUT', `/api/fiches/${slug}`, { donnees: { ...d, groupes: [...new Set([...(d.groupes || []), g.slug])] }, version });
    toast(`Rangé dans ${g.titre}`, false, { texte: 'Annuler', faire: essayer(async () => {
      const r = await api('GET', `/api/fiches/${slug}`);
      await api('PUT', `/api/fiches/${slug}`, { donnees: { ...r.donnees, groupes: (r.donnees.groupes || []).filter((x) => x !== g.slug) }, version: r.version });
      const neuf = await arbreGroupes(true);
      transition(() => document.querySelector('.arbre-boite')?.replaceWith(neuf));
      rafraichir();
    }) });
    const neuf = await arbreGroupes(boite.querySelector('.hors')?.open);
    transition(() => boite.replaceWith(neuf));
    rafraichir();
  });
  const cible = (g) => g.regles ? {} : {
    ondragover: (e) => { if (!porte) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; e.currentTarget.classList.add('survol'); },
    ondragleave: (e) => e.currentTarget.classList.remove('survol'),
    ondrop: (e) => {
      e.preventDefault();
      e.currentTarget.classList.remove('survol');
      if (porte) deposer(porte, g, e.currentTarget.closest('.arbre-boite'));
    },
  };
  const noeud = (g) => h('li', { class: 'noeud' },
    h('details', { open: true },
      h('summary', cible(g), h('a', { href: `/contenu/${g.slug}`, 'data-nav': true }, h('b', {}, g.titre)),
        h('span', { class: 'puce' }, NOMS_GROUPES[g.type] || g.type),
        g.regles ? h('span', { class: 'puce', title: 'Les fiches s\'y rangent toutes seules selon ses règles' }, 'auto') : null,
        g.visibilite !== 'publique' ? h('span', { class: `puce ${g.visibilite}` }, g.visibilite.replace('_', ' ')) : null),
      h('ul', {},
        groupes.filter((x) => x.parent === g.slug).map(noeud),
        g.fiches.map((f) => h('li', { class: 'feuille', style: nommer(f.slug) }, h('a', { href: `/contenu/${f.slug}`, 'data-nav': true }, f.titre),
          h('span', { class: 'pale' }, TYPES[f.type].toLowerCase(), f.auto ? ' · par règle' : ''))))));
  return h('li', { class: 'arbre-boite' },
    h('ul', { class: 'arbre' }, groupes.filter((g) => !g.parent).map(noeud)),
    hors_groupe.length ? h('details', { class: 'hors', open: horsOuvert }, h('summary', { class: 'pale' }, `${hors_groupe.length} projet${hors_groupe.length > 1 ? 's' : ''} dans aucun groupe`),
      h('ul', {}, hors_groupe.map((f) => h('li', {
        class: 'feuille deplacable', draggable: true, title: "Glisser sur un groupe pour l'y ranger", style: nommer(f.slug),
        ondragstart: (e) => { porte = f.slug; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.slug); e.currentTarget.classList.add('glisse'); document.body.classList.add('range-groupe'); },
        ondragend: (e) => { porte = null; e.currentTarget.classList.remove('glisse'); document.body.classList.remove('range-groupe'); },
      }, h('span', { class: 'poignee' }, '⋮⋮'), h('a', { href: `/contenu/${f.slug}`, 'data-nav': true, draggable: false }, f.titre))))) : null);
}

async function vueContenu() {
  const fiches = await api('GET', '/api/fiches');
  const ul = h('ul', { class: 'liste' });
  const remplir = async () => {
    if (filtreType === 'groupe') return ul.replaceChildren(await arbreGroupes());
    const visibles = fiches.filter((f) => f.type === filtreType);
    ul.replaceChildren(...visibles.map((f, i) => h('li', { draggable: true, 'data-slug': f.slug, class: 'st', style: `--i:${i}` },
      h('span', { class: 'poignee', title: 'Glisser pour réordonner' }, '⋮⋮'),
      h('a', { class: 'ligne', href: `/contenu/${f.slug}`, 'data-nav': true }, h('b', {}, f.titre),
        h('span', { class: 'meta' },
          f.statut === 'en_cours' ? h('span', { class: 'puce cours' }, 'en cours') : null,
          f.mise_en_avant !== 'liste' && f.type === 'projet' ? h('span', { class: 'puce' }, f.mise_en_avant) : null,
          f.visibilite !== 'publique' ? h('span', { class: `puce ${f.visibilite}` }, f.visibilite.replace('_', ' ')) : null,
          f.a_publier ? h('span', { class: 'puce attente' }, 'à publier') : null)))));
    if (!visibles.length) ul.append(h('li', { class: 'vide' }, 'Aucune fiche.'));
  };
  triable(ul, essayer(async (lis) => {
    const slugs = lis.map((li) => li.dataset.slug).filter(Boolean);
    await api('POST', `/api/fiches/${slugs[0]}/ordre`, { slugs });
    toast('Ordre enregistré');
    rafraichir();
  }));
  const filt = h('div', { class: 'filt' }, Object.entries(TYPES).map(([t, l]) =>
    h('button', { 'aria-pressed': String(t === filtreType), onclick: (e) => {
      filtreType = t;
      filt.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      transition(remplir);
    } }, l + 's')));
  remplir();
  return [h('div', { class: 'vh' }, h('h1', {}, 'Contenu'), h('button', { class: 'btn plein', onclick: () => nouvelleFiche() }, 'Nouvelle fiche')), filt, ul];
}

function nouvelleFiche(type = filtreType) {
  const titre = h('input', { type: 'text', required: true, placeholder: 'Titre' });
  const choix = h('select', {}, Object.entries(TYPES).map(([t, l]) => h('option', { value: t, selected: t === type }, l)));
  const org = h('select', {}, etat.refs.organisations.map((o) => h('option', { value: o.id }, o.nom)));
  const champOrg = h('label', { class: 'champ', hidden: type !== 'experience' }, h('span', {}, 'Organisation'), org);
  choix.onchange = () => (champOrg.hidden = choix.value !== 'experience');
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && partir(voile) },
    h('form', { class: 'dialogue', onsubmit: essayer(async (e) => {
      e.preventDefault();
      const t = choix.value, slug = slugifier(titre.value);
      const d = { slug, titre: titre.value };
      if (t === 'projet') Object.assign(d, { statut: 'en_cours', debut: new Date().toISOString().slice(0, 7), participants: [{ personne: 'moi', role: '' }] });
      if (t === 'experience') Object.assign(d, { intitule: titre.value, type: 'formation', organisation: org.value });
      if (t === 'groupe') d.type = 'collection';
      await api('POST', '/api/fiches', { type: t, donnees: d });
      partir(voile);
      etat.refs = await api('GET', '/api/referentiels');
      rafraichir();
      aller(`/contenu/${slug}`);
    }) }, h('h2', {}, 'Nouvelle fiche'), h('label', { class: 'champ' }, h('span', {}, 'Type'), choix), h('label', { class: 'champ' }, h('span', {}, 'Titre'), titre), champOrg,
    h('p', { class: 'pale' }, 'Elle commence en brouillon : invisible sur le site tant que tu ne la rends pas publique.'),
    h('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, h('button', { class: 'btn', type: 'button', onclick: () => partir(voile) }, 'Annuler'), h('button', { class: 'btn plein' }, 'Créer'))));
  document.body.append(voile);
  titre.focus();
}

// --- Médias : images, vidéos, PDF ----------------------------------------------------------------------------

const NOMS_TYPES_MEDIA = { image: 'Image', video: 'Vidéo', pdf: 'PDF' };
const ACCEPTE = 'image/*,video/mp4,video/webm,application/pdf';

function poids(n) {
  if (n == null) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} Mo`;
  return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} Go`;
}

/** Envoie un fichier (ou remplace un média) avec suivi de la progression. */
function envoyerMedia(fichier, { dossier, remplacer, progres } = {}) {
  return new Promise((ok, ko) => {
    const q = new URLSearchParams({ nom: fichier.name });
    if (dossier) q.set('dossier', dossier);
    const x = new XMLHttpRequest();
    x.open('POST', remplacer ? `/api/medias/${remplacer}/remplacer?${q}` : `/api/medias?${q}`);
    x.withCredentials = true;
    x.upload.onprogress = (e) => e.lengthComputable && progres?.(e.loaded / e.total);
    x.onload = () => {
      let d = null;
      try { d = JSON.parse(x.responseText); } catch { /* réponse vide */ }
      if (x.status === 401) { porte(); return ko(new Error('Connexion nécessaire.')); }
      if (x.status >= 400) return ko(new Error(d?.detail || `Erreur ${x.status}`));
      ok(d);
    };
    x.onerror = () => ko(new Error('Envoi interrompu (connexion ?).'));
    x.send(fichier);
  });
}

function vignette(m) {
  if (m.type === 'image') return h('img', { src: m.url, alt: m.texte_alt || '', loading: 'lazy', decoding: 'async' });
  if (m.type === 'video') return h('video', { src: m.url + '#t=0.5', muted: true, preload: 'metadata', playsInline: true });
  return h('div', { class: 'icone-pdf' }, 'PDF');
}

/**
 * Le gestionnaire de médias. Sert de page (Médias) et de sélecteur (choisir une image…).
 * choisir : fonction appelée avec le média choisi ; types : types proposés.
 */
function gestionMedias({ choisir = null, types = null } = {}) {
  const st = { medias: [], filtre: 'tout', dossier: '', recherche: '', tri: 'recent', choix: new Set(), envois: [], dernier: null };
  const racine = h('div', { class: 'medias' });
  const fichier = h('input', { type: 'file', accept: types ? types.map((t) => ({ image: 'image/*', video: 'video/mp4,video/webm', pdf: 'application/pdf' }[t])).join(',') : ACCEPTE, multiple: true, hidden: true });
  const grille = h('div', { class: 'grille-m' });
  const barreLot = h('div', { class: 'barre-lot' });
  const barre = h('div', { class: 'outils-m' });
  const filtresEl = h('div', { class: 'filt' });
  const dossiersEl = h('div', { class: 'dossiers' });

  const dossiers = () => [...new Set(st.medias.map((m) => m.dossier).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const visibles = () => {
    const q = norm(st.recherche);
    let l = st.medias.filter((m) => (!types || types.includes(m.type))
      && (st.filtre === 'tout' || m.type === st.filtre || (st.filtre === 'inutilises' && !m.usages.length) || (st.filtre === 'sans_alt' && m.type === 'image' && !m.texte_alt))
      && (!st.dossier || (st.dossier === '∅' ? !m.dossier : m.dossier === st.dossier))
      && (!q || norm([m.nom_original, m.texte_alt, m.legende, m.dossier, m.appareil].join(' ')).includes(q)));
    if (st.tri === 'nom') l = [...l].sort((a, b) => (a.nom_original || '').localeCompare(b.nom_original || '', 'fr'));
    if (st.tri === 'poids') l = [...l].sort((a, b) => (b.poids || 0) - (a.poids || 0));
    return l;
  };

  const majFiltres = () => {
    const compte = (f) => st.medias.filter((m) => (!types || types.includes(m.type)) && f(m)).length;
    const filtres = [['tout', 'Tout', () => true], ['image', 'Images', (m) => m.type === 'image'], ['video', 'Vidéos', (m) => m.type === 'video'],
      ['pdf', 'PDF', (m) => m.type === 'pdf'], ['inutilises', 'Non utilisés', (m) => !m.usages.length], ['sans_alt', 'Sans texte alt', (m) => m.type === 'image' && !m.texte_alt]]
      .filter(([k, , f]) => k === 'tout' || compte(f) > 0 || st.filtre === k);
    filtresEl.replaceChildren(...filtres.map(([k, l, f]) => h('button', { 'aria-pressed': String(st.filtre === k), onclick: () => { st.filtre = k; maj(); } }, l, h('span', { class: 'n' }, compte(f)))));
    const ds = dossiers();
    dossiersEl.hidden = !ds.length;
    dossiersEl.replaceChildren(...[['', 'Tous les dossiers'], ...ds.map((d) => [d, d]), ['∅', 'Sans dossier']].map(([v, l]) =>
      h('button', { 'aria-pressed': String(st.dossier === v), onclick: () => { st.dossier = v; maj(); } }, v && v !== '∅' ? '▸ ' : '', l)));
  };

  const majLot = () => {
    const n = st.choix.size;
    barreLot.classList.toggle('vue', n > 0);
    racine.classList.toggle('en-selection', n > 0);
    if (!n) return barreLot.replaceChildren();
    barreLot.replaceChildren(h('b', {}, `${n} sélectionné${n > 1 ? 's' : ''}`),
      h('button', { class: 'btn', onclick: () => rangerLot() }, 'Ranger dans un dossier…'),
      h('button', { class: 'btn danger', onclick: essayer(supprimerLot) }, 'Supprimer'),
      h('button', { class: 'lien', onclick: () => { st.choix.clear(); maj(); } }, 'Désélectionner'));
  };

  const tuile = (m, liste) => {
    const coche = h('input', { type: 'checkbox', checked: st.choix.has(m.id_media), title: 'Sélectionner',
      onclick: (e) => { e.stopPropagation(); selectionner(m, liste, e.shiftKey); } });
    return h('figure', { class: 'tuile-m' + (st.choix.has(m.id_media) ? ' choisie' : ''), tabindex: 0,
      onclick: (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || (st.choix.size && !choisir)) return selectionner(m, liste, e.shiftKey);
        if (choisir) return choisir(m);
        details(m);
      },
      onkeydown: (e) => e.key === 'Enter' && e.currentTarget.click() },
    h('div', { class: 'cadre' }, vignette(m), coche,
      m.type !== 'image' ? h('span', { class: 'type' }, NOMS_TYPES_MEDIA[m.type]) : null),
    h('figcaption', {}, h('span', { class: 'nom' }, m.nom_original || m.texte_alt || m.fichier),
      h('span', { class: 'infos' }, !m.usages.length ? h('i', { class: 'libre', title: 'Utilisé nulle part' }, 'non utilisé') : h('i', { title: m.usages.map((u) => u.titre).join(', ') }, `${m.usages.length} usage${m.usages.length > 1 ? 's' : ''}`),
        m.type === 'image' && !m.texte_alt ? h('i', { class: 'alerte', title: 'Sans texte alternatif' }, 'alt ?') : null)));
  };

  const selectionner = (m, liste, plage) => {
    if (plage && st.dernier != null) {
      const ids = liste.map((x) => x.id_media);
      const [a, b] = [ids.indexOf(st.dernier), ids.indexOf(m.id_media)].sort((x, y) => x - y);
      if (a >= 0) ids.slice(a, b + 1).forEach((i) => st.choix.add(i));
    } else if (st.choix.has(m.id_media)) st.choix.delete(m.id_media);
    else st.choix.add(m.id_media);
    st.dernier = m.id_media;
    maj();
  };

  const maj = () => {
    const l = visibles();
    majFiltres();
    majLot();
    grille.replaceChildren(
      ...st.envois.map((e) => h('figure', { class: 'tuile-m envoi' }, h('div', { class: 'cadre' }, h('div', { class: 'jauge' }, h('i', { style: `width:${Math.round(e.p * 100)}%` })),
        h('span', { class: 'pale' }, e.erreur || (e.p < 1 ? `${Math.round(e.p * 100)} %` : 'Conversion…'))), h('figcaption', {}, h('span', { class: 'nom' }, e.nom)))),
      ...l.map((m) => tuile(m, l)));
    if (!l.length && !st.envois.length) grille.append(h('div', { class: 'vide-m' }, st.medias.length ? 'Rien ne correspond.' : 'Glisse des photos, vidéos ou PDF ici.'));
  };

  const ajouter = async (liste) => {
    const fichiers = [...liste].filter((f) => /^(image\/|video\/(mp4|webm)|application\/pdf)/.test(f.type) || /\.(heic|webm|mp4|pdf)$/i.test(f.name));
    if (!fichiers.length) return toast('Formats acceptés : images, vidéos MP4/WebM, PDF.', true);
    const dossier = st.dossier && st.dossier !== '∅' ? st.dossier : '';
    const envois = fichiers.map((f) => ({ f, nom: f.name, p: 0 }));
    st.envois.push(...envois);
    maj();
    let ok = 0;
    for (const e of envois) { // un par un : le Pi convertit une image à la fois
      try {
        const m = await envoyerMedia(e.f, { dossier, progres: (p) => { e.p = p; maj(); } });
        st.medias = [m, ...st.medias.filter((x) => x.id_media !== m.id_media)];
        ok++;
      } catch (err) {
        toast(`${e.nom} : ${err.message}`, true);
      }
      st.envois.splice(st.envois.indexOf(e), 1);
      maj();
    }
    if (ok) toast(ok > 1 ? `${ok} fichiers ajoutés` : 'Fichier ajouté');
    stats();
  };

  const rangerLot = () => {
    const champD = h('input', { type: 'text', placeholder: 'ex. Photos de Lisbonne', list: 'liste-dossiers' });
    dialogue('Ranger dans un dossier', h('div', { class: 'colonne', style: 'gap:10px' }, champD,
      h('datalist', { id: 'liste-dossiers' }, dossiers().map((d) => h('option', { value: d }))),
      h('p', { class: 'pale', style: 'margin:0' }, 'Laisse vide pour les sortir de leur dossier.')),
    [(f) => h('button', { class: 'btn plein', onclick: essayer(async () => {
      const r = await api('POST', '/api/medias/lot', { ids: [...st.choix], action: 'dossier', dossier: champD.value });
      for (const m of st.medias) if (r.faits.includes(m.id_media)) m.dossier = champD.value.trim() || null;
      st.choix.clear();
      f();
      maj();
      toast('Rangé');
    }) }, 'Ranger')]);
  };

  const supprimerLot = async () => {
    const n = st.choix.size;
    if (!confirm(`Supprimer ${n} fichier${n > 1 ? 's' : ''} ? Ceux qui servent encore quelque part seront gardés.`)) return;
    const r = await api('POST', '/api/medias/lot', { ids: [...st.choix], action: 'supprimer' });
    st.medias = st.medias.filter((m) => !r.faits.includes(m.id_media));
    st.choix = new Set(r.refuses.map((x) => x.id));
    maj();
    toast(r.refuses.length ? `${r.faits.length} supprimé(s), ${r.refuses.length} gardé(s) car encore utilisé(s)` : `${r.faits.length} supprimé${r.faits.length > 1 ? 's' : ''}`, !!r.refuses.length);
    stats();
  };

  /** Le panneau d'un média : aperçu, description, infos, usages, actions. */
  const details = (m0) => {
    let m = structuredClone(m0);
    const remplacant = h('input', { type: 'file', accept: ACCEPTE, hidden: true });
    const voile = h('div', { class: 'voile', style: 'padding:0', onclick: (e) => e.target === voile && fermer() });
    const fermer = () => { partir(voile); removeEventListener('keydown', echap); };
    const echap = (e) => e.key === 'Escape' && fermer();
    addEventListener('keydown', echap);
    const sauver = essayer(async () => {
      const r = await api('PUT', `/api/medias/${m.id_media}`, m);
      Object.assign(m0, r);
      maj();
      etat_.textContent = 'Enregistré';
      setTimeout(() => (etat_.textContent = ''), 1500);
    });
    const etat_ = h('span', { class: 'pale', style: 'font-size:13px' });
    const champM = (cle, libelle, attrs = {}) => {
      const el = h(attrs.multi ? 'textarea' : 'input', { type: attrs.multi ? null : 'text', value: m[cle] || '', placeholder: attrs.placeholder || '', rows: 2, list: attrs.list });
      el.addEventListener('change', () => { m[cle] = el.value.trim() || null; sauver(); });
      return champ(libelle, el);
    };
    const remplir = () => {
      const tiroir = h('div', { class: 'tiroir large-t' },
        h('div', { class: 'vh', style: 'margin-bottom:14px' }, h('h2', { style: 'font-size:18px;word-break:break-all' }, m.nom_original || m.fichier),
          h('button', { class: 'btn', onclick: fermer }, 'Fermer')),
        h('div', { class: 'apercu-m' }, m.type === 'image' ? h('img', { src: m.url, alt: m.texte_alt || '' })
          : m.type === 'video' ? h('video', { src: m.url, controls: true, preload: 'metadata', playsInline: true })
            : h('a', { class: 'icone-pdf grand', href: m.url, target: '_blank', rel: 'noopener' }, 'PDF', h('small', {}, 'Ouvrir ↗'))),
        h('div', { class: 'colonne', style: 'gap:12px' },
          champM('nom_original', 'Nom'),
          m.type === 'image' ? champM('texte_alt', 'Texte alternatif (ce que montre l\'image)', { multi: true, placeholder: 'ex. Coucher de soleil sur le port, bateaux en contre-jour' }) : null,
          champM('legende', 'Légende', { placeholder: 'Affichée sous l\'image dans les galeries' }),
          champM('dossier', 'Dossier', { list: 'liste-dossiers-d' }),
          h('datalist', { id: 'liste-dossiers-d' }, dossiers().map((d) => h('option', { value: d }))),
          etat_),
        h('dl', { class: 'infos-m' },
          [['Type', NOMS_TYPES_MEDIA[m.type]], ['Dimensions', m.largeur ? `${m.largeur} × ${m.hauteur} px` : null], ['Poids', poids(m.poids)],
            ['Ajouté', m.ajoute_le ? quand(m.ajoute_le) : null], ['Pris le', m.pris_le], ['Appareil', m.appareil], ['Objectif', m.objectif], ['Réglages', m.reglages]]
            .filter(([, v]) => v).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Utilisé dans'),
          m.usages.length ? h('div', { class: 'choix' }, m.usages.map((u) => u.slug
            ? h('a', { class: 'puce', href: `/contenu/${u.slug}`, 'data-nav': true, onclick: fermer }, u.titre)
            : h('a', { class: 'puce', href: '/organisation', 'data-nav': true, onclick: fermer }, u.titre)))
            : h('p', { class: 'pale', style: 'margin:0' }, 'Nulle part : il ne sera pas mis en ligne.')),
        h('div', { class: 'actions-m' },
          choisir ? h('button', { class: 'btn plein', onclick: () => { fermer(); choisir(m0); } }, 'Choisir') : null,
          h('button', { class: 'btn', onclick: essayer(async () => { await navigator.clipboard.writeText(m.url); toast('Lien copié : colle-le dans un lien de fiche'); }) }, 'Copier le lien'),
          h('a', { class: 'btn', href: m.url, download: m.nom_original || m.fichier }, 'Télécharger'),
          h('button', { class: 'btn', onclick: () => remplacant.click(), title: 'Partout où il sert, le nouveau fichier prend sa place' }, 'Remplacer…'),
          h('button', { class: 'btn danger', onclick: essayer(async () => {
            if (m.usages.length) throw new Error(`Encore utilisé : ${m.usages.map((u) => u.titre).join(', ')}.`);
            if (!confirm('Supprimer ce fichier ?')) return;
            await api('DELETE', `/api/medias/${m.id_media}`);
            st.medias = st.medias.filter((x) => x.id_media !== m.id_media);
            fermer();
            maj();
            stats();
            toast('Supprimé');
          }) }, 'Supprimer')),
        remplacant);
      voile.replaceChildren(tiroir);
    };
    remplacant.onchange = essayer(async () => {
      const f = remplacant.files[0];
      if (!f) return;
      if (m.usages.length && !confirm(`Remplacer ce fichier dans : ${m.usages.map((u) => u.titre).join(', ')} ?`)) return;
      toast('Envoi…');
      const r = await envoyerMedia(f, { remplacer: m.id_media });
      st.medias = [r, ...st.medias.filter((x) => x.id_media !== m.id_media && x.id_media !== r.id_media)];
      m = structuredClone(r);
      m0 = st.medias[0];
      remplir();
      maj();
      toast(r.usages.length ? 'Remplacé partout : publie pour mettre en ligne' : 'Remplacé');
      rafraichir();
    });
    remplir();
    document.body.append(voile);
  };

  const statsEl = h('span', { class: 'pale mono' });
  const stats = essayer(async () => {
    const s = await api('GET', '/api/medias/stats');
    statsEl.textContent = `${s.nombre} fichier${s.nombre > 1 ? 's' : ''} · ${poids(s.poids)} · ${poids(s.libre)} libres sur le Pi`;
  });

  const recherche = h('input', { type: 'search', placeholder: 'Rechercher (nom, texte alt, dossier…)', oninput: (e) => { st.recherche = e.target.value; maj(); } });
  const tri = h('select', { onchange: (e) => { st.tri = e.target.value; maj(); } }, [['recent', 'Plus récents'], ['nom', 'Par nom'], ['poids', 'Plus lourds']].map(([v, l]) => h('option', { value: v }, l)));
  fichier.onchange = () => { ajouter(fichier.files); fichier.value = ''; };
  barre.append(h('button', { class: 'btn plein', onclick: () => fichier.click() }, '+ Envoyer'), recherche, tri, fichier);
  racine.append(barre, filtresEl, dossiersEl, grille, barreLot, choisir ? null : statsEl);
  let profondeur = 0;
  racine.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { profondeur++; racine.classList.add('depot'); } });
  racine.addEventListener('dragleave', () => { if (--profondeur <= 0) { profondeur = 0; racine.classList.remove('depot'); } });
  racine.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  racine.addEventListener('drop', (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); profondeur = 0; racine.classList.remove('depot'); ajouter(e.dataTransfer.files); });
  racine.addEventListener('paste', (e) => e.clipboardData?.files.length && ajouter(e.clipboardData.files));

  api('GET', '/api/medias').then((l) => { st.medias = l; maj(); }).catch((e) => toast(e.message, true));
  if (!choisir) stats();
  maj();
  return racine;
}

async function vueMedias() {
  return [h('div', { class: 'vh' }, h('h1', {}, 'Médias')), gestionMedias()];
}

/** Ouvre le sélecteur ; renvoie le média choisi (ou null). */
function mediatheque({ choisir = false, types = ['image'] } = {}) {
  if (!choisir) { aller('/medias'); return Promise.resolve(null); }
  return new Promise((fin) => {
    const voile = h('div', { class: 'voile', style: 'padding-top:4vh', onclick: (e) => e.target === voile && fermer(null) });
    const fermer = (m) => { partir(voile); removeEventListener('keydown', echap); fin(m); };
    const echap = (e) => e.key === 'Escape' && !document.querySelector('.tiroir') && fermer(null);
    addEventListener('keydown', echap);
    voile.append(h('div', { class: 'dialogue large' },
      h('div', { class: 'vh', style: 'margin:0' }, h('h2', {}, types.length === 1 ? { image: 'Choisir une image', video: 'Choisir une vidéo', pdf: 'Choisir un PDF' }[types[0]] : 'Choisir un fichier'),
        h('button', { class: 'btn', onclick: () => fermer(null) }, 'Fermer')),
      gestionMedias({ choisir: (m) => fermer(m), types })));
    document.body.append(voile);
  });
}

function choixImage(objet, cle, { jaquette = false, rond = false } = {}) {
  const apercu = () => objet[cle] && !aEcrire(objet[cle]) ? h('img', { src: objet[cle], alt: '', class: 'mini-img' }) : h('span', { class: 'pale' }, jaquette ? 'Image' : 'Aucune');
  const zone = h('button', { type: 'button', class: 'choix-image' + (jaquette ? ' grande' : '') + (rond ? ' ronde' : ''), title: 'Choisir une image', onclick: essayer(async () => {
    const m = await mediatheque({ choisir: true });
    if (!m) return;
    objet[cle] = m.url;
    zone.replaceChildren(apercu());
    marquer();
  }) }, apercu());
  const retirer = h('button', { type: 'button', class: 'lien', onclick: () => { objet[cle] = null; zone.replaceChildren(apercu()); marquer(); } }, 'Retirer');
  if (jaquette) return h('div', { class: 'colonne', style: 'gap:6px;justify-items:center' }, zone, retirer);
  return h('div', { class: 'couleur' }, zone, h('button', { type: 'button', class: 'btn', onclick: () => zone.click() }, 'Choisir…'), retirer);
}

/** Bloc galerie : des images de la médiathèque, avec leur texte alternatif et leur légende. */
function editeurGalerie(b) {
  b.elements = (b.elements || []).filter((e) => e && typeof e === 'object');
  const boite = h('div', { class: 'galerie-ed' });
  const remplir = () => boite.replaceChildren(...b.elements.map((e, i) => h('figure', { class: 'media' },
    h('img', { src: e.media, alt: e.alt || '' }),
    texte(e, 'alt', { placeholder: 'Texte alternatif' }), texte(e, 'legende', { placeholder: 'Légende' }),
    h('div', { style: 'display:flex;gap:10px' },
      i > 0 ? h('button', { type: 'button', class: 'lien', onclick: () => { [b.elements[i - 1], b.elements[i]] = [b.elements[i], b.elements[i - 1]]; marquer(); remplir(); } }, '← Avant') : null,
      h('button', { type: 'button', class: 'lien', onclick: () => { b.elements.splice(i, 1); marquer(); remplir(); } }, 'Retirer')))),
  h('button', { type: 'button', class: 'btn ajout-img', onclick: essayer(async () => {
    const m = await mediatheque({ choisir: true });
    if (!m) return;
    b.elements.push({ media: m.url, alt: m.texte_alt || '', legende: m.legende || '' });
    marquer();
    remplir();
  }) }, '+ Image'));
  remplir();
  return boite;
}

// --- Contenu : l'éditeur ------------------------------------------------------------------------------------

function marquer() {
  etat.modifie = true;
  etat.surModif?.();
  const e = document.querySelector('.barre .etat');
  if (e) { e.textContent = 'Modifications non enregistrées'; e.classList.add('modif'); }
}

function champ(libelle, el) { return h('label', { class: 'champ' }, h('span', {}, libelle), el); }

/** « A_ECRIRE : consigne » → la consigne, à afficher dans le champ vide. */
const consigne = (v) => { const t = v.trim().replace(/^A_(ECRIRE|FOURNIR)\s*(\(facultatif\))?\s*:?\s*/, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

function texte(d, cle, attrs = {}) {
  const afaire = aEcrire(d[cle]);
  const el = h(attrs.multi ? 'textarea' : 'input', { type: attrs.multi ? null : 'text', value: afaire ? '' : d[cle] ?? '', class: attrs.class,
    placeholder: afaire ? (consigne(d[cle]) || attrs.placeholder || 'À écrire') : attrs.placeholder, rows: attrs.rows });
  const maj = () => { el.classList.toggle('a-ecrire', afaire && el.value === ''); };
  el.addEventListener('input', () => { d[cle] = el.value === '' && attrs.vide !== '' ? null : el.value; maj(); marquer(); });
  maj();
  return el;
}

function liste(d, cle, options, attrs = {}) {
  const el = h('select', {}, options.map(([v, l]) => h('option', { value: v ?? '', selected: (d[cle] ?? '') === (v ?? '') }, l)));
  el.addEventListener('change', () => { d[cle] = el.value || null; marquer(); attrs.change?.(); });
  return el;
}

function mois(d, cle) {
  const el = h('input', { type: 'month', value: (d[cle] || '').length === 7 ? d[cle] : '' });
  el.addEventListener('change', () => { d[cle] = el.value || null; marquer(); });
  return el;
}

function caseA(d, cle, libelle) {
  const el = h('input', { type: 'checkbox', checked: !!d[cle] });
  el.addEventListener('change', () => { d[cle] = el.checked; marquer(); });
  return h('label', { class: 'case' }, el, libelle);
}

function selectionMultiple(d, cle, options, couleur) {
  d[cle] = d[cle] || [];
  return h('div', { class: 'choix', style: couleur ? `--c:${couleur}` : '' }, options.map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(d[cle].includes(v)), onclick: (e) => {
      const i = d[cle].indexOf(v);
      if (i >= 0) d[cle].splice(i, 1); else d[cle].push(v);
      e.currentTarget.setAttribute('aria-pressed', String(i < 0));
      marquer();
    } }, l)));
}

/** Lignes répétables : participants, liens, résultats, journal, relations, règles. */
function lignes(titre, d, cle, colonnes, nouvelle) {
  d[cle] = d[cle] || [];
  const boite = h('div', { class: 'groupe-lignes' });
  const gabarit = colonnes.map((c) => c.large || '1fr').join(' ') + ' 32px';
  const remplir = () => boite.replaceChildren(...d[cle].map((ligne, i) => h('div', { class: 'ligne-r', style: `grid-template-columns:${gabarit}` },
    colonnes.map((c) => c.options
      ? liste(ligne, c.cle, c.options)
      : c.mois ? mois(ligne, c.cle) : texte(ligne, c.cle, { placeholder: c.libelle, multi: c.multi, rows: 2 })),
    h('button', { type: 'button', class: 'x', title: 'Retirer', onclick: () => { d[cle].splice(i, 1); marquer(); remplir(); } }, '×'))));
  remplir();
  return h('div', { class: 'colonne', style: 'gap:8px' }, h('span', { class: 'champ-t' }, titre), boite,
    h('button', { type: 'button', class: 'btn ajout', onclick: () => { d[cle].push(nouvelle()); marquer(); remplir(); { const l = boite.lastChild; (l?.querySelector('input[type=text],textarea') || l?.querySelector('select'))?.focus(); }; } }, '+ Ajouter'));
}

// Chaque type de section a son éditeur : plus de JSON à écrire.
const TYPES_BLOC = {
  texte: { nom: 'Texte', aide: 'Un paragraphe sous un titre', neuf: () => ({ contenu: '' }) },
  galerie: { nom: 'Galerie de photos', aide: 'Des photos de la médiathèque', neuf: () => ({ elements: [] }) },
  collection: { nom: 'Liste', aide: 'Plusieurs éléments sous un même titre (jeux, livres…) : en jaquettes ou en détail', neuf: () => ({ elements: [], affichage: 'jaquettes' }) },
  en_ce_moment: { nom: 'En ce moment', aide: 'Ce qui t\'occupe ces temps-ci (un seul élément)', neuf: () => ({ contenu: { titre: '', texte: '' } }) },
  citation: { nom: 'Citation', aide: 'Une phrase et son auteur', neuf: () => ({ contenu: '', auteur: '' }) },
  compteur: { nom: 'Chiffre', aide: 'Un nombre mis en avant', neuf: () => ({ valeur: '', libelle: '' }) },
  video: { nom: 'Vidéo', aide: 'Un lien YouTube', neuf: () => ({ url: '' }) },
};

const AVEC_TITRE = ['texte', 'galerie', 'collection'];

/** Zone de texte qui grandit avec son contenu. */
function grandir(el) {
  const f = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
  el.addEventListener('input', f);
  requestAnimationFrame(f);
  return el;
}

/** Fenêtre générique : un titre, un contenu, des boutons. Renvoie la fonction qui la ferme. */
/** Retire un voile (fenêtre, palette, tiroir) après son animation de sortie. */
function partir(voile) {
  if (voile.classList.contains('part')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return voile.remove();
  voile.classList.add('part');
  setTimeout(() => voile.remove(), 230);
}

function dialogue(titre, contenu, actions = [], { quandFerme } = {}) {
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && fermer() });
  // la fenêtre repart en douceur (voir docs/direction-artistique.md) : on attend la fin de l'animation pour la retirer
  const fermer = () => {
    if (voile.classList.contains('part')) return;
    removeEventListener('keydown', echap);
    quandFerme?.();
    partir(voile);
  };
  const echap = (e) => e.key === 'Escape' && fermer();
  addEventListener('keydown', echap);
  voile.append(h('div', { class: 'dialogue' }, titre ? h('h2', {}, titre) : null, contenu,
    h('div', { class: 'actions' }, actions.map((a) => a(fermer)))));
  document.body.append(voile);
  voile.querySelector('input,textarea')?.focus();
  return fermer;
}

/** Saisie de tags libres : Entrée ajoute, clic retire. */
function tagsLibres(e, cle) {
  e[cle] = e[cle] || [];
  const boite = h('div', { class: 'choix' });
  const champT = h('input', { type: 'text', placeholder: '+ tag, puis Entrée', class: 'tag-champ', onkeydown: (ev) => {
    if (ev.key !== 'Enter' || !champT.value.trim()) return;
    ev.preventDefault();
    e[cle].push(champT.value.trim());
    champT.value = '';
    marquer();
    remplir();
    champT.focus();
  } });
  const remplir = () => boite.replaceChildren(...e[cle].map((t, i) => h('button', { type: 'button', 'aria-pressed': 'true', title: 'Retirer',
    onclick: () => { e[cle].splice(i, 1); marquer(); remplir(); } }, t, ' ×')), champT);
  remplir();
  return boite;
}

function jaquette(e) {
  return h('div', { class: 'jaquette' }, e.image && !aEcrire(e.image) ? h('img', { src: e.image, alt: '' }) : h('span', {}, (e.titre || '+')[0]));
}

function editerElement(e, fin) {
  dialogue(null, h('div', { class: 'colonne', style: 'gap:14px' },
    h('div', { class: 'element-tete' },
      h('div', { class: 'colonne', style: 'gap:6px;justify-items:center' }, choixImage(e, 'image', { jaquette: true })),
      h('div', { class: 'colonne', style: 'gap:10px;align-content:start' },
        texte(e, 'titre', { class: 'titre-champ petit', placeholder: 'Titre' }),
        caseA(e, 'favori', 'Mon favori (mis en grand)'))),
    champ('Pourquoi tu l\'aimes', grandir(texte(e, 'texte', { multi: true, rows: 2, placeholder: 'Une ou deux phrases' }))),
    h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Tags'), tagsLibres(e, 'tags')),
    champ('Lien (facultatif)', texte(e, 'url', { placeholder: 'https://…' }))),
  [(f) => h('button', { class: 'btn plein', onclick: f }, 'OK')], { quandFerme: fin });
}

/** Collection : le favori en grand, puis la grille de jaquettes (glisser pour réordonner). */
function editeurCollection(b) {
  b.elements = (b.elements || []).map((e) => (typeof e === 'string' ? { titre: e } : e));
  b.affichage = b.affichage || 'jaquettes';
  const boite = h('div', { class: 'collection-ed' });
  const modes = h('div', { class: 'filt petit' }, [['jaquettes', 'Jaquettes'], ['details', 'En détail']].map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(b.affichage === v), onclick: () => { b.affichage = v; marquer(); remplir(); } }, l)));
  const remplir = () => {
    modes.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String((i ? 'details' : 'jaquettes') === b.affichage)));
    if (b.affichage === 'details') return remplirDetails();
    // un seul favori à la fois
    const favs = b.elements.filter((e) => e.favori);
    for (const e of favs.slice(0, -1)) e.favori = false;
    const fav = favs.at(-1);
    const grille = h('div', { class: 'grille-jaquettes' },
      b.elements.map((e, i) => h('div', { class: 'tuile' + (e.favori ? ' est-favori' : ''), draggable: true, 'data-i': i, title: e.titre || '', onclick: () => editerElement(e, remplir) },
        jaquette(e), h('span', {}, e.titre || 'Sans titre'),
        h('button', { type: 'button', class: 'x', title: 'Retirer', onclick: (ev) => { ev.stopPropagation(); b.elements.splice(i, 1); marquer(); remplir(); } }, '×'))),
      h('button', { type: 'button', class: 'tuile ajout-tuile', onclick: () => {
        const e = { titre: '', tags: [] };
        b.elements.push(e);
        marquer();
        editerElement(e, () => { if (!e.titre && !e.image) b.elements.splice(b.elements.indexOf(e), 1); remplir(); });
      } }, h('div', { class: 'jaquette' }, '+'), h('span', {}, 'Ajouter')));
    let tenu = null;
    grille.ondragstart = (ev) => { tenu = ev.target.closest('.tuile'); tenu?.classList.add('glisse'); };
    grille.ondragover = (ev) => {
      const sur = ev.target.closest('.tuile[data-i]');
      if (!tenu || !sur || sur === tenu) return;
      ev.preventDefault();
      const r = sur.getBoundingClientRect();
      grille.insertBefore(tenu, ev.clientX > r.left + r.width / 2 ? sur.nextSibling : sur);
    };
    grille.ondragend = () => {
      if (!tenu) return;
      b.elements = [...grille.querySelectorAll('.tuile[data-i]')].map((el) => b.elements[Number(el.dataset.i)]);
      tenu = null;
      marquer();
      remplir();
    };
    boite.replaceChildren(...[
      modes,
      fav ? h('button', { type: 'button', class: 'favori-ed', onclick: () => editerElement(fav, remplir) }, jaquette(fav),
        h('div', { class: 'colonne', style: 'gap:6px;align-content:start' }, h('span', { class: 'champ-t' }, 'Favori'), h('b', {}, fav.titre || 'Sans titre'),
          fav.texte ? h('p', { class: 'doux', style: 'margin:0' }, fav.texte) : null,
          fav.tags?.length ? h('div', { class: 'choix' }, fav.tags.map((t) => h('span', { class: 'puce' }, t))) : null)) : null,
      grille,
      !fav && b.elements.length ? h('p', { class: 'pale', style: 'margin:0' }, 'Ouvre une jaquette et coche « Mon favori » pour la mettre en grand.') : null].filter(Boolean));
  };
  // en détail : chaque élément est une sous-section (image, titre, texte)
  const remplirDetails = () => {
    const ul = h('div', { class: 'details-ed' }, b.elements.map((e, i) => h('div', { class: 'detail-ed' },
      h('div', { style: 'width:72px' }, choixImage(e, 'image', { jaquette: true })),
      h('div', { class: 'colonne', style: 'gap:4px;align-content:start' },
        texte(e, 'titre', { placeholder: 'Titre', class: 'gras' }),
        grandir(texte(e, 'texte', { multi: true, rows: 2, class: 'para', placeholder: 'Ce que tu en dis' })),
        h('div', { style: 'display:flex;gap:12px' },
          i > 0 ? h('button', { type: 'button', class: 'lien', onclick: () => { [b.elements[i - 1], b.elements[i]] = [b.elements[i], b.elements[i - 1]]; marquer(); remplir(); } }, '↑ Monter') : null,
          h('button', { type: 'button', class: 'lien', onclick: () => editerElement(e, remplir) }, 'Tags et lien'),
          h('button', { type: 'button', class: 'lien', onclick: () => { b.elements.splice(i, 1); marquer(); remplir(); } }, 'Retirer'))))));
    boite.replaceChildren(modes, ul, h('button', { type: 'button', class: 'btn ajout', onclick: () => {
      b.elements.push({ titre: '', texte: '' });
      marquer();
      remplir();
      boite.querySelector('.detail-ed:last-child input')?.focus();
    } }, '+ Ajouter un élément'));
  };
  remplir();
  return boite;
}

function corpsBloc(b) {
  switch (b.type) {
    case 'texte': return grandir(texte(b, 'contenu', { multi: true, rows: 3, class: 'para', placeholder: 'Écris ici…' }));
    case 'galerie': return editeurGalerie(b);
    case 'collection': return editeurCollection(b);
    case 'en_ce_moment':
      b.contenu = b.contenu && typeof b.contenu === 'object' ? b.contenu : { titre: '', texte: typeof b.contenu === 'string' ? b.contenu : '' };
      return h('div', { class: 'element-tete' },
        h('div', { class: 'colonne', style: 'gap:6px;justify-items:center' }, choixImage(b.contenu, 'image', { jaquette: true })),
        h('div', { class: 'colonne', style: 'gap:8px;align-content:start' },
          texte(b.contenu, 'titre', { placeholder: 'Quoi ?', class: 'gras' }),
          grandir(texte(b.contenu, 'texte', { multi: true, rows: 2, class: 'para', placeholder: 'Où tu en es, ce qui te plaît' }))));
    case 'citation':
      return h('div', { class: 'colonne', style: 'gap:8px' }, grandir(texte(b, 'contenu', { multi: true, rows: 2, class: 'para citation-ed', placeholder: 'La citation' })),
        texte(b, 'auteur', { placeholder: 'Auteur' }));
    case 'compteur':
      return h('div', { class: 'compteur-ed' }, texte(b, 'valeur', { placeholder: '42', class: 'gros-chiffre' }), texte(b, 'libelle', { placeholder: 'ce que ça compte' }));
    case 'video': {
      const champV = texte(b, 'url', { placeholder: 'Lien YouTube, ou une vidéo envoyée' });
      return h('div', { class: 'couleur' }, champV, h('button', { type: 'button', class: 'btn', style: 'flex:none', onclick: essayer(async () => {
        const m = await mediatheque({ choisir: true, types: ['video'] });
        if (!m) return;
        b.url = champV.value = m.url;
        marquer();
      }) }, 'Choisir une vidéo…'));
    }
    default: return h('p', { class: 'pale' }, `Type « ${b.type} » inconnu.`);
  }
}

function menuBlocs(ajouter) {
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && partir(voile) },
    h('div', { class: 'palette' }, h('ul', { class: 'types-bloc' }, Object.entries(TYPES_BLOC).map(([t, x]) =>
      h('li', { tabindex: 0, onclick: () => { partir(voile); ajouter(t); }, onkeydown: (e) => e.key === 'Enter' && e.currentTarget.click() },
        h('b', {}, x.nom), h('span', {}, x.aide))))));
  document.body.append(voile);
  voile.querySelector('li')?.focus();
}

function blocs(d) {
  d.blocs = d.blocs || [];
  const ul = h('div', { class: 'blocs-ed' });
  const remplir = () => ul.replaceChildren(...d.blocs.map((b, i) => h('section', { class: 'bloc', 'data-i': i },
    h('div', { class: 'outils-bloc' },
      h('span', { class: 'poignee', draggable: true, title: 'Glisser pour déplacer' }, '⋮⋮'),
      h('span', { class: 'puce' }, TYPES_BLOC[b.type]?.nom || b.type),
      h('button', { type: 'button', class: 'lien', onclick: () => { if (confirm('Supprimer cette section ?')) { d.blocs.splice(i, 1); marquer(); remplir(); } } }, 'Supprimer')),
    AVEC_TITRE.includes(b.type) ? texte(b, 'titre', { placeholder: 'Titre de la section', class: 'h2-ed' }) : null,
    corpsBloc(b))));
  let tenu = null;
  ul.addEventListener('dragstart', (e) => {
    if (!e.target.classList?.contains('poignee')) return;
    tenu = e.target.closest('.bloc');
    e.dataTransfer.setDragImage(tenu, 20, 20);
    tenu.classList.add('glisse');
  });
  ul.addEventListener('dragover', (e) => {
    const sur = e.target.closest('.bloc');
    if (!tenu || !sur || sur === tenu || sur.parentNode !== ul) return;
    e.preventDefault();
    const r = sur.getBoundingClientRect();
    ul.insertBefore(tenu, e.clientY > r.top + r.height / 2 ? sur.nextSibling : sur);
  });
  ul.addEventListener('dragend', () => {
    if (!tenu) return;
    tenu.classList.remove('glisse');
    d.blocs = [...ul.children].map((el) => d.blocs[Number(el.dataset.i)]);
    tenu = null;
    marquer();
    remplir();
  });
  remplir();
  return h('div', { class: 'colonne', style: 'gap:10px' }, ul,
    h('button', { type: 'button', class: 'btn ajout pointille', onclick: () => menuBlocs((t) => {
      d.blocs.push({ type: t, titre: '', ...TYPES_BLOC[t].neuf() });
      marquer();
      remplir();
      ul.lastChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ul.lastChild?.querySelector('input,textarea')?.focus({ preventScroll: true });
    }) }, '+ Ajouter une section'));
}

const VISIBILITES = [['publique', 'Publique'], ['non_listee', 'Non listée'], ['privee', 'Privée'], ['brouillon', 'Brouillon']];

function formulaire(type, d) {
  const r = etat.refs;
  const personnes = [['moi', `${r.moi.prenom} (moi)`], ...r.personnes.map((p) => [p.id, [p.prenom, p.nom].filter(Boolean).join(' ')])];
  const groupes = r.groupes.filter((g) => g.slug !== d.slug).map((g) => [g.slug, g.titre]);
  const orgs = r.organisations.map((o) => [o.id, o.nom]);
  const visib = champ('Visibilité', liste(d, 'visibilite', VISIBILITES));
  const slug = champ('Adresse (slug)', texte(d, 'slug'));
  const notes = champ('Note privée (jamais publiée)', texte(d, '_note', { multi: true, rows: 2 }));

  if (type === 'projet') {
    const parCat = {};
    for (const t of r.tags) (parCat[t.categorie] ||= []).push([t.slug, t.libelle]);
    return [
      h('div', { class: 'colonne page' },
        texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
        texte(d, 'sous_titre', { class: 'sous-champ', placeholder: 'Sous-titre' }),
        grandir(texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 2, placeholder: 'Accroche : une ou deux phrases sur le projet' })),
        blocs(d),
        h('h2', { class: 'separateur' }, 'Détails'),
        lignes('Participants', d, 'participants', [{ cle: 'personne', options: personnes }, { cle: 'role', libelle: 'Rôle', large: '2fr', multi: true }], () => ({ personne: personnes[1]?.[0] || 'moi', role: '' })),
        lignes('Chiffres', d, 'resultats', [{ cle: 'valeur', libelle: 'Valeur', large: '110px' }, { cle: 'libelle', libelle: 'Libellé' }], () => ({ valeur: '', libelle: '' })),
        lignes('Journal', d, 'journal', [{ cle: 'date', mois: true, large: '150px' }, { cle: 'texte', libelle: 'Ce qui s\'est passé' }], () => ({ date: new Date().toISOString().slice(0, 7), texte: '' })),
        lignes('Liens', d, 'liens', [{ cle: 'type', options: [['site', 'Site'], ['demo', 'Démo'], ['github', 'GitHub'], ['video', 'Vidéo'], ['pdf', 'PDF']], large: '110px' }, { cle: 'url', libelle: 'https://…', large: '2fr' }, { cle: 'libelle', libelle: 'Libellé (facultatif)' }], () => ({ type: 'github', url: '' })),
        lignes('Relations', d, 'relations', [{ cle: 'type', options: [['suite_de', 'suite de'], ['ne_de', 'né de'], ['sous_projet_de', 'sous-projet de'], ['voir_aussi', 'voir aussi']], large: '150px' }, { cle: 'cible', options: r.fiches.filter((f) => f.slug !== d.slug && f.type !== 'groupe').map((f) => [f.slug, f.titre]) }], () => ({ type: 'voir_aussi', cible: r.fiches[0]?.slug })),
        notes),
      h('aside', { class: 'reglages' },
        visib,
        champ('Place', liste(d, 'mise_en_avant', [['vitrine', 'Vitrine'], ['liste', 'Liste'], ['archive', 'Archive']])),
        champ('Statut', liste(d, 'statut', [['idee', 'Idée'], ['en_cours', 'En cours'], ['en_pause', 'En pause'], ['termine', 'Terminé'], ['abandonne', 'Abandonné']])),
        h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, champ('Début', mois(d, 'debut')), champ('Fin', mois(d, 'fin'))),
        champ('Couleur', couleur(d)),
        champ('Aperçu', liste(d, 'apercu', [[null, 'Aucun'], ...r.apercus.map((a) => [a, a])])),
        caseA(d, 'integrable', 'Site intégrable (« Essayer »)'),
        champ('Plateforme', texte(d, 'plateforme', { placeholder: 'si ce n\'est pas un site' })),
        h('div', {}, h('span', { class: 'champ-t' }, 'Groupes'), selectionMultiple(d, 'groupes', groupes)),
        h('div', {}, h('span', { class: 'champ-t' }, 'Tags'), Object.entries(parCat).map(([cat, tags]) => [h('div', { class: 'cat' }, cat), selectionMultiple(d, 'tags', tags, d.couleur)])),
        slug),
    ];
  }
  if (type === 'passion') return [
    h('div', { class: 'colonne page' }, texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
      grandir(texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 2, placeholder: 'Ce qui te plaît dans cette passion' })), blocs(d), notes),
    h('aside', { class: 'reglages' }, visib, champ('Depuis', mois(d, 'depuis')), slug),
  ];
  if (type === 'experience') return [
    h('div', { class: 'colonne page' }, texte(d, 'intitule', { class: 'titre-champ', placeholder: 'Intitulé' }),
      grandir(texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 2, placeholder: 'Accroche' }))),
    h('aside', { class: 'reglages' }, visib,
      champ('Type', liste(d, 'type', [['formation', 'Formation'], ['stage', 'Stage'], ['emploi', 'Emploi'], ['certification', 'Certification'], ['benevolat', 'Bénévolat']])),
      champ('Organisation', liste(d, 'organisation', orgs)),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, champ('Début', mois(d, 'debut')), champ('Fin', mois(d, 'fin'))), slug),
  ];
  return [ // groupe
    h('div', { class: 'colonne page' }, texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
      grandir(texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 2, placeholder: 'Accroche' })),
      lignes('Règles (groupe automatique)', d, 'regles', [{ cle: 'champ', options: [['tag', 'tag'], ['statut', 'statut'], ['type_fiche', 'type'], ['categorie_tag', 'catégorie de tag'], ['annee', 'année']] }, { cle: 'operateur', options: [['=', '='], ['!=', '≠'], ['>=', '≥'], ['<=', '≤']], large: '80px' }, { cle: 'valeur', libelle: 'Valeur' }], () => ({ champ: 'tag', operateur: '=', valeur: '' }))),
    h('aside', { class: 'reglages' }, visib,
      champ('Type', liste(d, 'type', [['etablissement', 'Établissement'], ['formation', 'Formation'], ['equipe', 'Équipe'], ['evenement', 'Événement'], ['collection', 'Collection']])),
      champ('Dans', liste(d, 'parent', [[null, '—'], ...groupes])),
      champ('Filtre sur la page Projets', texte(d, 'filtre', { placeholder: 'libellé court, ex. « Perso »' })),
      champ('Organisation', liste(d, 'organisation', [[null, '—'], ...orgs])),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, champ('Début', mois(d, 'debut')), champ('Fin', mois(d, 'fin'))), slug),
  ];
}

function couleur(d) {
  const t = h('input', { type: 'text', value: d.couleur || '', placeholder: '#rrggbb', class: 'mono' });
  const c = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(d.couleur || '') ? d.couleur : '#ff7a2e' });
  c.addEventListener('input', () => { d.couleur = t.value = c.value; marquer(); });
  t.addEventListener('input', () => { d.couleur = t.value || null; if (/^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; marquer(); });
  return h('div', { class: 'couleur' }, c, t);
}

async function vueFiche(slug) {
  let { type, donnees, version } = await api('GET', `/api/fiches/${encodeURIComponent(slug)}`);
  let d = structuredClone(donnees);
  const zone = h('div', { class: 'edit' });
  const construire = () => zone.replaceChildren(...formulaire(type, d));
  construire();

  const enregistrer = essayer(async () => {
    const invalide = zone.querySelector(':invalid');
    if (invalide) { invalide.focus(); throw new Error('Un champ est invalide.'); }
    if (!d.slug) throw new Error('Il faut une adresse (slug).');
    if (type === 'experience') d.titre = d.intitule;
    const ancien = slug;
    let rep;
    try {
      rep = await api('PUT', `/api/fiches/${encodeURIComponent(ancien)}`, { donnees: d, version });
    } catch (e) {
      if (!e.message.startsWith('Cette fiche a changé')) throw e;
      if (confirm('Cette fiche a été modifiée ailleurs (autre onglet, autre appareil) depuis que tu l\'as ouverte.\n\nOK : recharger la version la plus récente (tes changements ici sont perdus).\nAnnuler : garder ta version et écraser l\'autre.')) {
        etat.modifie = false;
        return transition(rendre);
      }
      rep = await api('PUT', `/api/fiches/${encodeURIComponent(ancien)}`, { donnees: d, version, forcer: true });
    }
    d = rep.donnees;
    version = rep.version;
    etat.modifie = false;
    toast('Enregistré');
    etat.refs = await api('GET', '/api/referentiels');
    rafraichir();
    if (d.slug !== ancien) { history.replaceState({}, '', `/contenu/${d.slug}`); slug = d.slug; }
    const e = document.querySelector('.barre .etat');
    if (e) { e.textContent = 'Enregistré'; e.classList.remove('modif'); }
  });
  raccourciEnregistrer = enregistrer;

  const historique = essayer(async () => {
    const revs = await api('GET', `/api/fiches/${encodeURIComponent(slug)}/revisions`);
    const voile = h('div', { class: 'voile', style: 'padding:0', onclick: (e) => e.target === voile && partir(voile) },
      h('div', { class: 'tiroir' }, h('h2', { style: 'margin-bottom:12px' }, 'Historique'),
        h('ul', { class: 'liste' }, revs.length ? revs.map((rv, i) => h('li', {},
          h('div', { style: 'flex:1' }, h('b', {}, quand(rv.horodatage)), i === 0 ? h('div', { class: 'pale' }, 'version actuelle') : null),
          i === 0 ? null : h('button', { class: 'btn', onclick: () => {
            d = structuredClone(rv.donnees);
            construire();
            marquer();
            partir(voile);
            toast('Version chargée : enregistre pour la garder');
          } }, 'Revenir à celle-ci'))) : h('li', { class: 'vide' }, 'Pas encore d\'historique.'))));
    document.body.append(voile);
  });

  const supprimer = essayer(async () => {
    if (!confirm(`Supprimer « ${d.titre || d.intitule} » ? Son historique sera perdu.`)) return;
    await api('DELETE', `/api/fiches/${encodeURIComponent(slug)}`);
    etat.modifie = false;
    toast('Fiche supprimée');
    etat.refs = await api('GET', '/api/referentiels');
    rafraichir();
    aller('/contenu');
  });

  // aperçu en direct : le site reconstruit avec la fiche telle qu'elle est à l'écran
  let panneau = null;
  let attente;
  const cheminApercu = () => ({ projet: `/apercu/projets/${d.slug}`, passion: '/apercu/passions', experience: '/apercu/parcours', groupe: '/apercu/parcours' }[type]);
  const actualiser = async () => {
    if (!panneau) return;
    const { cadre, statut } = panneau;
    statut.textContent = 'Mise à jour…';
    statut.className = 'statut en-cours';
    try {
      const r = await api('POST', '/api/apercu', { type, slug, donnees: d });
      if (!panneau || r.remplace) return;
      if (!r.pret) { statut.textContent = r.erreur || 'Échec'; statut.className = 'statut erreur'; return; }
      const voulu = cheminApercu();
      if (cadre.dataset.chemin !== voulu) { cadre.dataset.chemin = voulu; cadre.src = voulu; } else cadre.contentWindow.location.reload();
      statut.textContent = 'À jour';
      statut.className = 'statut';
    } catch (e) { statut.textContent = e.message; statut.className = 'statut erreur'; }
  };
  const basculerApercu = () => {
    if (panneau) {
      panneau.el.remove();
      panneau = null;
      etat.surModif = null;
      document.body.classList.remove('avec-apercu');
      return;
    }
    const cadre = h('iframe', { title: 'Aperçu de la page' });
    const statut = h('span', { class: 'statut' });
    const el = h('aside', { class: 'panneau-apercu' },
      h('div', { class: 'tete-apercu' }, h('b', {}, 'Aperçu'), statut,
        h('button', { class: 'lien', onclick: () => cadre.contentWindow?.location.reload() }, 'Recharger'),
        h('button', { class: 'btn', onclick: basculerApercu }, 'Fermer')),
      cadre);
    panneau = { el, cadre, statut };
    document.body.append(el);
    document.body.classList.add('avec-apercu');
    etat.surModif = () => { clearTimeout(attente); attente = setTimeout(actualiser, 1200); };
    actualiser();
  };

  const vrai = type === 'projet' && d.visibilite === 'publique' ? `https://myprisme.fr/projets/${slug}` : null;
  return [
    h('div', { class: 'vh' }, h('a', { href: '/contenu', 'data-nav': true, class: 'doux', style: 'text-decoration:none' }, `← ${TYPES[type]}s`),
      h('div', { style: 'display:flex;gap:8px' }, vrai ? h('a', { class: 'btn', href: vrai, target: '_blank', rel: 'noopener' }, 'Page en ligne ↗') : null,
        h('button', { class: 'btn', onclick: basculerApercu, title: "La page telle qu'elle sera, mise à jour pendant que tu écris" }, 'Aperçu'),
        h('button', { class: 'btn', onclick: historique }, 'Historique'))),
    zone,
    h('div', { class: 'barre', style: 'margin:30px -24px -80px' }, h('span', { class: 'etat' }, 'Enregistré'),
      h('button', { class: 'btn danger', onclick: supprimer }, 'Supprimer'),
      h('button', { class: 'btn plein', onclick: enregistrer }, 'Enregistrer', h('span', { class: 'mono', style: 'opacity:.7' }, 'Ctrl S'))),
  ];
}

let raccourciEnregistrer = null;

// --- Organisation : profil, personnes, organisations, tags ---------------------------------------------

const SOUS_ORGA = [['/organisation', 'Profil'], ['/organisation/personnes', 'Personnes'], ['/organisation/organisations', 'Organisations'], ['/organisation/tags', 'Tags'], ['/organisation/cv', 'CV'], ['/organisation/anglais', 'Anglais']];
const NOMS_CATEGORIES = { langage: 'Langages', techno: 'Outils et technos', theme: 'Thèmes', evenement: 'Événements' };
const TYPES_LIEN_PERSONNE = [['site', 'Site'], ['github', 'GitHub'], ['linkedin', 'LinkedIn'], ['email', 'E-mail'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['autre', 'Autre']];
const EXEMPLES_BIO = [
  'Étudiant en BUT informatique à l\'IUT d\'Orsay. Je fais des sites, des bots et des petits jeux, surtout pour des gens que je connais.',
  'En BUT informatique à Orsay. J\'aime construire des outils qui servent vraiment, du bot Discord au site complet.',
  'Étudiant en informatique à Orsay, je code des projets web et des bots, et je photographie le reste du temps.',
];

/** Identifiant unique dérivé d'un nom (jamais affiché). */
function identifiant(base, pris) {
  const racine = slugifier(base) || 'x';
  let id = racine;
  for (let n = 2; pris.includes(id); n++) id = `${racine}-${n}`;
  return id;
}

async function enregistrerRefs(corps) {
  etat.refs = await api('PUT', '/api/referentiels', corps);
  toast('Enregistré');
  rafraichir();
}

async function vueOrganisation(sous) {
  etat.refs = await api('GET', '/api/referentiels');
  const r = structuredClone(etat.refs);
  const onglets = h('nav', { class: 'sous-onglets' }, SOUS_ORGA.map(([href, nom]) =>
    h('a', { href, 'data-nav': true, 'aria-current': location.pathname === href ? 'page' : null }, nom)));
  const vues = { '': orgaProfil, personnes: orgaPersonnes, organisations: orgaOrganisations, tags: orgaTags, cv: orgaCV, anglais: orgaAnglais };
  return [h('div', { class: 'vh' }, h('h1', {}, 'Organisation')), onglets, h('div', { class: 'st' }, await (vues[sous] || orgaProfil)(r))];
}

function orgaProfil(r) {
  const m = r.moi;
  const bio = grandir(texte(m, 'bio', { multi: true, rows: 2, placeholder: 'Deux phrases : ce que tu fais, ce que tu aimes construire.' }));
  const b = h('button', { class: 'btn plein' }, 'Enregistrer');
  b.onclick = essayer(async () => { b.disabled = true; try { await enregistrerRefs({ moi: m }); etat.modifie = false; } finally { b.disabled = false; } });
  return h('div', { class: 'profil-ed' },
    h('div', { class: 'profil-tete' }, choixImage(m, 'photo', { jaquette: true, rond: true }),
      h('div', { class: 'colonne', style: 'gap:6px;align-content:center' },
        h('div', { class: 'nom-ed' }, texte(m, 'prenom', { placeholder: 'Prénom', class: 'titre-champ' }), texte(m, 'nom', { placeholder: 'Nom', class: 'titre-champ' })),
        texte(m, 'titre', { placeholder: 'Ce que tu es (ex. Étudiant en BUT informatique)', class: 'sous-champ' }))),
    h('div', { class: 'grille-2' },
      champ('Ville', texte(m, 'ville', { placeholder: 'Orsay' })),
      champ('Disponibilité', texte(m, 'disponibilite', { placeholder: 'ex. Cherche un stage d\'avril à juin 2027' }))),
    h('div', { class: 'colonne', style: 'gap:8px' }, h('span', { class: 'champ-t' }, 'Bio'), bio,
      h('div', { class: 'aide' },
        h('p', {}, 'La phrase sous ton nom, en haut de l\'accueil. Dis ce que tu fais et ce qui t\'intéresse, sans slogan. Clique un exemple pour partir de lui :'),
        h('div', { class: 'exemples' }, EXEMPLES_BIO.map((x) => h('button', { type: 'button', onclick: () => { m.bio = bio.value = x; bio.dispatchEvent(new Event('input')); } }, x))))),
    lignes('Liens', m, 'liens', [{ cle: 'type', options: TYPES_LIEN_PERSONNE, large: '140px' }, { cle: 'url', libelle: 'Adresse', large: '3fr' }], () => ({ type: 'github', url: '' })),
    h('div', {}, b));
}

/** Cartes cliquables, chacune ouvre une fenêtre d'édition. */
function cartes(elements, carte, ajouter, libelleAjout) {
  return h('div', { class: 'cartes' }, elements.map(carte),
    h('button', { type: 'button', class: 'carte ajout-carte', onclick: ajouter }, h('span', { class: 'initiales' }, '+'), h('b', {}, libelleAjout)));
}

const initiales = (...noms) => noms.filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();

function orgaPersonnes(r) {
  const usages = r.usages?.personnes || {};
  const sauver = async () => { await enregistrerRefs({ personnes: r.personnes }); return vueRemplacer(orgaPersonnes(structuredClone(etat.refs))); };
  const editer = (p, nouvelle) => {
    const copie = structuredClone(p);
    copie.liens = copie.liens || [];
    const projets = usages[p.id] || [];
    dialogue(nouvelle ? 'Nouvelle personne' : [p.prenom, p.nom].filter(Boolean).join(' '),
      h('div', { class: 'colonne', style: 'gap:14px' },
        h('div', { class: 'grille-2' }, champ('Prénom', texte(copie, 'prenom')), champ('Nom (facultatif)', texte(copie, 'nom'))),
        lignes('Liens', copie, 'liens', [{ cle: 'type', options: TYPES_LIEN_PERSONNE, large: '120px' }, { cle: 'url', libelle: 'https://…', large: '2fr' }], () => ({ type: 'github', url: '' })),
        projets.length ? h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Projets'),
          h('div', { class: 'choix' }, projets.map((x) => h('a', { class: 'puce', href: `/contenu/${x.slug}`, 'data-nav': true }, x.titre)))) : null),
      [
        (f) => nouvelle ? null : h('button', { class: 'btn danger', onclick: essayer(async () => {
          if (projets.length) throw new Error('Retire-la d\'abord des projets où elle participe.');
          if (!confirm(`Supprimer ${p.prenom} ?`)) return;
          r.personnes = r.personnes.filter((x) => x !== p);
          f();
          await sauver();
        }) }, 'Supprimer'),
        (f) => h('button', { class: 'btn plein', onclick: essayer(async () => {
          if (!copie.prenom?.trim()) throw new Error('Il faut au moins un prénom.');
          copie.liens = copie.liens.filter((l) => l.url?.trim());
          if (nouvelle) {
            copie.id = identifiant(`${copie.prenom} ${copie.nom || ''}`, r.personnes.map((x) => x.id));
            r.personnes.push(copie);
          } else Object.assign(p, copie);
          f();
          etat.modifie = false;
          await sauver();
        }) }, 'Enregistrer'),
      ], { quandFerme: () => { etat.modifie = false; } });
  };
  return cartes(r.personnes, (p) => {
    const n = (usages[p.id] || []).length;
    return h('button', { type: 'button', class: 'carte', onclick: () => editer(p) },
      h('span', { class: 'initiales' }, initiales(p.prenom, p.nom)),
      h('div', {}, h('b', {}, [p.prenom, p.nom].filter(Boolean).join(' ')),
        h('div', { class: 'pale' }, n ? `${n} projet${n > 1 ? 's' : ''}` : 'aucun projet', p.liens?.length ? ` · ${p.liens.length} lien${p.liens.length > 1 ? 's' : ''}` : '')));
  }, () => editer({ prenom: '', liens: [] }, true), 'Ajouter une personne');
}

function orgaOrganisations(r) {
  const usages = r.usages?.organisations || {};
  const sauver = async () => { await enregistrerRefs({ organisations: r.organisations }); return vueRemplacer(orgaOrganisations(structuredClone(etat.refs))); };
  const editer = (o, nouvelle) => {
    const copie = structuredClone(o);
    const fiches = usages[o.id] || [];
    dialogue(nouvelle ? 'Nouvelle organisation' : o.nom,
      h('div', { class: 'colonne', style: 'gap:14px' },
        champ('Nom', texte(copie, 'nom', { placeholder: 'ex. IUT d\'Orsay' })),
        h('div', { class: 'grille-2' }, champ('Ville', texte(copie, 'ville')), champ('Pays', texte(copie, 'pays'))),
        fiches.length ? h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Utilisée par'),
          h('div', { class: 'choix' }, fiches.map((x) => h('a', { class: 'puce', href: `/contenu/${x.slug}`, 'data-nav': true }, x.titre)))) : null),
      [
        (f) => nouvelle ? null : h('button', { class: 'btn danger', onclick: essayer(async () => {
          if (fiches.length) throw new Error('Elle sert encore dans des fiches.');
          if (!confirm(`Supprimer ${o.nom} ?`)) return;
          r.organisations = r.organisations.filter((x) => x !== o);
          f();
          await sauver();
        }) }, 'Supprimer'),
        (f) => h('button', { class: 'btn plein', onclick: essayer(async () => {
          if (!copie.nom?.trim()) throw new Error('Il faut un nom.');
          if (nouvelle) {
            copie.id = identifiant(copie.nom, r.organisations.map((x) => x.id));
            r.organisations.push(copie);
          } else Object.assign(o, copie);
          f();
          etat.modifie = false;
          await sauver();
        }) }, 'Enregistrer'),
      ], { quandFerme: () => { etat.modifie = false; } });
  };
  return cartes(r.organisations, (o) => {
    const n = (usages[o.id] || []).length;
    return h('button', { type: 'button', class: 'carte', onclick: () => editer(o) },
      h('span', { class: 'initiales' }, initiales(...o.nom.split(/\s+/).filter((m) => m.length > 2))),
      h('div', {}, h('b', {}, o.nom), h('div', { class: 'pale' }, [o.ville, o.pays].filter(Boolean).join(', ') || ' ', n ? ` · ${n} fiche${n > 1 ? 's' : ''}` : '')));
  }, () => editer({ nom: '' }, true), 'Ajouter une organisation');
}

function orgaTags(r) {
  const usages = r.usages?.tags || {};
  const sauver = async () => { await enregistrerRefs({ tags: r.tags, categories_tags: r.categories_tags }); return vueRemplacer(orgaTags(structuredClone(etat.refs))); };
  const editer = (t, nouveau) => {
    const copie = structuredClone(t);
    const n = usages[t.slug] || 0;
    dialogue(nouveau ? 'Nouveau tag' : t.libelle,
      h('div', { class: 'colonne', style: 'gap:14px' },
        champ('Nom', texte(copie, 'libelle', { placeholder: 'ex. Python' })),
        champ('Catégorie', liste(copie, 'categorie', r.categories_tags.map((c) => [c, NOMS_CATEGORIES[c] || c]))),
        nouveau ? null : h('p', { class: 'pale', style: 'margin:0' }, n ? `Sur ${n} fiche${n > 1 ? 's' : ''}.` : 'Sur aucune fiche.')),
      [
        (f) => nouveau ? null : h('button', { class: 'btn danger', onclick: essayer(async () => {
          if (!confirm(n ? `Retirer « ${t.libelle} » de ${n} fiche${n > 1 ? 's' : ''} et le supprimer ?` : `Supprimer « ${t.libelle} » ?`)) return;
          r.tags = r.tags.filter((x) => x !== t);
          f();
          await sauver();
        }) }, 'Supprimer'),
        (f) => h('button', { class: 'btn plein', onclick: essayer(async () => {
          if (!copie.libelle?.trim()) throw new Error('Il faut un nom.');
          if (nouveau) {
            copie.slug = identifiant(copie.libelle, r.tags.map((x) => x.slug));
            r.tags.push(copie);
          } else Object.assign(t, copie);
          f();
          await sauver();
        }) }, 'Enregistrer'),
      ], { quandFerme: () => { etat.modifie = false; } });
  };
  return h('div', { class: 'colonne', style: 'gap:26px' }, r.categories_tags.map((cat) => {
    const tags = r.tags.filter((t) => t.categorie === cat);
    return h('section', { class: 'colonne', style: 'gap:10px' }, h('h2', { class: 'cat-titre' }, NOMS_CATEGORIES[cat] || cat, h('span', { class: 'mono pale' }, tags.length)),
      h('div', { class: 'puces-tags' }, tags.map((t) => h('button', { type: 'button', onclick: () => editer(t) }, t.libelle,
        h('span', { class: 'mono' }, usages[t.slug] || 0))),
        h('button', { type: 'button', class: 'ajout-tag', onclick: () => editer({ libelle: '', categorie: cat }, true) }, '+ Ajouter')));
  }));
}

/** CV : ce qui n'est pas déjà ailleurs (le reste vient du profil, des expériences et des projets). */
// Version anglaise (myprisme.fr/en) : chaque texte publié, à côté de son anglais. Enregistré en sortant du champ.
async function orgaAnglais() {
  const segments = await api('GET', '/api/traductions');
  const aFaire = (x) => x.etat !== 'ok' || x.auto;
  let filtre = segments.some(aFaire) ? 'a_faire' : 'tout';
  const compte = h('span', { class: 'mono' });
  const barre = h('i');
  const majCompte = () => {
    const faits = segments.filter((x) => x.etat === 'ok').length;
    compte.textContent = `${faits} / ${segments.length}`;
    barre.style.width = `${(100 * faits) / Math.max(1, segments.length)}%`;
  };
  const liste = h('div', { class: 'traductions' });
  // Annuler : chaque enregistrement est empilé ; Ctrl+Z hors d'un champ (ou le bouton du message) revient en arrière.
  const pile = [];
  const annulerDernier = () => {
    const d = pile.pop();
    if (!d) return toast('Rien à annuler');
    d.restaurer(d.avant, false);
    toast('Annulé');
  };
  const raccourci = (e) => {
    if (!document.body.contains(liste)) return removeEventListener('keydown', raccourci);
    const champ = e.target.closest?.('input, textarea, [contenteditable]');
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !champ) { e.preventDefault(); annulerDernier(); }
  };
  addEventListener('keydown', raccourci);
  const ligne = (x) => {
    const zone = grandir(h('textarea', { rows: 1, lang: 'en', spellcheck: true, placeholder: 'English…', value: x.en || x.proposition || '' }));
    const etatL = h('span', { class: 'etat-t' });
    let marquerEtat = () => {
      el.dataset.etat = x.auto ? 'auto' : x.etat;
      etatL.textContent = x.auto ? 'DeepL, à relire' : x.etat === 'a_revoir' ? 'Le français a changé' : '';
      boutonOk.hidden = !x.auto;
      boutonDeepl.hidden = x.etat === 'ok' && !x.auto;
    };
    const enregistrer = essayer(async (valeur, empiler = true) => {
      const en = valeur.trim();
      const avant = x.etat === 'ok' ? x.en : '';
      if (en === avant && !x.auto) return;
      await api('PUT', '/api/traductions', { source: x.source, en, lieu: x.lieu });
      x.auto = false;
      if (en === avant) return marquerEtat();
      if (avant) x.versions = (x.versions || 0) + 1;
      x.en = en;
      x.etat = en ? 'ok' : 'manquant';
      if (zone.value.trim() !== en) zone.value = en, zone.dispatchEvent(new Event('input'));
      marquerEtat();
      majCompte();
      el.classList.remove('enregistre');
      void el.offsetWidth;
      el.classList.add('enregistre');
      if (empiler) {
        pile.push({ avant, restaurer: enregistrer });
        toast('Enregistré', false, { texte: 'Annuler', faire: annulerDernier });
      }
      rafraichir();
    });
    zone.addEventListener('change', () => enregistrer(zone.value));
    // les anglais précédents de ce texte (rien ne se perd côté serveur)
    const boutonVersions = h('button', { type: 'button', class: 'lien', onclick: essayer(async () => {
      if (el.querySelector('.versions')) return el.querySelector('.versions').remove();
      const vs = (await api('GET', `/api/traductions/versions?source=${encodeURIComponent(x.source)}`)).filter((v, i, t) => v.en !== x.en && t.findIndex((w) => w.en === v.en) === i);
      el.append(h('ol', { class: 'versions' }, vs.length ? vs.map((v) => h('li', {},
        h('button', { type: 'button', title: 'Revenir à cette version', onclick: () => { el.querySelector('.versions')?.remove(); enregistrer(v.en); } },
          h('span', {}, v.en), h('small', { class: 'mono pale' }, quand(v.quand))))) : h('li', { class: 'pale' }, 'Aucune version précédente.')));
    }) });
    const majVersions = () => { boutonVersions.textContent = x.versions ? `Versions (${x.versions})` : ''; boutonVersions.hidden = !x.versions; };
    const boutonOk = h('button', { type: 'button', class: 'lien', title: 'La traduction me va', onclick: () => enregistrer(zone.value) }, 'OK');
    const boutonDeepl = h('button', { type: 'button', class: 'lien', onclick: essayer(async () => {
      const r = await api('POST', '/api/traductions/deepl', { sources: [x.source] });
      if (r[x.source] == null) return;
      pile.push({ avant: x.etat === 'ok' ? x.en : '', restaurer: enregistrer });
      Object.assign(x, { en: r[x.source], etat: 'ok', auto: true });
      zone.value = x.en;
      zone.dispatchEvent(new Event('input'));
      marquerEtat();
      majCompte();
      toast('Traduit', false, { texte: 'Annuler', faire: annulerDernier });
    }) }, 'DeepL');
    const el = h('div', { class: 'trad' },
      h('p', { class: 'fr', lang: 'fr' }, x.source),
      h('div', { class: 'en' }, zone,
        h('div', { class: 'pied-t' }, etatL,
          h('span', { class: 'actions-t' }, boutonOk, boutonDeepl, boutonVersions,
            h('button', { type: 'button', class: 'lien', title: 'Le même texte en anglais (nom propre, titre…)', onclick: () => {
              // passe par l'édition du navigateur : Ctrl+Z dans le champ le défait aussi
              zone.focus();
              zone.select();
              if (!document.execCommand?.('insertText', false, x.source)) zone.value = x.source;
              zone.dispatchEvent(new Event('input'));
              enregistrer(x.source);
            } }, 'Identique')))));
    marquerEtat();
    majVersions();
    const marquerAvant = marquerEtat;
    marquerEtat = () => { marquerAvant(); majVersions(); };
    return el;
  };
  const remplir = () => {
    const visibles = segments.filter((x) => filtre === 'tout' || aFaire(x));
    const groupes = Map.groupBy ? Map.groupBy(visibles, (x) => x.groupe) : visibles.reduce((m, x) => m.set(x.groupe, [...(m.get(x.groupe) || []), x]), new Map());
    liste.replaceChildren(...(visibles.length ? [...groupes].map(([g, xs], i) => h('section', { class: 'st groupe-t', style: `--i:${Math.min(i, 8)}` },
      h('h3', {}, g), xs.map(ligne))) : [h('p', { class: 'doux' }, 'Tout est traduit.')]));
  };
  const boutons = h('div', { class: 'sous-onglets', style: 'margin:0' }, [['a_faire', 'À traduire'], ['tout', 'Tout']].map(([f, l]) =>
    h('a', { href: '#', class: f === filtre ? 'actif' : null, onclick: (e) => {
      e.preventDefault();
      filtre = f;
      boutons.querySelectorAll('a').forEach((a) => a.classList.toggle('actif', a === e.currentTarget));
      transition(remplir);
    } }, l)));
  // tout ce qui n'a pas d'anglais part chez DeepL ; le résultat reste à relire ligne par ligne
  const toutDeepl = h('button', { class: 'btn plein', hidden: !segments.some((x) => x.etat !== 'ok') }, 'Traduire avec DeepL');
  toutDeepl.onclick = essayer(async () => {
    toutDeepl.disabled = true;
    toutDeepl.textContent = 'Traduction…';
    try {
      const r = await api('POST', '/api/traductions/deepl', {});
      const n = Object.keys(r).length;
      segments.forEach((x) => { if (r[x.source] != null) Object.assign(x, { en: r[x.source], etat: 'ok', auto: true }); });
      majCompte();
      toutDeepl.hidden = !segments.some((x) => x.etat !== 'ok');
      transition(remplir);
      toast(n ? `${n} texte${n > 1 ? 's' : ''} traduit${n > 1 ? 's' : ''}, à relire` : 'Rien à traduire');
      rafraichir();
    } finally { toutDeepl.disabled = false; toutDeepl.textContent = 'Traduire avec DeepL'; }
  });
  majCompte();
  remplir();
  return h('div', { class: 'colonne', style: 'gap:18px' },
    h('div', { class: 'tete-trad' },
      h('div', { class: 'progres' }, h('div', { class: 'jauge' }, barre), compte),
      boutons, toutDeepl,
      h('a', { class: 'btn', href: 'https://myprisme.fr/en', target: '_blank', rel: 'noopener' }, 'myprisme.fr/en ↗')),
    h('p', { class: 'pale' }, 'Un texte sans anglais reste en français sur la version anglaise. Publier met les deux versions à jour.'),
    liste);
}

async function orgaCV(r) {
  const { reglages: c, cv } = await api('GET', '/api/cv');
  const projets = r.fiches.filter((f) => f.type === 'projet');
  const b = h('button', { class: 'btn plein' }, 'Enregistrer');
  b.onclick = essayer(async () => {
    b.disabled = true;
    try { await api('PUT', '/api/cv', c); etat.modifie = false; toast('Enregistré'); rafraichir(); } finally { b.disabled = false; }
  });
  const choixProjets = h('div', { class: 'choix' });
  const majProjets = () => choixProjets.replaceChildren(...projets.map((f) => {
    const i = c.projets.indexOf(f.slug);
    return h('button', { type: 'button', 'aria-pressed': String(i >= 0), onclick: () => {
      if (i >= 0) c.projets.splice(i, 1); else c.projets.push(f.slug);
      marquer();
      majProjets();
    } }, i >= 0 ? `${i + 1}. ` : '', f.titre);
  }));
  majProjets();
  return h('div', { class: 'profil-ed' },
    h('div', { class: 'vh', style: 'margin:0' }, h('div', {}, h('b', {}, cv.nom), h('div', { class: 'pale' }, cv.fichier)),
      h('div', { style: 'display:flex;gap:8px' }, h('a', { class: 'btn', href: '/api/cv.pdf', target: '_blank', rel: 'noopener' }, 'Voir le PDF ↗'), b)),
    champ('Poste recherché', texte(c, 'poste', { placeholder: cv.poste || 'ex. Stage de développement web, avril à juin 2027' })),
    champ('Téléphone (visible par tous sur le CV en ligne)', texte(c, 'telephone', { placeholder: 'Laisse vide pour ne mettre que l\'e-mail' })),
    lignes('Langues', c, 'langues', [{ cle: 'langue', libelle: 'Langue' }, { cle: 'niveau', libelle: 'Niveau (ex. B2, courant)', large: '2fr' }], () => ({ langue: '', niveau: '' })),
    h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Savoir-être'), tagsLibres(c, 'qualites')),
    h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Centres d\'intérêt'), tagsLibres(c, 'interets')),
    h('div', { class: 'colonne', style: 'gap:6px' }, h('span', { class: 'champ-t' }, 'Projets du CV, dans l\'ordre des clics'), choixProjets,
      h('p', { class: 'pale', style: 'margin:0;font-size:13px' }, c.projets.length ? '' : `Aucun choisi : les 4 premiers de la vitrine et de la liste (${cv.projets.map((x) => x.titre).join(', ')}).`)),
    h('div', { class: 'aide' },
      h('p', {}, 'Le reste vient d\'ailleurs : nom, titre et bio du Profil ; formations et stages des fiches Expérience ; langages et outils des tags de tes projets.'),
      h('p', {}, 'Le PDF est fait pour les logiciels de tri de candidatures : une colonne, du vrai texte, des titres standards, une page. Il est mis à jour à chaque publication, sur myprisme.fr/cv.')));
}

/** Remplace le contenu de la sous-page sans recharger tout l'espace. */
function vueRemplacer(el) {
  const zone = document.querySelector('main > .st');
  if (zone) transition(() => zone.replaceChildren(el));
}

// --- Partage : sauvegarde, passkeys ---------------------------------------------------------------------

// Sélections partagées : une page /s/<jeton> par sélection, créée à la publication (api/app/selections.py).
function editerSelection(sel, fiches) {
  const s = sel ? { ...sel, fiches: [...sel.fiches] } : { titre: '', message: '', expire_le: '', active: true, fiches: [] };
  const titre = h('input', { type: 'text', value: s.titre, placeholder: 'Pour l\'équipe de…' });
  const message = h('textarea', { rows: 3, placeholder: 'Un mot d\'accueil (facultatif)' }, s.message);
  const expire = h('input', { type: 'date', value: s.expire_le || '' });
  const active = h('input', { type: 'checkbox', checked: s.active });
  const projets = fiches.filter((f) => f.type === 'projet');
  const ordre = h('ol', { class: 'choisis' });
  const montrerOrdre = () => ordre.replaceChildren(...s.fiches.map((slug, i) => h('li', {}, h('span', { class: 'mono pale' }, i + 1),
    projets.find((p) => p.slug === slug)?.titre || slug)));
  const cases = h('div', { class: 'cases' }, projets.map((p) => h('label', { class: p.visibilite === 'publique' ? null : 'pale', title: p.visibilite === 'publique' ? null : 'Pas publique : n\'apparaîtra pas' },
    h('input', { type: 'checkbox', checked: s.fiches.includes(p.slug), onchange: (e) => {
      s.fiches = e.target.checked ? [...s.fiches, p.slug] : s.fiches.filter((x) => x !== p.slug);
      montrerOrdre();
    } }), ' ', p.titre)));
  montrerOrdre();
  dialogue(sel ? 'Modifier la sélection' : 'Nouvelle sélection', h('div', { class: 'colonne edit-selection', style: 'gap:12px' },
    h('label', { class: 'champ' }, h('span', {}, 'Titre'), titre),
    h('label', { class: 'champ' }, h('span', {}, 'Message'), message),
    h('div', { style: 'display:flex;gap:16px;align-items:end;flex-wrap:wrap' },
      h('label', { class: 'champ' }, h('span', {}, 'Expire le'), expire),
      h('label', { style: 'display:flex;gap:8px;align-items:center;padding-bottom:8px' }, active, 'Active')),
    h('div', { class: 'champ' }, h('span', {}, 'Projets'), cases),
    ordre), [
    (fermer) => h('button', { class: 'btn', onclick: fermer }, 'Annuler'),
    (fermer) => h('button', { class: 'btn plein', onclick: essayer(async () => {
      const corps = { titre: titre.value, message: message.value, expire_le: expire.value || null, active: active.checked, fiches: s.fiches };
      await api(sel ? 'PUT' : 'POST', sel ? `/api/selections/${sel.id}` : '/api/selections', corps);
      fermer();
      toast('Enregistré : visible sur le site à la prochaine publication');
      rafraichir();
      transition(rendre);
    }) }, 'Enregistrer'),
  ]);
}

function sectionSelections(liste, fiches) {
  const adresse = (x) => `https://myprisme.fr/s/${x.jeton}`;
  return h('section', { class: 'section st colonne', style: 'gap:10px' },
    h('div', { class: 'vh', style: 'margin:0' }, h('h2', { style: 'margin:0' }, 'Sélections'),
      h('button', { class: 'btn plein', onclick: () => editerSelection(null, fiches) }, 'Nouvelle sélection')),
    liste.length ? h('ul', { class: 'liste' }, liste.map((x) => h('li', { class: 'selection-l' },
      h('div', { class: 'depot-t' }, h('b', {}, x.titre),
        h('span', { class: 'mono pale' }, `${x.fiches.length} projet${x.fiches.length > 1 ? 's' : ''}`,
          x.expire_le ? ` · ${x.expiree ? 'expirée le' : 'expire le'} ${new Date(x.expire_le + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}` : '',
          ` · ouverte ${x.ouvertures} fois`)),
      h('span', { class: 'meta' }, !x.active || x.expiree ? h('span', { class: 'puce brouillon' }, x.expiree ? 'Expirée' : 'Désactivée') : null),
      h('button', { class: 'btn', onclick: essayer(async () => { await navigator.clipboard.writeText(adresse(x)); toast('Lien copié'); }) }, 'Copier le lien'),
      h('button', { class: 'lien', onclick: () => editerSelection(x, fiches) }, 'Modifier'),
      h('button', { class: 'lien danger', onclick: essayer(async () => {
        if (!confirm(`Supprimer « ${x.titre} » ? Le lien ne marchera plus.`)) return;
        await api('DELETE', `/api/selections/${x.id}`);
        toast('Sélection supprimée');
        transition(rendre);
      }) }, 'Supprimer'))))
      : h('p', { class: 'doux' }, 'Quelques projets choisis, à un lien privé : pour une candidature, un recruteur, un jury.'));
}

async function vuePartage() {
  const [pks, sels, fiches] = await Promise.all([api('GET', '/api/auth/passkeys'), api('GET', '/api/selections'), api('GET', '/api/fiches')]);
  const fichier = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: essayer(async () => {
    const f = fichier.files[0];
    if (!f || !confirm('Remplacer tout le contenu par celui de ce fichier ? (Une sauvegarde de l\'état actuel est conseillée avant.)')) return;
    await api('POST', '/api/restaurer', JSON.parse(await f.text()));
    toast('Contenu restauré');
    etat.refs = await api('GET', '/api/referentiels');
    rafraichir();
  }) });
  return [
    h('div', { class: 'vh' }, h('h1', {}, 'Partage')),
    sectionSelections(sels, fiches),
    h('section', { class: 'section st colonne', style: 'gap:10px' }, h('h2', {}, 'Sauvegarde'),
      h('p', { class: 'doux' }, 'Tout le contenu en JSON, brouillons compris. Le fichier se réimporte ici.'),
      h('div', { style: 'display:flex;gap:8px' }, h('a', { class: 'btn', href: '/api/sauvegarde', download: 'portfolio-sauvegarde.json' }, 'Télécharger'),
        h('button', { class: 'btn', onclick: () => fichier.click() }, 'Restaurer…'), fichier)),
    h('section', { class: 'section st colonne', style: 'gap:10px;--i:2' }, h('h2', {}, 'Passkeys'),
      h('ul', { class: 'liste' }, pks.map((p) => h('li', {}, h('b', { style: 'flex:1' }, p.appareil || 'Passkey'), h('span', { class: 'mono pale' }, quand(p.cree_le)),
        h('button', { class: 'lien', onclick: essayer(async () => {
          if (!confirm('Retirer cette passkey ?')) return;
          await api('DELETE', `/api/auth/passkeys/${p.id}`);
          toast('Passkey retirée');
          transition(rendre);
        }) }, 'Retirer')))),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { class: 'btn plein', onclick: essayer(async () => {
          const { code } = await api('POST', '/api/auth/code');
          const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && partir(voile) }, h('div', { class: 'dialogue' },
            h('h2', {}, 'Ajouter un appareil'),
            h('p', { class: 'doux' }, 'Sur le téléphone, ouvre admin.myprisme.fr, touche « Nouvel appareil ? Utiliser un code », puis saisis :'),
            h('p', { class: 'code-appareil mono' }, code),
            h('p', { class: 'pale' }, 'Valable 15 minutes, une seule fois.'),
            h('button', { class: 'btn', style: 'justify-self:end', onclick: () => { partir(voile); transition(rendre); } }, 'Fermer')));
          document.body.append(voile);
        }) }, 'Ajouter un appareil (téléphone…)'),
        h('button', { class: 'btn', onclick: essayer(async () => { await inscrirePasskey(''); toast('Passkey ajoutée'); transition(rendre); }) }, 'Autre passkey sur cet appareil'),
        h('button', { class: 'btn danger', onclick: essayer(async () => {
          if (!confirm('Déconnecter tous les appareils, celui-ci compris ?')) return;
          await api('POST', '/api/auth/deconnecter-tout');
          porte();
        }) }, 'Déconnecter tous les appareils'))),
  ];
}

// --- palette Ctrl+K ----------------------------------------------------------------------------------------

function palette() {
  if (document.querySelector('.palette')) return;
  const actions = [
    { titre: 'Publier', type: 'action', faire: () => essayer(publier)() },
    { titre: 'Nouveau projet', type: 'action', faire: () => { aller('/contenu'); setTimeout(() => nouvelleFiche('projet'), 300); } },
    { titre: 'Nouvelle passion', type: 'action', faire: () => { aller('/contenu'); setTimeout(() => nouvelleFiche('passion'), 300); } },
    { titre: 'Médias', type: 'action', faire: () => aller('/medias') },
    ...ESPACES.map(([href, l]) => ({ titre: l, type: 'aller', faire: () => aller(href) })),
    ...etat.refs.fiches.map((f) => ({ titre: f.titre, type: TYPES[f.type], faire: () => aller(`/contenu/${f.slug}`) })),
  ];
  const champ = h('input', { type: 'search', placeholder: 'Une fiche, une action…', 'aria-label': 'Rechercher' });
  const ul = h('ul', { role: 'listbox' });
  let choix = 0, trouves = actions;
  const montrer = () => {
    const q = norm(champ.value);
    trouves = actions.filter((a) => norm(a.titre).includes(q)).slice(0, 12);
    choix = Math.min(choix, Math.max(0, trouves.length - 1));
    ul.replaceChildren(...trouves.map((a, i) => h('li', { role: 'option', 'aria-selected': String(i === choix), onclick: () => lancer(a) }, a.titre, h('span', {}, a.type))));
  };
  const lancer = (a) => { partir(voile); a?.faire(); };
  champ.addEventListener('input', () => { choix = 0; montrer(); });
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { choix = Math.min(choix + 1, trouves.length - 1); montrer(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { choix = Math.max(choix - 1, 0); montrer(); e.preventDefault(); }
    if (e.key === 'Enter') lancer(trouves[choix]);
    if (e.key === 'Escape') partir(voile);
  });
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && partir(voile) }, h('div', { class: 'palette' }, champ, ul));
  document.body.append(voile);
  montrer();
  champ.focus();
}

addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && etat.refs) { e.preventDefault(); palette(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && location.pathname.startsWith('/contenu/')) { e.preventDefault(); raccourciEnregistrer?.(); }
});

porte();
