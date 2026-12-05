"""Le CV, construit à partir du contenu publié : une page /cv sur le site et un PDF.

Le PDF est pensé pour les logiciels de tri de candidatures (ATS) : une seule colonne, du vrai
texte (aucune image de texte, aucune barre de niveau), des titres de section standards, une
police standard (Helvetica), les coordonnées dans le corps de la page, des dates au même format.
"""
from __future__ import annotations

import io
from collections import Counter
from xml.sax.saxutils import escape

MOIS = {'fr': ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
        'en': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']}
# libellés du PDF ; la page /cv du site a les siens (site/src/lib/i18n.ts)
MOTS = {
    'fr': {'depuis': 'depuis', 'profil': 'Profil', 'formation': 'Formation', 'experience': 'Expérience professionnelle',
           'projets': 'Projets', 'competences': 'Compétences', 'langages': 'Langages', 'outils': 'Outils et technologies',
           'savoir_etre': 'Savoir-être', 'langues': 'Langues', 'interets': "Centres d'intérêt", 'role': 'Rôle',
           'technos': 'Technologies', 'cv': 'CV'},
    'en': {'depuis': 'since', 'profil': 'Profile', 'formation': 'Education', 'experience': 'Work experience',
           'projets': 'Projects', 'competences': 'Skills', 'langages': 'Programming languages', 'outils': 'Tools and technologies',
           'savoir_etre': 'Soft skills', 'langues': 'Languages', 'interets': 'Interests', 'role': 'Role',
           'technos': 'Technologies', 'cv': 'Resume'},
}
DEFAUT = {
    'poste': '',
    'telephone': '',
    'langues': [{'langue': 'Français', 'niveau': 'langue maternelle'}, {'langue': 'Anglais', 'niveau': 'B2'}],
    'qualites': [],
    'interets': [],
    'projets': [],
}
SITE = 'https://myprisme.fr'


def _date(iso, langue='fr'):
    if not iso:
        return ''
    a, _, m = str(iso).partition('-')
    return f'{MOIS[langue][int(m) - 1]} {a}' if m else a


def periode(debut, fin, langue='fr'):
    if debut and fin and debut == fin:
        return _date(debut, langue)
    if not fin:
        return f"{MOTS[langue]['depuis']} {_date(debut, langue)}" if debut else ''
    return f'{_date(debut, langue)} – {_date(fin, langue)}' if debut else _date(fin, langue)


def _rempli(t):
    return isinstance(t, str) and t.strip() and not t.strip().startswith(('A_ECRIRE', 'A_FOURNIR'))


def construire(d: dict, reglages: dict | None = None, langue: str = 'fr') -> dict:
    """Le CV à partir de l'export du contenu (format contenu.json)."""
    r = {**DEFAUT, **(reglages or {})}
    moi = d['moi']
    orgs = {o['id']: o for o in d.get('organisations', [])}
    tags = {t['slug']: t for t in d.get('tags', [])}

    def lieu(e):
        o = orgs.get(e.get('organisation')) or {}
        return o.get('nom', ''), ', '.join(x for x in (o.get('ville'), o.get('pays') if o.get('pays') != 'France' else None) if x)

    def experience(e):
        nom, ville = lieu(e)
        return {'titre': e.get('intitule') or e.get('titre'), 'ou': nom, 'ville': ville,
                'periode': periode(e.get('debut'), e.get('fin'), langue), 'texte': e.get('accroche') if _rempli(e.get('accroche')) else ''}

    exps = sorted(d.get('experiences', []), key=lambda e: e.get('debut') or '', reverse=True)
    formations = [experience(e) for e in exps if e.get('type') in ('formation', 'certification')]
    experiences = [experience(e) for e in exps if e.get('type') in ('stage', 'emploi', 'benevolat')]

    # par défaut : les 4 premiers projets de la vitrine et de la liste, dans l'ordre de l'admin
    choix = r.get('projets') or [p['slug'] for p in d.get('projets', []) if p.get('mise_en_avant') in ('vitrine', 'liste')][:4]
    par_slug = {p['slug']: p for p in d.get('projets', [])}
    projets = []
    for s in choix:
        p = par_slug.get(s)
        if not p:
            continue
        technos = [tags[t]['libelle'] for t in p.get('tags', []) if t in tags and tags[t]['categorie'] in ('langage', 'techno')]
        site = next((l['url'] for l in p.get('liens', []) if l.get('type') in ('site', 'demo')), None)
        role = next((x.get('role') for x in p.get('participants', []) if x.get('personne') == 'moi' and _rempli(x.get('role'))), '')
        projets.append({'titre': p['titre'], 'periode': periode(p.get('debut'), p.get('fin'), langue),
                        'texte': p.get('accroche') if _rempli(p.get('accroche')) else '', 'role': role,
                        'technos': technos, 'url': site or f"{SITE}{'/en' if langue == 'en' else ''}/projets/{p['slug']}"})

    compte = Counter(t for p in d.get('projets', []) for t in p.get('tags', []) if t in tags)
    def par_cat(cat):
        return [tags[t]['libelle'] for t, _ in compte.most_common() if tags[t]['categorie'] == cat]

    liens = {l['type']: l['url'] for l in moi.get('liens', [])}
    contact = [x for x in (
        liens.get('email', '').removeprefix('mailto:'),
        r.get('telephone') or '',
        moi.get('ville') or '',
    ) if x]
    web = [x for x in (SITE.removeprefix('https://'), liens.get('github', '').removeprefix('https://'),
                       liens.get('linkedin', '').removeprefix('https://').removeprefix('www.').rstrip('/')) if x]
    return {
        'langue': langue,
        'nom': f"{moi.get('prenom', '')} {moi.get('nom', '')}".strip(),
        'titre': moi.get('titre') if _rempli(moi.get('titre')) else '',
        'poste': r.get('poste') or (moi.get('disponibilite') if _rempli(moi.get('disponibilite')) else ''),
        'contact': contact, 'web': web,
        'profil': moi.get('bio') if _rempli(moi.get('bio')) else '',
        'formations': formations, 'experiences': experiences, 'projets': projets,
        'langages': par_cat('langage'), 'outils': par_cat('techno'),
        'langues': [x for x in r.get('langues', []) if x.get('langue')],
        'qualites': [x for x in r.get('qualites', []) if x], 'interets': [x for x in r.get('interets', []) if x],
    }


def nom_fichier(cv: dict, langue: str = 'fr') -> str:
    return 'CV-' + '-'.join(cv['nom'].split()) + ('-EN' if langue == 'en' else '') + '.pdf'


def pdf(cv: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_RIGHT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import HRFlowable, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    encre, doux, accent = colors.HexColor('#16121f'), colors.HexColor('#4f4866'), colors.HexColor('#c2551a')
    S = lambda nom, **k: ParagraphStyle(nom, fontName=k.pop('f', 'Helvetica'), fontSize=k.pop('t', 9.6), leading=k.pop('l', 13), textColor=k.pop('c', encre), **k)  # noqa: E731
    nom_s, titre_s = S('nom', f='Helvetica-Bold', t=22, l=26), S('titre', t=11.5, l=15, c=doux)
    sec_s = S('sec', f='Helvetica-Bold', t=10.5, l=13, c=accent, spaceBefore=8, spaceAfter=2)
    tete_s, date_s = S('tete', f='Helvetica-Bold', t=10.2, l=13.5), S('date', t=9.2, l=13.5, c=doux, alignment=TA_RIGHT)
    txt_s, petit_s = S('txt', t=9.4, l=12.4), S('petit', t=8.6, l=11.6, c=doux)
    e = lambda t: escape(str(t or ''))  # noqa: E731
    m = MOTS[cv.get('langue', 'fr')]

    tampon = io.BytesIO()
    doc = SimpleDocTemplate(tampon, pagesize=A4, leftMargin=17 * mm, rightMargin=17 * mm, topMargin=13 * mm, bottomMargin=12 * mm,
                            title=f"{m['cv']} {cv['nom']}", lang='en-GB' if cv.get('langue') == 'en' else 'fr-FR', author=cv['nom'], subject=cv['poste'] or cv['titre'],
                            keywords=', '.join(cv['langages'] + cv['outils']), creator='myprisme.fr')
    largeur = doc.width
    h = []

    def section(titre):
        h.append(Paragraph(e(titre).upper(), sec_s))
        h.append(HRFlowable(width='100%', thickness=0.6, color=colors.HexColor('#d8d3e4'), spaceAfter=5))

    def ligne(gauche, droite):
        t = Table([[Paragraph(gauche, tete_s), Paragraph(e(droite), date_s)]], colWidths=[largeur * 0.72, largeur * 0.28])
        t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0),
                               ('RIGHTPADDING', (0, 0), (-1, -1), 0), ('TOPPADDING', (0, 0), (-1, -1), 0), ('BOTTOMPADDING', (0, 0), (-1, -1), 1)]))
        return t

    h.append(Paragraph(e(cv['nom']), nom_s))
    if cv['titre']:
        h.append(Paragraph(e(cv['titre']), titre_s))
    if cv['poste']:
        h.append(Paragraph(f"<b>{e(cv['poste'])}</b>", S('poste', t=10.5, l=14, spaceBefore=3)))
    h.append(Spacer(1, 4))
    h.append(Paragraph(' · '.join(e(x) for x in cv['contact']), txt_s))
    h.append(Paragraph(' · '.join(e(x) for x in cv['web']), petit_s))
    if cv['profil']:
        section(m['profil'])
        h.append(Paragraph(e(cv['profil']), txt_s))

    def entrees(titre, liste, avec_lieu=True):
        if not liste:
            return
        section(titre)
        for x in liste:
            gauche = f"{e(x['titre'])}" + (f" — {e(x['ou'])}" if avec_lieu and x.get('ou') else '')
            if x.get('ville'):
                gauche += f'<font name="Helvetica" color="#4f4866">, {e(x["ville"])}</font>'
            bloc = [ligne(gauche, x['periode'])]
            if x.get('texte'):
                bloc.append(Paragraph(e(x['texte']), txt_s))
            bloc.append(Spacer(1, 3))
            h.append(KeepTogether(bloc))

    entrees(m['formation'], cv['formations'])
    entrees(m['experience'], cv['experiences'])
    if cv['projets']:
        section(m['projets'])
        for p in cv['projets']:
            bloc = [ligne(e(p['titre']), p['periode'])]
            if p['texte']:
                bloc.append(Paragraph(e(p['texte']), txt_s))
            details = []
            if p['role']:
                details.append(f"{m['role']}{' :' if m is MOTS['fr'] else ':'} {e(p['role'])}")
            if p['technos']:
                details.append(f"{m['technos']}{' :' if m is MOTS['fr'] else ':'} {e(', '.join(p['technos']))}")
            details.append(e(p['url'].removeprefix('https://')))
            bloc.append(Paragraph(' · '.join(details), petit_s))
            bloc.append(Spacer(1, 3))
            h.append(KeepTogether(bloc))
    if cv['langages'] or cv['outils'] or cv['qualites']:
        section(m['competences'])
        for libelle, liste in ((m['langages'], cv['langages']), (m['outils'], cv['outils']), (m['savoir_etre'], cv['qualites'])):
            if liste:
                h.append(Paragraph(f"<b>{libelle}{' :' if m is MOTS['fr'] else ':'}</b> {e(', '.join(liste))}", txt_s))
    if cv['langues']:
        section(m['langues'])
        h.append(Paragraph(' · '.join(f"<b>{e(x['langue'])}</b>{' :' if m is MOTS['fr'] else ':'} {e(x.get('niveau', ''))}" for x in cv['langues']), txt_s))
    if cv['interets']:
        section(m['interets'])
        h.append(Paragraph(e(', '.join(cv['interets'])), txt_s))
    doc.build(h)
    return tampon.getvalue()
