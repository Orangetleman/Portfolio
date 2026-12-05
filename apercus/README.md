# Aperçus des projets

Un aperçu montre un projet dans une liste comme le ferait une image, mais il est construit en
HTML/CSS. Le texte reste net, et on peut y ajouter un bouton « Essayer ».

**C'est l'image qui fait foi.** Chaque projet a une image de référence : l'`og:image` de son
site, ou un visuel de référence pour un projet qui n'est pas un site. L'aperçu web la reproduit.
Si l'image change, on met à jour l'aperçu, jamais l'inverse.

| Fichier | Image de référence | Bouton « Essayer » |
|---|---|---|
| `portail-but-info.html` | `png/portail-but-info.png`, `og:image` de fiches-but-info.fr | oui |
| `graphe-philosophie.html` | `png/graphe-philosophie.png`, `og:image` de philo.myprisme.fr | oui |
| `industrialist-calculator.html` | l'image déjà publiée : https://industrialist.myprisme.fr/og-image.png | oui |
| `leafy-life.html` | `png/leafy-life.png`, composé avec les ressources du jeu | non, ce n'est pas un site |
| `bobs.html` | `references/bobs-video.png`, une image de la vidéo des Trophées | non |
| `piou.html` | `references/piou-site.png`, la page d'accueil de piou-nine.vercel.app | oui |
| `jeu-simon.html` | l'écran dessiné par `simon.py` (fond noir, quatre cercles, boutons de mode) | non |
| `sudoku-graphes.html` | la grille colorée produite par le programme (`graphe_colore_9x9.dot`) | non |
| `myprism.html` | l'interface de MyPrism (couleurs de `app.css`, icône) et un message relayé | non |
| `projets-premiere.html` | l'histogramme du lancer de dés et la suite de Conway | non |
| `portfolio.html` | `png/portfolio.png`, aussi l'`og:image` de myprisme.fr (`site/public/og-image.png`) | non, on y est déjà |

Le site Astro lit ces fichiers directement (`site/src/lib/apercus.ts`) : modifier un aperçu
ici suffit, il n'y a pas de copie à tenir à jour. `polices/` et `img/` sont recopiés dans
`site/public/apercus/` au début de chaque build.

Chaque fichier contient un bloc `.og-<nom>` dont toutes les tailles s'écrivent
`calc(N * var(--u))`. Dans l'image, `--u` vaut `1px`, donc le bloc fait 1200 × 630.
Dans l'aperçu, le composant du portfolio redéfinit `--u: calc(100cqw / 1200)`, et le bloc
suit la largeur de sa carte, exactement comme une image redimensionnée.

## Refaire les images

```
npm i -D puppeteer-core
node apercus/rendu.mjs apercus/portail-but-info.html apercus/png/portail-but-info.png .og-portail
node apercus/rendu.mjs apercus/graphe-philosophie.html apercus/png/graphe-philosophie.png .og-philo
```

Même chose pour les autres, avec le sélecteur du bloc : `.og-leafy`, `.og-bobs`, `.og-piou`,
`.og-simon`, `.og-sudoku`, `.og-premiere`, `.og-portfolio`.

Sans puppeteer, Chrome seul suffit pour un aperçu qui remplit toute la page :
`chrome --headless=new --hide-scrollbars --window-size=1200,630 --screenshot=apercus/png/portfolio.png apercus/portfolio.html`
(puis recopier le PNG dans `site/public/og-image.png`).

`rendu.mjs` utilise le Chrome installé (`C:/Program Files/Google/Chrome/Application/chrome.exe`).

## Balises des deux sites (en ligne depuis le 5 décembre 2026)

Copier le PNG à la racine du site sous le nom `og-image.png`, puis ajouter dans le `<head>` :

Portail (fiches-but-info.fr) :
```html
<meta property="og:type" content="website">
<meta property="og:title" content="Portail BUT Info : les outils de la promo">
<meta property="og:description" content="Fiches, quiz, groupes de révision, messagerie chiffrée, emploi du temps : une seule connexion.">
<meta property="og:url" content="https://fiches-but-info.fr/">
<meta property="og:image" content="https://fiches-but-info.fr/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Portail BUT Info, les outils de révision de la promo de BUT informatique de l'IUT d'Orsay">
<meta name="twitter:card" content="summary_large_image">
```

Philo (philo.myprisme.fr), dont les autres balises `og:` existent déjà :
```html
<meta property="og:image" content="https://philo.myprisme.fr/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Graphe Philosophie : les 17 notions du bac de philo, expliquées et reliées">
<meta name="twitter:card" content="summary_large_image">
```

Sur le Portail, `build_site.py` réécrit `site/` à chaque exécution : l'image et les balises
s'ajoutent dans le gabarit de la page d'accueil, et le PNG est copié dans `site/` par le build.

## Polices

Les polices de `polices/` viennent des sites eux-mêmes. Toutes sont sous licence SIL Open Font
License : Playwrite FR Moderne, Atkinson Hyperlegible, JetBrains Mono, Literata, Inter,
Audiowide, IBM Plex et Press Start 2P (Bobs).
