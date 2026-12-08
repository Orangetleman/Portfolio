"""Passage entre la base SQLite (db/schema.sql) et le JSON lu par le site (data/contenu.json).

Le site ne connaît que le JSON : l'admin écrit dans la base, et « Publier » exporte la base
au même format que data/contenu.json. Chaque fiche se lit et s'écrit aussi dans ce format,
ce qui donne à l'admin une seule forme de données à manipuler.
"""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from . import config

SCHEMA = config.RACINE_DEPOT / 'db' / 'schema.sql'
LISEZ_MOI = ("Contenu exporté par l'admin du portfolio (api/). Ne pas modifier à la main : "
             "les changements se font dans l'admin, puis « Publier ».")


class Invalide(ValueError):
    """Donnée refusée : le message est affiché tel quel dans l'admin."""


# --- connexion ----------------------------------------------------------------------

def connecter(chemin: Path | str | None = None) -> sqlite3.Connection:
    chemin = Path(chemin or config.BASE)
    neuve = str(chemin) == ':memory:' or not chemin.exists()
    if str(chemin) != ':memory:':
        chemin.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(chemin, isolation_level=None, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA foreign_keys = ON')
    c.execute('PRAGMA journal_mode = WAL')
    c.execute('PRAGMA busy_timeout = 5000')
    if neuve or not c.execute("SELECT 1 FROM sqlite_master WHERE name='fiche'").fetchone():
        c.executescript(SCHEMA.read_text(encoding='utf-8'))
    _migrer(c)
    return c


# Colonnes ajoutées après coup : une base existante les reçoit au démarrage.
MIGRATIONS = {'media': [('nom_original', 'TEXT'), ('poids', 'INTEGER'), ('dossier', 'TEXT'), ('ajoute_le', 'TEXT')],
              'visite': [('visiteur', 'TEXT'), ('appareil', 'TEXT')],
              'traduction': [('auto', 'INTEGER NOT NULL DEFAULT 0')],
              'groupe': [('filtre', 'TEXT')]}


def _migrer(c):
    # tables ajoutées après coup
    c.execute("CREATE TABLE IF NOT EXISTS traduction (source TEXT PRIMARY KEY, en TEXT NOT NULL, lieu TEXT, "
              "modifie_le TEXT NOT NULL DEFAULT (datetime('now')))")
    c.execute("CREATE TABLE IF NOT EXISTS traduction_ancienne (id INTEGER PRIMARY KEY, source TEXT NOT NULL, en TEXT NOT NULL, "
              "remplace_le TEXT NOT NULL DEFAULT (datetime('now')))")
    for table, colonnes in MIGRATIONS.items():
        existantes = {r[1] for r in c.execute(f'PRAGMA table_info({table})')}
        for nom, type_ in colonnes:
            if nom not in existantes:
                c.execute(f'ALTER TABLE {table} ADD COLUMN {nom} {type_}')
                if (table, nom) == ('media', 'poids') and config.MEDIAS.is_dir():
                    for r in c.execute('SELECT id_media, fichier FROM media').fetchall():
                        f = config.MEDIAS / r[1]
                        if f.exists():
                            c.execute('UPDATE media SET poids=? WHERE id_media=?', (f.stat().st_size, r[0]))
                if (table, nom) == ('media', 'ajoute_le'):
                    c.execute("UPDATE media SET ajoute_le = datetime('now') WHERE ajoute_le IS NULL")


@contextmanager
def transaction(c: sqlite3.Connection):
    c.execute('BEGIN IMMEDIATE')
    try:
        yield c
    except BaseException:
        c.execute('ROLLBACK')
        raise
    else:
        c.execute('COMMIT')


def reglage(c, cle, defaut=None):
    r = c.execute('SELECT valeur FROM reglage WHERE cle=?', (cle,)).fetchone()
    return json.loads(r['valeur']) if r else defaut


def fixer_reglage(c, cle, valeur):
    c.execute('INSERT INTO reglage(cle, valeur) VALUES(?, ?) ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur',
              (cle, json.dumps(valeur, ensure_ascii=False)))


# --- petites aides ----------------------------------------------------------------------

def _id(c, table, colonne, slug, quoi):
    r = c.execute(f'SELECT {colonne} FROM {table} WHERE slug=?', (slug,)).fetchone()
    if not r:
        raise Invalide(f'{quoi} inconnu : « {slug} »')
    return r[0]


def _id_fiche(c, slug, type_fiche=None):
    r = c.execute('SELECT id_fiche, type_fiche FROM fiche WHERE slug=?', (slug,)).fetchone()
    if not r or (type_fiche and r['type_fiche'] != type_fiche):
        raise Invalide(f'{type_fiche or "fiche"} inconnu(e) : « {slug} »')
    return r['id_fiche']


def _type_lien(c, libelle):
    c.execute('INSERT OR IGNORE INTO type_lien(libelle) VALUES(?)', (libelle,))
    return c.execute('SELECT id_type_lien FROM type_lien WHERE libelle=?', (libelle,)).fetchone()[0]


def _liens(c, liens, id_fiche=None, id_personne=None):
    for i, l in enumerate(liens or []):
        if not l.get('url') or not l.get('type'):
            raise Invalide('un lien doit avoir un type et une adresse')
        c.execute('INSERT INTO lien(url, libelle, ordre, id_type_lien, id_fiche, id_personne) VALUES(?,?,?,?,?,?)',
                  (l['url'], l.get('libelle'), i, _type_lien(c, l['type']), id_fiche, id_personne))


def _lire_liens(c, id_fiche=None, id_personne=None):
    col, val = ('id_fiche', id_fiche) if id_fiche else ('id_personne', id_personne)
    sortie = []
    for r in c.execute(f'SELECT l.url, l.libelle, t.libelle AS type FROM lien l JOIN type_lien t USING(id_type_lien) '
                       f'WHERE {col}=? ORDER BY l.ordre', (val,)):
        l = {'type': r['type'], 'url': r['url']}
        if r['libelle']:
            l['libelle'] = r['libelle']
        sortie.append(l)
    return sortie


def _blocs(c, id_fiche, blocs):
    for i, b in enumerate(blocs or []):
        reste = {k: v for k, v in b.items() if k not in ('type', 'titre')}
        try:
            c.execute('INSERT INTO bloc(type_bloc, titre, contenu, ordre, id_fiche) VALUES(?,?,?,?,?)',
                      (b.get('type', 'texte'), b.get('titre'), json.dumps(reste, ensure_ascii=False), i, id_fiche))
        except sqlite3.IntegrityError:
            raise Invalide(f'type de bloc inconnu : « {b.get("type")} »')


def _lire_blocs(c, id_fiche):
    sortie = []
    for r in c.execute('SELECT type_bloc, titre, contenu FROM bloc WHERE id_fiche=? ORDER BY ordre', (id_fiche,)):
        b = {'type': r['type_bloc']}
        if r['titre'] is not None:
            b['titre'] = r['titre']
        b.update(json.loads(r['contenu'] or '{}'))
        sortie.append(b)
    return sortie


def _fiche(c, type_fiche, d, ordre, titre=None):
    """Crée ou met à jour la ligne FICHE ; renvoie son id. Les lignes filles sont effacées."""
    slug = (d.get('slug') or '').strip()
    titre = (titre if titre is not None else d.get('titre') or '').strip()
    if not slug or not titre:
        raise Invalide('une fiche doit avoir un slug et un titre')
    notes = {k: v for k, v in d.items() if k in ('_note', '_verifier')}
    r = c.execute('SELECT id_fiche, type_fiche FROM fiche WHERE slug=?', (slug,)).fetchone()
    valeurs = (titre, d.get('accroche'), d.get('visibilite', 'publique'), d.get('mise_en_avant', 'liste'), ordre,
               json.dumps(notes, ensure_ascii=False) if notes else None)
    if r:
        if r['type_fiche'] != type_fiche:
            raise Invalide(f'le slug « {slug} » est déjà pris')
        idf = r['id_fiche']
        c.execute("UPDATE fiche SET titre=?, accroche=?, visibilite=?, mise_en_avant=?, ordre=?, note_privee=?, "
                  "modifie_le=datetime('now') WHERE id_fiche=?", (*valeurs, idf))
        for t in ('bloc', 'lien', 'etiqueter', 'resultat', 'entree_journal'):
            c.execute(f'DELETE FROM {t} WHERE id_fiche=?', (idf,))
        c.execute('DELETE FROM contenir WHERE id_fiche=?', (idf,))
        c.execute('DELETE FROM relier WHERE id_source=?', (idf,))
    else:
        idf = c.execute('INSERT INTO fiche(slug, titre, accroche, visibilite, mise_en_avant, ordre, note_privee, type_fiche) '
                        'VALUES(?,?,?,?,?,?,?,?)', (slug, *valeurs, type_fiche)).lastrowid
    return idf


def _lire_fiche(r) -> dict:
    d = {'slug': r['slug'], 'titre': r['titre']}
    if r['accroche'] is not None:
        d['accroche'] = r['accroche']
    if r['note_privee']:
        d.update(json.loads(r['note_privee']))
    return d


def _ordre_suivant(c, type_fiche):
    return c.execute('SELECT COALESCE(MAX(ordre)+1, 0) FROM fiche WHERE type_fiche=?', (type_fiche,)).fetchone()[0]


def _ordre_de(c, slug, type_fiche):
    r = c.execute('SELECT ordre FROM fiche WHERE slug=?', (slug,)).fetchone()
    return r[0] if r else _ordre_suivant(c, type_fiche)


# --- écriture fiche par fiche (au format du JSON) ------------------------------------------

def ecrire_projet(c, p: dict, ordre: int | None = None, relations: bool = True) -> int:
    ordre = _ordre_de(c, p.get('slug'), 'projet') if ordre is None else ordre
    idf = _fiche(c, 'projet', p, ordre)
    try:
        c.execute('INSERT INTO projet(id_fiche, date_debut, date_fin, statut, couleur, integrable, capture_auto, '
                  'sous_titre, plateforme, apercu) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id_fiche) DO UPDATE SET '
                  'date_debut=excluded.date_debut, date_fin=excluded.date_fin, statut=excluded.statut, '
                  'couleur=excluded.couleur, integrable=excluded.integrable, capture_auto=excluded.capture_auto, '
                  'sous_titre=excluded.sous_titre, plateforme=excluded.plateforme, apercu=excluded.apercu',
                  (idf, p.get('debut'), p.get('fin'), p.get('statut', 'en_cours'), p.get('couleur'),
                   int(bool(p.get('integrable'))), int(bool(p.get('capture_auto'))),
                   p.get('sous_titre'), p.get('plateforme'), p.get('apercu')))
    except sqlite3.IntegrityError:
        raise Invalide('statut ou couleur invalide (couleur au format #rrggbb)')
    for i, g in enumerate(p.get('groupes') or []):
        c.execute('INSERT INTO contenir(id_groupe, id_fiche, ordre) VALUES(?,?,?)', (_id_fiche(c, g, 'groupe'), idf, i))
    for t in p.get('tags') or []:
        c.execute('INSERT OR IGNORE INTO etiqueter(id_fiche, id_tag) VALUES(?,?)', (idf, _id(c, 'tag', 'id_tag', t, 'tag')))
    c.execute('DELETE FROM participer WHERE id_projet=?', (idf,))
    for i, x in enumerate(p.get('participants') or []):
        c.execute('INSERT INTO participer(id_personne, id_projet, role, ordre) VALUES(?,?,?,?)',
                  (_id(c, 'personne', 'id_personne', x['personne'], 'personne'), idf, x.get('role'), i))
    _liens(c, p.get('liens'), id_fiche=idf)
    for r in p.get('resultats') or []:
        c.execute('INSERT INTO resultat(libelle, valeur, id_fiche) VALUES(?,?,?)', (r['libelle'], r.get('valeur'), idf))
    for j in p.get('journal') or []:
        c.execute('INSERT INTO entree_journal(date_entree, titre, id_fiche) VALUES(?,?,?)', (j['date'], j['texte'], idf))
    _blocs(c, idf, p.get('blocs'))
    if relations:
        ecrire_relations(c, idf, p.get('relations'))
    return idf


def ecrire_relations(c, idf, relations):
    c.execute('DELETE FROM relier WHERE id_source=?', (idf,))
    for r in relations or []:
        try:
            c.execute('INSERT INTO relier(id_source, id_cible, type_relation) VALUES(?,?,?)',
                      (idf, _id_fiche(c, r['cible']), r['type']))
        except sqlite3.IntegrityError:
            raise Invalide(f'relation invalide vers « {r.get("cible")} »')


def ecrire_passion(c, x: dict, ordre: int | None = None) -> int:
    ordre = _ordre_de(c, x.get('slug'), 'passion') if ordre is None else ordre
    idf = _fiche(c, 'passion', x, ordre)
    c.execute('INSERT INTO passion(id_fiche, depuis) VALUES(?,?) ON CONFLICT(id_fiche) DO UPDATE SET depuis=excluded.depuis',
              (idf, x.get('depuis')))
    _blocs(c, idf, x.get('blocs'))
    return idf


def ecrire_experience(c, e: dict, ordre: int | None = None) -> int:
    ordre = _ordre_de(c, e.get('slug'), 'experience') if ordre is None else ordre
    idf = _fiche(c, 'experience', e, ordre, titre=e.get('intitule'))
    try:
        c.execute('INSERT INTO experience(id_fiche, type_experience, intitule, date_debut, date_fin, id_organisation) '
                  'VALUES(?,?,?,?,?,?) ON CONFLICT(id_fiche) DO UPDATE SET type_experience=excluded.type_experience, '
                  'intitule=excluded.intitule, date_debut=excluded.date_debut, date_fin=excluded.date_fin, '
                  'id_organisation=excluded.id_organisation',
                  (idf, e.get('type'), e.get('intitule'), e.get('debut'), e.get('fin'),
                   _id(c, 'organisation', 'id_organisation', e.get('organisation'), 'organisation')))
    except sqlite3.IntegrityError:
        raise Invalide("type d'expérience invalide")
    return idf


def ecrire_groupe(c, g: dict, ordre: int | None = None, parent: bool = True) -> int:
    ordre = _ordre_de(c, g.get('slug'), 'groupe') if ordre is None else ordre
    idf = _fiche(c, 'groupe', g, ordre)
    org = _id(c, 'organisation', 'id_organisation', g['organisation'], 'organisation') if g.get('organisation') else None
    try:
        # filtre : libellé court du filtre de la page Projets (vide : le groupe n'en est pas un)
        filtre = (g.get('filtre') or '').strip() or None
        c.execute('INSERT INTO groupe(id_fiche, type_groupe, date_debut, date_fin, id_organisation, filtre) VALUES(?,?,?,?,?,?) '
                  'ON CONFLICT(id_fiche) DO UPDATE SET type_groupe=excluded.type_groupe, date_debut=excluded.date_debut, '
                  'date_fin=excluded.date_fin, id_organisation=excluded.id_organisation, filtre=excluded.filtre',
                  (idf, g.get('type'), g.get('debut'), g.get('fin'), org, filtre))
    except sqlite3.IntegrityError:
        raise Invalide('type de groupe invalide')
    c.execute('DELETE FROM regle WHERE id_groupe=?', (idf,))
    for r in g.get('regles') or []:
        c.execute('INSERT INTO regle(champ, operateur, valeur, id_groupe) VALUES(?,?,?,?)',
                  (r['champ'], r['operateur'], r['valeur'], idf))
    if parent:
        c.execute('UPDATE groupe SET id_parent=? WHERE id_fiche=?',
                  (_id_fiche(c, g['parent'], 'groupe') if g.get('parent') else None, idf))
    return idf


ECRIRE = {'projet': ecrire_projet, 'passion': ecrire_passion, 'experience': ecrire_experience, 'groupe': ecrire_groupe}


def ecrire_moi(c, moi: dict):
    r = c.execute('SELECT id_personne FROM personne WHERE est_moi=1').fetchone()
    valeurs = (moi.get('prenom'), moi.get('nom'), moi.get('bio'), moi.get('photo'))
    if not moi.get('prenom'):
        raise Invalide('le prénom est obligatoire')
    if r:
        idp = r[0]
        c.execute('UPDATE personne SET prenom=?, nom=?, bio=?, photo=? WHERE id_personne=?', (*valeurs, idp))
        c.execute('DELETE FROM lien WHERE id_personne=?', (idp,))
    else:
        idp = c.execute("INSERT INTO personne(slug, prenom, nom, bio, photo, est_moi) VALUES('moi',?,?,?,?,1)", valeurs).lastrowid
    _liens(c, moi.get('liens'), id_personne=idp)
    fixer_reglage(c, 'profil', {k: moi.get(k) for k in ('titre', 'ville', 'disponibilite')})


def ecrire_personnes(c, personnes: list[dict]):
    garder = set()
    for x in personnes:
        if not x.get('id') or not x.get('prenom') or x['id'] == 'moi':
            raise Invalide('chaque personne a un identifiant et un prénom')
        r = c.execute('SELECT id_personne FROM personne WHERE slug=?', (x['id'],)).fetchone()
        if r:
            idp = r[0]
            c.execute('UPDATE personne SET prenom=?, nom=? WHERE id_personne=?', (x['prenom'], x.get('nom'), idp))
            c.execute('DELETE FROM lien WHERE id_personne=?', (idp,))
        else:
            idp = c.execute('INSERT INTO personne(slug, prenom, nom) VALUES(?,?,?)', (x['id'], x['prenom'], x.get('nom'))).lastrowid
        _liens(c, x.get('liens'), id_personne=idp)
        garder.add(idp)
    for r in c.execute('SELECT id_personne, prenom FROM personne WHERE est_moi=0').fetchall():
        if r[0] not in garder:
            if c.execute('SELECT 1 FROM participer WHERE id_personne=?', (r[0],)).fetchone():
                raise Invalide(f'{r[1]} participe encore à un projet')
            c.execute('DELETE FROM personne WHERE id_personne=?', (r[0],))


def ecrire_organisations(c, organisations: list[dict]):
    garder = set()
    for o in organisations:
        if not o.get('id') or not o.get('nom'):
            raise Invalide('chaque organisation a un identifiant et un nom')
        c.execute('INSERT INTO organisation(slug, nom, ville, pays) VALUES(?,?,?,?) ON CONFLICT(slug) DO UPDATE SET '
                  'nom=excluded.nom, ville=excluded.ville, pays=excluded.pays', (o['id'], o['nom'], o.get('ville'), o.get('pays')))
        garder.add(o['id'])
    for r in c.execute('SELECT id_organisation, slug, nom FROM organisation').fetchall():
        if r['slug'] not in garder:
            try:
                c.execute('DELETE FROM organisation WHERE id_organisation=?', (r[0],))
            except sqlite3.IntegrityError:
                raise Invalide(f'« {r["nom"]} » est encore utilisée par une expérience')


def ecrire_tags(c, categories: list[str], tags: list[dict]):
    for cat in categories:
        c.execute('INSERT OR IGNORE INTO categorie_tag(libelle) VALUES(?)', (cat,))
    garder = set()
    for t in tags:
        if not t.get('slug') or not t.get('libelle'):
            raise Invalide('chaque tag a un slug et un libellé')
        idc = c.execute('SELECT id_categorie FROM categorie_tag WHERE libelle=?', (t.get('categorie'),)).fetchone()
        if not idc:
            raise Invalide(f'catégorie inconnue : « {t.get("categorie")} »')
        c.execute('INSERT INTO tag(slug, libelle, id_categorie) VALUES(?,?,?) ON CONFLICT(slug) DO UPDATE SET '
                  'libelle=excluded.libelle, id_categorie=excluded.id_categorie', (t['slug'], t['libelle'], idc[0]))
        garder.add(t['slug'])
    for r in c.execute('SELECT id_tag, slug FROM tag').fetchall():
        if r['slug'] not in garder:
            c.execute('DELETE FROM tag WHERE id_tag=?', (r[0],))


# --- import complet --------------------------------------------------------------------------

def importer(c, d: dict):
    """Remplace tout le contenu de la base par celui d'un contenu.json."""
    with transaction(c):
        # la personne « moi » reste : ses passkeys et sessions y sont rattachées
        for t in ('fiche', 'lien', 'personne WHERE est_moi=0', 'organisation', 'tag', 'categorie_tag', 'type_lien'):
            c.execute(f'DELETE FROM {t}')
        c.execute("DELETE FROM reglage WHERE cle IN ('profil','onglets')")
        if 'cv_reglages' in d:
            fixer_reglage(c, 'cv', d['cv_reglages'])
        c.execute('DELETE FROM selection')
        ecrire_organisations(c, d.get('organisations', []))
        ecrire_moi(c, d['moi'])
        ecrire_personnes(c, d.get('personnes', []))
        ecrire_tags(c, d.get('categories_tags', []), d.get('tags', []))
        for i, g in enumerate(d.get('groupes', [])):
            ecrire_groupe(c, g, i, parent=False)
        for g in d.get('groupes', []):
            if g.get('parent'):
                c.execute('UPDATE groupe SET id_parent=? WHERE id_fiche=?', (_id_fiche(c, g['parent'], 'groupe'), _id_fiche(c, g['slug'])))
        for i, e in enumerate(d.get('experiences', [])):
            ecrire_experience(c, e, i)
        for i, x in enumerate(d.get('passions', [])):
            ecrire_passion(c, x, i)
        for i, p in enumerate(d.get('projets', [])):
            ecrire_projet(c, p, i, relations=False)
        for p in d.get('projets', []):
            ecrire_relations(c, _id_fiche(c, p['slug']), p.get('relations'))
        fixer_reglage(c, 'onglets', d.get('onglets', ['accueil', 'projets', 'parcours', 'passions', 'contact']))
        if 'traductions' in d:
            c.execute('DELETE FROM traduction')
            c.executemany('INSERT OR REPLACE INTO traduction(source, en, lieu) VALUES (?,?,?)',
                          [(t['source'], t['en'], t.get('lieu')) for t in d['traductions']])
        for sel in d.get('selections', []) if 'cv_reglages' in d else []:  # sauvegarde complète seulement
            ids = c.execute('INSERT INTO selection(jeton, titre, message, expire_le, active) VALUES (?,?,?,?,?)',
                            (sel['jeton'], sel['titre'], sel.get('message') or None, sel.get('expire_le'), int(sel.get('active', True)))).lastrowid
            for i, slug in enumerate(sel.get('fiches', [])):
                f = c.execute('SELECT id_fiche FROM fiche WHERE slug=?', (slug,)).fetchone()
                if f:
                    c.execute('INSERT OR IGNORE INTO selectionner VALUES (?,?,?)', (ids, f[0], i))


# --- lecture / export -------------------------------------------------------------------------

def lire_projet(c, idf) -> dict:
    r = c.execute('SELECT * FROM fiche JOIN projet USING(id_fiche) WHERE id_fiche=?', (idf,)).fetchone()
    p = _lire_fiche(r)
    p.update({'debut': r['date_debut'], 'fin': r['date_fin'], 'statut': r['statut'], 'mise_en_avant': r['mise_en_avant'],
              'visibilite': r['visibilite'], 'couleur': r['couleur'], 'integrable': bool(r['integrable']),
              'capture_auto': bool(r['capture_auto'])})
    for k in ('sous_titre', 'plateforme', 'apercu'):
        if r[k] is not None:
            p[k] = r[k]
    p['groupes'] = [x[0] for x in c.execute('SELECT f.slug FROM contenir JOIN fiche f ON f.id_fiche=id_groupe '
                                            'WHERE contenir.id_fiche=? ORDER BY contenir.ordre', (idf,))]
    p['tags'] = [x[0] for x in c.execute('SELECT t.slug FROM etiqueter e JOIN tag t USING(id_tag) WHERE e.id_fiche=? '
                                         'ORDER BY e.rowid', (idf,))]
    p['participants'] = [{'personne': x['slug'], 'role': x['role']} for x in c.execute(
        'SELECT p.slug, role FROM participer JOIN personne p USING(id_personne) WHERE id_projet=? ORDER BY ordre', (idf,))]
    rel = [{'type': x['type_relation'], 'cible': x['slug']} for x in c.execute(
        'SELECT type_relation, f.slug FROM relier JOIN fiche f ON f.id_fiche=id_cible WHERE id_source=? ORDER BY relier.rowid', (idf,))]
    if rel:
        p['relations'] = rel
    p['liens'] = _lire_liens(c, id_fiche=idf)
    p['resultats'] = [{'libelle': x['libelle'], 'valeur': x['valeur']} for x in c.execute(
        'SELECT libelle, valeur FROM resultat WHERE id_fiche=? ORDER BY id_resultat', (idf,))]
    j = [{'date': x['date_entree'], 'texte': x['titre']} for x in c.execute(
        'SELECT date_entree, titre FROM entree_journal WHERE id_fiche=? ORDER BY id_entree', (idf,))]
    if j:
        p['journal'] = j
    p['blocs'] = _lire_blocs(c, idf)
    return p


def lire_passion(c, idf) -> dict:
    r = c.execute('SELECT * FROM fiche JOIN passion USING(id_fiche) WHERE id_fiche=?', (idf,)).fetchone()
    x = _lire_fiche(r)
    x['visibilite'] = r['visibilite']
    if r['depuis']:
        x['depuis'] = r['depuis']
    x['blocs'] = _lire_blocs(c, idf)
    return x


def lire_experience(c, idf) -> dict:
    r = c.execute('SELECT f.*, e.*, o.slug AS org FROM fiche f JOIN experience e USING(id_fiche) '
                  'JOIN organisation o USING(id_organisation) WHERE f.id_fiche=?', (idf,)).fetchone()
    e = {'slug': r['slug'], 'type': r['type_experience'], 'intitule': r['intitule'], 'organisation': r['org'],
         'debut': r['date_debut'], 'fin': r['date_fin'], 'visibilite': r['visibilite']}
    if r['accroche'] is not None:
        e['accroche'] = r['accroche']
    return e


def lire_groupe(c, idf) -> dict:
    r = c.execute('SELECT f.*, g.*, o.slug AS org, pf.slug AS parent_slug FROM fiche f JOIN groupe g USING(id_fiche) '
                  'LEFT JOIN organisation o ON o.id_organisation=g.id_organisation '
                  'LEFT JOIN fiche pf ON pf.id_fiche=g.id_parent WHERE f.id_fiche=?', (idf,)).fetchone()
    g = _lire_fiche(r)
    g.update({'type': r['type_groupe'], 'parent': r['parent_slug'], 'visibilite': r['visibilite']})
    if r['filtre']:
        g['filtre'] = r['filtre']
    for k, col in (('organisation', 'org'), ('debut', 'date_debut'), ('fin', 'date_fin')):
        if r[col] is not None or k in ('debut', 'fin') and r['type_groupe'] in ('formation', 'etablissement'):
            g[k] = r[col]
    regles = [dict(champ=x['champ'], operateur=x['operateur'], valeur=x['valeur'])
              for x in c.execute('SELECT * FROM regle WHERE id_groupe=? ORDER BY id_regle', (idf,))]
    if regles:
        g['regles'] = regles
    return g


LIRE = {'projet': lire_projet, 'passion': lire_passion, 'experience': lire_experience, 'groupe': lire_groupe}


def lire(c, slug) -> tuple[str, dict]:
    r = c.execute('SELECT id_fiche, type_fiche FROM fiche WHERE slug=?', (slug,)).fetchone()
    if not r:
        raise KeyError(slug)
    return r['type_fiche'], LIRE[r['type_fiche']](c, r['id_fiche'])


def lire_moi(c) -> dict:
    r = c.execute('SELECT * FROM personne WHERE est_moi=1').fetchone()
    profil = reglage(c, 'profil', {})
    return {'prenom': r['prenom'], 'nom': r['nom'], 'titre': profil.get('titre'), 'ville': profil.get('ville'),
            'bio': r['bio'], 'photo': r['photo'], 'disponibilite': profil.get('disponibilite'),
            'liens': _lire_liens(c, id_personne=r['id_personne'])}


def lire_personnes(c):
    sortie = []
    for r in c.execute('SELECT * FROM personne WHERE est_moi=0 ORDER BY id_personne').fetchall():
        x = {'id': r['slug'], 'prenom': r['prenom'], 'liens': _lire_liens(c, id_personne=r['id_personne'])}
        if r['nom']:
            x['nom'] = r['nom']
        sortie.append(x)
    return sortie


def lire_organisations(c):
    return [{'id': r['slug'], 'nom': r['nom'], 'ville': r['ville'], 'pays': r['pays']}
            for r in c.execute('SELECT * FROM organisation ORDER BY id_organisation')]


def lire_tags(c):
    cats = [r[0] for r in c.execute('SELECT libelle FROM categorie_tag ORDER BY id_categorie')]
    tags = [{'slug': r['slug'], 'libelle': r['libelle'], 'categorie': r['cat']} for r in c.execute(
        'SELECT t.slug, t.libelle, c.libelle AS cat FROM tag t JOIN categorie_tag c USING(id_categorie) ORDER BY id_tag')]
    return cats, tags


def _toutes(c, type_fiche, publiques_seulement):
    filtre = " AND visibilite='publique'" if publiques_seulement else ''
    return [LIRE[type_fiche](c, r[0]) for r in c.execute(
        f'SELECT id_fiche FROM fiche WHERE type_fiche=?{filtre} ORDER BY ordre, id_fiche', (type_fiche,))]


def exporter(c, publiques_seulement: bool = True) -> dict:
    """Le contenu au format de data/contenu.json. Pour le site : seulement les fiches publiques,
    sans notes privées."""
    cats, tags = lire_tags(c)
    d = {
        '_lisez_moi': LISEZ_MOI,
        'moi': lire_moi(c),
        'personnes': lire_personnes(c),
        'organisations': lire_organisations(c),
        'experiences': _toutes(c, 'experience', publiques_seulement),
        'categories_tags': cats,
        'tags': tags,
        'groupes': _toutes(c, 'groupe', publiques_seulement),
        'projets': _toutes(c, 'projet', publiques_seulement),
        'passions': _toutes(c, 'passion', publiques_seulement),
        'onglets': reglage(c, 'onglets', []),
    }
    if publiques_seulement:
        visibles = {x['slug'] for k in ('groupes', 'projets', 'passions', 'experiences') for x in d[k]}
        for k in ('groupes', 'projets', 'passions', 'experiences'):
            for x in d[k]:
                x.pop('visibilite', None)
                x.pop('_note', None)
                x.pop('_verifier', None)
                if 'groupes' in x:
                    x['groupes'] = [g for g in x['groupes'] if g in visibles]
                if 'relations' in x:
                    x['relations'] = [r for r in x['relations'] if r['cible'] in visibles]
    from . import cv
    d['cv'] = cv.construire(d, reglage(c, 'cv', {}))
    d['cv']['fichier'] = cv.nom_fichier(d['cv'])
    from . import selections
    if publiques_seulement:  # pages /s/<jeton> : sélections actives, fiches publiques seulement
        d['selections'] = selections.pour_le_site(c, {p['slug'] for p in d['projets']})
    else:  # sauvegarde complète : les réglages du CV et les sélections voyagent avec
        d['cv_reglages'] = reglage(c, 'cv', {})
        d['selections'] = selections.lire(c)
        d['traductions'] = [dict(r) for r in c.execute('SELECT source, en, lieu FROM traduction ORDER BY source')]
    return d


def ecrire(c, type_fiche: str, donnees: dict) -> int:
    """Enregistre une fiche et garde une révision (RG9)."""
    if type_fiche not in ECRIRE:
        raise Invalide('type de fiche inconnu')
    with transaction(c):
        idf = ECRIRE[type_fiche](c, donnees)
        instantane = LIRE[type_fiche](c, idf)
        c.execute('INSERT INTO revision(instantane, id_fiche) VALUES(?,?)', (json.dumps(instantane, ensure_ascii=False), idf))
    return idf
