"""Version anglaise du site (/en).

Les traductions sont un dictionnaire de segments : un texte français → son anglais. À la
publication, l'export public est recopié en remplaçant chaque texte traduisible par son anglais
(un texte sans traduction reste en français), puis le site est construit une seconde fois sous /en.
Rien n'est dupliqué dans les fiches : réordonner des sections ou ajouter un projet ne casse
aucune traduction. Quand un texte français change, l'ancien anglais du même endroit est proposé
« à revoir » dans l'admin.
"""
from __future__ import annotations

import copy
import re

from fastapi import APIRouter, Depends, Request

from . import auth, donnees
from .base import base

routeur = APIRouter(prefix='/api/traductions', dependencies=[Depends(auth.exiger_session)])

# champs dont la valeur (texte) est traduite, où qu'ils soient
CHAMPS = {'titre', 'sous_titre', 'accroche', 'contenu', 'texte', 'legende', 'alt', 'role', 'intitule', 'libelle',
          'valeur', 'plateforme', 'bio', 'disponibilite', 'pays', 'message', 'auteur', 'poste', 'niveau', 'langue'}
# listes de textes traduites élément par élément
LISTES = {'qualites', 'interets', 'elements'}
SECTIONS = {'moi': 'Profil', 'projets': 'Projet', 'passions': 'Passion', 'experiences': 'Expérience', 'groupes': 'Groupe',
            'tags': 'Tags', 'organisations': 'Organisations', 'selections': 'Sélection', 'cv_reglages': 'CV'}
LETTRE = re.compile(r'[A-Za-zÀ-ÿ]')


def _traduisible(t) -> bool:
    if not isinstance(t, str) or not LETTRE.search(t):
        return False
    t = t.strip()
    return not (t.startswith(('http://', 'https://', '/medias/', 'mailto:', 'A_ECRIRE', 'A_FOURNIR')))


def _parcourir(x, lieu: str, champ: str | None, dans_bloc: bool, rendre):
    """Appelle rendre(texte, lieu) sur chaque texte traduisible ; remplace par la valeur rendue."""
    if isinstance(x, dict):
        return {k: (v if k in ('slug', 'type', 'id', 'cible', 'personne', 'organisation', 'parent', 'categorie', 'statut',
                                'mise_en_avant', 'apercu', 'couleur', 'affichage', 'jeton', 'url', 'image', 'media', 'photo', 'regles')
                    else _parcourir(v, f'{lieu}/{k}', k, dans_bloc or k == 'blocs', rendre)) for k, v in x.items()}
    if isinstance(x, list):
        # les tags d'un projet sont des identifiants ; ceux d'un élément de collection sont des mots
        if champ in ('tags', 'groupes', 'fiches', 'onglets') and not dans_bloc:
            return x
        return [_parcourir(v, f'{lieu}/{i}', champ if champ in LISTES or (champ == 'tags' and dans_bloc) else None, dans_bloc, rendre)
                for i, v in enumerate(x)]
    if isinstance(x, str) and (champ in CHAMPS or champ in LISTES or champ == 'tags') and _traduisible(x):
        return rendre(x, lieu)
    return x


def _morceaux(d: dict):
    """Les parties traduisibles de l'export, avec leur libellé de groupe pour l'admin."""
    for cle, nom in SECTIONS.items():
        if cle not in d:
            continue
        v = d[cle]
        if isinstance(v, list) and cle not in ('tags', 'organisations'):
            for x in v:
                yield f"{nom} · {x.get('titre') or x.get('intitule') or x.get('slug')}", f"{cle}/{x.get('slug') or x.get('jeton')}", x
        else:
            yield nom, cle, v


def segments(d: dict) -> list[dict]:
    vus, sortie = set(), []
    for groupe, racine, x in _morceaux(d):
        def noter(t, lieu, groupe=groupe):
            if t not in vus:
                vus.add(t)
                sortie.append({'source': t, 'groupe': groupe, 'lieu': lieu})
            return t
        _parcourir(x, racine, None, False, noter)
    return sortie


def dictionnaire(c) -> dict[str, str]:
    return {r[0]: r[1] for r in c.execute('SELECT source, en FROM traduction')}


def traduire(d: dict, dico: dict[str, str]) -> dict:
    """Une copie de l'export avec les textes traduits (les autres restent en français)."""
    sortie = copy.deepcopy(d)
    for cle in SECTIONS:
        if cle in sortie:
            sortie[cle] = _parcourir(sortie[cle], cle, None, False, lambda t, _l: dico.get(t, t))
    return sortie


def export_anglais(c, d: dict | None = None) -> dict:
    """L'export public, traduit, avec son CV anglais (pour le build /en)."""
    from . import cv
    d = d if d is not None else donnees.exporter(c)
    dico = dictionnaire(c)
    en = traduire({k: v for k, v in d.items() if k != 'cv'}, dico)
    reglages = traduire({'cv_reglages': _reglages_cv(c)}, dico)['cv_reglages']
    en['cv'] = cv.construire(en, reglages, langue='en')
    en['cv']['fichier'] = cv.nom_fichier(en['cv'], 'en')
    en['langue'] = 'en'
    return en


def _reglages_cv(c):
    from . import cv
    return {**cv.DEFAUT, **donnees.reglage(c, 'cv', {})}


def _a_traduire(c):
    d = donnees.exporter(c)
    d['cv_reglages'] = _reglages_cv(c)
    return segments(d)


def reste(c) -> int:
    dico = dictionnaire(c)
    return sum(1 for s in _a_traduire(c) if s['source'] not in dico)


@routeur.get('')
def lister():
    c = base()
    dico = dictionnaire(c)
    par_lieu = {r[0]: r[1] for r in c.execute('SELECT lieu, en FROM traduction WHERE lieu IS NOT NULL ORDER BY modifie_le')}
    anciennes = dict(c.execute('SELECT source, COUNT(*) FROM traduction_ancienne GROUP BY source').fetchall())
    sortie = []
    for s in _a_traduire(c):
        if s['source'] in dico:
            s.update(en=dico[s['source']], etat='ok')
        elif s['lieu'] in par_lieu:
            s.update(en='', proposition=par_lieu[s['lieu']], etat='a_revoir')
        else:
            s.update(en='', etat='manquant')
        s['versions'] = anciennes.get(s['source'], 0)
        sortie.append(s)
    return sortie


GARDER_VERSIONS = 15


@routeur.get('/versions')
def versions(source: str):
    """Les anglais précédents d'un texte, du plus récent au plus ancien."""
    return [{'en': r[0], 'quand': r[1]} for r in base().execute(
        'SELECT en, remplace_le FROM traduction_ancienne WHERE source=? ORDER BY id DESC', (source,))]


@routeur.put('')
async def enregistrer(request: Request):
    corps = await request.json()
    source, en = corps.get('source') or '', (corps.get('en') or '').strip()
    c = base()
    avant = c.execute('SELECT en FROM traduction WHERE source=?', (source,)).fetchone()
    avant = avant[0] if avant else ''
    if avant == en:
        return {'avant': avant}
    with donnees.transaction(c):
        if avant:  # rien ne se perd : l'ancien anglais part dans l'historique
            c.execute('INSERT INTO traduction_ancienne(source, en) VALUES (?,?)', (source, avant))
            c.execute('DELETE FROM traduction_ancienne WHERE source=? AND id NOT IN '
                      '(SELECT id FROM traduction_ancienne WHERE source=? ORDER BY id DESC LIMIT ?)', (source, source, GARDER_VERSIONS))
        if en:
            c.execute("INSERT INTO traduction(source, en, lieu, modifie_le) VALUES (?,?,?,datetime('now')) "
                      'ON CONFLICT(source) DO UPDATE SET en=excluded.en, lieu=excluded.lieu, modifie_le=excluded.modifie_le',
                      (source, en, corps.get('lieu')))
        else:
            c.execute('DELETE FROM traduction WHERE source=?', (source,))
        donnees.fixer_reglage(c, 'referentiels_modifies', c.execute("SELECT datetime('now')").fetchone()[0])
    return {'avant': avant}


@routeur.post('/lot')
async def enregistrer_lot(request: Request):
    """Plusieurs traductions d'un coup : [{source, en, lieu?}] (import, remplissage initial)."""
    c = base()
    with donnees.transaction(c):
        for x in await request.json():
            if x.get('source') and (x.get('en') or '').strip():
                c.execute("INSERT INTO traduction(source, en, lieu, modifie_le) VALUES (?,?,?,datetime('now')) "
                          'ON CONFLICT(source) DO UPDATE SET en=excluded.en, modifie_le=excluded.modifie_le',
                          (x['source'], x['en'].strip(), x.get('lieu')))
    return {'ok': True}
