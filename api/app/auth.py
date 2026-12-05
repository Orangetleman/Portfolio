"""Connexion à l'admin par passkey seulement (RG24).

- La première passkey s'enregistre avec un code d'installation, créé sur le Pi par
  `python -m app.outils code` (valable 15 minutes, utilisable une fois).
- Ensuite, une passkey de plus s'ajoute depuis une session ouverte.
- La session est un cookie HttpOnly, SameSite=Strict ; la base n'en garde que l'empreinte.
"""
from __future__ import annotations

import hashlib
import json
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from webauthn import (generate_authentication_options, generate_registration_options, options_to_json,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                      ResidentKeyRequirement, UserVerificationRequirement)

from . import config, donnees
from .base import base

COOKIE = 'session'
DUREE_SESSION = timedelta(days=30)
routeur = APIRouter(prefix='/api/auth')

_defis: dict[str, tuple[bytes, float]] = {}
_essais: dict[str, deque] = defaultdict(deque)


def empreinte(jeton: str) -> str:
    return hashlib.sha256(jeton.encode()).hexdigest()


def _maintenant():
    return datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')


def limiter(request: Request):
    """Au plus 10 essais par minute et par adresse sur les routes de connexion."""
    ip = request.headers.get('cf-connecting-ip') or (request.client.host if request.client else '?')
    q, t = _essais[ip], time.monotonic()
    while q and t - q[0] > 60:
        q.popleft()
    if len(q) >= 10:
        raise HTTPException(429, 'Trop d\'essais, réessaie dans une minute.')
    q.append(t)


def _nouveau_defi(defi: bytes) -> str:
    for k in [k for k, (_, exp) in _defis.items() if exp < time.monotonic()]:
        _defis.pop(k, None)
    cle = secrets.token_urlsafe(16)
    _defis[cle] = (defi, time.monotonic() + 300)
    return cle


def _prendre_defi(cle: str) -> bytes:
    d = _defis.pop(cle or '', None)
    if not d or d[1] < time.monotonic():
        raise HTTPException(400, 'Délai dépassé, recommence.')
    return d[0]


def personne_connectee(request: Request) -> int | None:
    jeton = request.cookies.get(COOKIE)
    if not jeton:
        return None
    r = base().execute('SELECT id_personne FROM session WHERE empreinte=? AND expire_le > ?',
                       (empreinte(jeton), _maintenant())).fetchone()
    return r[0] if r else None


def exiger_session(request: Request) -> int:
    idp = personne_connectee(request)
    if idp is None:
        raise HTTPException(401, 'Connexion nécessaire.')
    return idp


def _ouvrir_session(response: Response, idp: int):
    jeton = secrets.token_urlsafe(32)
    expire = (datetime.now(timezone.utc) + DUREE_SESSION).strftime('%Y-%m-%d %H:%M:%S')
    c = base()
    c.execute('DELETE FROM session WHERE expire_le <= ?', (_maintenant(),))
    c.execute('INSERT INTO session(empreinte, expire_le, id_personne) VALUES(?,?,?)', (empreinte(jeton), expire, idp))
    response.set_cookie(COOKIE, jeton, max_age=int(DUREE_SESSION.total_seconds()), httponly=True,
                        secure=config.COOKIE_SECURISE, samesite='strict', path='/')


def _moi():
    r = base().execute('SELECT id_personne, prenom, nom FROM personne WHERE est_moi=1').fetchone()
    if not r:
        raise HTTPException(409, 'Importe d\'abord le contenu (python -m app.outils importer).')
    return r


@routeur.get('/etat')
def etat(request: Request):
    c = base()
    return {'connecte': personne_connectee(request) is not None,
            'passkeys': c.execute('SELECT COUNT(*) FROM passkey').fetchone()[0]}


# --- enregistrer une passkey ---------------------------------------------------------------

@routeur.post('/inscription/options', dependencies=[Depends(limiter)])
async def inscription_options(request: Request):
    corps = await request.json()
    if personne_connectee(request) is None:
        code = donnees.reglage(base(), 'code_installation')
        if not code or code['expire'] < time.time() or empreinte((corps.get('code') or '').strip().upper()) != code['empreinte']:
            raise HTTPException(403, 'Code d\'installation invalide ou expiré.')
    moi = _moi()
    deja = [PublicKeyCredentialDescriptor(id=base64url_to_bytes(r[0]))
            for r in base().execute('SELECT credential_id FROM passkey')]
    options = generate_registration_options(
        rp_id=config.RP_ID, rp_name=config.RP_NOM, user_name=moi['prenom'],
        user_display_name=f"{moi['prenom']} {moi['nom'] or ''}".strip(), user_id=str(moi['id_personne']).encode(),
        exclude_credentials=deja,
        authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED,
                                                               user_verification=UserVerificationRequirement.REQUIRED))
    return {'defi': _nouveau_defi(options.challenge), 'options': json.loads(options_to_json(options))}


@routeur.post('/inscription', dependencies=[Depends(limiter)])
async def inscription(request: Request, response: Response):
    corps = await request.json()
    connecte = personne_connectee(request)
    c = base()
    if connecte is None:
        code = donnees.reglage(c, 'code_installation')
        if not code or code['expire'] < time.time() or empreinte((corps.get('code') or '').strip().upper()) != code['empreinte']:
            raise HTTPException(403, 'Code d\'installation invalide ou expiré.')
    try:
        v = verify_registration_response(credential=corps['reponse'], expected_challenge=_prendre_defi(corps.get('defi')),
                                         expected_rp_id=config.RP_ID, expected_origin=config.ORIGINE,
                                         require_user_verification=True)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, 'Passkey refusée.')
    idp = _moi()['id_personne']
    c.execute('INSERT INTO passkey(credential_id, cle_publique, compteur, appareil, id_personne) VALUES(?,?,?,?,?)',
              (bytes_to_base64url(v.credential_id), v.credential_public_key, v.sign_count,
               (corps.get('appareil') or '')[:60] or None, idp))
    c.execute("DELETE FROM reglage WHERE cle='code_installation'")
    if connecte is None:
        _ouvrir_session(response, idp)
    return {'ok': True}


# --- se connecter --------------------------------------------------------------------------

@routeur.post('/connexion/options', dependencies=[Depends(limiter)])
def connexion_options():
    options = generate_authentication_options(rp_id=config.RP_ID, user_verification=UserVerificationRequirement.REQUIRED)
    return {'defi': _nouveau_defi(options.challenge), 'options': json.loads(options_to_json(options))}


@routeur.post('/connexion', dependencies=[Depends(limiter)])
async def connexion(request: Request, response: Response):
    corps = await request.json()
    rep = corps.get('reponse') or {}
    c = base()
    pk = c.execute('SELECT * FROM passkey WHERE credential_id=?', (rep.get('id'),)).fetchone()
    defi = _prendre_defi(corps.get('defi'))
    if not pk:
        raise HTTPException(403, 'Passkey inconnue.')
    try:
        v = verify_authentication_response(credential=rep, expected_challenge=defi, expected_rp_id=config.RP_ID,
                                           expected_origin=config.ORIGINE, credential_public_key=pk['cle_publique'],
                                           credential_current_sign_count=pk['compteur'], require_user_verification=True)
    except Exception:
        raise HTTPException(403, 'Passkey refusée.')
    c.execute('UPDATE passkey SET compteur=? WHERE id_passkey=?', (v.new_sign_count, pk['id_passkey']))
    _ouvrir_session(response, pk['id_personne'])
    return {'ok': True}


@routeur.post('/deconnexion')
def deconnexion(request: Request, response: Response):
    jeton = request.cookies.get(COOKIE)
    if jeton:
        base().execute('DELETE FROM session WHERE empreinte=?', (empreinte(jeton),))
    response.delete_cookie(COOKIE, path='/')
    return {'ok': True}


@routeur.post('/deconnecter-tout')
def deconnecter_tout(response: Response, idp: int = Depends(exiger_session)):
    base().execute('DELETE FROM session WHERE id_personne=?', (idp,))
    response.delete_cookie(COOKIE, path='/')
    return {'ok': True}


def creer_code() -> str:
    """Code d'ajout d'un appareil : 15 minutes, une seule utilisation."""
    alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    code = ''.join(secrets.choice(alphabet) for _ in range(4)) + '-' + ''.join(secrets.choice(alphabet) for _ in range(4))
    donnees.fixer_reglage(base(), 'code_installation', {'empreinte': empreinte(code), 'expire': time.time() + 900})
    return code


@routeur.post('/code')
def code_appareil(_: int = Depends(exiger_session)):
    return {'code': creer_code()}


@routeur.get('/passkeys')
def passkeys(_: int = Depends(exiger_session)):
    return [dict(id=r['id_passkey'], appareil=r['appareil'], cree_le=r['cree_le'])
            for r in base().execute('SELECT * FROM passkey ORDER BY id_passkey')]


@routeur.delete('/passkeys/{id_passkey}')
def supprimer_passkey(id_passkey: int, _: int = Depends(exiger_session)):
    c = base()
    if c.execute('SELECT COUNT(*) FROM passkey').fetchone()[0] <= 1:
        raise HTTPException(409, 'C\'est la dernière passkey : en ajouter une autre avant.')
    c.execute('DELETE FROM passkey WHERE id_passkey=?', (id_passkey,))
    return {'ok': True}
