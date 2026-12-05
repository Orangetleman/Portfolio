"""« Publier » : exporter la base, construire le site, puis basculer le lien « actuel ».

Le build part dans un nouveau dossier de versions/ ; le site en ligne ne change qu'au moment où
le lien bascule, et un build raté ne le touche jamais.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
from datetime import datetime

from . import apercu, config, cv, donnees, traduction
from .base import base

_verrou = threading.Lock()


def en_cours() -> bool:
    return _verrou.locked()


def lancer() -> int:
    """Démarre une publication en arrière-plan ; renvoie son numéro."""
    if not _verrou.acquire(blocking=False):
        raise RuntimeError('Une publication est déjà en cours.')
    c = base()
    idp = c.execute('INSERT INTO publication DEFAULT VALUES').lastrowid
    threading.Thread(target=_publier, args=(idp,), daemon=True).start()
    return idp


def _publier(idp: int):
    c = base()
    journal: list[str] = []
    version = datetime.now().strftime('%Y-%m-%d_%H%M%S')
    debut = c.execute('SELECT debut FROM publication WHERE id_publication=?', (idp,)).fetchone()[0]
    try:
        config.VERSIONS.mkdir(parents=True, exist_ok=True)
        contenu = config.VERSIONS.parent / 'contenu-publie.json'
        export = donnees.exporter(c)
        contenu.write_text(json.dumps(export, ensure_ascii=False, indent=2), encoding='utf-8')
        anglais = config.VERSIONS.parent / 'contenu-publie-en.json'
        export_en = traduction.export_anglais(c, export)
        anglais.write_text(json.dumps(export_en, ensure_ascii=False, indent=2), encoding='utf-8')
        dist = config.SOURCE_SITE / 'dist'
        shutil.rmtree(dist, ignore_errors=True)
        with apercu.construction:
            r = subprocess.run('npm run build', shell=True, cwd=config.SOURCE_SITE, capture_output=True, text=True, encoding='utf-8', errors='replace',
                               env={**os.environ, 'CONTENU_JSON': str(contenu), 'NO_COLOR': '1', 'FORCE_COLOR': '0'}, timeout=900)
            journal.append((r.stdout or '')[-3000:] + (r.stderr or '')[-2000:])
            # version anglaise : le même site sous /en, construit avec le contenu traduit
            r = subprocess.run(f'npx astro build --outDir "{dist / "en"}"', shell=True, cwd=config.SOURCE_SITE, capture_output=True,
                               text=True, encoding='utf-8', errors='replace', timeout=900,
                               env={**os.environ, 'CONTENU_JSON': str(anglais), 'BASE_SITE': '/en', 'LANGUE': 'en',
                                    'NO_COLOR': '1', 'FORCE_COLOR': '0'})
            journal.append('--- en ---\n' + (r.stdout or '')[-1500:] + (r.stderr or '')[-1500:])
        # sous Windows, Node peut planter en quittant alors que le build a réussi : on juge sur le résultat
        if not all((dist / f).exists() for f in ('index.html', '404.html', 'en/index.html')):
            raise RuntimeError('le build n\'a pas produit le site')
        cible = config.VERSIONS / version
        shutil.copytree(dist, cible)
        (cible / export['cv']['fichier']).write_bytes(cv.pdf(export['cv']))
        pdf_en = cv.pdf(export_en['cv'])
        # la page /en/cv le cherche sous /en ; la copie à la racine garde une adresse courte
        for dossier in (cible, cible / 'en'):
            (dossier / export_en['cv']['fichier']).write_bytes(pdf_en)
        # seuls les médias utilisés par le contenu publié sortent ; liens durs : pas de copie en double
        (cible / 'medias').mkdir(exist_ok=True)
        texte = contenu.read_text(encoding='utf-8')
        for nom in sorted(set(re.findall(r'/medias/([0-9a-f]{16}\.[a-z0-9]+)', texte))):
            source = config.MEDIAS / nom
            if source.is_file():
                try:
                    os.link(source, cible / 'medias' / nom)
                except OSError:
                    shutil.copy2(source, cible / 'medias' / nom)
        tmp = config.ACTUEL.with_name(config.ACTUEL.name + '.tmp')
        if tmp.is_symlink() or tmp.exists():
            tmp.unlink()
        os.symlink(cible, tmp, target_is_directory=True)
        os.replace(tmp, config.ACTUEL)
        for vieux in sorted(p for p in config.VERSIONS.iterdir() if p.is_dir())[:-config.GARDER]:
            shutil.rmtree(vieux, ignore_errors=True)
        donnees.fixer_reglage(c, 'derniere_publication', debut)
        statut = 'reussie'
    except Exception as e:  # noqa: BLE001 — tout échec est rapporté dans l'admin
        journal.append(f'ÉCHEC : {e}')
        if version:
            shutil.rmtree(config.VERSIONS / version, ignore_errors=True)
        statut, version = 'ratee', None
    finally:
        c.execute("UPDATE publication SET fin=datetime('now'), statut=?, version=?, journal=? WHERE id_publication=?",
                  (statut, version, '\n'.join(journal)[-6000:], idp))
        _verrou.release()
