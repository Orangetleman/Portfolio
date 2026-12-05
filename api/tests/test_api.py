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


def test_medias_pdf_remplacer_et_lot(client, tmp_path, monkeypatch):
    import io
    from PIL import Image
    t, c = client
    monkeypatch.setattr(config, 'MEDIAS', tmp_path)
    t.cookies.set('session', 'jeton-test')
    pdf = t.post('/api/medias?nom=CV.pdf&dossier=Documents', content=b'%PDF-1.4 essai', headers=ORIGINE).json()
    assert pdf['type'] == 'pdf' and pdf['fichier'].endswith('.pdf') and pdf['dossier'] == 'Documents' and pdf['nom_original'] == 'CV.pdf'
    def image(couleur):
        b = io.BytesIO()
        Image.new('RGB', (40, 30), couleur).save(b, 'PNG')
        return b.getvalue()
    a = t.post('/api/medias', content=image('red'), headers=ORIGINE).json()
    # a sert dans une galerie de Piou
    d = t.get('/api/fiches/piou').json()['donnees']
    d.setdefault('blocs', []).append({'type': 'galerie', 'elements': [{'media': a['url'], 'alt': 'x'}]})
    t.put('/api/fiches/piou', json={'donnees': d}, headers=ORIGINE)
    liste = {m['id_media']: m for m in t.get('/api/medias').json()}
    assert liste[a['id_media']]['usages'][0]['slug'] == 'piou' and liste[pdf['id_media']]['usages'] == []
    # remplacer : la fiche pointe vers le nouveau fichier, l'ancien disparaît
    b = t.post(f"/api/medias/{a['id_media']}/remplacer", content=image('blue'), headers=ORIGINE).json()
    assert b['url'] != a['url'] and b['usages'][0]['slug'] == 'piou'
    assert b['url'] in str(t.get('/api/fiches/piou').json()['donnees']['blocs'])
    assert not (tmp_path / a['fichier']).exists()
    # lot : le PDF libre part, l'image utilisée reste
    r = t.post('/api/medias/lot', json={'ids': [pdf['id_media'], b['id_media']], 'action': 'supprimer'}, headers=ORIGINE).json()
    assert r['faits'] == [pdf['id_media']] and r['refuses'][0]['id'] == b['id_media']


def test_migration_ancienne_base(tmp_path):
    import sqlite3
    from app import donnees
    chemin = tmp_path / 'vieille.db'
    v = sqlite3.connect(chemin)
    v.executescript((config.RACINE_DEPOT / 'db' / 'schema.sql').read_text(encoding='utf-8').replace(
        "  nom_original TEXT,         -- nom du fichier envoyé, pour s'y retrouver\n  poids      INTEGER,        -- octets\n"
        "  dossier    TEXT,           -- rangement libre dans la médiathèque\n  ajoute_le  TEXT DEFAULT (datetime('now'))\n", '').replace(
        "  reglages   TEXT,           -- ex.", "  reglages   TEXT            -- ex."))
    v.close()
    c = donnees.connecter(chemin)
    assert {'poids', 'dossier', 'ajoute_le', 'nom_original'} <= {r[1] for r in c.execute('PRAGMA table_info(media)')}


def test_compteur_de_visites(client):
    t, c = client
    nav = {'User-Agent': 'Mozilla/5.0 (iPhone) Mobile', 'Origin': 'https://myprisme.fr'}
    for chemin in ('/', '/projets/piou/', '/projets/piou'):
        assert t.post('/api/visite', content=json.dumps({'c': chemin, 'r': 'github.com'}), headers=nav).status_code == 204
    # robots, refus de suivi et chemins douteux : rien d'enregistré
    t.post('/api/visite', content='{"c": "/"}', headers={'User-Agent': 'Googlebot/2.1'})
    t.post('/api/visite', content='{"c": "/"}', headers={**nav, 'Sec-GPC': '1'})
    t.post('/api/visite', content='{"c": "javascript:alert(1)"}', headers=nav)
    lignes = c.execute('SELECT chemin, referent, appareil, visiteur FROM visite').fetchall()
    assert [l[0] for l in lignes] == ['/', '/projets/piou', '/projets/piou']
    assert {l[2] for l in lignes} == {'mobile'} and len({l[3] for l in lignes}) == 1
    assert t.get('/api/frequentation').status_code == 401
    t.cookies.set('session', 'jeton-test')
    f = t.get('/api/frequentation?jours=7').json()
    assert f['vues'] == 3 and f['visiteurs'] == 1 and len(f['serie']) == 7
    assert f['pages'][0] == {'nom': '/projets/piou', 'vues': 2}


def test_selections(client):
    t, c = client
    t.cookies.set('session', 'jeton-test')
    t.headers['Origin'] = config.ORIGINE
    publics = [r[0] for r in c.execute("SELECT slug FROM fiche WHERE type_fiche='projet' AND visibilite='publique' LIMIT 2")]
    r = t.post('/api/selections', json={'titre': 'Pour X', 'message': 'Bonjour', 'fiches': [*publics, 'inexistant']})
    assert r.status_code == 200
    s = t.get('/api/selections').json()[0]
    assert s['fiches'] == publics and s['ouvertures'] == 0
    assert donnees.exporter(c)['selections'][0]['fiches'] == publics
    # une sélection expirée n'est plus construite, et une sauvegarde complète la garde
    t.put(f"/api/selections/{s['id']}", json={'titre': 'Pour X', 'expire_le': '2000-01-01', 'fiches': publics})
    assert donnees.exporter(c)['selections'] == []
    complet = donnees.exporter(c, publiques_seulement=False)
    donnees.importer(c, complet)
    assert [x['jeton'] for x in t.get('/api/selections').json()] == [s['jeton']]
    assert t.post('/api/selections', json={'titre': ' '}).status_code == 422


def test_version_anglaise(client):
    from app import traduction
    t, c = client
    t.cookies.set('session', 'jeton-test')
    t.headers['Origin'] = config.ORIGINE
    segments = t.get('/api/traductions').json()
    assert segments and all(s['etat'] == 'manquant' for s in segments)
    sources = {s['source'] for s in segments}
    assert 'piou' not in sources and not any(s.startswith(('https://', '/medias/')) for s in sources)  # ni slugs ni adresses
    piou = next(s for s in segments if s['lieu'] == 'projets/piou/titre')
    t.put('/api/traductions', json={'source': piou['source'], 'en': 'Tweet', 'lieu': piou['lieu']})
    en = traduction.export_anglais(c)
    p = next(x for x in en['projets'] if x['slug'] == 'piou')
    assert p['titre'] == 'Tweet' and en['cv']['fichier'].endswith('-EN.pdf') and en['langue'] == 'en'
    # le français change : l'ancien anglais du même endroit est proposé
    donnees_piou = t.get('/api/fiches/piou').json()
    t.put('/api/fiches/piou', json={'donnees': {**donnees_piou['donnees'], 'titre': 'Piou piou'}, 'version': donnees_piou['version']})
    revoir = next(s for s in t.get('/api/traductions').json() if s['lieu'] == 'projets/piou/titre')
    assert revoir['etat'] == 'a_revoir' and revoir['proposition'] == 'Tweet'
    # la sauvegarde complète garde les traductions
    complet = donnees.exporter(c, publiques_seulement=False)
    donnees.importer(c, complet)
    assert traduction.dictionnaire(c)[piou['source']] == 'Tweet'


def test_traduction_jamais_perdue(client):
    t, c = client
    t.cookies.set('session', 'jeton-test')
    t.headers['Origin'] = config.ORIGINE
    s = t.get('/api/traductions').json()[0]
    for en in ('One', 'Two', ''):
        t.put('/api/traductions', json={'source': s['source'], 'en': en, 'lieu': s['lieu']})
    assert [v['en'] for v in t.get('/api/traductions/versions', params={'source': s['source']}).json()] == ['Two', 'One']


def test_deepl(client, monkeypatch):
    from app import traduction
    t, c = client
    t.cookies.set('session', 'jeton-test')
    t.headers['Origin'] = config.ORIGINE
    vrai = traduction._deepl
    monkeypatch.setattr(traduction, '_deepl', lambda textes: [f'EN {x}' for x in textes])
    traduits = t.post('/api/traductions/deepl', json={}, headers=ORIGINE).json()
    assert traduits and all(v == f'EN {k}' for k, v in traduits.items())
    segs = t.get('/api/traductions').json()
    assert all(s['etat'] == 'ok' and s['auto'] for s in segs)
    s = segs[0]
    t.put('/api/traductions', json={'source': s['source'], 'en': s['en'], 'lieu': s['lieu']})  # « OK » : relu
    assert not next(x for x in t.get('/api/traductions').json() if x['source'] == s['source'])['auto']
    monkeypatch.delenv('DEEPL_CLE', raising=False)
    monkeypatch.setattr(traduction, '_deepl', vrai)
    assert t.post('/api/traductions/deepl', json={'sources': [s['source']]}, headers=ORIGINE).status_code == 400
