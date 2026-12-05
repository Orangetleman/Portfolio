"""API de l'admin du portfolio. Lancer : uvicorn app.main:app --port 8094 (dans api/)."""
from __future__ import annotations

import hashlib
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import apercu, auth, config, cv, donnees, github, medias, publier, selections, stats, traduction
from .base import base

ADMIN = Path(__file__).resolve().parents[1] / 'admin'


@asynccontextmanager
async def _vie(_app):
    selections.demarrer_menage()  # retire chaque heure les sélections expirées du site en ligne
    yield


app = FastAPI(title='Portfolio', docs_url=None, redoc_url=None, openapi_url=None, lifespan=_vie)
app.include_router(auth.routeur)
app.include_router(medias.routeur)
app.include_router(stats.routeur)
app.include_router(selections.routeur)
app.include_router(github.routeur)
app.include_router(traduction.routeur)


@app.middleware('http')
async def securite(request: Request, appel):
    # Requêtes forgées : toute écriture doit venir de l'admin elle-même.
    # (sauf le compteur de visites, appelé par le site public et qui n'écrit rien d'autre)
    if request.method not in ('GET', 'HEAD', 'OPTIONS') and request.url.path.startswith('/api/') and request.url.path != '/api/visite':
        if request.headers.get('origin') != config.ORIGINE:
            return JSONResponse({'detail': 'Origine refusée.'}, 403)
    r = await appel(request)
    if request.url.path.startswith('/apercu'):  # le site, affiché dans l'éditeur
        r.headers['Content-Security-Policy'] = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                                               "img-src 'self' data:; connect-src 'self'; frame-src https:; "
                                               "base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
    else:
        r.headers['Content-Security-Policy'] = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                                               "img-src 'self' data:; media-src 'self'; connect-src 'self'; "
                                               "frame-src 'self' https://myprisme.fr; "
                                               "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
    r.headers['X-Content-Type-Options'] = 'nosniff'
    r.headers['Referrer-Policy'] = 'same-origin'
    r.headers['X-Robots-Tag'] = 'noindex, nofollow'
    if request.url.path.startswith('/api/'):
        r.headers['Cache-Control'] = 'no-store'
    elif request.url.path.startswith('/static/'):
        # index.html appelle les fichiers avec ?v=<empreinte> : une nouvelle version change d'adresse
        r.headers['Cache-Control'] = 'public, max-age=31536000, immutable' if request.url.query else 'no-cache'
    return r


session = Depends(auth.exiger_session)


def _erreur(e: donnees.Invalide):
    raise HTTPException(422, str(e))


# --- fiches -----------------------------------------------------------------------------------

@app.get('/api/fiches', dependencies=[session])
def fiches():
    c = base()
    derniere = donnees.reglage(c, 'derniere_publication', '')
    return [dict(slug=r['slug'], titre=r['titre'], type=r['type_fiche'], visibilite=r['visibilite'],
                 mise_en_avant=r['mise_en_avant'], modifie_le=r['modifie_le'], a_publier=r['modifie_le'] > derniere,
                 statut=r['statut'])
            for r in c.execute('SELECT f.*, p.statut FROM fiche f LEFT JOIN projet p USING(id_fiche) '
                               'ORDER BY type_fiche, ordre, id_fiche')]


def _respecte(f, r):
    """Une fiche (dict) respecte-t-elle une règle de groupe automatique ?"""
    champ, op, v = r['champ'], r['operateur'], str(r['valeur'])
    if champ in ('tag', 'categorie_tag'):
        dedans = v in f[champ]
        return dedans if op == '=' else not dedans if op == '!=' else False
    x = str(f.get(champ) or '')
    if not x:
        return False
    return {'=': x == v, '!=': x != v, '>=': x >= v, '<=': x <= v}.get(op, False)


@app.get('/api/cv', dependencies=[session])
def lire_cv():
    c = base()
    return {'reglages': {**cv.DEFAUT, **donnees.reglage(c, 'cv', {})}, 'cv': donnees.exporter(c)['cv']}


@app.put('/api/cv', dependencies=[session])
async def ecrire_cv(request: Request):
    d = await request.json()
    c = base()
    donnees.fixer_reglage(c, 'cv', {k: d.get(k, v) for k, v in cv.DEFAUT.items()})
    donnees.fixer_reglage(c, 'referentiels_modifies', _maintenant(c))
    return lire_cv()


@app.get('/api/cv.pdf', dependencies=[session])
def cv_pdf():
    """Le PDF tel qu'il sera publié (contenu public seulement)."""
    x = donnees.exporter(base())['cv']
    return Response(cv.pdf(x), media_type='application/pdf',
                    headers={'Content-Disposition': f'inline; filename="{x["fichier"]}"'})


@app.get('/api/arborescence', dependencies=[session])
def arborescence():
    """Les groupes en arbre, avec les fiches qu'ils contiennent (à la main ou par règle)."""
    c = base()
    fiches = {}
    for r in c.execute('SELECT f.id_fiche, f.slug, f.titre, f.type_fiche, f.visibilite, p.statut, p.date_debut '
                       'FROM fiche f LEFT JOIN projet p USING(id_fiche) WHERE f.type_fiche != \'groupe\' ORDER BY f.ordre'):
        fiches[r['id_fiche']] = dict(slug=r['slug'], titre=r['titre'], type=r['type_fiche'], visibilite=r['visibilite'],
                                     type_fiche=r['type_fiche'], statut=r['statut'], annee=(r['date_debut'] or '')[:4],
                                     tag=set(), categorie_tag=set())
    for r in c.execute('SELECT e.id_fiche, t.slug, k.libelle FROM etiqueter e JOIN tag t USING(id_tag) '
                       'JOIN categorie_tag k USING(id_categorie)'):
        if r[0] in fiches:
            fiches[r[0]]['tag'].add(r[1])
            fiches[r[0]]['categorie_tag'].add(r[2])
    groupes = []
    for r in c.execute('SELECT f.id_fiche, f.slug, f.titre, f.visibilite, g.type_groupe, '
                       '(SELECT slug FROM fiche WHERE id_fiche=g.id_parent) AS parent '
                       'FROM fiche f JOIN groupe g USING(id_fiche) ORDER BY f.ordre'):
        regles = [dict(x) for x in c.execute('SELECT champ, operateur, valeur FROM regle WHERE id_groupe=?', (r[0],))]
        mains = [x[0] for x in c.execute('SELECT id_fiche FROM contenir WHERE id_groupe=? ORDER BY ordre', (r[0],))]
        membres = [dict(fiches[i], auto=False) for i in mains if i in fiches]
        if regles:
            membres += [dict(f, auto=True) for i, f in fiches.items()
                        if i not in mains and all(_respecte(f, x) for x in regles)]
        groupes.append(dict(slug=r['slug'], titre=r['titre'], visibilite=r['visibilite'], type=r['type_groupe'],
                            parent=r['parent'], regles=bool(regles),
                            fiches=[{k: m[k] for k in ('slug', 'titre', 'type', 'visibilite', 'auto')} for m in membres]))
    dans = {f['slug'] for g in groupes for f in g['fiches']}
    return {'groupes': groupes, 'hors_groupe': [dict(slug=f['slug'], titre=f['titre'], type=f['type'])
                                                for f in fiches.values() if f['slug'] not in dans and f['type'] == 'projet']}


@app.get('/api/fiches/{slug}', dependencies=[session])
def lire_fiche(slug: str):
    try:
        t, d = donnees.lire(base(), slug)
    except KeyError:
        raise HTTPException(404, 'Fiche introuvable.')
    v = base().execute('SELECT modifie_le FROM fiche WHERE slug=?', (slug,)).fetchone()[0]
    return {'type': t, 'donnees': d, 'version': v}


@app.put('/api/fiches/{slug}', dependencies=[session])
async def ecrire_fiche(slug: str, request: Request):
    corps = await request.json()
    c = base()
    r = c.execute('SELECT type_fiche, modifie_le FROM fiche WHERE slug=?', (slug,)).fetchone()
    if not r:
        raise HTTPException(404, 'Fiche introuvable.')
    if corps.get('version') and corps['version'] != r['modifie_le'] and not corps.get('forcer'):
        raise HTTPException(409, "Cette fiche a changé ailleurs depuis que tu l'as ouverte.")
    d = corps['donnees']
    try:
        if d.get('slug') != slug:  # renommer : le slug change, l'identifiant reste
            if c.execute('SELECT 1 FROM fiche WHERE slug=?', (d.get('slug'),)).fetchone():
                raise donnees.Invalide(f'le slug « {d.get("slug")} » est déjà pris')
            c.execute('UPDATE fiche SET slug=? WHERE slug=?', (d.get('slug'), slug))
        donnees.ecrire(c, r['type_fiche'], d)
    except donnees.Invalide as e:
        if d.get('slug') != slug:
            c.execute('UPDATE fiche SET slug=? WHERE slug=?', (slug, d.get('slug')))
        _erreur(e)
    return {**lire_fiche(d['slug']), 'donnees': donnees.lire(c, d['slug'])[1]}


@app.post('/api/fiches', dependencies=[session])
async def creer_fiche(request: Request):
    corps = await request.json()
    c = base()
    if c.execute('SELECT 1 FROM fiche WHERE slug=?', (corps['donnees'].get('slug'),)).fetchone():
        raise HTTPException(422, 'Ce slug est déjà pris.')
    d = {'visibilite': 'brouillon', **corps['donnees']}
    try:
        donnees.ecrire(c, corps['type'], d)
    except donnees.Invalide as e:
        _erreur(e)
    return donnees.lire(c, d['slug'])[1]


@app.delete('/api/fiches/{slug}', dependencies=[session])
def supprimer_fiche(slug: str):
    c = base()
    if c.execute('SELECT 1 FROM relier JOIN fiche f ON f.id_fiche=id_cible WHERE f.slug=?', (slug,)).fetchone():
        raise HTTPException(409, 'D\'autres fiches y sont reliées : retire d\'abord ces relations.')
    c.execute('DELETE FROM fiche WHERE slug=?', (slug,))
    return {'ok': True}


@app.get('/api/fiches/{slug}/revisions', dependencies=[session])
def revisions(slug: str):
    return [dict(id=r['id_revision'], horodatage=r['horodatage'], donnees=json.loads(r['instantane']))
            for r in base().execute('SELECT r.* FROM revision r JOIN fiche f USING(id_fiche) WHERE f.slug=? '
                                    'ORDER BY id_revision DESC LIMIT 50', (slug,))]


@app.post('/api/fiches/{slug}/ordre', dependencies=[session])
async def ordonner(slug: str, request: Request):
    """Reçoit la liste des slugs d'un même type, dans le nouvel ordre."""
    c = base()
    with donnees.transaction(c):
        for i, s in enumerate((await request.json())['slugs']):
            c.execute("UPDATE fiche SET ordre=?, modifie_le=datetime('now') WHERE slug=? AND ordre<>?", (i, s, i))
    return {'ok': True}


# --- profil et référentiels ------------------------------------------------------------------------

@app.get('/api/referentiels', dependencies=[session])
def referentiels():
    c = base()
    cats, tags = donnees.lire_tags(c)
    return {'moi': donnees.lire_moi(c), 'personnes': donnees.lire_personnes(c),
            'organisations': donnees.lire_organisations(c), 'categories_tags': cats, 'tags': tags,
            'groupes': [dict(slug=r[0], titre=r[1]) for r in c.execute(
                "SELECT slug, titre FROM fiche WHERE type_fiche='groupe' ORDER BY ordre")],
            'fiches': [dict(slug=r[0], titre=r[1], type=r[2]) for r in c.execute(
                "SELECT slug, titre, type_fiche FROM fiche ORDER BY titre")],
            'apercus': sorted(p.stem for p in (config.RACINE_DEPOT / 'apercus').glob('*.html')),
            'usages': _usages(c)}


def _usages(c):
    """Où sert chaque tag, personne et organisation (pour l'écran Organisation)."""
    u = {'tags': {}, 'personnes': {}, 'organisations': {}}
    for r in c.execute('SELECT t.slug, COUNT(*) FROM etiqueter e JOIN tag t USING(id_tag) GROUP BY t.slug'):
        u['tags'][r[0]] = r[1]
    for r in c.execute('SELECT p.slug, f.slug, f.titre FROM participer x JOIN personne p USING(id_personne) '
                       'JOIN fiche f ON f.id_fiche = x.id_projet WHERE p.est_moi=0 ORDER BY f.titre'):
        u['personnes'].setdefault(r[0], []).append({'slug': r[1], 'titre': r[2]})
    for table in ('experience', 'groupe'):
        for r in c.execute(f'SELECT o.slug, f.slug, f.titre FROM {table} x JOIN organisation o USING(id_organisation) '
                           'JOIN fiche f USING(id_fiche) ORDER BY f.titre'):
            u['organisations'].setdefault(r[0], []).append({'slug': r[1], 'titre': r[2]})
    return u


@app.put('/api/referentiels', dependencies=[session])
async def ecrire_referentiels(request: Request):
    d = await request.json()
    c = base()
    try:
        with donnees.transaction(c):
            if 'moi' in d:
                donnees.ecrire_moi(c, d['moi'])
            if 'organisations' in d:
                donnees.ecrire_organisations(c, d['organisations'])
            if 'personnes' in d:
                donnees.ecrire_personnes(c, d['personnes'])
            if 'tags' in d:
                donnees.ecrire_tags(c, d.get('categories_tags') or donnees.lire_tags(c)[0], d['tags'])
            donnees.fixer_reglage(c, 'referentiels_modifies', _maintenant(c))
    except donnees.Invalide as e:
        _erreur(e)
    return referentiels()


def _maintenant(c):
    return c.execute("SELECT datetime('now')").fetchone()[0]


# --- bureau et publication -------------------------------------------------------------------------

A_ECRIRE = ('A_ECRIRE', 'A_FOURNIR')


def _a_completer(c):
    """Champs encore « A_ECRIRE » et rôles manquants, fiche par fiche."""
    sortie = []
    moi = donnees.lire_moi(c)
    for k in ('bio', 'photo', 'titre', 'ville'):
        if not moi.get(k) or str(moi[k]).startswith(A_ECRIRE):
            sortie.append({'slug': None, 'titre': 'Profil', 'champ': k})
    for r in c.execute('SELECT slug FROM fiche ORDER BY type_fiche, ordre').fetchall():
        t, d = donnees.lire(c, r[0])
        titre = d.get('titre') or d.get('intitule')
        texte = json.dumps(d, ensure_ascii=False)
        if any(a in texte for a in A_ECRIRE):
            champs = [k for k, v in d.items() if any(a in json.dumps(v, ensure_ascii=False) for a in A_ECRIRE)]
            sortie.append({'slug': r[0], 'titre': titre, 'champ': ', '.join(champs)})
        if t == 'projet' and not any(x['personne'] == 'moi' and x.get('role') for x in d.get('participants', [])):
            sortie.append({'slug': r[0], 'titre': titre, 'champ': 'mon rôle'})
    return sortie


@app.get('/api/bureau', dependencies=[session])
def bureau():
    c = base()
    derniere = donnees.reglage(c, 'derniere_publication', '')
    a_publier = [dict(slug=r[0], titre=r[1], type=r[2], modifie_le=r[3]) for r in c.execute(
        'SELECT slug, titre, type_fiche, modifie_le FROM fiche WHERE modifie_le > ? ORDER BY modifie_le DESC', (derniere,))]
    if donnees.reglage(c, 'referentiels_modifies', '') > derniere:
        a_publier.insert(0, dict(slug=None, titre='Profil, personnes, organisations, tags ou sélections', type='referentiels'))
    rappels = [dict(slug=r[0], titre=r[1]) for r in c.execute(
        "SELECT f.slug, f.titre FROM fiche f JOIN projet p USING(id_fiche) WHERE p.statut='en_cours' "
        "AND f.modifie_le < datetime('now', '-60 days')")]
    return {'a_publier': a_publier, 'a_completer': _a_completer(c), 'rappels': rappels, 'a_traduire': traduction.reste(c),
            'derniere_publication': derniere or None, 'publication': etat_publication()}


@app.post('/api/publier', dependencies=[session])
def lancer_publication():
    try:
        return {'id': publier.lancer()}
    except RuntimeError as e:
        raise HTTPException(409, str(e))


@app.get('/api/publier', dependencies=[session])
def etat_publication():
    r = base().execute('SELECT * FROM publication ORDER BY id_publication DESC LIMIT 1').fetchone()
    return dict(r) if r else None


@app.get('/api/sauvegarde', dependencies=[session])
def sauvegarde():
    """Toute la base en JSON (fiches privées et brouillons compris)."""
    d = donnees.exporter(base(), publiques_seulement=False)
    return JSONResponse(d, headers={'Content-Disposition': 'attachment; filename="portfolio-sauvegarde.json"'})


@app.post('/api/restaurer', dependencies=[session])
async def restaurer(request: Request):
    try:
        donnees.importer(base(), await request.json())
    except (donnees.Invalide, KeyError) as e:
        raise HTTPException(422, f'Fichier refusé : {e}')
    return {'ok': True}


# --- interface ------------------------------------------------------------------------------------

app.mount('/static', StaticFiles(directory=ADMIN), name='static')


@app.get('/medias/{nom}', include_in_schema=False, dependencies=[session])
def media(nom: str):
    chemin = config.MEDIAS / nom
    if '/' in nom or '\\' in nom or not chemin.is_file():
        raise HTTPException(404)
    return FileResponse(chemin, headers={'Cache-Control': 'private, max-age=86400'})


@app.post('/api/apercu', dependencies=[session])
def construire_apercu(corps: dict):
    return apercu.demander(corps)


@app.get('/apercu', include_in_schema=False, dependencies=[session])
@app.get('/apercu/{chemin:path}', include_in_schema=False, dependencies=[session])
def servir_apercu(chemin: str = ''):
    f = apercu.fichier(chemin)
    if f is None:
        f404 = apercu.fichier('404.html')
        if f404 is None:
            raise HTTPException(404, 'Aperçu pas encore construit.')
        return FileResponse(f404, status_code=404, headers={'Cache-Control': 'no-store'})
    return FileResponse(f, headers={'Cache-Control': 'no-store'})


@app.get('/{chemin:path}', include_in_schema=False)
def interface(chemin: str):
    if chemin.startswith('api/'):
        raise HTTPException(404)
    return HTMLResponse(_index(), headers={'Cache-Control': 'no-store'})


def _index():
    html = (ADMIN / 'index.html').read_text(encoding='utf-8')
    for nom in ('admin.js', 'admin.css'):
        v = hashlib.sha256((ADMIN / nom).read_bytes()).hexdigest()[:10]
        html = html.replace(f'/static/{nom}"', f'/static/{nom}?v={v}"')
    return html
