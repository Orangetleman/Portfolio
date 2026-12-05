# Modèle de données

Méthode : Merise (règles de gestion → dictionnaire → MCD → MLD → SQL).
Le MCD est généré par [`mcd/mcd.py`](mcd/mcd.py). Pour le modifier, on change le script puis on relance
`python docs/mcd/mcd.py`, qui écrit `mcd.dot` et `mcd.svg`.

![MCD](mcd/mcd.svg)

## 1. Règles de gestion

**Fiches**
- RG1. Tout contenu publiable est une *fiche* : un projet, une passion, un groupe ou une expérience.
  Une fiche est exactement l'un des quatre : spécialisation avec contrainte **XT** (exclusion + totalité).
- RG2. Une fiche a un slug unique, une visibilité (`publique`, `non_listee`, `privee`, `brouillon`)
  et un niveau de mise en avant (`vitrine`, `liste`, `archive`).
- RG3. Une fiche peut être reliée à d'autres fiches avec un type de relation : `suite_de`,
  `sous_projet_de`, `ne_de` (un projet né d'une passion), `voir_aussi`. Une relation part d'une
  fiche source vers une fiche cible.
- RG4. Une fiche peut porter des tags. Un tag appartient à une seule catégorie (`techno`,
  `langage`, `theme`, `outil`…).
- RG5. Une fiche peut être illustrée par des médias, dans un ordre donné, chacun avec un rôle
  (`couverture`, `galerie`, `capture`, `apercu`, `schema`). Un même média peut illustrer plusieurs fiches.
  `apercu` est l'image `og:image` déclarée par le site du projet, `capture` une capture
  automatique ; les deux sont téléchargées à la publication et stockées comme des médias.
- RG6. Le contenu détaillé d'une fiche est une suite ordonnée de *blocs* (texte, galerie,
  collection, journal, compteur, « en ce moment »…). Un bloc appartient à une seule fiche.
- RG7. Un bloc de type liste regroupe des *éléments* : un jeu terminé avec sa note, une photo
  avec sa légende, une étape. Un élément peut montrer au plus un média.
- RG8. Une fiche peut avoir un journal (entrées datées, version facultative) et des résultats
  (« 172 concepts », « finaliste régional »).
- RG9. Chaque enregistrement d'une fiche crée une révision (instantané JSON) pour pouvoir revenir
  en arrière.

**Projets**
- RG10. Un projet a au moins un participant : la personne marquée `est_moi`. Chaque
  participation précise le rôle tenu sur ce projet.
- RG11. Un projet peut être hébergé dans plusieurs dépôts GitHub. Un dépôt synchronisé peut
  n'être rattaché à aucun projet : c'est un « dépôt détecté » que l'admin propose de transformer
  en fiche.
- RG11 bis. Un projet dont le site est en ligne (lien de type `site`) peut être marqué
  `integrable` : sa page propose alors de charger le site en direct, au clic. S'il est marqué
  `capture_auto`, une capture est refaite à chaque publication.
- RG11 ter. Un projet ne propose « Essayer » que s'il a un lien de type `site` ou `demo`. Son
  aperçu web, s'il en a un, est du code (un composant par projet) et pas une donnée : il
  reproduit l'image de référence du projet, qui reste la source.
- RG12. Un projet peut mobiliser des apprentissages critiques du référentiel BUT, avec une trace
  (texte qui justifie).
- RG13. Le référentiel BUT : une compétence a plusieurs niveaux, numérotés *dans* la compétence
  (identification relative, noté (R) et (1,1)). Un apprentissage critique vise un seul niveau.

**Groupes**
- RG14. Un groupe contient des fiches dans un ordre donné. Une fiche peut être dans plusieurs groupes.
- RG15. Un groupe peut être emboîté dans un groupe parent (au plus un parent), ce qui forme une
  arborescence. Un groupe ne peut pas être son propre ancêtre (contrôlé par l'application).
- RG16. Un groupe peut définir des règles. S'il en a, il est *automatique* : il contient en plus
  toutes les fiches qui satisfont toutes ses règles (`tag = trophee-nsi`, `statut = en_cours`…).
- RG17. Un groupe peut être rattaché à une organisation (le lycée, l'IUT).

**Personnes, liens, organisations**
- RG18. Une personne peut avoir plusieurs liens (GitHub, LinkedIn, site…). Un lien est typé.
- RG19. Un lien appartient soit à une fiche, soit à une personne, jamais aux deux ni à aucun :
  contrainte **XT** entre RENVOYER et JOINDRE.
- RG20. Une expérience (stage, emploi, formation, certification) se déroule dans une organisation.

**Site et administration**
- RG21. La page d'accueil est une suite ordonnée de sections. Une section peut afficher un groupe.
- RG22. Une sélection est un lien privé (jeton) qui montre une liste ordonnée de fiches avec un
  message, par exemple pour une candidature. Elle peut expirer.
- RG23. Une visite est anonyme (ni IP ni cookie) et peut provenir d'une sélection.
- RG24. L'administrateur est la personne `est_moi`. Elle se connecte avec une ou plusieurs passkeys.

## 2. Dictionnaire de données (extrait des choix non évidents)

| Propriété | Entité | Type | Domaine / remarque |
|---|---|---|---|
| visibilite | FICHE | texte | `publique`, `non_listee`, `privee`, `brouillon` |
| mise_en_avant | FICHE | texte | `vitrine` (grand format), `liste`, `archive` (repliée) |
| statut | PROJET | texte | `idee`, `en_cours`, `en_pause`, `termine`, `abandonne` |
| couleur | PROJET | texte | `#rrggbb`, l'accent repris du site du projet |
| integrable | PROJET | booléen | le site peut être chargé en direct sur la page projet |
| capture_auto | PROJET | booléen | capture du site refaite à chaque publication |
| date_debut, date_fin | PROJET, GROUPE, EXPERIENCE | date (AAAA-MM) | `date_fin` vide = en cours |
| type_groupe | GROUPE | texte | `etablissement`, `formation`, `equipe`, `evenement`, `collection` |
| type_experience | EXPERIENCE | texte | `stage`, `emploi`, `formation`, `certification`, `benevolat` |
| type_bloc | BLOC | texte | `texte`, `galerie`, `collection`, `journal`, `compteur`, `en_ce_moment`, `citation`, `video` |
| contenu | BLOC | JSON | paramètres du bloc (Markdown, objectif d'un compteur…) |
| role_media | ILLUSTRER | texte | `couverture`, `galerie`, `capture`, `apercu`, `schema` |
| appareil, objectif, reglages, pris_le | MEDIA | texte, date | données EXIF, utiles pour la photographie |
| champ, operateur, valeur | REGLE | texte | ex. `tag` `=` `trophee-nsi` ; `statut` `=` `en_cours` |
| type_relation | RELIER | texte | `suite_de`, `sous_projet_de`, `ne_de`, `voir_aussi` |
| trace | MOBILISER | texte | justification de l'apprentissage critique |
| jeton | SELECTION | texte | 22 caractères aléatoires, unique |
| instantane | REVISION | JSON | état complet de la fiche à l'enregistrement |

## 3. MLD (modèle logique relationnel)

Notation : clé primaire en **gras**, clé étrangère préfixée par `#`.

Passage au relationnel :
- L'héritage est traduit par **décomposition** : une table FICHE commune et une table par
  spécialisation, dont la clé primaire est aussi clé étrangère vers FICHE. Un attribut
  `type_fiche` garantit la contrainte XT.
- Les associations (0,n)–(0,n) deviennent des tables. Les associations avec une patte (1,1) ou
  (0,1) deviennent une clé étrangère du côté de cette patte.
- La contrainte XT sur LIEN devient deux clés étrangères facultatives et un `CHECK` : une seule
  des deux est remplie.

```
FICHE (**id_fiche**, slug, titre, accroche, visibilite, mise_en_avant, ordre, type_fiche, cree_le, modifie_le)
PROJET (**#id_fiche**, date_debut, date_fin, statut, couleur, integrable, capture_auto)
PASSION (**#id_fiche**, depuis)
GROUPE (**#id_fiche**, type_groupe, date_debut, date_fin, #id_parent, #id_organisation)
EXPERIENCE (**#id_fiche**, type_experience, intitule, date_debut, date_fin, #id_organisation)

ORGANISATION (**id_organisation**, nom, ville, pays, logo)
PERSONNE (**id_personne**, prenom, nom, photo, bio, est_moi)
TYPE_LIEN (**id_type_lien**, libelle, icone)
LIEN (**id_lien**, url, libelle, ordre, #id_type_lien, #id_fiche, #id_personne)
MEDIA (**id_media**, fichier, type_media, texte_alt, legende, largeur, hauteur, pris_le, appareil, objectif, reglages)
CATEGORIE_TAG (**id_categorie**, libelle)
TAG (**id_tag**, libelle, slug, couleur, #id_categorie)

ETIQUETER (**#id_fiche, #id_tag**)
ILLUSTRER (**#id_fiche, #id_media**, ordre, role_media)
RELIER (**#id_source, #id_cible**, type_relation)
CONTENIR (**#id_groupe, #id_fiche**, ordre)
PARTICIPER (**#id_personne, #id_projet**, role, ordre)

BLOC (**id_bloc**, type_bloc, titre, contenu, ordre, #id_fiche)
ELEMENT (**id_element**, titre, sous_titre, texte, note, date_element, url, ordre, #id_bloc, #id_media)
ENTREE_JOURNAL (**id_entree**, date_entree, titre, texte, version, #id_fiche)
RESULTAT (**id_resultat**, libelle, valeur, date_resultat, #id_fiche)
REVISION (**id_revision**, horodatage, instantane, #id_fiche)
REGLE (**id_regle**, champ, operateur, valeur, #id_groupe)
DEPOT (**id_depot**, nom_complet, url, langages, etoiles, dernier_commit, synchronise_le, #id_projet)

COMPETENCE (**id_competence**, libelle, description)
NIVEAU (**#id_competence, numero**, libelle)
APPRENTISSAGE_CRITIQUE (**code_ac**, libelle, #(id_competence, numero))
MOBILISER (**#id_projet, #code_ac**, trace)

SECTION (**id_section**, type_section, titre, ordre, visible, variante, #id_groupe)
SELECTION (**id_selection**, jeton, titre, message, expire_le, active)
SELECTIONNER (**#id_selection, #id_fiche**, ordre)
VISITE (**id_visite**, horodatage, chemin, referent, #id_selection)
PASSKEY (**id_passkey**, credential_id, cle_publique, compteur, appareil, cree_le, #id_personne)
```

Le script SQL (SQLite) correspondant est [`../db/schema.sql`](../db/schema.sql).

## 4. Contraintes que le SQL ne peut pas porter seul

À vérifier dans l'API (FastAPI) :
- un groupe n'est jamais son propre ancêtre (RG15) ;
- une fiche PROJET a au moins une participation, celle de `est_moi` (RG10, cardinalité 1,n) ;
- une sélection contient au moins une fiche (1,n) ;
- `type_fiche` correspond à la table de spécialisation remplie (XT de l'héritage).
