"""Médias : images, vidéos et PDF envoyés depuis l'admin.

- Les images sont réduites (2400 px au plus) et converties en WebP ; les métadonnées EXIF
  (lieu compris) sont retirées, seuls l'appareil, l'objectif et les réglages sont gardés.
- Les vidéos (MP4, WebM) et les PDF sont gardés tels quels.
- Chaque fichier est nommé par son empreinte : le même fichier envoyé deux fois n'est stocké
  qu'une fois, et un fichier ne change jamais de contenu (on peut le mettre en cache longtemps).
- Remplacer un média met à jour toutes les fiches qui l'utilisent.
"""
from __future__ import annotations

import hashlib
import io
import shutil
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import ExifTags, Image, ImageOps

from . import config
from .auth import exiger_session
from .base import base
from .donnees import transaction

routeur = APIRouter(prefix='/api/medias', dependencies=[Depends(exiger_session)])
TAILLE_MAX = 90 * 1024 * 1024  # Cloudflare refuse au-delà de 100 Mo
COTE_MAX = 2400


def _exif(img):
    try:
        ex = img.getexif()
        base_ = {ExifTags.TAGS.get(k, k): v for k, v in ex.items()}
        det = {ExifTags.TAGS.get(k, k): v for k, v in ex.get_ifd(ExifTags.IFD.Exif).items()}
    except Exception:  # noqa: BLE001
        return {}
    appareil = ' '.join(str(x).strip() for x in (base_.get('Make'), base_.get('Model')) if x) or None
    reglages = []
    if det.get('FocalLength'):
        reglages.append(f"{float(det['FocalLength']):g} mm")
    if det.get('FNumber'):
        reglages.append(f"f/{float(det['FNumber']):g}")
    if det.get('ExposureTime'):
        t = float(det['ExposureTime'])
        reglages.append(f"1/{round(1 / t)} s" if 0 < t < 1 else f"{t:g} s")
    if det.get('ISOSpeedRatings'):
        reglages.append(f"ISO {det['ISOSpeedRatings']}")
    pris = det.get('DateTimeOriginal')
    try:
        pris = datetime.strptime(str(pris), '%Y:%m:%d %H:%M:%S').strftime('%Y-%m-%d') if pris else None
    except ValueError:
        pris = None
    return {'appareil': appareil, 'objectif': det.get('LensModel'), 'reglages': ' · '.join(reglages) or None, 'pris_le': pris}


def _nature(brut: bytes) -> tuple[str, str] | None:
    """(type_media, extension) d'un fichier qu'on garde tel quel, d'après ses premiers octets."""
    if brut[:5] == b'%PDF-':
        return 'pdf', 'pdf'
    if brut[4:8] == b'ftyp':
        return 'video', 'mp4'
    if brut[:4] == b'\x1a\x45\xdf\xa3':
        return 'video', 'webm'
    return None


def _preparer(brut: bytes) -> dict:
    """Le fichier à stocker et ce qu'on en sait."""
    if not brut:
        raise HTTPException(400, 'Fichier vide.')
    if len(brut) > TAILLE_MAX:
        raise HTTPException(413, 'Fichier trop lourd (90 Mo au plus).')
    nature = _nature(brut)
    if nature:
        return {'type': nature[0], 'octets': brut, 'ext': nature[1], 'largeur': None, 'hauteur': None, 'meta': {}}
    try:
        img = Image.open(io.BytesIO(brut))
        meta = _exif(img)
        anime = getattr(img, 'is_animated', False)
        if not anime:
            img.draft('RGB', (COTE_MAX, COTE_MAX))  # JPEG : décodé déjà réduit, peu de mémoire sur le Pi
            img = ImageOps.exif_transpose(img)
            img.thumbnail((COTE_MAX, COTE_MAX))
            if img.mode not in ('RGB', 'RGBA'):
                img = img.convert('RGBA' if 'A' in img.getbands() else 'RGB')
        sortie = io.BytesIO()
        img.save(sortie, 'WEBP', quality=82, method=4 if anime else 6, save_all=anime)  # sans exif
    except Exception:  # noqa: BLE001
        raise HTTPException(415, 'Fichier non reconnu : images, vidéos MP4/WebM et PDF seulement.')
    return {'type': 'image', 'octets': sortie.getvalue(), 'ext': 'webp', 'largeur': img.width, 'hauteur': img.height, 'meta': meta}


def _stocker(c, f: dict, nom_original: str | None, dossier: str | None) -> int:
    nom = hashlib.sha256(f['octets']).hexdigest()[:16] + '.' + f['ext']
    config.MEDIAS.mkdir(parents=True, exist_ok=True)
    chemin = config.MEDIAS / nom
    if not chemin.exists():
        chemin.write_bytes(f['octets'])
    m = f['meta']
    c.execute('INSERT OR IGNORE INTO media(fichier, type_media, largeur, hauteur, pris_le, appareil, objectif, reglages, '
              "nom_original, poids, dossier, ajoute_le) VALUES(?,?,?,?,?,?,?,?,?,?,?, datetime('now'))",
              (nom, f['type'], f['largeur'], f['hauteur'], m.get('pris_le'), m.get('appareil'), m.get('objectif'),
               m.get('reglages'), (nom_original or '')[:120] or None, len(f['octets']), dossier or None))
    return c.execute('SELECT id_media FROM media WHERE fichier=?', (nom,)).fetchone()[0]


def _textes(c):
    """Tous les endroits où une adresse de média peut apparaître : (titre, slug, texte)."""
    for r in c.execute('SELECT f.titre, f.slug, b.contenu FROM bloc b JOIN fiche f USING(id_fiche)'):
        yield r[0], r[1], r[2] or ''
    for r in c.execute('SELECT f.titre, f.slug, l.url FROM lien l JOIN fiche f USING(id_fiche)'):
        yield r[0], r[1], r[2] or ''
    for r in c.execute('SELECT prenom, est_moi, photo FROM personne WHERE photo IS NOT NULL'):
        yield ('Photo de profil' if r[1] else f'Photo de {r[0]}'), None, r[2]
    for r in c.execute('SELECT p.prenom, l.url FROM lien l JOIN personne p USING(id_personne)'):
        yield f'Liens de {r[0]}', None, r[1] or ''


def utilisations(c, fichier: str, textes=None) -> list[dict]:
    url = f'/medias/{fichier}'
    vus, sortie = set(), []
    for titre, slug, texte in (textes if textes is not None else _textes(c)):
        if url in texte and (titre, slug) not in vus:
            vus.add((titre, slug))
            sortie.append({'titre': titre, 'slug': slug})
    return sortie


def _ligne(r, usages=None):
    d = {k: r[k] for k in ('id_media', 'fichier', 'texte_alt', 'legende', 'largeur', 'hauteur', 'pris_le', 'appareil',
                           'objectif', 'reglages', 'nom_original', 'poids', 'dossier', 'ajoute_le')}
    d['type'] = r['type_media']
    d['url'] = f"/medias/{r['fichier']}"
    if usages is not None:
        d['usages'] = usages
    return d


def _un(c, id_media):
    r = c.execute('SELECT * FROM media WHERE id_media=?', (id_media,)).fetchone()
    if not r:
        raise HTTPException(404, 'Média introuvable.')
    return r


@routeur.get('')
def liste():
    c = base()
    textes = list(_textes(c))
    return [_ligne(r, utilisations(c, r['fichier'], textes))
            for r in c.execute('SELECT * FROM media ORDER BY ajoute_le DESC, id_media DESC')]


@routeur.get('/stats')
def stats():
    c = base()
    n, poids = c.execute('SELECT COUNT(*), COALESCE(SUM(poids), 0) FROM media').fetchone()
    libre = shutil.disk_usage(config.MEDIAS if config.MEDIAS.exists() else config.MEDIAS.parent).free
    return {'nombre': n, 'poids': poids, 'libre': libre}


@routeur.post('')
async def envoyer(request: Request):
    f = _preparer(await request.body())
    c = base()
    i = _stocker(c, f, request.query_params.get('nom'), request.query_params.get('dossier'))
    return _ligne(_un(c, i), utilisations(c, _un(c, i)['fichier']))


@routeur.put('/{id_media}')
async def modifier(id_media: int, request: Request):
    d = await request.json()
    c = base()
    _un(c, id_media)
    c.execute('UPDATE media SET texte_alt=?, legende=?, appareil=?, objectif=?, reglages=?, nom_original=?, dossier=? '
              'WHERE id_media=?',
              (d.get('texte_alt') or None, d.get('legende') or None, d.get('appareil') or None, d.get('objectif') or None,
               d.get('reglages') or None, (d.get('nom_original') or '')[:120] or None, (d.get('dossier') or '').strip() or None,
               id_media))
    r = _un(c, id_media)
    return _ligne(r, utilisations(c, r['fichier']))


@routeur.post('/{id_media}/remplacer')
async def remplacer(id_media: int, request: Request):
    """Nouveau fichier à la place de l'ancien, partout où il servait."""
    f = _preparer(await request.body())
    c = base()
    ancien = _un(c, id_media)
    with transaction(c):
        nouveau = _stocker(c, f, request.query_params.get('nom') or ancien['nom_original'], ancien['dossier'])
        if nouveau == id_media:
            return _ligne(ancien, utilisations(c, ancien['fichier']))
        n = _un(c, nouveau)
        a, b = f"/medias/{ancien['fichier']}", f"/medias/{n['fichier']}"
        touchees = {r[0] for r in c.execute('SELECT id_fiche FROM bloc WHERE contenu LIKE ?', (f'%{a}%',))}
        touchees |= {r[0] for r in c.execute('SELECT id_fiche FROM lien WHERE url = ? AND id_fiche IS NOT NULL', (a,))}
        c.execute('UPDATE bloc SET contenu = replace(contenu, ?, ?) WHERE contenu LIKE ?', (a, b, f'%{a}%'))
        c.execute('UPDATE lien SET url = ? WHERE url = ?', (b, a))
        c.execute('UPDATE personne SET photo = ? WHERE photo = ?', (b, a))
        for idf in touchees:
            c.execute("UPDATE fiche SET modifie_le = datetime('now') WHERE id_fiche = ?", (idf,))
        if c.execute("SELECT 1 FROM personne WHERE photo = ?", (b,)).fetchone():
            c.execute("INSERT INTO reglage(cle, valeur) VALUES('referentiels_modifies', json_quote(datetime('now'))) "
                      'ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur')
        if f['type'] == ancien['type_media']:  # la description reste vraie
            c.execute('UPDATE media SET texte_alt = COALESCE(texte_alt, ?), legende = COALESCE(legende, ?) WHERE id_media = ?',
                      (ancien['texte_alt'], ancien['legende'], nouveau))
        c.execute('DELETE FROM media WHERE id_media = ?', (id_media,))
    (config.MEDIAS / ancien['fichier']).unlink(missing_ok=True)
    r = _un(c, nouveau)
    return _ligne(r, utilisations(c, r['fichier']))


def _supprimer(c, id_media):
    r = _un(c, id_media)
    lieux = utilisations(c, r['fichier'])
    if lieux:
        raise HTTPException(409, f'Encore utilisé : {", ".join(x["titre"] for x in lieux)}.')
    c.execute('DELETE FROM media WHERE id_media=?', (id_media,))
    (config.MEDIAS / r['fichier']).unlink(missing_ok=True)


@routeur.delete('/{id_media}')
def supprimer(id_media: int):
    _supprimer(base(), id_media)
    return {'ok': True}


@routeur.post('/lot')
async def lot(request: Request):
    """Une action sur plusieurs médias : supprimer, ou ranger dans un dossier."""
    d = await request.json()
    c = base()
    faits, refuses = [], []
    for i in d.get('ids') or []:
        try:
            if d.get('action') == 'supprimer':
                _supprimer(c, int(i))
            elif d.get('action') == 'dossier':
                _un(c, int(i))
                c.execute('UPDATE media SET dossier=? WHERE id_media=?', ((d.get('dossier') or '').strip() or None, int(i)))
            else:
                raise HTTPException(400, 'Action inconnue.')
            faits.append(i)
        except HTTPException as e:
            refuses.append({'id': i, 'raison': e.detail})
    return {'faits': faits, 'refuses': refuses}
