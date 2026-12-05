import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import auth, base, config, donnees
from app.main import app

CONTENU = json.loads((Path(__file__).resolve().parents[2] / 'data' / 'contenu.json').read_text(encoding='utf-8'))
ORIGINE = {'Origin': config.ORIGINE}


@pytest.fixture
def client():
    c = donnees.connecter(':memory:')
    donnees.importer(c, CONTENU)
    base.remplacer(c)
    idp = c.execute('SELECT id_personne FROM personne WHERE est_moi=1').fetchone()[0]
    c.execute("INSERT INTO session(empreinte, expire_le, id_personne) VALUES(?, '2999-01-01 00:00:00', ?)",
              (auth.empreinte('jeton-test'), idp))
    t = TestClient(app, base_url=config.ORIGINE)
    yield t, c
    base.remplacer(None)


def test_sans_session_tout_est_ferme(client):
    t, _ = client
    assert t.get('/api/fiches').status_code == 401
    assert t.get('/api/auth/etat').json() == {'connecte': False, 'passkeys': 0}


def test_ecriture_depuis_un_autre_site_refusee(client):
    t, _ = client
    t.cookies.set('session', 'jeton-test')
    r = t.put('/api/fiches/piou', json={'donnees': {}}, headers={'Origin': 'https://ailleurs.example'})
    assert r.status_code == 403


def test_modifier_une_fiche(client):
    t, _ = client
    t.cookies.set('session', 'jeton-test')
    d = t.get('/api/fiches/piou').json()['donnees']
    d['accroche'] = 'Récolter les miettes.'
    assert t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE).json()['donnees']['accroche'] == 'Récolter les miettes.'
    assert any(x['slug'] == 'piou' for x in t.get('/api/bureau').json()['a_publier'])
    assert len(t.get('/api/fiches/piou/revisions').json()) == 1


def test_renommer_le_slug(client):
    t, c = client
    t.cookies.set('session', 'jeton-test')
    d = t.get('/api/fiches/piou').json()['donnees']
    d['slug'] = 'piou-le-jeu'
    assert t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE).status_code == 200
    assert t.get('/api/fiches/piou-le-jeu').status_code == 200


def test_erreur_lisible(client):
    t, _ = client
    t.cookies.set('session', 'jeton-test')
    d = t.get('/api/fiches/piou').json()['donnees']
    d['couleur'] = 'bleu'
    r = t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE)
    assert r.status_code == 422 and 'couleur' in r.json()['detail']


def test_nouvelle_fiche_en_brouillon(client):
    t, c = client
    t.cookies.set('session', 'jeton-test')
    r = t.post('/api/fiches', json={'type': 'projet', 'donnees': {'slug': 'essai', 'titre': 'Essai'}}, headers=ORIGINE)
    assert r.json()['visibilite'] == 'brouillon'
    assert 'essai' not in [p['slug'] for p in donnees.exporter(c)['projets']]


def test_a_completer(client):
    t, _ = client
    t.cookies.set('session', 'jeton-test')
    champs = {(x['slug'], x['champ']) for x in t.get('/api/bureau').json()['a_completer']}
    assert ('piou', 'mon rôle') in champs or any(s == 'piou' for s, _ in champs)
    assert (None, 'bio') in champs


def test_code_installation(client, monkeypatch):
    t, c = client
    from app import outils
    monkeypatch.setattr(donnees, 'connecter', lambda *a: c)
    outils.main(['code'])
    assert t.post('/api/auth/inscription/options', json={'code': 'FAUX-CODE'}, headers=ORIGINE).status_code == 403


def test_interface_servie(client):
    t, _ = client
    r = t.get('/contenu/piou')
    assert r.status_code == 200 and 'admin.js' in r.text
    assert "script-src 'self'" in r.headers['content-security-policy']


def test_envoyer_une_photo(client, tmp_path, monkeypatch):
    import io
    from PIL import Image
    t, c = client
    monkeypatch.setattr(config, 'MEDIAS', tmp_path)
    t.cookies.set('session', 'jeton-test')
    img = io.BytesIO()
    Image.new('RGB', (4000, 3000), '#3fc79a').save(img, 'JPEG')
    m = t.post('/api/medias', content=img.getvalue(), headers=ORIGINE).json()
    assert m['largeur'] == 2400 and m['url'].endswith('.webp')
    assert (tmp_path / m['fichier']).exists()
    assert t.get(m['url']).status_code == 200
    assert t.post('/api/medias', content=b'pas une image', headers=ORIGINE).status_code == 415
    # utilisée comme photo de profil : impossible à supprimer
    moi = t.get('/api/referentiels').json()['moi']
    moi['photo'] = m['url']
    t.put('/api/referentiels', json={'moi': moi}, headers=ORIGINE)
    assert t.delete(f"/api/medias/{m['id_media']}", headers=ORIGINE).status_code == 409


def test_conflit_de_version(client):
    t, _ = client
    t.cookies.set('session', 'jeton-test')
    f = t.get('/api/fiches/piou').json()
    d, v = f['donnees'], f['version']
    t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE)
    import time; time.sleep(1.1)
    d['accroche'] = 'autre'
    t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE)
    assert t.put('/api/fiches/piou', json={'donnees': d, 'version': v}, headers=ORIGINE).status_code == 409
    assert t.put('/api/fiches/piou', json={'donnees': d, 'version': v, 'forcer': True}, headers=ORIGINE).status_code == 200
