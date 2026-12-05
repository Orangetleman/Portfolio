"""Réglages lus dans l'environnement (voir deploy/portfolio-api.env)."""
import os
from pathlib import Path

RACINE_DEPOT = Path(__file__).resolve().parents[2]

BASE = Path(os.environ.get('PORTFOLIO_BASE', RACINE_DEPOT / 'api' / 'local.db'))
# Origine de l'admin et identifiant WebAuthn (le domaine, sans port ni schéma).
ORIGINE = os.environ.get('PORTFOLIO_ORIGINE', 'http://localhost:8094')
RP_ID = os.environ.get('PORTFOLIO_RP_ID', 'localhost')
RP_NOM = 'Portfolio de Christophe'
COOKIE_SECURISE = ORIGINE.startswith('https://')

# Publication : sources du site, dossier des versions et lien « actuel ».
SOURCE_SITE = Path(os.environ.get('PORTFOLIO_SOURCE', RACINE_DEPOT / 'site'))
VERSIONS = Path(os.environ.get('PORTFOLIO_VERSIONS', RACINE_DEPOT / 'api' / 'versions'))
ACTUEL = Path(os.environ.get('PORTFOLIO_ACTUEL', RACINE_DEPOT / 'api' / 'actuel'))
GARDER = 5

# Photos envoyées depuis l'admin (converties en WebP), copiées dans le site à chaque publication.
MEDIAS = Path(os.environ.get('PORTFOLIO_MEDIAS', RACINE_DEPOT / 'api' / 'medias'))
