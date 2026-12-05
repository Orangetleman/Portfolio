"""Fréquentation du site, sans cookie ni donnée personnelle conservée.

Chaque page vue envoie son chemin (et, à l'arrivée, le domaine d'où vient le visiteur). Pour compter
les visiteurs distincts d'une journée, l'adresse IP et le navigateur sont passés dans une empreinte
dont le sel est tiré au hasard chaque jour et n'existe qu'en mémoire : le lendemain, plus personne,
pas même l'admin, ne peut relier deux visites ni retrouver une adresse. Les robots et les
navigateurs qui demandent à ne pas être suivis (DNT, GPC) ne sont pas comptés.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import secrets

from fastapi import APIRouter, Depends, Request, Response

from . import auth
from .base import base

routeur = APIRouter()
GARDER_JOURS = 400
ROBOTS = re.compile(r'bot|crawl|spider|slurp|preview|fetch|monitor|headless|lighthouse|python|curl|wget|httpclient|java/|go-http', re.I)
MOBILE = re.compile(r'Mobi|Android|iPhone|iPad', re.I)
CHEMIN = re.compile(r'^/[\w\-./%]{0,180}$')
_sel = {'jour': None, 'valeur': b''}
_purge = {'jour': None}


def _empreinte(ip: str, agent: str) -> str:
    jour = dt.date.today().isoformat()
    if _sel['jour'] != jour:
        _sel.update(jour=jour, valeur=secrets.token_bytes(32))
    return hashlib.blake2b(f'{ip}|{agent}'.encode(), key=_sel['valeur'], digest_size=8).hexdigest()


@routeur.post('/api/visite', include_in_schema=False)
async def visite(request: Request):
    h = request.headers
    agent = h.get('user-agent', '')
    if not agent or ROBOTS.search(agent) or h.get('dnt') == '1' or h.get('sec-gpc') == '1':
        return Response(status_code=204)
    try:
        corps = json.loads((await request.body())[:1000] or b'{}')
        chemin = str(corps.get('c', ''))
        referent = str(corps.get('r') or '').lower()[:80] or None
    except (ValueError, AttributeError):
        return Response(status_code=204)
    if not CHEMIN.match(chemin):
        return Response(status_code=204)
    chemin = chemin.rstrip('/') or '/'
    if referent and not re.fullmatch(r'[a-z0-9.-]+', referent):
        referent = None
    # derrière le tunnel Cloudflare, nginx transmet l'adresse du visiteur dans X-Visiteur
    ip = h.get('x-visiteur') or (request.client.host if request.client else '')
    c = base()
    selection = None
    if chemin.startswith('/s/'):
        r = c.execute('SELECT id_selection FROM selection WHERE jeton=?', (chemin[3:].split('/')[0],)).fetchone()
        selection = r[0] if r else None
    with c:
        c.execute('INSERT INTO visite (chemin, referent, id_selection, visiteur, appareil) VALUES (?,?,?,?,?)',
                  (chemin, referent, selection, _empreinte(ip, agent), 'mobile' if MOBILE.search(agent) else 'ordinateur'))
        if _purge['jour'] != dt.date.today():
            _purge['jour'] = dt.date.today()
            c.execute("DELETE FROM visite WHERE horodatage < datetime('now', ?)", (f'-{GARDER_JOURS} days',))
    return Response(status_code=204)


@routeur.get('/api/frequentation', dependencies=[Depends(auth.exiger_session)])
def frequentation(jours: int = 30):
    jours = max(1, min(jours, GARDER_JOURS))
    c = base()
    depuis = f'-{jours - 1} days'
    filtre = "date(horodatage) >= date('now', ?)"
    par_jour = {r[0]: {'jour': r[0], 'vues': r[1], 'visiteurs': r[2]} for r in c.execute(
        f'SELECT date(horodatage), COUNT(*), COUNT(DISTINCT visiteur) FROM visite WHERE {filtre} GROUP BY 1', (depuis,))}
    aujourd_hui = dt.date.today()
    serie = [par_jour.get(j, {'jour': j, 'vues': 0, 'visiteurs': 0})
             for j in ((aujourd_hui - dt.timedelta(days=i)).isoformat() for i in range(jours - 1, -1, -1))]
    # un même visiteur n'est reconnaissable que dans sa journée : on additionne les visiteurs par jour
    total = c.execute(f'SELECT COUNT(*) FROM visite WHERE {filtre}', (depuis,)).fetchone()[0]

    def top(col, n=8):
        return [{'nom': r[0], 'vues': r[1]} for r in c.execute(
            f'SELECT {col}, COUNT(*) FROM visite WHERE {filtre} AND {col} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT {n}', (depuis,))]
    selections = [{'titre': r[0], 'jeton': r[1], 'ouvertures': r[2], 'derniere': r[3]} for r in c.execute(
        'SELECT s.titre, s.jeton, COUNT(v.id_visite), MAX(v.horodatage) FROM selection s '
        'LEFT JOIN visite v USING(id_selection) GROUP BY s.id_selection ORDER BY 4 DESC')]
    return {'jours': jours, 'serie': serie, 'vues': total, 'visiteurs': sum(x['visiteurs'] for x in serie),
            'pages': top('chemin'), 'referents': top('referent'), 'appareils': top('appareil', 2), 'selections': selections}
