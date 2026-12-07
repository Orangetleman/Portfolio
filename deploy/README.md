# Mise en ligne sur le Raspberry Pi

Le site est statique : `site/dist/` après `npm run build`.

## Installation sur le Pi (faite le 5 décembre 2026)

Même schéma qu'Industrialist : nginx n'écoute que sur un port local, Cloudflare assure le HTTPS.

- Fichiers dans `/srv/portfolio` (utilisateur `myprism`), version en ligne = lien `actuel`.
- nginx : `/etc/nginx/sites-available/portfolio` (= `nginx.conf`, port 8093) et
  `/etc/nginx/snippets/portfolio-entetes.conf` (= `nginx-entetes.conf`).
- Tunnel : `/etc/cloudflared/config.yml` (service `cloudflared-myprism`) envoie `myprisme.fr` et
  `www.myprisme.fr` vers `http://localhost:8093`. Copie d'avant : `config.yml.avant-portfolio`.
- DNS Cloudflare : `myprisme.fr` et `www` en CNAME (proxifié) vers
  `86ec3e4a-106c-47ea-8777-526ed1787b84.cfargotunnel.com`.

En réseau local, le site répond aussi sur http://myprism.local:8093.

## Admin (V2, installée le 5 décembre 2026)

- Code dans `/srv/portfolio/source` (le dépôt, sans `node_modules` ni `.venv`), base dans
  `/srv/portfolio/data/portfolio.db`, sauvegardes chaque nuit dans `/srv/portfolio/sauvegardes`
  (14 gardées, `portfolio-sauvegarde.timer`).
- Service `portfolio-api` (uvicorn sur 127.0.0.1:8094), réglages dans `/etc/portfolio-api.env` (réécrit à chaque déploiement), secrets dans `/etc/portfolio-secrets.env` (jamais touché).
- Tunnel : `admin.myprisme.fr` → `http://localhost:8094`. DNS : CNAME `admin` vers le même tunnel.
- **Publier** dans l'admin : export de la base, build Astro sur le Pi, nouvelle version dans
  `versions/`, bascule du lien `actuel`. Les 5 dernières versions sont gardées.

Première connexion : sur le Pi, créer un code d'installation (15 minutes), puis le saisir sur
https://admin.myprisme.fr pour enregistrer sa passkey.

```sh
ssh myprism@myprism.local
cd /srv/portfolio/source/api && set -a && . /etc/portfolio-api.env && set +a && .venv/bin/python -m app.outils code
```

## Mettre à jour le code, depuis le PC

```sh
bash deploy/mettre-a-jour.sh myprism@myprism.local
```

Envoie le site, les aperçus et l'API, installe les dépendances qui ont changé et redémarre
l'API. Le site en ligne ne change qu'au prochain « Publier ». `data/contenu.json` ne sert plus
qu'à la toute première installation : le contenu vit dans la base.

## En-têtes

- La CSP n'autorise que les scripts du site (aucun script en ligne, voir `astro.config.mjs`).
- `frame-src` liste les sites que le bouton « Essayer » intègre : à compléter si un projet
  intégrable s'ajoute.
- `/_astro` et `/fonts` : cache d'un an, leurs noms changent avec leur contenu. Le reste
  (pages, images des aperçus) suit le cache par défaut.
