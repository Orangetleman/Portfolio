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

Ambiance retenue : **Nuit** (choisie le 5 décembre 2026), dérivée d'Industrialist.

| Jeton | Sombre | Clair |
|---|---|---|
| fond | `#0d0a16` | `#f5f3fa` |
| surface | `#141020` | `#ffffff` |
| surface 2 | `#1c1729` | `#ebe7f4` |
| ligne | `#272035` | `#ddd7ea` |
| ligne forte | `#3a3150` | `#c4bbd9` |
| texte | `#f0ecfa` | `#151024` |
| texte doux | `#aaa0c4` | `#4b4462` |
| texte pâle | `#756b90` | `#6c6485` |
| accent (orange) | `#ff7a2e` | `#c2410c` |

Le mode suit le système.

Couleurs des projets : Portail `#3fc79a`, Philo `#e0a25a`, Industrialist `#ff7a2e`,
Leafy Life `#8fd45f`, Bobs `#ac8ff0` (variantes plus foncées en mode clair).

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

- Changement d'onglet : la vue sort et entre en glissant dans le sens des onglets ; le trait
  sous l'onglet actif se déplace.
- Ouverture d'un projet : son aperçu grandit jusqu'à devenir l'en-tête de la page, le titre suit.
- Filtres : les projets restants se replacent, les autres s'effacent.
- Changement d'ambiance ou de mode : fondu de toute la page.
- API View Transitions (celle qu'utilise Astro) ; tout est coupé si le système demande moins
  d'animations.
- **Règle générale : aucun changement brusque.** Tout ce qui déplace la vue ou change ce qui est
  affiché s'anime : un lien vers un endroit de la même page fait glisser jusqu'à lui (jamais de
  saut), un élément qui apparaît ou disparaît entre en fondu ou en glissant, un réordonnancement
  se replace en douceur. Vaut pour le site comme pour l'admin, et pour toute nouvelle
  fonctionnalité. Seule exception : le système demande moins d'animations.

## Texte

Pas de phrase qui décrit ce qu'on voit déjà (« Chaque étape ouvre sa page… », « Une galerie
de tes photos… »). Un titre de section suffit ; le texte sert à dire ce que l'image ne dit pas.
