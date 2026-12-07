#!/usr/bin/env bash
# Lancé sur le Pi par deploy/mettre-a-jour.sh, après l'envoi du code dans /srv/portfolio/source.
# Idempotent : installe ce qui manque, met à jour le reste, redémarre l'API.
set -euo pipefail
S=/srv/portfolio/source

cd $S/site
if [ ! -d node_modules ] || ! cmp -s package-lock.json node_modules/.package-lock.json; then npm ci --no-audit --no-fund; fi

cd $S/api
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt

mkdir -p /srv/portfolio/data /srv/portfolio/sauvegardes /srv/portfolio/versions
tr -d '' < $S/deploy/pi/portfolio-api.env | sudo tee /etc/portfolio-api.env > /dev/null
# les secrets (clé DeepL…) vivent à part : le déploiement ne les touche jamais
sudo touch /etc/portfolio-secrets.env && sudo chmod 600 /etc/portfolio-secrets.env
sudo install -m644 $S/deploy/pi/portfolio-api.service $S/deploy/pi/portfolio-sauvegarde.service $S/deploy/pi/portfolio-sauvegarde.timer /etc/systemd/system/
sudo systemctl daemon-reload

# Première installation : la base part du contenu de la V1.
if [ ! -f /srv/portfolio/data/portfolio.db ]; then
  set -a; . /etc/portfolio-api.env; set +a
  .venv/bin/python -m app.outils importer $S/data/contenu.json
fi

sudo systemctl enable --now portfolio-sauvegarde.timer >/dev/null
sudo systemctl enable portfolio-api >/dev/null
sudo systemctl restart portfolio-api
sleep 2
systemctl is-active portfolio-api
