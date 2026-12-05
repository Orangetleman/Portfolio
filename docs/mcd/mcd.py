"""Génère le MCD (notation Merise) du portfolio : mcd.dot puis mcd.svg.

Usage : python docs/mcd/mcd.py        (Graphviz doit être installé : `dot`)

Le modèle est décrit une seule fois ici. Une entité = un rectangle (nom,
identifiant souligné, propriétés). Une association = une ellipse (nom et
éventuelles propriétés portées). Les cardinalités (min,max) sont écrites
côté entité, sur chaque patte, comme en Merise.
"""
import shutil
import subprocess
from pathlib import Path

ICI = Path(__file__).parent

# nom -> (identifiant, [propriétés])   identifiant None = entité spécialisée
ENTITES = {
    "FICHE": ("id_fiche", ["slug", "titre", "accroche", "visibilite", "mise_en_avant", "ordre", "cree_le", "modifie_le"]),
    "PROJET": (None, ["date_debut", "date_fin", "statut", "couleur", "integrable", "capture_auto"]),
    "PASSION": (None, ["depuis"]),
    "GROUPE": (None, ["type_groupe", "date_debut", "date_fin"]),
    "EXPERIENCE": (None, ["type_experience", "intitule", "date_debut", "date_fin"]),
    "ORGANISATION": ("id_organisation", ["nom", "ville", "pays", "logo"]),
    "PERSONNE": ("id_personne", ["prenom", "nom", "photo", "bio", "est_moi"]),
    "LIEN": ("id_lien", ["url", "libelle", "ordre"]),
    "TYPE_LIEN": ("id_type_lien", ["libelle", "icone"]),
    "MEDIA": ("id_media", ["fichier", "type_media", "texte_alt", "legende", "largeur", "hauteur",
                           "pris_le", "appareil", "objectif", "reglages"]),
    "TAG": ("id_tag", ["libelle", "slug", "couleur"]),
    "CATEGORIE_TAG": ("id_categorie", ["libelle"]),
    "REGLE": ("id_regle", ["champ", "operateur", "valeur"]),
    "BLOC": ("id_bloc", ["type_bloc", "titre", "contenu", "ordre"]),
    "ELEMENT": ("id_element", ["titre", "sous_titre", "texte", "note", "date_element", "url", "ordre"]),
    "ENTREE_JOURNAL": ("id_entree", ["date_entree", "titre", "texte", "version"]),
    "RESULTAT": ("id_resultat", ["libelle", "valeur", "date_resultat"]),
    "DEPOT": ("id_depot", ["nom_complet", "url", "langages", "etoiles", "dernier_commit", "synchronise_le"]),
    "COMPETENCE": ("id_competence", ["libelle", "description"]),
    "NIVEAU": ("(R) numero", ["libelle"]),
    "APPRENTISSAGE_CRITIQUE": ("code_ac", ["libelle"]),
    "SECTION": ("id_section", ["type_section", "titre", "ordre", "visible", "variante"]),
    "SELECTION": ("id_selection", ["jeton", "titre", "message", "expire_le", "active"]),
    "VISITE": ("id_visite", ["horodatage", "chemin", "referent"]),
    "REVISION": ("id_revision", ["horodatage", "instantane"]),
    "PASSKEY": ("id_passkey", ["credential_id", "cle_publique", "compteur", "appareil", "cree_le"]),
}

# (nom, [propriétés portées], [(entité, cardinalité, rôle)])
ASSOCIATIONS = [
    ("ETIQUETER", [], [("FICHE", "0,n", ""), ("TAG", "0,n", "")]),
    ("CLASSER", [], [("TAG", "1,1", ""), ("CATEGORIE_TAG", "0,n", "")]),
    ("ILLUSTRER", ["ordre", "role_media"], [("FICHE", "0,n", ""), ("MEDIA", "0,n", "")]),
    ("RENVOYER", [], [("FICHE", "0,n", ""), ("LIEN", "0,1", "")]),
    ("JOINDRE", [], [("PERSONNE", "0,n", ""), ("LIEN", "0,1", "")]),
    ("TYPER", [], [("LIEN", "1,1", ""), ("TYPE_LIEN", "0,n", "")]),
    ("COMPOSER", [], [("FICHE", "0,n", ""), ("BLOC", "1,1", "")]),
    ("REGROUPER", [], [("BLOC", "0,n", ""), ("ELEMENT", "1,1", "")]),
    ("MONTRER", [], [("ELEMENT", "0,1", ""), ("MEDIA", "0,n", "")]),
    ("RACONTER", [], [("FICHE", "0,n", ""), ("ENTREE_JOURNAL", "1,1", "")]),
    ("OBTENIR", [], [("FICHE", "0,n", ""), ("RESULTAT", "1,1", "")]),
    ("RELIER", ["type_relation"], [("FICHE", "0,n", "source"), ("FICHE", "0,n", "cible")]),
    ("CONTENIR", ["ordre"], [("GROUPE", "0,n", ""), ("FICHE", "0,n", "")]),
    ("EMBOITER", [], [("GROUPE", "0,1", "enfant"), ("GROUPE", "0,n", "parent")]),
    ("DEFINIR", [], [("GROUPE", "0,n", ""), ("REGLE", "1,1", "")]),
    ("RATTACHER", [], [("GROUPE", "0,1", ""), ("ORGANISATION", "0,n", "")]),
    ("SE_DEROULER", [], [("EXPERIENCE", "1,1", ""), ("ORGANISATION", "0,n", "")]),
    ("PARTICIPER", ["role", "ordre"], [("PERSONNE", "0,n", ""), ("PROJET", "1,n", "")]),
    ("HEBERGER", [], [("PROJET", "0,n", ""), ("DEPOT", "0,1", "")]),
    ("MOBILISER", ["trace"], [("PROJET", "0,n", ""), ("APPRENTISSAGE_CRITIQUE", "0,n", "")]),
    ("VISER", [], [("APPRENTISSAGE_CRITIQUE", "1,1", ""), ("NIVEAU", "1,n", "")]),
    ("PRECISER", [], [("NIVEAU", "(1,1)", ""), ("COMPETENCE", "1,n", "")]),
    ("AFFICHER", [], [("SECTION", "0,1", ""), ("GROUPE", "0,n", "")]),
    ("SELECTIONNER", ["ordre"], [("SELECTION", "1,n", ""), ("FICHE", "0,n", "")]),
    ("MESURER", [], [("VISITE", "0,1", ""), ("SELECTION", "0,n", "")]),
    ("HISTORISER", [], [("FICHE", "0,n", ""), ("REVISION", "1,1", "")]),
    ("AUTHENTIFIER", [], [("PERSONNE", "0,n", ""), ("PASSKEY", "1,1", "")]),
]

HERITAGE = ("FICHE", ["PROJET", "PASSION", "GROUPE", "EXPERIENCE"])  # contrainte XT
EXCLUSION_LIEN = ("RENVOYER", "JOINDRE")                              # contrainte XT sur LIEN

ENCRE, FOND, ENTETE, ASSO = "#2a2119", "#fbfaf7", "#efe7da", "#f6efe3"


def etiquette_entite(nom, ident, props):
    lignes = [f'<TR><TD BGCOLOR="{ENTETE}"><B>{nom}</B></TD></TR>']
    corps = ""
    if ident:
        corps += f"<U>{ident}</U><BR ALIGN=\"LEFT\"/>"
    corps += "".join(f"{p}<BR ALIGN=\"LEFT\"/>" for p in props)
    lignes.append(f'<TR><TD ALIGN="LEFT" BALIGN="LEFT">{corps}</TD></TR>')
    return f'<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="5" COLOR="{ENCRE}" BGCOLOR="{FOND}">{"".join(lignes)}</TABLE>>'


def etiquette_asso(nom, props):
    txt = f"<B>{nom}</B>"
    if props:
        txt += "<BR/><FONT POINT-SIZE=\"10\">" + "<BR/>".join(props) + "</FONT>"
    return f"<{txt}>"


def generer():
    o = [
        "graph MCD {",
        '  graph [layout=neato, overlap=false, sep="+14", mode=major, start=7, splines=true, pad=0.3, bgcolor="transparent", '
        'fontname="Arial", outputorder=edgesfirst];',
        f'  node [fontname="Arial", fontsize=11, fontcolor="{ENCRE}", color="{ENCRE}"];',
        f'  edge [fontname="Arial", fontsize=10, fontcolor="{ENCRE}", color="{ENCRE}", len=1.05];',
    ]
    for nom, (ident, props) in ENTITES.items():
        o.append(f'  "{nom}" [shape=plaintext, class="ent", label={etiquette_entite(nom, ident, props)}];')
    for nom, props, pattes in ASSOCIATIONS:
        o.append(f'  "a_{nom}" [shape=ellipse, style=filled, fillcolor="{ASSO}", class="asso", '
                 f'margin="0.06,0.02", label={etiquette_asso(nom, props)}];')
        for i, (ent, card, role) in enumerate(pattes):
            lab = f"{card} {role}".strip()
            angle = 25 if i == 0 else -25
            o.append(f'  "{ent}" -- "a_{nom}" [taillabel="{lab}", labeldistance=2.2, labelangle={angle}];')
    parent, enfants = HERITAGE
    o.append(f'  "h_{parent}" [shape=triangle, width=0.5, height=0.4, style=filled, fillcolor="{ENTETE}", '
             'label="XT", fontsize=9, class="her"];')
    o.append(f'  "{parent}" -- "h_{parent}" [len=1.0, penwidth=1.6];')
    for e in enfants:
        o.append(f'  "h_{parent}" -- "{e}" [len=1.2, penwidth=1.6];')
    a, b = EXCLUSION_LIEN
    o.append(f'  "x_lien" [shape=circle, width=0.35, fixedsize=true, label="XT", fontsize=9, class="ctr"];')
    o.append(f'  "x_lien" -- "a_{a}" [style=dashed, len=0.8];')
    o.append(f'  "x_lien" -- "a_{b}" [style=dashed, len=0.8];')
    o.append("}")
    (ICI / "mcd.dot").write_text("\n".join(o), encoding="utf-8")
    dot = shutil.which("dot") or r"C:\Program Files (x86)\Graphviz\bin\dot.exe"
    subprocess.run([dot, "-Tsvg", str(ICI / "mcd.dot"), "-o", str(ICI / "mcd.svg")], check=True)
    print("mcd.svg généré")


if __name__ == "__main__":
    generer()
