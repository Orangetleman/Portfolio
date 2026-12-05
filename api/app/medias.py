"""Médias : photos envoyées depuis l'admin.

Chaque image est réduite (2400 px au plus), convertie en WebP et nommée par son empreinte :
le même fichier envoyé deux fois n'est stocké qu'une fois. Les métadonnées EXIF (lieu compris)
sont retirées ; seuls l'appareil, l'objectif et les réglages sont gardés, pour la légende.
"""
from __future__ import annotations

import hashlib
import io
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import ExifTags, Image, ImageOps

from . import config
from .auth import exiger_session
from .base import base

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


def _ligne(r):
    return {k: r[k] for k in ('id_media', 'fichier', 'texte_alt', 'legende', 'largeur', 'hauteur', 'pris_le',
                              'appareil', 'objectif', 'reglages')} | {'url': f"/medias/{r['fichier']}"}


@routeur.get('')
def liste():
    return [_ligne(r) for r in base().execute('SELECT * FROM media ORDER BY id_media DESC')]


@routeur.post('')
async def envoyer(request: Request):
    brut = await request.body()
    if not brut:
        raise HTTPException(400, 'Fichier vide.')
    if len(brut) > TAILLE_MAX:
        raise HTTPException(413, 'Image trop lourde (90 Mo au plus).')
    try:
        img = Image.open(io.BytesIO(brut))
        meta = _exif(img)
        img.draft('RGB', (COTE_MAX, COTE_MAX))  # JPEG : décodé déjà réduit, peu de mémoire sur le Pi
        img = ImageOps.exif_transpose(img)
        img.thumbnail((COTE_MAX, COTE_MAX))
        if img.mode not in ('RGB', 'RGBA'):
            img = img.convert('RGBA' if 'A' in img.getbands() else 'RGB')
    except Exception:  # noqa: BLE001
        raise HTTPException(415, 'Ce fichier n\'est pas une image lisible.')
    sortie = io.BytesIO()
    img.save(sortie, 'WEBP', quality=82, method=6)  # sans exif : rien sur le lieu ne sort
    donnees = sortie.getvalue()
    nom = hashlib.sha256(donnees).hexdigest()[:16] + '.webp'
    config.MEDIAS.mkdir(parents=True, exist_ok=True)
    (config.MEDIAS / nom).write_bytes(donnees)
    c = base()
    c.execute('INSERT OR IGNORE INTO media(fichier, type_media, largeur, hauteur, pris_le, appareil, objectif, reglages) '
              "VALUES(?, 'image', ?, ?, ?, ?, ?, ?)",
              (nom, img.width, img.height, meta.get('pris_le'), meta.get('appareil'), meta.get('objectif'), meta.get('reglages')))
    return _ligne(c.execute('SELECT * FROM media WHERE fichier=?', (nom,)).fetchone())


@routeur.put('/{id_media}')
async def modifier(id_media: int, request: Request):
    d = await request.json()
    c = base()
    c.execute('UPDATE media SET texte_alt=?, legende=?, appareil=?, objectif=?, reglages=? WHERE id_media=?',
              (d.get('texte_alt'), d.get('legende'), d.get('appareil'), d.get('objectif'), d.get('reglages'), id_media))
    r = c.execute('SELECT * FROM media WHERE id_media=?', (id_media,)).fetchone()
    if not r:
        raise HTTPException(404)
    return _ligne(r)


def utilisations(c, fichier: str) -> list[str]:
    url = f'/medias/{fichier}'
    lieux = [r[0] for r in c.execute('SELECT f.titre FROM bloc b JOIN fiche f USING(id_fiche) WHERE b.contenu LIKE ?', (f'%{url}%',))]
    if c.execute('SELECT 1 FROM personne WHERE photo=?', (url,)).fetchone():
        lieux.append('photo de profil')
    return lieux


@routeur.delete('/{id_media}')
def supprimer(id_media: int):
    c = base()
    r = c.execute('SELECT fichier FROM media WHERE id_media=?', (id_media,)).fetchone()
    if not r:
        raise HTTPException(404)
    lieux = utilisations(c, r[0])
    if lieux:
        raise HTTPException(409, f'Image encore utilisée : {", ".join(lieux)}.')
    c.execute('DELETE FROM media WHERE id_media=?', (id_media,))
    (config.MEDIAS / r[0]).unlink(missing_ok=True)
    return {'ok': True}
