# Direction artistique

Point de départ : ce que tes trois sites ont déjà en commun. Le portfolio ne doit pas
inventer un style, il doit faire ressortir ta signature.

## Ce qui revient dans tes projets

| | Graphe Philosophie | Industrialist calculator | Portail BUT Info |
|---|---|---|---|
| Fond sombre | brun très foncé `#1f1913` | violet nuit `#0e0a18` | brun chaud ligné comme un cahier `#28231b` |
| Texte | crème `#ede4d3` | lavande pâle `#f0ecfa` | crème `#f2eadb` |
| Accent | ocre `#c8873f` | orange `#ff6a1a` | vert `#2c8f74` et corail `#f7ab94` |
| Titres | Literata (serif) | Audiowide (jeu) | Playwrite FR Moderne (écriture manuscrite) |
| Texte courant | Inter | IBM Plex Sans | Atkinson Hyperlegible |
| Données | — | IBM Plex Mono | JetBrains Mono (codes R106…) |
| Mode clair | oui, automatique | oui | oui |

Ce qui fait ta patte :
- **sombre par défaut, teinté**, jamais un noir pur ; le mode clair suit le système ;
- **des titres qui ont du caractère** (serif, écriture manuscrite ou display selon le site), texte en sans-serif lisible, **métadonnées en mono** (dates, codes, chiffres) ;
- **un seul accent chaud** par site, pour l'action principale ;
- des panneaux à bord fin et coins de 8 à 12 px, sans ombre marquée ;
- des phrases d'accroche factuelles avec des chiffres (« 17 notions, 84 auteurs… ») ;
- polices **hébergées par le site** pour Philo et le Portail (RGPD) ; Industrialist charge encore Google Fonts, à rapatrier.

## Le portfolio : une base froide, les couleurs viennent des projets

Les tons crème, brun et ocre, avec des titres en serif, font « site généré par IA ». Le
portfolio les écarte : base neutre et froide, titres en grotesque, et chaque projet arrive avec
sa couleur et son aperçu.

Ambiance retenue : **Automne** (8 décembre 2026), construite à partir du thème Discord de
Christophe (« Brise automnale », « Feuillage d'automne », « Matin couleur d'automne ») : une
bannière orange vif traversée de feuilles orange, corail, bleues, violettes et blanches, et un
corps de carte mauve pâle. Elle remplace Nuit. Base prune (ni brun ni crème), titres en grotesque.

### La construction : une bannière, une feuille posée dessus

Chaque page est une carte de profil. En haut, **la bannière** : un champ de couleur (orange ;
la couleur du projet sur sa page), un grain de papier, des traînées de lumière que la brise
déplace, et deux **bouquets** de feuilles qui entrent par les bords en laissant le milieu libre.
Le titre de la page est posé sur la bannière, en grand, à l'encre sombre. Puis **la feuille** :
la page elle-même, coins hauts arrondis, qui chevauche la bannière. À l'accueil, la photo est
ronde, à cheval sur les deux, avec sa couronne de feuilles et sa pastille de disponibilité.

La bannière ne se recharge jamais d'une page à l'autre : seules sa couleur et sa hauteur glissent.

| Jeton | Sombre | Clair |
|---|---|---|
| fond (autour de la feuille) | `#0b060d` | `#dccbd2` |
| feuille (la page) | `#140c16` | `#f2e9ed` |
| surface (cartes, panneaux) | `#1d121f` | `#fcf8fa` |
| surface 2 | `#29192c` | `#e8dbe1` |
| ligne | `#342237` | `#ddcdd5` |
| ligne forte | `#4c3350` | `#c5aebb` |
| texte | `#f8eef2` | `#1e1220` |
| texte doux | `#c9b2c1` | `#584250` |
| texte pâle | `#977f95` | `#7b6473` |
| accent (orange de la bannière) | `#ff6a1a` | `#c2410c` |
| encre (texte posé sur la bannière) | `#1d0c12` | `#1d0c12` |
| taupe (boutons secondaires) | `#3e2c42` | `#5a4a52` |

### Les feuilles

Peintes à l'**aquarelle numérique**, comme le thème Discord : pas des formes vectorielles nettes.
Ce qui compte :

- **plusieurs teintes fondues dans une même feuille** (bleu, violet, rose, corail, orange, or) :
  un dégradé de la base à la pointe, une seconde palette en travers, des gouttes de couleur qui
  fusent dans le pigment ;
- des **bords qui s'effritent** (pinceau sec), du **grain** de pigment, une moitié plus claire
  (la feuille paraît pliée) ;
- des feuilles longues et pointues, de saule, sur des tiges fines ;
- autour : des **éclaboussures**, des **lavis** bleu-violet piqués d'étoiles blanches, et des
  feuilles dont une extrémité **se dissout en poudre** emportée par le vent.

Elles sont peintes par `site/outils/peintre.html` (des dizaines de couches presque transparentes,
chacune déformée au hasard : les bords se fondent, le cœur se sature), avec un hasard à graine
pour obtenir le même dessin à chaque fois. `node site/outils/peindre.mjs` écrit les images dans
`site/public/peint/` et le plan de la bannière dans `site/src/lib/banniere.json`.

Dans la bannière, les feuilles sont peintes **une à une** (rangées dans `atlas.webp`) et recomposées
en branches dans un canvas (`site/src/lib/vent.ts`). Un seul vent, un vecteur, fait tout bouger :
chaque branche plie comme un ressort, davantage vers sa pointe ; chaque feuille pivote sur sa base
selon l'angle qu'elle fait avec le vent ; la rafale arrache de la poudre de pigment qui part dans
la même direction. Le lavis reste une image, qui suit le vent avec un temps de retard. Elles servent au décor, jamais au texte, et **jamais en pluie sur
la page** : elles sont attachées à un bord (bouquets, couronne, brin dans un coin) ; seules celles
d'une rafale traversent l'écran.

### Composants

- **Onglets** : une pilule givrée sur la bannière ; l'onglet actif est une pastille qui glisse.
  En défilant, l'en-tête devient une vitre de la couleur de la page et son encre s'éclaircit.
- **Cartes** : panneaux sur la feuille ; au survol elles se lèvent, leur bord prend la couleur du
  projet, et un brin de feuilles se glisse dans leur coin.
- **Lignes** (activité, contact) : au survol, une plaque se déroule de gauche à droite avec un
  brin au bout, comme la « Brise automnale ».
- **Boutons** : action principale en dégradé or → orange → corail, encre sombre ; les autres en
  taupe, coins de 11 px.
- **Fenêtres** (jeu, photo, admin) : comme un profil Discord, une bannière (orange, ou la jaquette
  floutée) puis le corps ; le bouquet de la bannière se déplie à l'ouverture.
- **Intitulés de section** : une petite feuille devant.

## Typographie

| Rôle | Police |
|---|---|
| Titres | Bricolage Grotesque, 600 à 700 |
| Texte | Inter |
| Dates, technos, codes | JetBrains Mono |

## Composants

- **Aperçu** : panneau HTML au format 1200 × 630 qui reproduit l'image de référence du projet
  (voir `apercus/README.md`), avec le bouton « Essayer » si le projet a un site.
- **Étiquettes** : petites pastilles en mono ; les langages sont teintés de la couleur du projet,
  les outils restent neutres.
- **Statut** : point coloré + « en cours » ou « terminé ».
- **Fiche projet** : colonne à part avec Période, Cadre, Mon rôle, Avec (équipe et rôles),
  Technos, Liens ; une information par ligne.

## Mouvement

Le mouvement vient du vent. Au repos, il est lent : les plans des bouquets ondulent chacun à son
rythme autour de leur coin, le lavis respire, la lumière glisse sur la bannière. **Le vent ne souffle que quand quelque chose
bouge** :

- Changement d'onglet : une rafale traverse la bannière dans le sens de la navigation (quelques
  feuilles, certaines floues au premier plan), les bouquets plient, l'ancienne page s'envole
  (glissement, légère rotation, flou) et la nouvelle se pose.
- Ouverture d'un projet (on va en profondeur, pas de côté) : son aperçu grandit jusqu'à devenir
  l'en-tête de la page, le titre rejoint la bannière, qui prend la couleur du projet. Le vent part
  du point cliqué : les feuilles foncent vers nous en grossissant et en se floutant, les branches
  s'écartent, la bannière s'approche un instant. En ressortant, l'inverse : les feuilles reviennent
  se poser vers la carte du projet. D'un projet à un autre, les branches frémissent seulement.
- Parcourir une page (lien vers une section) : un coup de vent vertical, léger.
- Entrée des sections : portées par la brise (léger décalage, rotation, flou qui se dissipe).
- Fenêtre d'un jeu : elle s'ouvre depuis la jaquette et s'y referme ; son bouquet se déplie.
- Filtres : les projets restants se replacent, les autres s'effacent ; les branches frémissent sur
  place (on trie, on ne se déplace pas). Les filtres sont les groupes qui ont un libellé de filtre
  dans l'admin.
- Changement de thème : fondu de toute la page.
- **Règle générale : aucun changement brusque.** Tout ce qui déplace la vue ou change ce qui est
  affiché s'anime : un lien vers un endroit de la même page fait glisser jusqu'à lui (jamais de
  saut), un élément qui apparaît ou disparaît entre en fondu ou en glissant, un réordonnancement
  se replace en douceur, une fenêtre repart en douceur. Vaut pour le site comme pour l'admin, et
  pour toute nouvelle fonctionnalité. Seule exception : le système demande moins d'animations
  (tout s'arrête, y compris le vent).

## Texte

Pas de phrase qui décrit ce qu'on voit déjà (« Chaque étape ouvre sa page… », « Une galerie
de tes photos… »). Un titre de section suffit ; le texte sert à dire ce que l'image ne dit pas.
