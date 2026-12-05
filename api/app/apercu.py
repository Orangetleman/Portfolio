"""Aperçu en direct : le site construit avec la fiche en cours d'édition, sans rien publier.

Le site est construit avec le préfixe /apercu (variable BASE_SITE) dans un dossier à part, puis
servi par l'admin derrière la connexion. Les demandes qui arrivent pendant une construction sont
regroupées : seule la plus récente est construite ensuite.
"""
from __future__ import annotations

import json
import os
import subprocess
import threading
from pathlib import Path

from . import config, donnees
from .base import base

DOSSIER = Path(os.environ.get('PORTFOLIO_APERCU', config.VERSIONS.parent / 'apercu-site'))
CLES = {'projet': 'projets', 'passion': 'passions', 'experience': 'experiences', 'groupe': 'groupes'}

construction = threading.Lock()  # une seule construction Astro à la fois (aperçu ou publication)
_etat = threading.Condition()
_demande: dict | None = None
_numero = 0        # dernière demande reçue
_fait = 0          # dernière demande construite
_erreur: str | None = None
_travaille = False


def _contenu(demande: dict) -> dict:
    """Tout le contenu (brouillons compris, sans notes privées), avec la fiche en cours d'édition."""
    d = donnees.exporter(base(), publiques_seulement=False)
    d.pop('cv_reglages', None)
    for k in CLES.values():
        for x in d[k]:
            x.pop('_note', None)
            x.pop('_verifier', None)
    if demande.get('type') in CLES and demande.get('donnees'):
        liste = d[CLES[demande['type']]]
        neuve = {k: v for k, v in demande['donnees'].items() if not k.startswith('_')}
        i = next((i for i, x in enumerate(liste) if x['slug'] == demande.get('slug')), None)
        if i is None:
            liste.insert(0, neuve)
        else:
            liste[i] = neuve
    return d


def _construire(demande: dict):
    fichier = DOSSIER.with_name('apercu-contenu.json')
    fichier.write_text(json.dumps(_contenu(demande), ensure_ascii=False), encoding='utf-8')
    with construction:
        r = subprocess.run(f'npm run build -- --outDir "{DOSSIER}"', shell=True, cwd=config.SOURCE_SITE, capture_output=True,
                           text=True, encoding='utf-8', errors='replace', timeout=300,
                           env={**os.environ, 'CONTENU_JSON': str(fichier), 'BASE_SITE': '/apercu', 'NO_COLOR': '1', 'FORCE_COLOR': '0'})
    if not (DOSSIER / 'index.html').exists() or 'Caught error' in (r.stdout or '') + (r.stderr or ''):
        lignes = [l for l in ((r.stdout or '') + (r.stderr or '')).splitlines() if 'error' in l.lower()]
        raise RuntimeError('\n'.join(lignes[-5:]) or 'la construction a échoué')


def _boucle():
    global _travaille, _fait, _erreur
    while True:
        with _etat:
            if _fait >= _numero:
                _travaille = False
                _etat.notify_all()
                return
            n, demande = _numero, _demande
        try:
            _construire(demande)
            err = None
        except Exception as e:  # noqa: BLE001
            err = str(e)[:800]
        with _etat:
            _fait, _erreur = n, err
            _etat.notify_all()


def demander(demande: dict, attendre: float = 120) -> dict:
    """Construit l'aperçu pour cette demande (ou une plus récente) et attend qu'il soit prêt."""
    global _demande, _numero, _travaille
    with _etat:
        _numero += 1
        n, _demande = _numero, demande
        if not _travaille:
            _travaille = True
            threading.Thread(target=_boucle, daemon=True).start()
        _etat.wait_for(lambda: _fait >= n, timeout=attendre)
        if _fait < n:
            return {'pret': False, 'erreur': 'Trop long : réessaie.'}
        return {'pret': _erreur is None, 'erreur': _erreur, 'remplace': _fait > n}


def fichier(chemin: str) -> Path | None:
    """Le fichier à servir pour /apercu/<chemin> (comme nginx : dossier → index.html)."""
    racine = DOSSIER.resolve()
    p = (racine / chemin.lstrip('/')).resolve()
    if racine not in p.parents and p != racine:
        return None
    if p.is_dir():
        p = p / 'index.html'
    elif not p.exists() and p.with_suffix('.html').exists():
        p = p.with_suffix('.html')
    return p if p.is_file() else None
