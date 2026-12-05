#!/usr/bin/env bash
# Publie le site sur le Raspberry Pi, sans coupure.
# Usage, depuis la racine du dépôt :  deploy/publier.sh myprism@myprism.local
# Chaque build part dans /srv/portfolio/versions/<date>, puis le lien « actuel » bascule d'un coup.
# Revenir en arrière : deploy/publier.sh <hôte> --retour   (rebascule sur la version précédente)
set -euo pipefail

HOTE="${1:?hôte SSH attendu, par ex. myprism@myprism.local}"
RACINE=/srv/portfolio
GARDER=5

if [[ "${2:-}" == "--retour" ]]; then
  ssh "$HOTE" "set -e; cd $RACINE/versions; prec=\$(ls -1 | sort | tail -n 2 | head -n 1); \
    ln -sfn $RACINE/versions/\$prec $RACINE/actuel.tmp && mv -Tf $RACINE/actuel.tmp $RACINE/actuel; echo \"actuel -> \$prec\""
  exit 0
fi

rm -rf site/dist
(cd site && { [ -d node_modules/astro ] || npm ci; } && npm run build) || true
# Sous Windows, Node plante parfois en quittant (assertion libuv) alors que le build a réussi :
# on juge donc le build sur son résultat, pas sur son code de sortie.
[ -f site/dist/index.html ] && [ -f site/dist/404.html ] || { echo "build raté, rien n'est publié"; exit 1; }

VERSION=$(date +%Y-%m-%d_%H%M%S)
# tar par ssh plutôt que rsync : marche tel quel dans Git Bash sous Windows
tar -C site/dist -cf - . | ssh "$HOTE" "mkdir -p $RACINE/versions/$VERSION && tar -C $RACINE/versions/$VERSION -xf -"
ssh "$HOTE" "set -e; ln -sfn $RACINE/versions/$VERSION $RACINE/actuel.tmp && mv -Tf $RACINE/actuel.tmp $RACINE/actuel; \
  cd $RACINE/versions && ls -1 | sort | head -n -$GARDER | xargs -r rm -rf"
echo "en ligne : $VERSION"
