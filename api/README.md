# API et admin (V2)

FastAPI + SQLite (`db/schema.sql`). L'admin (`admin/`) est une page servie par l'API.

- `app/donnees.py` : passage entre la base et le format de `data/contenu.json`, fiche par fiche
  ou en entier. Le site ne lit que ce format : « Publier » exporte la base et lance le build.
- `app/auth.py` : passkeys (WebAuthn), sessions en cookie HttpOnly / SameSite=Strict.
- `app/publier.py` : export, `npm run build` avec `CONTENU_JSON`, nouvelle version, bascule.
- `app/outils.py` : `importer`, `exporter`, `code` (code d'installation d'une passkey), `sauvegarder`.

## En local

```sh
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt     # Windows ; .venv/bin/ ailleurs
.venv/Scripts/python -m app.outils importer ../data/contenu.json
.venv/Scripts/python -m uvicorn app.main:app --port 8094
.venv/Scripts/python -m pytest
```

Les passkeys marchent sur `http://localhost:8094`. Sous Windows, « Publier » construit le site
mais ne peut pas créer le lien symbolique final sans droits administrateur : c'est normal, la
bascule est faite pour le Pi.
