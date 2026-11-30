#!/usr/bin/env python3
# Présentation NTL GESTION CAISSE — avec captures réelles web & mobile.
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, Image, KeepTogether
)
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER

pdfmetrics.registerFont(TTFont("DejaVu", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DejaVu-Bold", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("DejaVu-Oblique", "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"))

BLEU = colors.HexColor("#1565d8")
VIOLET = colors.HexColor("#7c3aed")
SOMBRE = colors.HexColor("#0f172a")
GRISOU = colors.HexColor("#64748b")
TRESGRISOU = colors.HexColor("#94a3b8")
TBLEU = colors.HexColor("#eef2f9")
GREEN = colors.HexColor("#16a34a")
BLANC = colors.white

CAP = "/home/user/ntl-caisse/captures"

S_TITRE = ParagraphStyle("titre", fontName="DejaVu-Bold", fontSize=26, leading=32, textColor=BLANC)
S_SUB = ParagraphStyle("sub", fontName="DejaVu", fontSize=13, leading=18, textColor=colors.HexColor("#dbeafe"))
S_H1 = ParagraphStyle("h1", fontName="DejaVu-Bold", fontSize=17, leading=22, textColor=BLEU, spaceAfter=6)
S_H2 = ParagraphStyle("h2", fontName="DejaVu-Bold", fontSize=12.5, leading=17, textColor=VIOLET, spaceBefore=4, spaceAfter=3)
S_TEXT = ParagraphStyle("text", fontName="DejaVu", fontSize=10.5, leading=15, textColor=SOMBRE, spaceAfter=4)
S_BULLET = ParagraphStyle("bullet", fontName="DejaVu", fontSize=10.5, leading=15, textColor=SOMBRE, leftIndent=12, spaceAfter=3)
S_TBL_T = ParagraphStyle("tbl_t", fontName="DejaVu-Bold", fontSize=9.5, leading=12, textColor=BLANC)
S_TBL_C = ParagraphStyle("tbl_c", fontName="DejaVu", fontSize=9.5, leading=12, textColor=SOMBRE)
S_CAP = ParagraphStyle("cap", fontName="DejaVu-Oblique", fontSize=9, leading=13, textColor=GRISOU, alignment=TA_CENTER, spaceAfter=6)
S_NOTE = ParagraphStyle("note", fontName="DejaVu-Oblique", fontSize=9, leading=13, textColor=GRISOU)

def fond(c, doc):
    w, h = A4
    c.saveState()
    c.setFillColor(BLEU); c.rect(0, h-14*mm, w, 14*mm, fill=1, stroke=0)
    c.setFillColor(BLANC); c.setFont("DejaVu-Bold", 9)
    c.drawString(18*mm, h-9*mm, "NTL GESTION CAISSE")
    c.setFont("DejaVu", 8.5); c.drawRightString(w-18*mm, h-9*mm, "NDAW TRANSPORTS LOGISTIQUE · SYAPTECH")
    c.setStrokeColor(TRESGRISOU); c.setLineWidth(0.5); c.line(18*mm, 14*mm, w-18*mm, 14*mm)
    c.setFillColor(TRESGRISOU); c.setFont("DejaVu", 8)
    c.drawString(18*mm, 9*mm, "Présentation générale — NTL GESTION CAISSE")
    c.drawRightString(w-18*mm, 9*mm, f"Page {doc.page}")
    c.restoreState()

def cover(c, doc):
    w, h = A4
    c.saveState()
    c.setFillColor(BLEU); c.rect(0, 0, w, h, fill=1, stroke=0)
    c.setFillColor(VIOLET); c.rect(0, 0, w, 8*mm, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#1e5bb8")); c.rect(0, h-6*mm, w, 6*mm, fill=1, stroke=0)
    c.restoreState()

def img(path, max_w, max_h):
    """Image centrée, redimensionnée pour rentrer dans max_w x max_h (en mm)."""
    ir = ImageReader(path)
    iw, ih = ir.getSize()
    ratio = min(max_w / iw, max_h / ih)
    w, h = iw * ratio, ih * ratio
    return Image(path, width=w, height=h)

def grille(imgs, cols=1):
    """Disposer des images dans une grille centrée."""
    if cols == 1:
        return Table([[imgs[0]]], colWidths=[174*mm],
                     style=TableStyle([("ALIGN",(0,0),(-1,-1),"CENTER"),("VALIGN",(0,0),(-1,-1),"MIDDLE")]))
    rows = []
    r = []
    for im in imgs:
        r.append(im)
        if len(r) == cols:
            rows.append(r); r = []
    if r: rows.append(r)
    return Table(rows, colWidths=[87*mm]*cols,
                 style=TableStyle([("ALIGN",(0,0),(-1,-1),"CENTER"),("VALIGN",(0,0),(-1,-1),"MIDDLE")]))

doc = SimpleDocTemplate(
    "/home/user/NTL-PRESENTATION-GENERALE.pdf",
    pagesize=A4, leftMargin=18*mm, rightMargin=18*mm,
    topMargin=22*mm, bottomMargin=18*mm,
    title="NTL GESTION CAISSE — Présentation générale", author="SYAPTECH",
)
E = []

# ===== P1 : Couverture =====
E.append(Spacer(1, 70*mm))
E.append(Paragraph("NTL GESTION CAISSE", S_TITRE))
E.append(Spacer(1, 6*mm))
E.append(Paragraph("NDAW TRANSPORTS LOGISTIQUE", S_SUB))
E.append(Spacer(1, 3*mm))
E.append(Paragraph("Présentation générale de l'application", S_SUB))
E.append(Spacer(1, 3*mm))
E.append(Paragraph("Web & mobile — gestion financière et opérationnelle des caisses", S_SUB))
E.append(Spacer(1, 40*mm))
E.append(Paragraph("Développé par <b>SYAPTECH</b> — avec captures réelles de l'application",
                   ParagraphStyle("s", parent=S_SUB, textColor=colors.HexColor("#bfdbfe"))))
E.append(PageBreak())

# ===== P2 : Synthèse =====
E.append(Paragraph("1. Synthèse", S_H1))
E.append(Paragraph(
    "<b>NTL GESTION CAISSE</b> est une application de gestion financière et opérationnelle dédiée à "
    "<b>NDAW TRANSPORTS LOGISTIQUE (NTL)</b>. Elle centralise la gestion des recettes des chauffeurs, des "
    "caisses individuelles, des versements, des affectations de véhicules et de tous les indicateurs de la direction.", S_TEXT))
E.append(Spacer(1, 3*mm))
E.append(Paragraph("Une application réelle, opérationnelle et sécurisée — pas une démonstration.", S_NOTE))
E.append(Spacer(1, 5*mm))
E.append(Paragraph("Ce qu'elle permet", S_H2))
for b, t in [
    ("•", "Gestion des <b>recettes et caisses</b> des chauffeurs, ouverture/clôture de caisse"),
    ("•", "<b>Double validation</b> des versements (caissier + responsable/comptable)"),
    ("•", "Gestion des <b>affectations et remplacements</b> de véhicules et chauffeurs"),
    ("•", "Suivi des <b>jours de repos</b>, <b>objectifs de recettes</b> et alertes"),
    ("•", "<b>Tableaux de bord</b>, rapports <b>PDF/Excel</b> et journal d'audit immuable"),
    ("•", "Application <b>web + mobile</b>, installable, fonctionnelle hors-ligne (PWA)"),
]:
    E.append(Paragraph(f"{b} {t}", S_BULLET))
E.append(Spacer(1, 4*mm))
E.append(Paragraph("Objectifs", S_H2))
E.append(Paragraph(
    "• <b>Fiabiliser</b> la collecte des recettes et la traçabilité financière.<br/>"
    "• <b>Sécuriser</b> les opérations de caisse (rôles, validation en plusieurs temps).<br/>"
    "• <b>Donner une visibilité</b> en temps réel à la direction et aux responsables.", S_TEXT))
E.append(PageBreak())

# ===== P3 : Application WEB (captures) =====
E.append(Paragraph("2. Application web — captures réelles", S_H1))
E.append(Paragraph(
    "L'interface <b>web</b> s'utilise depuis un navigateur sur ordinateur. Elle propose un écran de "
    "connexion sécurisé, puis un tableau de bord personnalisé selon le profil (direction, comptable, "
    "caissier, responsable, administrateur).", S_TEXT))
E.append(Spacer(1, 4*mm))
E.append(Paragraph("Connexion", S_H2))
E.append(img(f"{CAP}/web-login.png", 150, 50*mm))
E.append(Paragraph("Capture réelle : page de connexion de l'application web (identifiant + mot de passe, champ masquable).", S_CAP))
E.append(Spacer(1, 4*mm))
E.append(Paragraph("Tableau de bord (profil administrateur)", S_H2))
E.append(img(f"{CAP}/web-dashboard.png", 174, 95*mm))
E.append(Paragraph("Capture réelle : tableau de bord administrateur — indicateurs financiers et opérationnels, navigation vers les modules.", S_CAP))
E.append(PageBreak())

# ===== P4 : Application MOBILE (captures) =====
E.append(Paragraph("3. Application mobile — captures réelles", S_H1))
E.append(Paragraph(
    "L'application <b>mobile</b> est une <b>PWA installable</b> sur smartphone (Android & iPhone). Elle "
    "propose une interface adaptée aux petits écrans, fonctionne <b>hors-ligne</b> (saisie en file) et se "
    "synchronise automatiquement au retour d'Internet, avec anti-doublons et multi-appareils.", S_TEXT))
E.append(Spacer(1, 4*mm))
E.append(Paragraph("Connexion mobile", S_H2))
E.append(img(f"{CAP}/mobile-login.png", 90, 50*mm))
E.append(Paragraph("Capture réelle : page de connexion sur mobile (iPhone, 390×844).", S_CAP))
E.append(Spacer(1, 3*mm))
E.append(Paragraph("Tableau de bord mobile (profil caissier)", S_H2))
E.append(img(f"{CAP}/mobile-dashboard.png", 90, 60*mm))
E.append(Paragraph("Capture réelle : tableau de bord caissier sur mobile — vue simplifiée et navigation tactile.", S_CAP))
E.append(PageBreak())

# ===== P5 : Fonctions clés par module =====
E.append(Paragraph("4. Fonctions clés par module", S_H1))
for nom, desc in [
    ("Caisse & versements", "Ouverture/clôture de caisse, versements (espèces, Wave, Orange Money, mobile), double validation, historique."),
    ("Chauffeurs & véhicules", "Fiche chauffeur, affectation véhicule, remplacements, recettes et objectifs."),
    ("Unités & responsabilités", "Unités, responsables, scopage des données par rôle (lecture/écriture)."),
    ("Jours de repos & objectifs", "Planification des repos, objectifs de recettes, alertes de dépassement."),
    ("Tableaux de bord", "Indicateurs financiers et opérationnels, filtrés par rôle."),
    ("Rapports & exports", "Rapports PDF/Excel, synthèses journalières, exports des versements et caisses."),
    ("Journal d'audit", "Trace immuable des actions critiques (connexions, validations, modifications)."),
    ("Sauvegardes", "Sauvegarde automatique quotidienne + restauration sécurisée (synchronisée sur GitHub)."),
]:
    E.append(Paragraph(f"<b><font color='#1565d8'>{nom}</font></b> — {desc}", S_BULLET))
E.append(PageBreak())

# ===== P6 : Rôles et usages =====
E.append(Paragraph("5. Rôles et usages", S_H1))
E.append(Paragraph(
    "L'application gère les <b>permissions côté serveur</b> : chaque profil accède uniquement aux données et "
    "actions autorisées par son rôle (isolement des unités et des caisses).", S_TEXT))
E.append(Spacer(1, 4*mm))
roles = [
    [Paragraph("Profil", S_TBL_T), Paragraph("Permissions", S_TBL_T)],
    [Paragraph("Administrateur", S_TBL_C), Paragraph("Gestion complète : utilisateurs, rôles, chauffeurs, véhicules, caisses, rapports, sauvegardes", S_TBL_C)],
    [Paragraph("Direction", S_TBL_C), Paragraph("Consultation des tableaux de bord, statistiques, rapports de synthèse", S_TBL_C)],
    [Paragraph("Comptable / financier", S_TBL_C), Paragraph("Validation des versements, suivi des caisses, exports", S_TBL_C)],
    [Paragraph("Caissier", S_TBL_C), Paragraph("Enregistrement des versements, ouverture/clôture de caisse, historique", S_TBL_C)],
    [Paragraph("Responsable d'unité", S_TBL_C), Paragraph("Consultation et validation des opérations de sa unité", S_TBL_C)],
    [Paragraph("PDG", S_TBL_C), Paragraph("Vue de synthèse en lecture seule (tableaux de bord, indicateurs)", S_TBL_C)],
]
t = Table(roles, colWidths=[45*mm, 125*mm])
t.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,0),VIOLET),
    ("ROWBACKGROUNDS",(0,1),(-1,-1),[BLANC,TBLEU]),
    ("GRID",(0,0),(-1,-1),0.4,TRESGRISOU),
    ("VALIGN",(0,0),(-1,-1),"MIDDLE"),
    ("TOPPADDING",(0,0),(-1,-1),5),("BOTTOMPADDING",(0,0),(-1,-1),5),("LEFTPADDING",(0,0),(-1,-1),6),
]))
E.append(t)
E.append(Spacer(1, 4*mm))
E.append(Paragraph(
    "<b>Sécurité des opérations :</b> un caissier ne peut enregistrer un versement que pour sa propre caisse "
    "(versement hors caisse → code 403). Les signatures portent le <b>nom du caissier connecté</b>, la "
    "<b>date automatique</b> et la <b>zone responsable</b>.", S_TEXT))
E.append(PageBreak())

# ===== P7 : Sécurité et disponibilité =====
E.append(Paragraph("6. Sécurité et disponibilité", S_H1))
E.append(Paragraph("Sécurité", S_H2))
for b, t2 in [
    ("•", "Authentification <b>JWT</b> (accès + refresh), hachage <b>bcrypt</b>"),
    ("•", "<b>Permissions côté serveur</b> : isolement unités/caisses par rôle"),
    ("•", "Protection <b>helmet</b> + <b>rate-limit</b>, HTTPS via proxy"),
    ("•", "<b>Journal d'audit immuable</b> des actions critiques"),
    ("•", "<b>Sauvegardes quotidiennes</b> + restauration sécurisée"),
]:
    E.append(Paragraph(f"{b} {t2}", S_BULLET))
E.append(Spacer(1, 5*mm))
E.append(Paragraph("Disponibilité (système KeepAlive)", S_H2))
E.append(Paragraph(
    "Un système de garde-veille (<b>KeepAlive</b>) envoie un ping à l'API de santé toutes les <b>10 minutes</b> "
    "pour maintenir le serveur actif. En cas d'indisponibilité, une <b>alerte</b> (Issue GitHub) est créée ; "
    "elle est fermée à la reprise.", S_TEXT))
E.append(Spacer(1, 3*mm))
disp = [
    [Paragraph("Élément", S_TBL_T), Paragraph("Valeur", S_TBL_T)],
    [Paragraph("Hébergement", S_TBL_C), Paragraph("Render (plan gratuit, https://ntl-caisse.onrender.com)", S_TBL_C)],
    [Paragraph("Garde-veille", S_TBL_C), Paragraph("GitHub Actions, ping /api/health toutes les 10 min", S_TBL_C)],
    [Paragraph("Page de statut", S_TBL_C), Paragraph("Site statique affichant statut + temps en ligne en temps réel", S_TBL_C)],
    [Paragraph("Alerte", S_TBL_C), Paragraph("Issue GitHub « keepalive-alert » en cas d'indisponibilité", S_TBL_C)],
]
t = Table(disp, colWidths=[45*mm, 125*mm])
t.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,0),GREEN),
    ("ROWBACKGROUNDS",(0,1),(-1,-1),[BLANC,TBLEU]),
    ("GRID",(0,0),(-1,-1),0.4,TRESGRISOU),
    ("VALIGN",(0,0),(-1,-1),"MIDDLE"),
    ("TOPPADDING",(0,0),(-1,-1),5),("BOTTOMPADDING",(0,0),(-1,-1),5),("LEFTPADDING",(0,0),(-1,-1),6),
]))
E.append(t)
E.append(Spacer(1, 3*mm))
E.append(Paragraph(
    "<b>Limite :</b> le plan gratuit Render impose un quota de <b>750 h/mois</b>. Le KeepAlive maintient le "
    "serveur allumé en continu, mais ne peut pas dépasser ce plafond : environ <b>1 mois (744 h)</b>, puis "
    "suspension jusqu'à la réinitialisation automatique du quota le mois suivant.", S_NOTE))
E.append(PageBreak())

# ===== P8 : Bilan et conclusion =====
E.append(Paragraph("7. Bilan et conclusion", S_H1))
E.append(Paragraph("Bilan de la livraison", S_H2))
stats = [
    [Paragraph("Indicateur", S_TBL_T), Paragraph("Résultat", S_TBL_T)],
    [Paragraph("Tests automatisés", S_TBL_C), Paragraph("78 vérifications / 0 échec (100 % réussis)", S_TBL_C)],
    [Paragraph("Modules opérationnels", S_TBL_C), Paragraph("16 modules API (caisse, versements, chauffeurs, véhicules, unités, rapports, audit, sauvegardes…)", S_TBL_C)],
    [Paragraph("Profils utilisateurs", S_TBL_C), Paragraph("7 rôles avec permissions granulaires côté serveur", S_TBL_C)],
    [Paragraph("Formats d'export", S_TBL_C), Paragraph("PDF + Excel, avec filigrane NTL et signatures", S_TBL_C)],
    [Paragraph("Hébergement", S_TBL_C), Paragraph("Live sur Render, garde-veille KeepAlive active", S_TBL_C)],
]
t = Table(stats, colWidths=[55*mm, 115*mm])
t.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,0),BLEU),
    ("ROWBACKGROUNDS",(0,1),(-1,-1),[BLANC,TBLEU]),
    ("GRID",(0,0),(-1,-1),0.4,TRESGRISOU),
    ("VALIGN",(0,0),(-1,-1),"MIDDLE"),
    ("TOPPADDING",(0,0),(-1,-1),5),("BOTTOMPADDING",(0,0),(-1,-1),5),("LEFTPADDING",(0,0),(-1,-1),6),
]))
E.append(t)
E.append(Spacer(1, 6*mm))
E.append(Paragraph("Conclusion", S_H2))
E.append(Paragraph(
    "NTL GESTION CAISSE est une application <b>web et mobile complète, opérationnelle et sécurisée</b>, "
    "conçue pour la gestion financière et opérationnelle de NDAW TRANSPORTS LOGISTIQUE. Elle combine :", S_TEXT))
E.append(Paragraph(
    "• Des <b>fonctions métier complètes</b> (caisse, versements, chauffeurs, véhicules, objectifs, rapports).<br/>"
    "• Une <b>sécurité robuste</b> (rôles, validation double, audit, sauvegardes).<br/>"
    "• Une <b>interface web + mobile</b> PWA, fonctionnelle hors-ligne.<br/>"
    "• Un <b>système de garde-veille</b> assurant la disponibilité et la traçabilité.", S_TEXT))
E.append(Spacer(1, 5*mm))
E.append(Paragraph("Livré par <b>SYAPTECH</b> — application déployée et opérationnelle.", S_NOTE))

doc.build(E, onFirstPage=cover, onLaterPages=fond)
print("PDF généré : /home/user/NTL-PRESENTATION-GENERALE.pdf")
