import json
from pathlib import Path

import pytest

from app import donnees

CONTENU = json.loads((Path(__file__).resolve().parents[2] / 'data' / 'contenu.json').read_text(encoding='utf-8'))


def normaliser(x):
    """Ignore ce qui n'a pas de sens pour le site : clés « _ », valeurs vides, faux."""
    if isinstance(x, dict):
        return {k: normaliser(v) for k, v in x.items()
                if not k.startswith('_') and v not in (None, [], False, {})}
    if isinstance(x, list):
        return [normaliser(v) for v in x]
    return x


@pytest.fixture
def c():
    c = donnees.connecter(':memory:')
    donnees.importer(c, CONTENU)
    return c


def test_aller_retour_sans_perte(c):
    export = donnees.exporter(c)
    assert export.pop('cv')['nom']  # calculé à partir du reste, pas stocké
    assert normaliser(export) == normaliser(CONTENU)


def test_cv_pdf_une_page_et_texte_lisible(c):
    from app import cv
    x = donnees.exporter(c)['cv']
    assert x['fichier'].startswith('CV-') and x['projets'] and x['langages']
    b = cv.pdf(x)
    assert b.startswith(b'%PDF') and b'/Count 1 ' in b  # une seule page
    assert b'Helvetica' in b


def test_reimport_garde_moi(c):
    idp = c.execute('SELECT id_personne FROM personne WHERE est_moi=1').fetchone()[0]
    donnees.importer(c, CONTENU)
    assert c.execute('SELECT id_personne FROM personne WHERE est_moi=1').fetchone()[0] == idp


def test_brouillon_absent_du_site(c):
    t, p = donnees.lire(c, 'bobs')
    p['visibilite'] = 'brouillon'
    donnees.ecrire(c, t, p)
    site = donnees.exporter(c)
    assert 'bobs' not in [x['slug'] for x in site['projets']]
    assert all(r['cible'] != 'bobs' for x in site['projets'] for r in x.get('relations', []))
    assert 'bobs' in [x['slug'] for x in donnees.exporter(c, publiques_seulement=False)['projets']]


def test_notes_privees_jamais_publiees(c):
    t, p = donnees.lire(c, 'portail-but-info')
    assert p['_note']
    assert '_note' not in next(x for x in donnees.exporter(c)['projets'] if x['slug'] == 'portail-but-info')


def test_ecrire_cree_une_revision(c):
    t, p = donnees.lire(c, 'piou')
    p['accroche'] = 'Nouvelle accroche'
    idf = donnees.ecrire(c, t, p)
    r = c.execute('SELECT instantane FROM revision WHERE id_fiche=?', (idf,)).fetchone()
    assert json.loads(r[0])['accroche'] == 'Nouvelle accroche'


def test_erreur_annule_tout(c):
    t, p = donnees.lire(c, 'piou')
    avant = donnees.lire(c, 'piou')[1]
    p['tags'] = ['python', 'tag-qui-nexiste-pas']
    with pytest.raises(donnees.Invalide):
        donnees.ecrire(c, t, p)
    assert donnees.lire(c, 'piou')[1] == avant
