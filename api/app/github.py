"""Dépôts GitHub publics qui n'ont pas encore de fiche projet.

Le compte est celui du lien GitHub du profil. La liste vient de l'API publique de GitHub (sans
jeton : 60 appels par heure, d'où le cache d'une demi-heure) ; un dépôt est « connu » dès qu'une
fiche a un lien vers lui, ou qu'il a été ignoré depuis le Bureau.
"""
from __future__ import annotations

import json
import re
import time
import urllib.request

from fastapi import APIRouter, Depends, Request

from . import auth, donnees
from .base import base

routeur = APIRouter(prefix='/api/github', dependencies=[Depends(auth.exiger_session)])
DUREE_CACHE = 1800
_cache: dict = {'compte': None, 'quand': 0.0, 'depots': []}


def _compte(c) -> str | None:
    for lien in donnees.lire_moi(c).get('liens', []):
        m = re.match(r'https?://(?:www\.)?github\.com/([\w-]+)/?$', lien.get('url', ''))
        if m:
            return m.group(1)
    return None


def _depots(compte: str) -> list[dict]:
    if _cache['compte'] == compte and time.time() - _cache['quand'] < DUREE_CACHE:
        return _cache['depots']
    req = urllib.request.Request(f'https://api.github.com/users/{compte}/repos?per_page=100&sort=pushed',
                                 headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'portfolio-admin'})
    with urllib.request.urlopen(req, timeout=10) as r:
        brut = json.load(r)
    depots = [{'nom': x['name'], 'url': x['html_url'], 'description': x.get('description') or '',
               'langage': x.get('language'), 'cree_le': (x.get('created_at') or '')[:10], 'maj': (x.get('pushed_at') or '')[:10],
               'etoiles': x.get('stargazers_count', 0), 'fork': x.get('fork', False), 'site': x.get('homepage') or ''}
              for x in brut]
    _cache.update(compte=compte, quand=time.time(), depots=depots)
    return depots


@routeur.get('')
def nouveaux():
    c = base()
    compte = _compte(c)
    if not compte:
        return {'compte': None, 'depots': []}
    try:
        depots = _depots(compte)
    except Exception as e:  # noqa: BLE001 — GitHub injoignable ou limite atteinte : le Bureau l'affiche
        return {'compte': compte, 'depots': [], 'erreur': str(e)[:200]}
    liens = [r[0].lower().rstrip('/') for r in c.execute('SELECT url FROM lien WHERE id_fiche IS NOT NULL')]
    ignores = set(donnees.reglage(c, 'github_ignores', []))

    def connus(d):  # un lien vers le dépôt (ou une de ses pages), ou vers son site
        cibles = [u.lower().rstrip('/') for u in (d['url'], d['site']) if u]
        return d['nom'] in ignores or any(l == u or l.startswith(u + '/') for l in liens for u in cibles)
    return {'compte': compte, 'depots': [d for d in depots if not d['fork'] and not connus(d) and d['nom'].lower() != compte.lower()]}


@routeur.post('/ignorer')
async def ignorer(request: Request):
    nom = (await request.json()).get('nom')
    c = base()
    ignores = donnees.reglage(c, 'github_ignores', [])
    if nom and nom not in ignores:
        donnees.fixer_reglage(c, 'github_ignores', [*ignores, nom])
    return {'ok': True}
