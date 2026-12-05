"""Commandes d'administration, à lancer sur le Pi dans le dossier api/ :

  python -m app.outils importer ../data/contenu.json   remplace le contenu de la base
  python -m app.outils exporter contenu.json           écrit le contenu publiable
  python -m app.outils code                            code d'installation d'une passkey (15 min)
  python -m app.outils sauvegarder <dossier>           copie cohérente de la base, garde 14 copies
"""
import json
import secrets
import sys
import time
from datetime import datetime
from pathlib import Path

from . import config, donnees
from .auth import empreinte


def main(args):
    c = donnees.connecter()
    match args:
        case ['importer', chemin]:
            donnees.importer(c, json.loads(Path(chemin).read_text(encoding='utf-8')))
            # le contenu importé est celui qui est déjà en ligne : rien n'est « à publier »
            donnees.fixer_reglage(c, 'derniere_publication', c.execute("SELECT datetime('now', '+1 second')").fetchone()[0])
            print('contenu importé dans', config.BASE)
        case ['exporter', chemin]:
            Path(chemin).write_text(json.dumps(donnees.exporter(c), ensure_ascii=False, indent=2), encoding='utf-8')
            print('écrit :', chemin)
        case ['code']:
            alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
            code = ''.join(secrets.choice(alphabet) for _ in range(4)) + '-' + ''.join(secrets.choice(alphabet) for _ in range(4))
            donnees.fixer_reglage(c, 'code_installation', {'empreinte': empreinte(code), 'expire': time.time() + 900})
            print(f'Code d\'installation (15 minutes, une seule fois) : {code}')
        case ['sauvegarder', dossier]:
            d = Path(dossier)
            d.mkdir(parents=True, exist_ok=True)
            cible = d / f'portfolio-{datetime.now():%Y-%m-%d_%H%M}.db'
            import sqlite3
            with sqlite3.connect(cible) as dest:
                c.backup(dest)
            for vieux in sorted(d.glob('portfolio-*.db'))[:-14]:
                vieux.unlink()
            print('sauvegarde :', cible)
        case _:
            print(__doc__)
            sys.exit(1)


if __name__ == '__main__':
    main(sys.argv[1:])
