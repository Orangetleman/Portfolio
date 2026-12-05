# Cahier des charges

## Objectifs

1. Montrer en moins d'une minute à un recruteur de stage ou d'alternance ce que je sais construire.
2. Garder une trace complète de tous mes projets, y compris les petits, sans encombrer la vitrine.
3. Servir de base à la démarche portfolio du BUT (compétences, apprentissages critiques, traces).
4. Pouvoir tout modifier depuis une interface d'administration, sans toucher au code.

## Publics

| Qui | Ce qu'il cherche | Temps passé |
|---|---|---|
| Recruteur, maître de stage | 2 ou 3 projets solides, technos, contact | 30 s à 2 min |
| Enseignant, jury BUT | compétences, traces, progression | 5 à 15 min |
| Camarade, développeur | le code, les démos, comment c'est fait | variable |
| Moi | tout modifier vite, voir ce qui manque | — |

## Site public

### Navigation
- **Une vue par onglet** : Accueil, Projets, Parcours, Passions, Contact. Chaque onglet est une
  vraie page avec sa propre adresse ; l'accueil n'est pas la table des matières du site.
  Les View Transitions d'Astro animent le passage (détail dans `direction-artistique.md`,
  section Mouvement) : glissement dans le sens des onglets, aperçu qui devient l'en-tête du
  projet, liste qui se réordonne quand on filtre.
- **Page projet** : une colonne de contenu (blocs, chronologie) et une fiche à part, une
  information par ligne : Période et statut, Cadre, Mon rôle, Avec (équipe et rôles), Technos,
  Liens.
- **Pas de texte qui décrit ce qu'on voit déjà.**
- En haut : le nom à gauche (retour à l'accueil), les cinq onglets à droite, l'onglet actif
  souligné à l'accent. Sur téléphone, les onglets passent dans **une barre en bas de l'écran**,
  comme dans Industrialist calculator.
- Pas de menu latéral : avec une quinzaine de projets, un filtre latéral est un outil de
  catalogue. Les groupes apparaissent dans le parcours (chaque étape mène à ses projets), dans
  les filtres de la page Projets et dans la fiche de chaque projet.

### Accueil
- **Pas de slogan.** Nom, photo, formation, ville, disponibilité, liens GitHub et LinkedIn.
  Une phrase de présentation seulement si je l'écris moi-même (champ `bio`), deux lignes au plus.
- **En ce moment** : les projets au statut `en_cours` et en vitrine, avec leur image.
- **Activité récente** : les derniers commits synchronisés depuis GitHub, une ligne par projet.

### Projets
Deux niveaux, réglés par `mise_en_avant` :
- **Vitrine** (3 projets au plus) : une rangée pleine largeur par projet, image à gauche ou à
  droite en alternance, titre en serif, accroche, 2 ou 3 chiffres clés, technos en texte mono,
  liens « Voir le site » et « Code ». Chaque rangée prend la couleur du projet.
- **Liste** : un tableau sobre (année, projet, technos, cadre). Une rangée de filtres texte au
  dessus : Tout, BUT, Lycée, Perso, Jeux.
- **Archive** : repliée sous la liste (« Projets de première, 4 »).

### Aperçus des projets
Dans les listes, un projet se montre par un **aperçu** : un petit panneau construit en
HTML/CSS qui se comporte comme une image (format fixe 1200 × 630, redimensionné avec sa carte,
rien de cliquable à l'intérieur) mais reste net et peut porter un bouton **« Essayer »**.

- **L'image de référence fait foi.** L'aperçu reproduit l'image d'aperçu du projet : son
  `og:image` pour un site, ou un visuel de référence pour un projet qui n'est pas un site.
  Quand l'image change, on retouche l'aperçu ; on ne retouche jamais l'image pour qu'elle colle
  à l'aperçu. Les sources sont dans `apercus/`.
- **« Essayer »** n'apparaît que si le projet a un lien `site` ou `demo` qui fonctionne. Sur la
  page du projet, il charge le site dans une `iframe` si le projet est `integrable`, sinon il
  ouvre le site dans un nouvel onglet. Dans les listes, il mène à la page du projet, où le site
  se charge.
- **Pas de site, pas de bouton.** Leafy Life est un jeu PC (Python et Flet). Son aperçu est
  composé avec les ressources du jeu et n'a pas de bouton « Essayer ».
- **En V1, tous les projets ont leur aperçu dédié**, y compris ceux de première.
- **Projet sans aperçu dédié** : son image de référence est affichée telle quelle, avec le même
  bouton. Par ordre de préférence, cette image est son `og:image`, une capture automatique
  (`capture_auto`) ou une image envoyée dans l'admin.

### Pages
- `/` accueil
- `/projets` tous les projets : vitrine, liste filtrable, archive.
- `/projets/<slug>` page projet : aperçu (ou site en direct au clic), titre, ligne de fiche
  technique (dates, statut, rôle, équipe, cadre), chiffres, blocs de contenu, journal, projets liés.
- `/passions`, `/contact`.
- `/groupes/<slug>` page de groupe : récit, période, organisation, projets du groupe.
- `/passions/<slug>` page de passion construite par blocs.
- `/parcours` frise verticale (formations, stage, événements), chaque étape mène à son groupe.
- `/competences` les 6 compétences BUT et leurs traces (peut rester non listée au début).
- `/s/<jeton>` sélection privée (lien partagé), non indexée.

### Exigences
- Accessible (contrastes AA, navigation clavier, textes alternatifs obligatoires dans l'admin).
- Rapide : pages statiques, images WebP en plusieurs tailles, aucune police ni script tiers.
- Respect de la vie privée : statistiques sans cookie ni adresse IP stockée.
- Mode sombre par défaut, clair selon le système.
- Français ; l'anglais en V3.

## Interface d'administration

### Navigation
Barre du haut, quatre espaces : **Bureau**, **Contenu**, **Organisation**, **Partage**.
À droite, toujours visible : la recherche (`Ctrl+K`, qui sert aussi à lancer une action :
« nouveau projet », « publier ») et le bouton **Publier**, qui affiche le nombre de
modifications en attente.

### Bureau
Ce qui demande une action, dans cet ordre :
1. **À publier** : la liste des modifications depuis la dernière publication.
2. **À compléter** : les fiches avec un champ `A_ECRIRE`, sans couverture, sans texte
   alternatif, sans rôle renseigné. Chaque ligne mène au champ concerné.
3. **Dépôts détectés** : les dépôts GitHub récents qui n'ont pas encore de fiche, avec
   « Créer la fiche » (préremplie depuis le README et les langages).
4. **Fréquentation** : visites des 30 derniers jours et ouvertures de chaque lien partagé.
5. **Rappels** : projets « en cours » sans entrée de journal depuis 60 jours.

### Contenu
- Liste des fiches (projets, passions, expériences) filtrable par type, groupe et statut.
- Édition **en place** : la page publique s'affiche telle quelle et chaque texte se modifie
  au clic. Un panneau escamotable à droite porte les réglages (dates, statut, tags, groupes,
  visibilité, mise en avant, couleur, participants).
- Les blocs s'ajoutent avec `/` (texte, galerie, collection, journal, compteur…) et se
  réordonnent par glisser-déposer.
- Historique des révisions et retour arrière.

### Organisation
- L'arbre des groupes, réorganisable par glisser-déposer.
- L'éditeur de règles des groupes automatiques, avec le nombre de fiches qui correspondent,
  mis à jour en direct.
- Les tags et leurs catégories : renommer, fusionner deux tags.
- L'ordre et la visibilité des sections de l'accueil.

### Partage
- Créer une sélection : choisir des fiches, écrire un message, fixer une date d'expiration,
  copier le lien. Voir combien de fois elle a été ouverte.
- Générer le CV en PDF à partir des données.
- Exporter et restaurer toute la base en JSON.

## Étapes

| Version | Contenu | Données |
|---|---|---|
| V1 | site public Astro, déployé sur le Pi | `data/contenu.json` édité à la main |
| V2 | API FastAPI, admin, passkeys, bouton Publier | SQLite (`db/schema.sql`), import du JSON |
| V3 | groupes automatiques, synchro GitHub, sélections, CV PDF, statistiques, anglais | — |
