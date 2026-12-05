"""Sélections partagées : quelques projets choisis pour un recruteur ou une candidature.

Chacune devient à la publication une page /s/<jeton> du site, absente des menus et des moteurs
de recherche (noindex). Une fois la date d'expiration passée, la page est retirée du site en
ligne dans l'heure, sans attendre la publication suivante.
"""
from __future__ import annotations

import datetime as dt
import secrets
import shutil
import threading
import time

from fastapi import APIRouter, Depends, HTTPException, Request

from . import auth, config, donnees
from .base import base

routeur = APIRouter(prefix='/api/selections', dependencies=[Depends(auth.exiger_session)])


def _aujourd_hui():
    return dt.date.today().isoformat()


def lire(c, actives_seulement: bool = False) -> list[dict]:
    sortie = []
    for r in c.execute('SELECT id_selection, jeton, titre, message, expire_le, active FROM selection ORDER BY id_selection DESC'):
        s = {'id': r[0], 'jeton': r[1], 'titre': r[2], 'message': r[3] or '', 'expire_le': r[4], 'active': bool(r[5])}
        s['fiches'] = [x[0] for x in c.execute(
            'SELECT f.slug FROM selectionner s JOIN fiche f USING(id_fiche) WHERE s.id_selection=? ORDER BY s.ordre', (r[0],))]
        sortie.append(s)
    if actives_seulement:
        sortie = [s for s in sortie if s['active'] and not (s['expire_le'] and s['expire_le'] < _aujourd_hui())]
    return sortie


def pour_le_site(c, publiques: set[str]) -> list[dict]:
    """Les sélections à construire : actives, non expirées, réduites aux fiches publiques."""
    return [{'jeton': s['jeton'], 'titre': s['titre'], 'message': s['message'], 'expire_le': s['expire_le'],
             'fiches': [f for f in s['fiches'] if f in publiques]} for s in lire(c, actives_seulement=True)]


def _ecrire(c, ids: int | None, corps: dict) -> int:
    titre = (corps.get('titre') or '').strip()
    if not titre:
        raise HTTPException(422, 'Donne un titre à la sélection.')
    expire = corps.get('expire_le') or None
    if expire:
        try:
            dt.date.fromisoformat(expire)
        except ValueError:
            raise HTTPException(422, 'Date d\'expiration illisible.') from None
    with donnees.transaction(c):
        if ids is None:
            ids = c.execute('INSERT INTO selection(jeton, titre, message, expire_le, active) VALUES (?,?,?,?,?)',
                            (secrets.token_urlsafe(9), titre, corps.get('message') or None, expire, int(corps.get('active', True)))).lastrowid
        else:
            if not c.execute('UPDATE selection SET titre=?, message=?, expire_le=?, active=? WHERE id_selection=?',
                             (titre, corps.get('message') or None, expire, int(corps.get('active', True)), ids)).rowcount:
                raise HTTPException(404, 'Sélection introuvable.')
            c.execute('DELETE FROM selectionner WHERE id_selection=?', (ids,))
        for i, slug in enumerate(corps.get('fiches') or []):
            r = c.execute('SELECT id_fiche FROM fiche WHERE slug=?', (slug,)).fetchone()
            if r:
                c.execute('INSERT OR IGNORE INTO selectionner(id_selection, id_fiche, ordre) VALUES (?,?,?)', (ids, r[0], i))
        donnees.fixer_reglage(c, 'referentiels_modifies', c.execute("SELECT datetime('now')").fetchone()[0])
    if not corps.get('active', True) or (expire and expire < _aujourd_hui()):
        _retirer(c.execute('SELECT jeton FROM selection WHERE id_selection=?', (ids,)).fetchone()[0])
    return ids


@routeur.get('')
def lister():
    c = base()
    s = lire(c)
    ouvertures = dict(c.execute('SELECT id_selection, COUNT(*) FROM visite WHERE id_selection IS NOT NULL GROUP BY 1').fetchall())
    for x in s:
        x['ouvertures'] = ouvertures.get(x['id'], 0)
        x['expiree'] = bool(x['expire_le'] and x['expire_le'] < _aujourd_hui())
    return s


@routeur.post('')
async def creer(request: Request):
    return {'id': _ecrire(base(), None, await request.json())}


@routeur.put('/{ids}')
async def modifier(ids: int, request: Request):
    return {'id': _ecrire(base(), ids, await request.json())}


@routeur.delete('/{ids}')
def supprimer(ids: int):
    c = base()
    r = c.execute('SELECT jeton FROM selection WHERE id_selection=?', (ids,)).fetchone()
    if r:
        c.execute('DELETE FROM selection WHERE id_selection=?', (ids,))
        _retirer(r[0])
    return {'ok': True}


def _retirer(jeton: str):
    """Retire la page de la version en ligne (elle ne sera pas reconstruite à la publication suivante)."""
    dossier = config.ACTUEL / 's' / jeton
    if jeton and dossier.is_dir():
        shutil.rmtree(dossier, ignore_errors=True)


def menage():
    c = base()
    for (jeton,) in c.execute('SELECT jeton FROM selection WHERE active=0 OR expire_le < ?', (_aujourd_hui(),)).fetchall():
        _retirer(jeton)


def demarrer_menage():
    def boucle():
        while True:
            try:
                menage()
            except Exception:  # noqa: BLE001 — le ménage réessaiera dans une heure
                pass
            time.sleep(3600)
    threading.Thread(target=boucle, daemon=True, name='menage-selections').start()
