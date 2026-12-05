#!/usr/bin/env bash
# Met à jour le code du portfolio sur le Pi (site, aperçus, API, admin), depuis la racine du dépôt :
#   bash deploy/mettre-a-jour.sh myprism@myprism.local
# Le contenu, lui, se modifie dans l'admin (https://admin.myprisme.fr), qui publie le site.
# Le code est envoyé par tar + ssh (Git Bash suffit sous Windows).
set -euo pipefail
HOTE="${1:-myprism@myprism.local}"

tar -cf - --exclude=node_modules --exclude=dist --exclude=.astro --exclude=.venv --exclude='local.db*' \
  --exclude=site/public/apercus --exclude=__pycache__ --exclude=.pytest_cache --exclude=api/versions --exclude=api/apercu-site --exclude=api/apercu-contenu.json \
  site apercus api db data deploy \
  | ssh "$HOTE" "mkdir -p /srv/portfolio/source && tar -C /srv/portfolio/source -xf - && bash /srv/portfolio/source/deploy/pi/installer.sh"
echo "code à jour. Pour reconstruire le site avec : bouton Publier de l'admin."
