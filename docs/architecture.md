# Architecture et hébergement

## Domaine

L'usage le plus courant : **le portfolio à la racine d'un domaine personnel**, les applications
sur des sous-domaines. C'est exactement la forme que prend déjà *myprisme.fr* : philo et
industrialist sont sur des sous-domaines, et la racine n'affiche aujourd'hui que la page
« Site en construction » d'OVH.

Proposition :

| Adresse | Rôle |
|---|---|
| `myprisme.fr` | le portfolio, qui sert aussi de porte d'entrée vers tous les sous-domaines |
| `admin.myprisme.fr` | l'administration et son API, sur une origine séparée |
| `philo.myprisme.fr`, `industrialist.myprisme.fr`… | les projets, inchangés |

Une page qui redirigerait vers tous les sous-domaines ferait doublon : la section projets du
portfolio est déjà cette page, avec en plus le contexte de chaque projet.

L'admin sur sa propre origine isole ses cookies du site public, et le reverse proxy peut la
restreindre (liste d'adresses IP, Cloudflare Access) sans toucher au site.

Facultatif : acheter `christophe-dealmeida.fr` et le rediriger vers `myprisme.fr`, pour un CV
ou une adresse mail plus personnels.

## Services sur le Raspberry Pi 5

```
Internet ─► reverse proxy existant (HTTPS)
             ├── myprisme.fr        → fichiers statiques  /srv/portfolio/actuel
             └── admin.myprisme.fr  → conteneur « api » (FastAPI, uvicorn)
                                          ├── SQLite      /srv/portfolio/data/portfolio.db
                                          ├── médias      /srv/portfolio/medias
                                          └── « Publier » → conteneur « build » (Astro)
                                                            écrit /srv/portfolio/versions/<date>
                                                            puis bascule le lien « actuel »
```

- **API** : FastAPI, SQLModel (tables), Alembic (migrations), Pillow (miniatures WebP),
  `webauthn` (passkeys), `httpx` (API GitHub).
- **Site** : Astro en génération statique. En V1, il lit `data/contenu.json` ; en V2, il lit
  l'export JSON produit par l'API au moment de publier. Le code du site ne change pas entre
  les deux.
- **Publication atomique** : chaque build va dans un nouveau dossier, puis le lien symbolique
  `actuel` bascule. Un build raté ne casse jamais le site en ligne, et revenir en arrière
  revient à rebasculer le lien.
- **Admin** : petite application (Svelte ou Vue, au choix) servie par l'API.

## Images des projets

Au moment de « Publier », avant le build :
1. pour chaque projet avec un lien `site`, lire la page et sa balise `og:image` ; si elle
   existe, la télécharger, la convertir en WebP et l'enregistrer comme média `apercu` ;
2. pour chaque projet `capture_auto`, lancer Chrome sans interface (Puppeteer ou Playwright)
   en 1280 × 800, mode sombre, sur `<site>?capture=1`, et enregistrer une capture `capture` ;
3. ne remplacer l'ancienne image que si la nouvelle a réussi ;
4. pour chaque projet qui a un aperçu web (`apercus/<slug>.html`, lu tel quel par le site),
   comparer l'empreinte de l'`og:image` téléchargée à celle notée lors
   du dernier alignement de l'aperçu. Si elle a changé, la publication continue, mais le Bureau
   de l'admin signale « l'image de <projet> a changé, l'aperçu est à reprendre ».

Pour le site en direct, chaque projet intégrable envoie l'en-tête
`Content-Security-Policy: frame-ancestors 'self' https://myprisme.fr` (en place sur le Portail,
Philo et Industrialist depuis le 5 décembre 2026).

## Tâches planifiées

| Quand | Quoi |
|---|---|
| chaque nuit | `sqlite3 .backup` de la base, puis copie de la base et des médias sur un autre disque |
| toutes les 6 h | synchronisation GitHub : langages, étoiles, dernier commit, dépôts nouveaux |
| chaque semaine | purge des visites de plus de 13 mois |

## Sécurité

- Connexion à l'admin par passkey uniquement, session en cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- Limitation du nombre de requêtes sur les routes de connexion.
- En-têtes CSP stricts sur les deux origines, aucun script tiers.
- Les sélections privées (`/s/<jeton>`) ont `noindex` et un jeton de 22 caractères aléatoires.
