-- Schéma SQLite du portfolio, traduit du MLD (docs/modele-donnees.md).
-- À lancer avec : sqlite3 portfolio.db < db/schema.sql
PRAGMA foreign_keys = ON;

-- Fiches (héritage par décomposition, contrainte XT via type_fiche) ------------
CREATE TABLE fiche (
  id_fiche      INTEGER PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  titre         TEXT NOT NULL,
  accroche      TEXT,
  visibilite    TEXT NOT NULL DEFAULT 'brouillon'
                CHECK (visibilite IN ('publique','non_listee','privee','brouillon')),
  mise_en_avant TEXT NOT NULL DEFAULT 'liste'
                CHECK (mise_en_avant IN ('vitrine','liste','archive')),
  ordre         INTEGER NOT NULL DEFAULT 0,
  type_fiche    TEXT NOT NULL CHECK (type_fiche IN ('projet','passion','groupe','experience')),
  note_privee   TEXT,       -- jamais publiée (V2)
  cree_le       TEXT NOT NULL DEFAULT (datetime('now')),
  modifie_le    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE organisation (
  id_organisation INTEGER PRIMARY KEY,
  slug  TEXT UNIQUE,        -- identifiant lisible, repris du JSON (V2)
  nom   TEXT NOT NULL,
  ville TEXT,
  pays  TEXT,
  logo  TEXT
);

CREATE TABLE projet (
  id_fiche   INTEGER PRIMARY KEY REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  date_debut TEXT,          -- AAAA-MM
  date_fin   TEXT,          -- vide = en cours
  statut     TEXT NOT NULL DEFAULT 'en_cours'
             CHECK (statut IN ('idee','en_cours','en_pause','termine','abandonne')),
  couleur    TEXT CHECK (couleur IS NULL OR couleur GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
  integrable   INTEGER NOT NULL DEFAULT 0 CHECK (integrable IN (0,1)),   -- site en direct sur la page projet
  capture_auto INTEGER NOT NULL DEFAULT 0 CHECK (capture_auto IN (0,1)), -- capture à chaque publication
  sous_titre   TEXT,
  plateforme   TEXT,        -- pour ce qui n'est pas un site : « Jeu PC (Windows) »…
  apercu       TEXT         -- nom du fichier apercus/<apercu>.html
);

CREATE TABLE passion (
  id_fiche INTEGER PRIMARY KEY REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  depuis   TEXT
);

CREATE TABLE groupe (
  id_fiche        INTEGER PRIMARY KEY REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  type_groupe     TEXT NOT NULL
                  CHECK (type_groupe IN ('etablissement','formation','equipe','evenement','collection')),
  date_debut      TEXT,
  date_fin        TEXT,
  id_parent       INTEGER REFERENCES groupe(id_fiche) ON DELETE SET NULL,
  id_organisation INTEGER REFERENCES organisation(id_organisation) ON DELETE SET NULL,
  filtre          TEXT,   -- libellé du filtre de la page Projets ; NULL : pas un filtre
  CHECK (id_parent IS NULL OR id_parent <> id_fiche)
);

CREATE TABLE experience (
  id_fiche        INTEGER PRIMARY KEY REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  type_experience TEXT NOT NULL
                  CHECK (type_experience IN ('stage','emploi','formation','certification','benevolat')),
  intitule        TEXT,
  date_debut      TEXT,
  date_fin        TEXT,
  id_organisation INTEGER NOT NULL REFERENCES organisation(id_organisation)
);

-- Personnes et liens (XT : un lien appartient à une fiche OU à une personne) ---
CREATE TABLE personne (
  id_personne INTEGER PRIMARY KEY,
  slug    TEXT UNIQUE,      -- identifiant lisible, repris du JSON (V2)
  prenom  TEXT NOT NULL,
  nom     TEXT,
  photo   TEXT,
  bio     TEXT,
  est_moi INTEGER NOT NULL DEFAULT 0 CHECK (est_moi IN (0,1))
);
CREATE UNIQUE INDEX une_seule_personne_moi ON personne(est_moi) WHERE est_moi = 1;

CREATE TABLE type_lien (
  id_type_lien INTEGER PRIMARY KEY,
  libelle TEXT NOT NULL UNIQUE,   -- github, linkedin, demo, site, video, pdf, mail…
  icone   TEXT
);

CREATE TABLE lien (
  id_lien      INTEGER PRIMARY KEY,
  url          TEXT NOT NULL,
  libelle      TEXT,
  ordre        INTEGER NOT NULL DEFAULT 0,
  id_type_lien INTEGER NOT NULL REFERENCES type_lien(id_type_lien),
  id_fiche     INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  id_personne  INTEGER REFERENCES personne(id_personne) ON DELETE CASCADE,
  CHECK ((id_fiche IS NULL) <> (id_personne IS NULL))
);

-- Médias, tags -----------------------------------------------------------------
CREATE TABLE media (
  id_media   INTEGER PRIMARY KEY,
  fichier    TEXT NOT NULL UNIQUE,
  type_media TEXT NOT NULL CHECK (type_media IN ('image','video','pdf')),
  texte_alt  TEXT,
  legende    TEXT,
  largeur    INTEGER,
  hauteur    INTEGER,
  pris_le    TEXT,
  appareil   TEXT,
  objectif   TEXT,
  reglages   TEXT,           -- ex. « 35 mm · f/2 · 1/250 s · ISO 200 »
  nom_original TEXT,         -- nom du fichier envoyé, pour s'y retrouver
  poids      INTEGER,        -- octets
  dossier    TEXT,           -- rangement libre dans la médiathèque
  ajoute_le  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE categorie_tag (
  id_categorie INTEGER PRIMARY KEY,
  libelle TEXT NOT NULL UNIQUE
);

CREATE TABLE tag (
  id_tag       INTEGER PRIMARY KEY,
  libelle      TEXT NOT NULL,
  slug         TEXT NOT NULL UNIQUE,
  couleur      TEXT,
  id_categorie INTEGER NOT NULL REFERENCES categorie_tag(id_categorie)
);

-- Associations (n,n) --------------------------------------------------------------
CREATE TABLE etiqueter (
  id_fiche INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  id_tag   INTEGER REFERENCES tag(id_tag) ON DELETE CASCADE,
  PRIMARY KEY (id_fiche, id_tag)
);

CREATE TABLE illustrer (
  id_fiche   INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  id_media   INTEGER REFERENCES media(id_media) ON DELETE CASCADE,
  ordre      INTEGER NOT NULL DEFAULT 0,
  role_media TEXT NOT NULL DEFAULT 'galerie'
             CHECK (role_media IN ('couverture','galerie','capture','apercu','schema')),
  PRIMARY KEY (id_fiche, id_media)
);

CREATE TABLE relier (
  id_source     INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  id_cible      INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  type_relation TEXT NOT NULL CHECK (type_relation IN ('suite_de','sous_projet_de','ne_de','voir_aussi')),
  PRIMARY KEY (id_source, id_cible),
  CHECK (id_source <> id_cible)
);

CREATE TABLE contenir (
  id_groupe INTEGER REFERENCES groupe(id_fiche) ON DELETE CASCADE,
  id_fiche  INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  ordre     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id_groupe, id_fiche)
);

CREATE TABLE participer (
  id_personne INTEGER REFERENCES personne(id_personne) ON DELETE CASCADE,
  id_projet   INTEGER REFERENCES projet(id_fiche) ON DELETE CASCADE,
  role        TEXT,
  ordre       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id_personne, id_projet)
);

-- Contenu des fiches -----------------------------------------------------------------
CREATE TABLE bloc (
  id_bloc   INTEGER PRIMARY KEY,
  type_bloc TEXT NOT NULL CHECK (type_bloc IN
            ('texte','galerie','collection','journal','compteur','en_ce_moment','citation','video')),
  titre     TEXT,
  contenu   TEXT CHECK (contenu IS NULL OR json_valid(contenu)),
  ordre     INTEGER NOT NULL DEFAULT 0,
  id_fiche  INTEGER NOT NULL REFERENCES fiche(id_fiche) ON DELETE CASCADE
);

CREATE TABLE element (
  id_element   INTEGER PRIMARY KEY,
  titre        TEXT NOT NULL,
  sous_titre   TEXT,
  texte        TEXT,
  note         REAL CHECK (note IS NULL OR note BETWEEN 0 AND 10),
  date_element TEXT,
  url          TEXT,
  ordre        INTEGER NOT NULL DEFAULT 0,
  id_bloc      INTEGER NOT NULL REFERENCES bloc(id_bloc) ON DELETE CASCADE,
  id_media     INTEGER REFERENCES media(id_media) ON DELETE SET NULL
);

CREATE TABLE entree_journal (
  id_entree   INTEGER PRIMARY KEY,
  date_entree TEXT NOT NULL,
  titre       TEXT NOT NULL,
  texte       TEXT,
  version     TEXT,
  id_fiche    INTEGER NOT NULL REFERENCES fiche(id_fiche) ON DELETE CASCADE
);

CREATE TABLE resultat (
  id_resultat   INTEGER PRIMARY KEY,
  libelle       TEXT NOT NULL,
  valeur        TEXT,
  date_resultat TEXT,
  id_fiche      INTEGER NOT NULL REFERENCES fiche(id_fiche) ON DELETE CASCADE
);

CREATE TABLE revision (
  id_revision INTEGER PRIMARY KEY,
  horodatage  TEXT NOT NULL DEFAULT (datetime('now')),
  instantane  TEXT NOT NULL CHECK (json_valid(instantane)),
  id_fiche    INTEGER NOT NULL REFERENCES fiche(id_fiche) ON DELETE CASCADE
);

CREATE TABLE regle (
  id_regle  INTEGER PRIMARY KEY,
  champ     TEXT NOT NULL CHECK (champ IN ('tag','statut','type_fiche','categorie_tag','annee')),
  operateur TEXT NOT NULL CHECK (operateur IN ('=','!=','>=','<=')),
  valeur    TEXT NOT NULL,
  id_groupe INTEGER NOT NULL REFERENCES groupe(id_fiche) ON DELETE CASCADE
);

CREATE TABLE depot (
  id_depot       INTEGER PRIMARY KEY,
  nom_complet    TEXT NOT NULL UNIQUE,   -- Orangetleman/Leafy_life
  url            TEXT NOT NULL,
  langages       TEXT CHECK (langages IS NULL OR json_valid(langages)),
  etoiles        INTEGER NOT NULL DEFAULT 0,
  dernier_commit TEXT,
  synchronise_le TEXT,
  id_projet      INTEGER REFERENCES projet(id_fiche) ON DELETE SET NULL
);

-- Référentiel BUT (identification relative de NIVEAU) ---------------------------
CREATE TABLE competence (
  id_competence INTEGER PRIMARY KEY,
  libelle       TEXT NOT NULL UNIQUE,
  description   TEXT
);

CREATE TABLE niveau (
  id_competence INTEGER REFERENCES competence(id_competence) ON DELETE CASCADE,
  numero        INTEGER CHECK (numero BETWEEN 1 AND 3),
  libelle       TEXT,
  PRIMARY KEY (id_competence, numero)
);

CREATE TABLE apprentissage_critique (
  code_ac       TEXT PRIMARY KEY,        -- ex. AC11.01
  libelle       TEXT NOT NULL,
  id_competence INTEGER NOT NULL,
  numero        INTEGER NOT NULL,
  FOREIGN KEY (id_competence, numero) REFERENCES niveau(id_competence, numero)
);

CREATE TABLE mobiliser (
  id_projet INTEGER REFERENCES projet(id_fiche) ON DELETE CASCADE,
  code_ac   TEXT REFERENCES apprentissage_critique(code_ac),
  trace     TEXT,
  PRIMARY KEY (id_projet, code_ac)
);

-- Site, partage, administration ------------------------------------------------------
CREATE TABLE section (
  id_section   INTEGER PRIMARY KEY,
  type_section TEXT NOT NULL CHECK (type_section IN
               ('accueil','vitrine','archive','groupe','parcours','passions','competences','contact')),
  titre        TEXT,
  ordre        INTEGER NOT NULL DEFAULT 0,
  visible      INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
  variante     TEXT,
  id_groupe    INTEGER REFERENCES groupe(id_fiche) ON DELETE SET NULL
);

CREATE TABLE selection (
  id_selection INTEGER PRIMARY KEY,
  jeton        TEXT NOT NULL UNIQUE,
  titre        TEXT NOT NULL,
  message      TEXT,
  expire_le    TEXT,
  active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE selectionner (
  id_selection INTEGER REFERENCES selection(id_selection) ON DELETE CASCADE,
  id_fiche     INTEGER REFERENCES fiche(id_fiche) ON DELETE CASCADE,
  ordre        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id_selection, id_fiche)
);

CREATE TABLE visite (
  id_visite    INTEGER PRIMARY KEY,
  horodatage   TEXT NOT NULL DEFAULT (datetime('now')),
  chemin       TEXT NOT NULL,
  referent     TEXT,                    -- domaine seulement, jamais l'URL complète
  id_selection INTEGER REFERENCES selection(id_selection) ON DELETE SET NULL,
  visiteur     TEXT,                    -- empreinte dont le sel change chaque jour (voir api/app/stats.py)
  appareil     TEXT
);

-- Version anglaise : un texte français → son anglais (voir api/app/traduction.py)
CREATE TABLE traduction (
  source     TEXT PRIMARY KEY,
  en         TEXT NOT NULL,
  lieu       TEXT,                      -- dernier endroit où le texte servait (pour proposer l'ancien anglais)
  auto       INTEGER NOT NULL DEFAULT 0, -- 1 : traduit par DeepL, pas encore relu
  modifie_le TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE traduction_ancienne (      -- les anglais remplacés, pour revenir en arrière
  id          INTEGER PRIMARY KEY,
  source      TEXT NOT NULL,
  en          TEXT NOT NULL,
  remplace_le TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE passkey (
  id_passkey    INTEGER PRIMARY KEY,
  credential_id TEXT NOT NULL UNIQUE,
  cle_publique  BLOB NOT NULL,
  compteur      INTEGER NOT NULL DEFAULT 0,
  appareil      TEXT,
  cree_le       TEXT NOT NULL DEFAULT (datetime('now')),
  id_personne   INTEGER NOT NULL REFERENCES personne(id_personne) ON DELETE CASCADE
);

-- Administration (V2) -------------------------------------------------------------
-- Réglages du site et du profil : titre, ville, disponibilité, ordre des onglets,
-- date de la dernière publication…
CREATE TABLE reglage (
  cle    TEXT PRIMARY KEY,
  valeur TEXT NOT NULL CHECK (json_valid(valeur))
);

-- Sessions de l'admin : seule l'empreinte SHA-256 du jeton est stockée.
CREATE TABLE session (
  empreinte   TEXT PRIMARY KEY,
  cree_le     TEXT NOT NULL DEFAULT (datetime('now')),
  expire_le   TEXT NOT NULL,
  id_personne INTEGER NOT NULL REFERENCES personne(id_personne) ON DELETE CASCADE
);

CREATE TABLE publication (
  id_publication INTEGER PRIMARY KEY,
  debut          TEXT NOT NULL DEFAULT (datetime('now')),
  fin            TEXT,
  statut         TEXT NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours','reussie','ratee')),
  version        TEXT,
  journal        TEXT
);

-- Index utiles aux pages publiques ----------------------------------------------------
CREATE INDEX idx_fiche_visibilite ON fiche(visibilite, mise_en_avant, ordre);
CREATE INDEX idx_contenir_fiche   ON contenir(id_fiche);
CREATE INDEX idx_etiqueter_tag    ON etiqueter(id_tag);
CREATE INDEX idx_visite_date      ON visite(horodatage);
