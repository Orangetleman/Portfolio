# Portfolio

Mon portfolio : mes projets, mon parcours et mes passions, sur `myprisme.fr`.

Deux interfaces partagent les mêmes données :
- le **site public**, statique, généré avec Astro ;
- l'**interface d'administration**, d'où je modifie tout sans toucher au code (à partir de la V2).

## Organisation du dépôt

```
README.md
docs/
  cahier-des-charges.md     objectifs, publics, pages, ergonomie du site et de l'admin
  direction-artistique.md   couleurs, typographie, composants
  modele-donnees.md         règles de gestion, dictionnaire, MCD, MLD
  mcd/mcd.py                génère mcd.dot et mcd.svg (Graphviz)
  architecture.md           domaine, services sur le Raspberry Pi, sauvegardes, sécurité
data/
  contenu.json              le contenu de la V1, édité à la main
db/
  schema.sql                le schéma SQLite de la V2
apercus/                    aperçus web des projets et leurs images de référence (voir son README)
  png/                      les images de référence, rendues depuis les aperçus
site/                       (V1) le site Astro : npm run dev, npm run build (sortie dans site/dist)
api/                        (V2) l'API FastAPI, à créer
admin/                      (V2) l'interface d'administration, à créer
deploy/                     publication sur le Pi (publier.sh) et configuration nginx
```

## Feuille de route

- [x] **V1, site public** : accueil, projets (vitrine, liste, archive), pages projet, parcours,
      passions, contact. Données dans `data/contenu.json`. Un aperçu web pour chaque projet,
      fidèle à une image de référence, dans `apercus/`. Transitions entre les vues.
- [x] **Mise en ligne de la V1** sur le Pi, le 5 décembre 2026 (voir `deploy/README.md`).
- [ ] **V2, administration** : API FastAPI + SQLite, import du JSON, passkeys, édition en place,
      historique, bouton Publier.
- [ ] **V3, extras** : groupes automatiques, synchronisation GitHub, sélections partagées,
      CV PDF, statistiques sans cookie, version anglaise.

## Régénérer le MCD

```bash
python docs/mcd/mcd.py
```

Il faut [Graphviz](https://graphviz.org/) (`dot`) installé.

## Vérifier le schéma SQL

```bash
sqlite3 :memory: < db/schema.sql
```
