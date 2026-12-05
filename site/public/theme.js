// Thème choisi à la main, appliqué avant le premier affichage.
var t = localStorage.getItem('theme');
if (t) document.documentElement.dataset.theme = t;
