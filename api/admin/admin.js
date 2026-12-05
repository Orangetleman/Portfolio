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
function toast(texte, erreur = false) {
  const t = document.getElementById('toast');
  t.textContent = texte;
  t.className = 'vu' + (erreur ? ' erreur' : '');
  clearTimeout(minuteur);
  minuteur = setTimeout(() => (t.className = ''), erreur ? 5000 : 2200);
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

const ESPACES = [['/', 'Bureau'], ['/contenu', 'Contenu'], ['/organisation', 'Organisation'], ['/partage', 'Partage']];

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
  let vue;
  if (p === '/') vue = vueBureau;
  else if (p === '/contenu') vue = vueContenu;
  else if (p.startsWith('/contenu/')) vue = () => vueFiche(decodeURIComponent(p.slice(9)));
  else if (p === '/organisation') vue = vueOrganisation;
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

async function porte() {
  const e = await fetch('/api/auth/etat').then((r) => r.json());
  if (e.connecte) return demarrer();
  const premiere = e.passkeys === 0;
  const code = h('input', { type: 'text', placeholder: 'XXXX-XXXX', autocomplete: 'off', required: true, maxLength: 9 });
  const bouton = h('button', { class: 'btn plein', type: 'submit' }, premiere ? 'Créer ma passkey' : 'Se connecter avec une passkey');
  const form = h('form', {
    onsubmit: essayer(async (ev) => {
      ev.preventDefault();
      bouton.disabled = true;
      try {
        if (premiere) await inscrirePasskey(code.value);
        else {
          const { defi, options } = await api('POST', '/api/auth/connexion/options', {});
          const cred = await navigator.credentials.get({ publicKey: optionsRequete(options) });
          await api('POST', '/api/auth/connexion', { defi, reponse: enJSON(cred) });
        }
        demarrer();
      } finally { bouton.disabled = false; }
    }),
  }, h('h1', {}, 'Portfolio'),
  premiere ? [h('p', { class: 'doux' }, 'Code d\'installation, à créer sur le Pi :'), h('p', { class: 'mono pale' }, 'python -m app.outils code'), code] : null,
  bouton);
  $app.replaceChildren(h('div', { class: 'porte' }, form));
  if (premiere) code.focus(); else bouton.focus();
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
    b.rappels.length ? h('section', { class: 'section st', style: '--i:3' }, h('h2', {}, 'Sans nouvelles depuis 60 jours'),
      h('ul', { class: 'liste' }, b.rappels.map((x) => h('li', {}, lienFiche(x))))) : null,
  ];
}

// --- Contenu : la liste ----------------------------------------------------------------------------------

let filtreType = 'projet';

function triable(ul, fin) {
  let tenu = null;
  ul.addEventListener('dragstart', (e) => { tenu = e.target.closest('li'); tenu?.classList.add('glisse'); e.dataTransfer.effectAllowed = 'move'; });
  ul.addEventListener('dragover', (e) => {
    e.preventDefault();
    const sur = e.target.closest('li');
    if (!tenu || !sur || sur === tenu || sur.parentNode !== ul) return;
    const r = sur.getBoundingClientRect();
    ul.insertBefore(tenu, e.clientY > r.top + r.height / 2 ? sur.nextSibling : sur);
  });
  ul.addEventListener('dragend', () => { tenu?.classList.remove('glisse'); tenu = null; fin([...ul.children]); });
}

async function vueContenu() {
  const fiches = await api('GET', '/api/fiches');
  const ul = h('ul', { class: 'liste' });
  const remplir = () => {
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
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && voile.remove() },
    h('form', { class: 'dialogue', onsubmit: essayer(async (e) => {
      e.preventDefault();
      const t = choix.value, slug = slugifier(titre.value);
      const d = { slug, titre: titre.value };
      if (t === 'projet') Object.assign(d, { statut: 'en_cours', debut: new Date().toISOString().slice(0, 7), participants: [{ personne: 'moi', role: '' }] });
      if (t === 'experience') Object.assign(d, { intitule: titre.value, type: 'formation', organisation: org.value });
      if (t === 'groupe') d.type = 'collection';
      await api('POST', '/api/fiches', { type: t, donnees: d });
      voile.remove();
      etat.refs = await api('GET', '/api/referentiels');
      rafraichir();
      aller(`/contenu/${slug}`);
    }) }, h('h2', {}, 'Nouvelle fiche'), h('label', { class: 'champ' }, h('span', {}, 'Type'), choix), h('label', { class: 'champ' }, h('span', {}, 'Titre'), titre), champOrg,
    h('p', { class: 'pale' }, 'Elle commence en brouillon : invisible sur le site tant que tu ne la rends pas publique.'),
    h('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, h('button', { class: 'btn', type: 'button', onclick: () => voile.remove() }, 'Annuler'), h('button', { class: 'btn plein' }, 'Créer'))));
  document.body.append(voile);
  titre.focus();
}

// --- médiathèque -------------------------------------------------------------------------------------------

async function envoyerFichiers(fichiers) {
  const sortie = [];
  for (const f of fichiers) {
    if (!f.type.startsWith('image/')) continue;
    toast(`Envoi de ${f.name}…`);
    const r = await fetch('/api/medias', { method: 'POST', credentials: 'same-origin', body: f });
    const d = await r.json();
    if (!r.ok) throw new Error(d.detail || 'Envoi raté');
    sortie.push(d);
  }
  return sortie;
}

/** Ouvre la médiathèque ; renvoie l'image choisie (ou null). Sans « choisir », sert à gérer. */
function mediatheque({ choisir = false } = {}) {
  return new Promise(async (fin) => {
    let medias = await api('GET', '/api/medias');
    const grille = h('div', { class: 'grille-medias' });
    const fichier = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    const fermer = (m = null) => { voile.remove(); fin(m); };
    const fiche = (m) => {
      const alt = h('input', { type: 'text', value: m.texte_alt || '', placeholder: 'Texte alternatif (ce que montre l\'image)' });
      const leg = h('input', { type: 'text', value: m.legende || '', placeholder: 'Légende' });
      const sauver = essayer(async () => { Object.assign(m, await api('PUT', `/api/medias/${m.id_media}`, { ...m, texte_alt: alt.value || null, legende: leg.value || null })); });
      alt.addEventListener('change', sauver);
      leg.addEventListener('change', sauver);
      return h('figure', { class: 'media' + (m.texte_alt ? '' : ' sans-alt') },
        h('button', { type: 'button', class: 'vignette', title: choisir ? 'Choisir cette image' : '', onclick: () => choisir && fermer(m) },
          h('img', { src: m.url, alt: m.texte_alt || '', loading: 'lazy' })),
        alt, leg,
        h('figcaption', { class: 'mono pale' }, `${m.largeur} × ${m.hauteur}`, m.reglages ? ` · ${m.reglages}` : ''),
        h('button', { type: 'button', class: 'lien', onclick: essayer(async () => {
          if (!confirm('Supprimer cette image ?')) return;
          await api('DELETE', `/api/medias/${m.id_media}`);
          medias = medias.filter((x) => x !== m);
          remplir();
        }) }, 'Supprimer'));
    };
    const remplir = () => grille.replaceChildren(...(medias.length ? medias.map(fiche) : [h('p', { class: 'vide' }, 'Aucune image. Glisse des photos ici.')]));
    const ajouter = essayer(async (liste) => {
      const nouveaux = await envoyerFichiers([...liste]);
      medias = [...nouveaux, ...medias.filter((m) => !nouveaux.some((n) => n.id_media === m.id_media))];
      remplir();
      toast(nouveaux.length > 1 ? `${nouveaux.length} images ajoutées` : 'Image ajoutée');
    });
    fichier.onchange = () => ajouter(fichier.files);
    const boite = h('div', { class: 'dialogue large' },
      h('div', { class: 'vh', style: 'margin:0' }, h('h2', {}, choisir ? 'Choisir une image' : 'Médiathèque'),
        h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'btn plein', onclick: () => fichier.click() }, 'Envoyer des photos'),
          h('button', { class: 'btn', onclick: () => fermer() }, 'Fermer'), fichier)),
      h('p', { class: 'pale' }, 'Converties en WebP ; le lieu et les autres métadonnées sont retirés.'),
      grille);
    boite.addEventListener('dragover', (e) => { e.preventDefault(); boite.classList.add('depot'); });
    boite.addEventListener('dragleave', () => boite.classList.remove('depot'));
    boite.addEventListener('drop', (e) => { e.preventDefault(); boite.classList.remove('depot'); ajouter(e.dataTransfer.files); });
    const voile = h('div', { class: 'voile', style: 'padding-top:5vh', onclick: (e) => e.target === voile && fermer() }, boite);
    document.body.append(voile);
    remplir();
  });
}

function choixImage(objet, cle) {
  const apercu = () => objet[cle] && !aEcrire(objet[cle]) ? h('img', { src: objet[cle], alt: '', class: 'mini-img' }) : h('span', { class: 'pale' }, 'Aucune');
  const zone = h('div', { class: 'choix-image' }, apercu());
  return h('div', { class: 'couleur' }, zone,
    h('button', { type: 'button', class: 'btn', onclick: essayer(async () => {
      const m = await mediatheque({ choisir: true });
      if (!m) return;
      objet[cle] = m.url;
      zone.replaceChildren(apercu());
      marquer();
    }) }, 'Choisir…'),
    h('button', { type: 'button', class: 'lien', onclick: () => { objet[cle] = null; zone.replaceChildren(apercu()); marquer(); } }, 'Retirer'));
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
  const e = document.querySelector('.barre .etat');
  if (e) { e.textContent = 'Modifications non enregistrées'; e.classList.add('modif'); }
}

function champ(libelle, el) { return h('label', { class: 'champ' }, h('span', {}, libelle), el); }

function texte(d, cle, attrs = {}) {
  const el = h(attrs.multi ? 'textarea' : 'input', { type: attrs.multi ? null : 'text', value: d[cle] ?? '', class: attrs.class, placeholder: attrs.placeholder, rows: attrs.rows });
  const maj = () => { el.classList.toggle('a-ecrire', aEcrire(el.value)); };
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
    h('button', { type: 'button', class: 'btn ajout', onclick: () => { d[cle].push(nouvelle()); marquer(); remplir(); boite.lastChild?.querySelector('input,select,textarea')?.focus(); } }, '+ Ajouter'));
}

const TYPES_BLOC = ['texte', 'collection', 'galerie', 'en_ce_moment', 'citation', 'compteur', 'video'];

function blocs(d) {
  d.blocs = d.blocs || [];
  const ul = h('div', { class: 'groupe-lignes' });
  const remplir = () => ul.replaceChildren(...d.blocs.map((b, i) => {
    const reste = Object.fromEntries(Object.entries(b).filter(([k]) => !['type', 'titre'].includes(k)));
    let corps;
    if (b.type === 'texte') corps = texte(b, 'contenu', { multi: true, rows: 4, placeholder: 'Texte' });
    else if (b.type === 'galerie') corps = editeurGalerie(b);
    else {
      corps = h('textarea', { class: 'json', rows: 5, value: JSON.stringify(reste, null, 2) });
      corps.addEventListener('input', () => {
        try {
          const v = JSON.parse(corps.value || '{}');
          for (const k of Object.keys(b)) if (!['type', 'titre'].includes(k)) delete b[k];
          Object.assign(b, v);
          corps.setCustomValidity('');
        } catch { corps.setCustomValidity('JSON invalide'); }
        corps.classList.toggle('a-ecrire', aEcrire(JSON.stringify(b).match(/A_ECRIRE/)?.[0] || ''));
        marquer();
      });
    }
    const typ = liste(b, 'type', TYPES_BLOC.map((t) => [t, t.replace(/_/g, ' ')]), { change: remplir });
    return h('div', { class: 'bloc', draggable: true, 'data-i': i },
      h('div', { class: 'tete' }, h('span', { class: 'poignee', title: 'Glisser pour réordonner' }, '⋮⋮'),
        texte(b, 'titre', { placeholder: 'Titre du bloc' }), typ,
        h('button', { type: 'button', class: 'x lien', title: 'Supprimer le bloc', onclick: () => { d.blocs.splice(i, 1); marquer(); remplir(); } }, 'Supprimer')),
      corps);
  }));
  // glisser-déposer des blocs
  let tenu = null;
  ul.addEventListener('dragstart', (e) => { if (!e.target.classList?.contains('bloc')) return; tenu = e.target; tenu.classList.add('glisse'); });
  ul.addEventListener('dragover', (e) => {
    e.preventDefault();
    const sur = e.target.closest('.bloc');
    if (!tenu || !sur || sur === tenu) return;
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
  return h('div', { class: 'colonne', style: 'gap:8px' }, h('span', { class: 'champ-t' }, 'Blocs'), ul,
    h('button', { type: 'button', class: 'btn ajout', onclick: () => { d.blocs.push({ type: 'texte', titre: '', contenu: '' }); marquer(); remplir(); } }, '+ Bloc'));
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
      h('div', { class: 'colonne' },
        texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
        champ('Sous-titre', texte(d, 'sous_titre')),
        champ('Accroche', texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 3 })),
        blocs(d),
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
    h('div', { class: 'colonne' }, texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
      champ('Accroche', texte(d, 'accroche', { multi: true, class: 'acc-champ', rows: 3 })), blocs(d), notes),
    h('aside', { class: 'reglages' }, visib, champ('Depuis', mois(d, 'depuis')), slug),
  ];
  if (type === 'experience') return [
    h('div', { class: 'colonne' }, texte(d, 'intitule', { class: 'titre-champ', placeholder: 'Intitulé' }),
      champ('Accroche', texte(d, 'accroche', { multi: true, rows: 3 }))),
    h('aside', { class: 'reglages' }, visib,
      champ('Type', liste(d, 'type', [['formation', 'Formation'], ['stage', 'Stage'], ['emploi', 'Emploi'], ['certification', 'Certification'], ['benevolat', 'Bénévolat']])),
      champ('Organisation', liste(d, 'organisation', orgs)),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, champ('Début', mois(d, 'debut')), champ('Fin', mois(d, 'fin'))), slug),
  ];
  return [ // groupe
    h('div', { class: 'colonne' }, texte(d, 'titre', { class: 'titre-champ', placeholder: 'Titre' }),
      champ('Accroche', texte(d, 'accroche', { multi: true, rows: 3 })),
      lignes('Règles (groupe automatique)', d, 'regles', [{ cle: 'champ', options: [['tag', 'tag'], ['statut', 'statut'], ['type_fiche', 'type'], ['categorie_tag', 'catégorie de tag'], ['annee', 'année']] }, { cle: 'operateur', options: [['=', '='], ['!=', '≠'], ['>=', '≥'], ['<=', '≤']], large: '80px' }, { cle: 'valeur', libelle: 'Valeur' }], () => ({ champ: 'tag', operateur: '=', valeur: '' }))),
    h('aside', { class: 'reglages' }, visib,
      champ('Type', liste(d, 'type', [['etablissement', 'Établissement'], ['formation', 'Formation'], ['equipe', 'Équipe'], ['evenement', 'Événement'], ['collection', 'Collection']])),
      champ('Dans', liste(d, 'parent', [[null, '—'], ...groupes])),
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
  const { type, donnees } = await api('GET', `/api/fiches/${encodeURIComponent(slug)}`);
  let d = structuredClone(donnees);
  const zone = h('div', { class: 'edit' });
  const construire = () => zone.replaceChildren(...formulaire(type, d));
  construire();

  const enregistrer = essayer(async () => {
    const invalide = zone.querySelector(':invalid');
    if (invalide) { invalide.focus(); throw new Error('Un bloc contient du JSON invalide.'); }
    if (!d.slug) throw new Error('Il faut une adresse (slug).');
    if (type === 'experience') d.titre = d.intitule;
    const ancien = slug;
    d = await api('PUT', `/api/fiches/${encodeURIComponent(ancien)}`, { donnees: d });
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
    const voile = h('div', { class: 'voile', style: 'padding:0', onclick: (e) => e.target === voile && voile.remove() },
      h('div', { class: 'tiroir' }, h('h2', { style: 'margin-bottom:12px' }, 'Historique'),
        h('ul', { class: 'liste' }, revs.length ? revs.map((rv, i) => h('li', {},
          h('div', { style: 'flex:1' }, h('b', {}, quand(rv.horodatage)), i === 0 ? h('div', { class: 'pale' }, 'version actuelle') : null),
          i === 0 ? null : h('button', { class: 'btn', onclick: () => {
            d = structuredClone(rv.donnees);
            construire();
            marquer();
            voile.remove();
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

  const vrai = type === 'projet' && d.visibilite === 'publique' ? `https://myprisme.fr/projets/${slug}` : null;
  return [
    h('div', { class: 'vh' }, h('a', { href: '/contenu', 'data-nav': true, class: 'doux', style: 'text-decoration:none' }, `← ${TYPES[type]}s`),
      h('div', { style: 'display:flex;gap:8px' }, vrai ? h('a', { class: 'btn', href: vrai, target: '_blank', rel: 'noopener' }, 'Page en ligne ↗') : null,
        h('button', { class: 'btn', onclick: historique }, 'Historique'))),
    zone,
    h('div', { class: 'barre', style: 'margin:30px -24px -80px' }, h('span', { class: 'etat' }, 'Enregistré'),
      h('button', { class: 'btn danger', onclick: supprimer }, 'Supprimer'),
      h('button', { class: 'btn plein', onclick: enregistrer }, 'Enregistrer', h('span', { class: 'mono', style: 'opacity:.7' }, 'Ctrl S'))),
  ];
}

let raccourciEnregistrer = null;

// --- Organisation : profil, personnes, organisations, tags ---------------------------------------------

async function vueOrganisation() {
  etat.refs = await api('GET', '/api/referentiels');
  const r = structuredClone(etat.refs);
  const sauver = (cles, bouton) => essayer(async () => {
    bouton.disabled = true;
    try {
      const corps = Object.fromEntries(cles.map((k) => [k, r[k]]));
      etat.refs = await api('PUT', '/api/referentiels', corps);
      etat.modifie = false;
      toast('Enregistré');
      rafraichir();
    } finally { bouton.disabled = false; }
  });
  const section = (titre, cles, ...contenu) => {
    const b = h('button', { class: 'btn plein', style: 'justify-self:start' }, 'Enregistrer');
    b.onclick = sauver(cles, b);
    return h('section', { class: 'section st colonne', style: 'gap:12px' }, h('h2', {}, titre), ...contenu, b);
  };
  const m = r.moi;
  return [
    h('div', { class: 'vh' }, h('h1', {}, 'Organisation')),
    section('Profil', ['moi'],
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' }, champ('Prénom', texte(m, 'prenom')), champ('Nom', texte(m, 'nom')),
        champ('Titre', texte(m, 'titre')), champ('Ville', texte(m, 'ville')), champ('Disponibilité', texte(m, 'disponibilite')), champ('Photo', choixImage(m, 'photo'))),
      champ('Bio (deux lignes au plus)', texte(m, 'bio', { multi: true, rows: 2 })),
      lignes('Liens', m, 'liens', [{ cle: 'type', options: [['email', 'E-mail'], ['github', 'GitHub'], ['linkedin', 'LinkedIn'], ['site', 'Site']], large: '130px' }, { cle: 'url', libelle: 'Adresse', large: '3fr' }], () => ({ type: 'site', url: '' }))),
    section('Personnes', ['personnes'],
      lignes('', r, 'personnes', [{ cle: 'id', libelle: 'identifiant' }, { cle: 'prenom', libelle: 'Prénom' }, { cle: 'nom', libelle: 'Nom' }], () => ({ id: '', prenom: '', liens: [] }))),
    section('Organisations', ['organisations'],
      lignes('', r, 'organisations', [{ cle: 'id', libelle: 'identifiant' }, { cle: 'nom', libelle: 'Nom', large: '2fr' }, { cle: 'ville', libelle: 'Ville' }, { cle: 'pays', libelle: 'Pays' }], () => ({ id: '', nom: '' }))),
    section('Tags', ['tags', 'categories_tags'],
      lignes('', r, 'tags', [{ cle: 'slug', libelle: 'slug' }, { cle: 'libelle', libelle: 'Libellé' }, { cle: 'categorie', options: r.categories_tags.map((c) => [c, c]) }], () => ({ slug: '', libelle: '', categorie: 'techno' }))),
  ];
}

// --- Partage : sauvegarde, passkeys ---------------------------------------------------------------------

async function vuePartage() {
  const pks = await api('GET', '/api/auth/passkeys');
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
    h('section', { class: 'section st colonne', style: 'gap:10px' }, h('h2', {}, 'Sauvegarde'),
      h('p', { class: 'doux' }, 'Tout le contenu en JSON, brouillons compris. Le fichier se réimporte ici.'),
      h('div', { style: 'display:flex;gap:8px' }, h('a', { class: 'btn', href: '/api/sauvegarde', download: 'portfolio-sauvegarde.json' }, 'Télécharger'),
        h('button', { class: 'btn', onclick: () => fichier.click() }, 'Restaurer…'), fichier)),
    h('section', { class: 'section st colonne', style: 'gap:10px;--i:1' }, h('h2', {}, 'Images'),
      h('div', {}, h('button', { class: 'btn', onclick: () => mediatheque() }, 'Ouvrir la médiathèque'))),
    h('section', { class: 'section st colonne', style: 'gap:10px;--i:2' }, h('h2', {}, 'Passkeys'),
      h('ul', { class: 'liste' }, pks.map((p) => h('li', {}, h('b', { style: 'flex:1' }, p.appareil || 'Passkey'), h('span', { class: 'mono pale' }, quand(p.cree_le)),
        h('button', { class: 'lien', onclick: essayer(async () => {
          if (!confirm('Retirer cette passkey ?')) return;
          await api('DELETE', `/api/auth/passkeys/${p.id}`);
          toast('Passkey retirée');
          transition(rendre);
        }) }, 'Retirer')))),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { class: 'btn', onclick: essayer(async () => { await inscrirePasskey(''); toast('Passkey ajoutée'); transition(rendre); }) }, 'Ajouter une passkey'),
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
    { titre: 'Médiathèque', type: 'action', faire: () => mediatheque() },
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
  const lancer = (a) => { voile.remove(); a?.faire(); };
  champ.addEventListener('input', () => { choix = 0; montrer(); });
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { choix = Math.min(choix + 1, trouves.length - 1); montrer(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { choix = Math.max(choix - 1, 0); montrer(); e.preventDefault(); }
    if (e.key === 'Enter') lancer(trouves[choix]);
    if (e.key === 'Escape') voile.remove();
  });
  const voile = h('div', { class: 'voile', onclick: (e) => e.target === voile && voile.remove() }, h('div', { class: 'palette' }, champ, ul));
  document.body.append(voile);
  montrer();
  champ.focus();
}

addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && etat.refs) { e.preventDefault(); palette(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && location.pathname.startsWith('/contenu/')) { e.preventDefault(); raccourciEnregistrer?.(); }
});

porte();
