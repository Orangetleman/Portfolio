"""Connexion SQLite : une par fil d'exécution (FastAPI sert les requêtes dans plusieurs fils)."""
import threading

from . import donnees

_local = threading.local()
_imposee = None


def base():
    if _imposee is not None:
        return _imposee
    c = getattr(_local, 'c', None)
    if c is None:
        c = _local.c = donnees.connecter()
    return c


def remplacer(c):
    """Pour les tests : une seule connexion (base en mémoire) pour tout le monde."""
    global _imposee
    _imposee = c
