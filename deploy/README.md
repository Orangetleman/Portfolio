# Mise en ligne sur le Raspberry Pi (nginx)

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

## À chaque publication, depuis le PC

```sh
deploy/publier.sh myprism@myprism.local
```

Le build part dans `/srv/portfolio/versions/<date>`, puis le lien `actuel` bascule : aucune
coupure, et un build raté ne touche pas au site en ligne. Les 5 dernières versions sont gardées.
Revenir à la précédente : `deploy/publier.sh myprism@myprism.local --retour`.

Sous Windows, lancer le script dans Git Bash (il n'utilise que `ssh` et `tar`).

## En-têtes

- La CSP n'autorise que les scripts du site (aucun script en ligne, voir `astro.config.mjs`).
- `frame-src` liste les sites que le bouton « Essayer » intègre : à compléter si un projet
  intégrable s'ajoute.
- `/_astro` et `/fonts` : cache d'un an, leurs noms changent avec leur contenu. Le reste
  (pages, images des aperçus) suit le cache par défaut.
