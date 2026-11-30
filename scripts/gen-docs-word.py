# Génère les versions Word modifiables des deux documents NTL GESTION CAISSE.
from docx import Document
from docx.shared import Pt, Inches, RGBColor, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAPT = os.path.join(ROOT, "docs", "captures-guide")
LOGO = os.path.join(ROOT, "uploads", "LOGO NTL.jpg")
OUT1 = os.path.join(ROOT, "NTL_PRESENTATION_GENERALE.docx")
OUT2 = os.path.join(ROOT, "NTL_GUIDE_UTILISATEUR.docx")

NAVY = RGBColor(0x0f, 0x2e, 0x4c)
ACCENT = RGBColor(0xc8, 0xa2, 0x4a)
GRAY = RGBColor(0x55, 0x55, 0x55)

def shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), hexcolor)
    tcPr.append(shd)

def set_cell_text(cell, text, bold=False, color=None, size=10, align="left"):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = {"left":WD_ALIGN_PARAGRAPH.LEFT,"center":WD_ALIGN_PARAGRAPH.CENTER,"right":WD_ALIGN_PARAGRAPH.RIGHT}[align]
    run = p.add_run(text)
    run.bold = bold; run.font.size = Pt(size)
    if color: run.font.color.rgb = color
    return p

def add_logo(doc, width_in=2.0):
    if os.path.exists(LOGO):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(LOGO, width=Inches(width_in))

def add_title(doc, text, size=26, color=NAVY, center=True):
    p = doc.add_paragraph()
    if center: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); r.bold = True; r.font.size = Pt(size); r.font.color.rgb = color
    return p

def add_sub(doc, text, size=13, color=GRAY, center=True, italic=False):
    p = doc.add_paragraph()
    if center: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); r.font.size = Pt(size); r.font.color.rgb = color; r.italic = italic
    return p

def add_heading(doc, num, text):
    p = doc.add_paragraph()
    r = p.add_run(f"{num}  {text}" if num else text)
    r.bold = True; r.font.size = Pt(16); r.font.color.rgb = NAVY
    # ligne sous-titre
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr"); bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"),"single"); bottom.set(qn("w:sz"),"6"); bottom.set(qn("w:color"),"c8a24a")
    pBdr.append(bottom); pPr.append(pBdr)
    return p

def add_h2(doc, text):
    p = doc.add_paragraph()
    r = p.add_run(text); r.bold = True; r.font.size = Pt(13); r.font.color.rgb = NAVY
    return p

def add_para(doc, text, size=10.5, color=None):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    r = p.add_run(text); r.font.size = Pt(size)
    if color: r.font.color.rgb = color
    return p

def add_bullet(doc, text, bold_lead=None):
    p = doc.add_paragraph(style="List Bullet")
    if bold_lead:
        r = p.add_run(bold_lead + " : "); r.bold = True; r.font.size = Pt(10.5)
    r = p.add_run(text); r.font.size = Pt(10.5)
    return p

def add_picture(doc, file, caption=None, width_in=6.0):
    path = os.path.join(CAPT, file)
    if os.path.exists(path):
        p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(path, width=Inches(width_in))
        if caption:
            cp = doc.add_paragraph(); cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = cp.add_run(caption); r.font.size = Pt(8.5); r.italic = True; r.font.color.rgb = GRAY
    else:
        add_para(doc, f"[Capture introuvable : {file}]", size=9, color=GRAY)

def add_footer(doc):
    sec = doc.sections[0]
    f = sec.footer
    p = f.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("KEUR MASSAR, ZONE MTOA  ·  CONTACT : 78 485 03 03  ·  NTL GESTION CAISSE — SYAPTECH")
    r.font.size = Pt(7.5); r.font.color.rgb = GRAY

# ============ DOCUMENT 1 : PRÉSENTATION ============
doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(0.7); sec.bottom_margin = Inches(0.7)
sec.left_margin = Inches(0.8); sec.right_margin = Inches(0.8)
add_footer(doc)

add_logo(doc, 2.2)
add_title(doc, "NTL GESTION CAISSE", size=28)
add_sub(doc, "Présentation générale", size=15, color=ACCENT)
add_sub(doc, "Votre partenaire de confiance, sur la route comme en affaire.", size=11, italic=True)
add_sub(doc, "NDAW TRANSPORTS LOGISTIQUE", size=11)
add_sub(doc, "KEUR MASSAR, ZONE MTOA  ·  CONTACT : 78 485 03 03", size=10)
add_sub(doc, "Document réalisé par SYAPTECH", size=9)
doc.add_page_break()

add_heading(doc, "", "Sommaire")
sommaire = [
    "1  Objectif et mission de NTL GESTION CAISSE",
    "2  Avantages de la digitalisation des recettes",
    "3  Fonctionnement général de l’application",
    "4  Profils utilisateurs et responsabilités",
    "5  Gestion des chauffeurs, véhicules et unités",
    "6  Enregistrement des versements journaliers",
    "7  Moyens de paiement : espèces, Wave, Orange Money",
    "8  Système de double validation",
    "9  Suivi des caisses, clôtures et rapports",
    "10  Tableaux de bord, statistiques et historiques",
    "11  Sécurité, sauvegarde et synchronisation",
    "12  Exportation et impression des documents",
]
for s in sommaire:
    p = doc.add_paragraph(); r = p.add_run(s); r.font.size = Pt(11)

# 1
add_heading(doc, "01", "Objectif et mission")
add_para(doc, "NTL GESTION CAISSE est une application web complète conçue pour la gestion numérique des recettes de l’entreprise NDAW TRANSPORTS LOGISTIQUE. Elle permet de remplacer les registres papier et les calculs manuels par un système fiable, rapide et sécurisé, accessible simultanément par tous les collaborateurs concernés.")
add_para(doc, "La mission de l’application est triple : simplifier le quotidien des caissiers, garantir la traçabilité et la fiabilité des opérations financières, et fournir à la direction une visibilité en temps réel sur l’ensemble des recettes de l’entreprise.")
add_picture(doc, "02-admin-dashboard.png", "Tableau de bord d’ensemble — vue globale des recettes et indicateurs", 6.2)

# 2
add_heading(doc, "02", "Avantages de la digitalisation")
for t in [
    "Fiabilité — chaque versement est numérisé, numéroté automatiquement et impossible à perdre ou dupliquer.",
    "Rapidité — saisie en quelques clics, recherche par nom, matricule ou référence, pré-remplissage automatique du véhicule.",
    "Traçabilité — journal d’audit inmodifiable retraçant toute action (connexion, création, validation, clôture).",
    "Multi-utilisateurs — plusieurs caissiers travaillent simultanément, avec synchronisation des données en temps réel.",
    "Contrôle — double validation caissier puis responsable financier pour sécuriser chaque recette.",
    "Visibilité — tableaux de bord, statistiques et historiques accessibles à la direction en un clic.",
    "Documents — génération automatique de reçus PDF et Excel, exportations et impressions instantanées.",
    "Sécurité — accès par profil avec permissions précises, sauvegardes automatiques et synchronisation contrôlée.",
]:
    add_bullet(doc, t)
add_picture(doc, "03-admin-payments.png", "Liste des versements — recherche, filtres et historique", 6.2)

# 3
add_heading(doc, "03", "Fonctionnement général")
add_para(doc, "L’application fonctionne selon un circuit simple et structuré : Saisie du versement → 1re validation (caissier) → Validation finale (financier) → Archivage & rapports. Chaque étape est enregistrée dans la base de données centrale.")
add_picture(doc, "34-liste-versements.png", "Le versement enregistré apparaît immédiatement dans la liste avec son statut", 6.2)

# 4
add_heading(doc, "04", "Profils utilisateurs et responsabilités")
profils = [
    ("Administrateur", "Gestion complète : chauffeurs, véhicules, unités, utilisateurs, rôles, paramètres, sauvegardes."),
    ("Caissier", "Enregistrement des versements, ouverture et clôture de sa caisse, consultation de son historique."),
    ("Responsable unité", "Suivi des recettes de son unité, chauffeurs et véhicules affectés, validation intermédiaire."),
    ("Responsable financier", "Validation finale des versements, suivi des validations en attente, rapports financiers."),
    ("Direction (DEX)", "Supervision globale, tableaux de bord, statistiques, rapports de direction."),
    ("PDG", "Consultation en lecture seule de l’ensemble des indicateurs (supervision, aucune modification)."),
]
for p_name, p_desc in profils:
    add_h2(doc, p_name); add_para(doc, p_desc, size=10, color=GRAY)
add_picture(doc, "33-pdg-dashboard.png", "Vue de supervision du PDG — lecture seule", 6.2)

# 5
add_heading(doc, "05", "Gestion des chauffeurs, véhicules et unités")
add_para(doc, "La base de référence est constituée des chauffeurs, des véhicules et des unités, gérés par l’administrateur.")
add_h2(doc, "Chauffeurs")
add_para(doc, "Inscription des chauffeurs avec matricule, nom, unité, véhicule affecté et objectif journalier. Recherche par matricule ou nom lors de la saisie d’un versement.", size=10)
add_picture(doc, "04-admin-drivers.png", "Gestion des chauffeurs", 6.2)
add_h2(doc, "Véhicules et unités")
add_para(doc, "Enregistrement des véhicules (marque, modèle, immatriculation, statut) et des unités. Le véhicule est pré-rempli automatiquement.", size=10)
add_picture(doc, "05-admin-vehicles.png", "Gestion des véhicules", 6.2)
add_picture(doc, "07-admin-units.png", "Gestion des unités", 6.2)

# 6
add_heading(doc, "06", "Enregistrement des versements journaliers")
add_para(doc, "Le caissier sélectionne le chauffeur par matricule ou nom, le véhicule est pré-suggéré automatiquement, puis il saisit le montant, le moyen de paiement et la référence.")
add_picture(doc, "20-modal-versement-autocomplete.png", "Recherche du chauffeur par matricule — suggestions", 6.2)
add_picture(doc, "22-modal-versement-montant.png", "Véhicule pré-rempli, montant et moyen de paiement", 6.2)
add_picture(doc, "23-versement-enregistre.png", "Versement enregistré — confirmation", 6.2)

# 7
add_heading(doc, "07", "Moyens de paiement")
for t, d in [
    ("Espèces", "Paiement physique direct, sans vérification automatique."),
    ("Wave", "Paiement électronique Wave. Une alerte de vérification est générée."),
    ("Orange Money", "Paiement mobile Orange Money. Même principe de vérification."),
]:
    add_h2(doc, t); add_para(doc, d, size=10, color=GRAY)
add_para(doc, "Pour les paiements électroniques, une alerte de vérification permet de confirmer la réception effective de la recette avant la validation finale.", size=9.5, color=GRAY)

# 8
add_heading(doc, "08", "Système de double validation")
add_para(doc, "Chaque versement passe par deux validations : le caissier effectue la 1re validation, le responsable financier effectue la validation finale. Le statut évolue : ENREGISTRÉ → PREMIÈRE VALIDATION → VALIDÉ DÉFINITIVEMENT.")
add_picture(doc, "28-financier-payments.png", "Vue du responsable financier — validations", 6.2)

# 9
add_heading(doc, "09", "Suivi des caisses, clôtures et rapports")
add_para(doc, "Chaque caissier gère sa caisse : ouverture, suivi et clôture quotidienne. La clôture génère le rapport journalier.")
add_picture(doc, "08-admin-cash.png", "Gestion des caisses", 6.2)
add_picture(doc, "09-admin-reports.png", "Rapports — recettes par période, unité, chauffeur", 6.2)

# 10
add_heading(doc, "10", "Tableaux de bord, statistiques et historiques")
add_para(doc, "La direction dispose de tableaux de bord synthétisant l’activité en temps réel : recettes totales, versements par moyen de paiement, par unité, par chauffeur, historique complet.")
add_picture(doc, "31-dex-dashboard.png", "Tableau de bord de direction", 6.2)
add_picture(doc, "32-dex-reports.png", "Rapports et statistiques de direction", 6.2)

# 11
add_heading(doc, "11", "Sécurité, sauvegarde et synchronisation")
for t in [
    "Sécurité des accès — chaque profil dispose de permissions précises.",
    "Journal d’audit — registre inmodifiable retraçant toutes les actions sensibles.",
    "Sauvegardes automatiques — base sauvegardée régulièrement sur le serveur.",
    "Sauvegarde indépendante — archive centrale sur stockage séparé (Google Drive).",
    "Synchronisation — appareils synchronisés en temps réel, sans doublon ni conflit.",
    "Restauration — possibilité de restaurer la base à partir d’une sauvegarde.",
]:
    add_bullet(doc, t)
add_picture(doc, "14-admin-backups.png", "Sauvegardes automatiques et restauration", 6.2)
add_picture(doc, "13-admin-audit.png", "Journal d’audit inmodifiable", 6.2)

# 12
add_heading(doc, "12", "Exportation et impression des documents")
add_para(doc, "NTL GESTION CAISSE génère automatiquement tous les documents : reçus, rapports et génération massive en PDF, Excel ou ZIP.")
add_picture(doc, "16-admin-bulkdocs.png", "Génération massive — export PDF, Excel ou ZIP", 6.2)
add_picture(doc, "35-recu-pdf.png", "Reçu de versement généré automatiquement (PDF)", 4.5)

add_logo(doc, 1.8)
add_title(doc, "NTL GESTION CAISSE", size=18)
add_sub(doc, "Votre partenaire de confiance, sur la route comme en affaire.", size=11, italic=True)
add_sub(doc, "KEUR MASSAR, ZONE MTOA  ·  CONTACT : 78 485 03 03", size=10)
doc.save(OUT1)
print("Présentation Word :", OUT1)

# ============ DOCUMENT 2 : GUIDE UTILISATEUR ============
doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(0.7); sec.bottom_margin = Inches(0.7)
sec.left_margin = Inches(0.8); sec.right_margin = Inches(0.8)
add_footer(doc)

add_logo(doc, 2.2)
add_title(doc, "NTL GESTION CAISSE", size=28)
add_sub(doc, "Guide utilisateur", size=16, color=ACCENT)
add_sub(doc, "Votre partenaire de confiance, sur la route comme en affaire.", size=11, italic=True)
add_sub(doc, "Manuel pratique pour tous les utilisateurs", size=11)
add_sub(doc, "NDAW TRANSPORTS LOGISTIQUE  ·  KEUR MASSAR, ZONE MTOA  ·  CONTACT : 78 485 03 03", size=10)
doc.add_page_break()

add_heading(doc, "", "Sommaire")
for s in [
    "1  Connexion et récupération du mot de passe",
    "2  Découverte de l’interface et du tableau de bord",
    "3  Utilisation de chaque profil utilisateur",
    "4  Enregistrer un versement (matricule ou nom)",
    "5  Sélection du moyen de paiement et saisie",
    "6  Validation et vérification des versements",
    "7  Ouverture et clôture de caisse",
    "8  Consulter l’historique des opérations",
    "9  Gérer les chauffeurs et les véhicules",
    "10  Gérer les unités et réaffectations",
    "11  Consulter les rapports et statistiques",
    "12  Exporter, télécharger et imprimer (PDF/Excel)",
    "13  Sauvegarde et synchronisation des données",
    "14  Gestion des erreurs fréquentes",
    "15  Bonnes pratiques de sécurité",
]:
    p = doc.add_paragraph(); r = p.add_run(s); r.font.size = Pt(11)

# 1
add_heading(doc, "01", "Connexion et récupération du mot de passe")
add_h2(doc, "Se connecter")
for t in [
    "Ouvrez l’application dans votre navigateur (adresse communiquée par l’administrateur).",
    "Saisissez votre nom d’utilisateur.",
    "Saisissez votre mot de passe.",
    "Cliquez sur « Se connecter ».",
]:
    add_bullet(doc, t)
add_picture(doc, "01-login.png", "Page de connexion de NTL GESTION CAISSE", 5.5)
add_h2(doc, "Récupération du mot de passe")
for t in [
    "En cas d’oubli, demandez à l’administrateur de réinitialiser votre mot de passe.",
    "À la première connexion, un changement de mot de passe obligatoire est demandé : choisissez un mot de passe personnel et confidentiel, puis confirmez-le.",
]:
    add_bullet(doc, t)

# 2
add_heading(doc, "02", "Découverte de l’interface et du tableau de bord")
add_para(doc, "Après connexion, vous arrivez sur votre tableau de bord présentant les indicateurs clés : recettes, versements en attente, caisses ouvertes, alertes.")
add_picture(doc, "02-admin-dashboard.png", "Tableau de bord — indicateurs et accès rapide", 6.2)
add_para(doc, "Le menu principal permet d’accéder à toutes les fonctionnalités : Versements, Chauffeurs, Véhicules, Unités, Caisses, Rapports, Utilisateurs, Rôles, Sauvegardes, Paramètres.")

# 3
add_heading(doc, "03", "Utilisation de chaque profil utilisateur")
for p_name, p_desc in [
    ("Caissier", "Enregistre les versements, ouvre/clôture sa caisse, voit son historique."),
    ("Responsable unité", "Voit les recettes de son unité, ses chauffeurs et véhicules, validations intermédiaires."),
    ("Responsable financier", "Valide définitivement les versements, suit les validations en attente, rapports financiers."),
    ("Administrateur", "Gère tout : chauffeurs, véhicules, unités, utilisateurs, rôles, paramètres, sauvegardes."),
    ("Direction", "Supervise l’activité globale via tableaux de bord et rapports."),
    ("PDG", "Consulte en lecture seule tous les indicateurs (supervision)."),
]:
    add_h2(doc, p_name); add_para(doc, p_desc, size=10, color=GRAY)
add_picture(doc, "24-caissier-dashboard.png", "Tableau de bord du caissier", 6.2)

# 4
add_heading(doc, "04", "Enregistrer un versement (matricule ou nom)")
add_h2(doc, "Étape 1 — Ouvrir le formulaire")
add_bullet(doc, "Cliquez sur le bouton « Enregistrer un versement » sur la page Versements. Un formulaire s’ouvre.")
add_picture(doc, "03-admin-payments.png", "Page Versements", 6.2)
add_h2(doc, "Étape 2 — Sélectionner le chauffeur")
add_bullet(doc, "Dans le champ « Chauffeur », tapez le matricule (p. ex. D001) ou le nom. La liste affiche les suggestions. Cliquez sur la suggestion correcte.")
add_picture(doc, "20-modal-versement-autocomplete.png", "Recherche du chauffeur — suggestions", 6.2)
add_h2(doc, "Étape 3 — Vérifier le véhicule pré-rempli")
add_bullet(doc, "Le véhicule est pré-suggéré automatiquement. Vérifiez qu’il est correct ; sinon changez-le via la liste recherchable.")
add_picture(doc, "21-modal-versement-selection.png", "Chauffeur sélectionné et véhicule pré-rempli", 6.2)

# 5
add_heading(doc, "05", "Sélection du moyen de paiement et saisie")
add_h2(doc, "Saisir les informations")
for t in [
    "Montant : saisissez le montant en FCFA.",
    "Moyen de paiement : choisissez Espèces, Wave ou Orange Money.",
    "Référence de transaction : saisissez la référence (optionnel).",
    "Note : ajoutez une note si nécessaire.",
]:
    add_bullet(doc, t)
add_picture(doc, "22-modal-versement-montant.png", "Montant, moyen de paiement et référence", 6.2)
add_h2(doc, "Choisir le moyen de paiement")
for t in [
    "Espèces : sélectionnez « Espèces ». Aucune vérification supplémentaire.",
    "Wave : sélectionnez « Wave ». Une alerte de vérification est générée.",
    "Orange Money : sélectionnez « Orange Money ». Une alerte de vérification est générée.",
]:
    add_bullet(doc, t)
add_h2(doc, "Enregistrer")
add_bullet(doc, "Cliquez sur « Enregistrer ». Un message confirme : « Versement enregistré — 1ère validation nécessaire ». Le versement apparaît dans la liste.")
add_picture(doc, "23-versement-enregistre.png", "Confirmation de l’enregistrement", 6.2)

# 6
add_heading(doc, "06", "Validation et vérification des versements")
add_para(doc, "Le versement passe par deux validations : la 1re validation par le caissier, puis la validation finale par le responsable financier. Le statut devient « VALIDÉ DÉFINITIVEMENT ». Un versement peut aussi être rejeté ou annulé avec justification.")
add_picture(doc, "28-financier-payments.png", "Validations en attente — vue du financier", 6.2)

# 7
add_heading(doc, "07", "Ouverture et clôture de caisse")
add_h2(doc, "Ouvrir sa caisse")
add_bullet(doc, "Allez sur la page « Caisses ». Cliquez sur « Ouvrir » pour la caisse attribuée. La caisse devient active.")
add_picture(doc, "26-caissier-cash.png", "Gestion des caisses du caissier", 6.2)
add_h2(doc, "Clôturer sa caisse")
add_bullet(doc, "En fin de journée, retournez sur « Caisses ». Cliquez sur « Clôturer ». La clôture génère le rapport journalier, disponible en PDF et Excel.")

# 8
add_heading(doc, "08", "Consulter l’historique des opérations")
add_h2(doc, "Sur la page Versements")
for t in [
    "La liste présente tous vos versements avec date, chauffeur, véhicule, montant et statut.",
    "Utilisez la recherche pour trouver un versement par matricule, nom ou référence.",
    "Utilisez les filtres (statut, période, moyen de paiement) pour restreindre la liste.",
]:
    add_bullet(doc, t)
add_picture(doc, "25-caissier-payments.png", "Historique des versements — recherche et filtres", 6.2)
add_h2(doc, "Le journal d’audit")
add_para(doc, "La page « Audit » (administrateur) retrace toutes les actions sensibles, de façon inmodifiable : on sait qui a fait quoi et quand.", size=10, color=GRAY)
add_picture(doc, "13-admin-audit.png", "Journal d’audit inmodifiable", 6.2)

# 9
add_heading(doc, "09", "Gérer les chauffeurs et les véhicules")
add_h2(doc, "Ajouter un chauffeur")
for t in [
    "Allez sur la page « Chauffeurs ». Cliquez sur « Ajouter ».",
    "Saisissez matricule, nom, prénom, unité et véhicule affecté. Cliquez sur « Enregistrer ».",
]:
    add_bullet(doc, t)
add_picture(doc, "18-modal-ajout-chauffeur.png", "Formulaire d’ajout d’un chauffeur", 6.2)
add_h2(doc, "Ajouter un véhicule")
for t in [
    "Allez sur la page « Véhicules ». Cliquez sur « Ajouter ».",
    "Saisissez identifiant, immatriculation, marque, modèle, type et unité. Cliquez sur « Enregistrer ».",
]:
    add_bullet(doc, t)
add_picture(doc, "19-modal-ajout-vehicule.png", "Formulaire d’ajout d’un véhicule", 6.2)

# 10
add_heading(doc, "10", "Gérer les unités et réaffectations")
add_h2(doc, "Gestion des unités")
add_bullet(doc, "La page « Unités » permet de créer et modifier les unités d’affectation. Chaque chauffeur, véhicule et utilisateur est rattaché à une unité.")
add_picture(doc, "07-admin-units.png", "Gestion des unités", 6.2)
add_h2(doc, "Réaffectation")
add_bullet(doc, "Sur « Chauffeurs » ou « Véhicules », cliquez sur « Modifier ». Changez l’unité ou le véhicule, puis enregistrez.")
add_picture(doc, "06-admin-assignments.png", "Affectations véhicules / chauffeurs", 6.2)

# 11
add_heading(doc, "11", "Consulter les rapports et statistiques")
add_para(doc, "La page « Rapports » propose : journalier général, par caissier, par unité, par chauffeur, par véhicule, par moyen de paiement, clôtures, écarts, validations en attente, etc. Choisissez le type, filtrez par période, puis exportez en PDF ou Excel.")
add_picture(doc, "09-admin-reports.png", "Page Rapports", 6.2)
add_picture(doc, "32-dex-reports.png", "Rapport de direction", 6.2)

# 12
add_heading(doc, "12", "Exporter, télécharger et imprimer (PDF/Excel)")
add_h2(doc, "Reçus individuels")
add_bullet(doc, "Sur un versement, cliquez sur « Reçu » pour générer le reçu PDF avec logo, devise et coordonnées NTL.")
add_picture(doc, "35-recu-pdf.png", "Reçu de versement généré automatiquement (PDF)", 4.5)
add_h2(doc, "Export des rapports")
add_bullet(doc, "Sur un rapport, utilisez « PDF » (impression) et « Excel » (traitement).")
add_h2(doc, "Génération massive (administrateur)")
for t in [
    "Allez sur la page « Génération massive ».",
    "Choisissez le format : PDF, Excel ou ZIP.",
    "Choisissez les filtres : période, chauffeur, véhicule, caissier, unité, mode de paiement.",
    "Lancez la génération : elle se fait en arrière-plan avec suivi de progression. Téléchargez quand le job est « terminé ».",
]:
    add_bullet(doc, t)
add_picture(doc, "16-admin-bulkdocs.png", "Génération massive — suivi des jobs", 6.2)

# 13
add_heading(doc, "13", "Sauvegarde et synchronisation des données")
for t in [
    "Sauvegarde automatique : la base est sauvegardée automatiquement par le serveur, à intervalles réguliers, avec rotation des copies.",
    "Sauvegarde indépendante : la sauvegarde centrale est archivée sur un stockage séparé (Google Drive), indépendant des sauvegardes utilisateurs.",
    "Synchronisation : vos opérations sont synchronisées en temps réel entre les appareils, sans conflit.",
    "Consultation : la page « Sauvegardes » permet de voir et télécharger les sauvegardes disponibles.",
    "Restauration : en cas de besoin, l’administrateur peut restaurer la base à partir d’une sauvegarde.",
]:
    add_bullet(doc, t)
add_picture(doc, "14-admin-backups.png", "Sauvegardes automatiques", 6.2)
add_para(doc, "Les sauvegardes utilisateurs ne remplacent jamais la sauvegarde centrale serveur. La base centrale reste la référence sécurisée.", size=9.5, color=GRAY)

# 14
add_heading(doc, "14", "Gestion des erreurs fréquentes")
for t, d in [
    ("Je ne peux pas me connecter", "Vérifiez le nom d’utilisateur et mot de passe. Si oubliés, demandez une réinitialisation à l’administrateur, puis définissez votre nouveau mot de passe."),
    ("Le bouton « Enregistrer » ne répond pas", "Vérifiez que tous les champs obligatoires sont remplis (chauffeur, montant, moyen de paiement)."),
    ("Je ne trouve pas le chauffeur", "Tape au moins 2 caractères du matricule ou nom. Si le chauffeur n’existe pas, demandez à l’administrateur de l’ajouter."),
    ("Le versement reste « en attente »", "Il attend la validation finale du responsable financier. C’est normal."),
    ("Le montant semble incorrect", "Vérifiez le champ Montant. Corriger un versement passe par l’administrateur (trace conservée)."),
    ("La page ne charge pas", "Vérifiez votre connexion internet. Rechargez la page. Si le problème persiste, signalez-le."),
    ("Je n’ai pas reçu de reçu PDF", "Cliquez sur « Reçu » sur le versement. Vérifiez que le navigateur autorise les téléchargements."),
]:
    add_h2(doc, t); add_para(doc, d, size=10, color=GRAY)

# 15
add_heading(doc, "15", "Bonnes pratiques de sécurité")
for t in [
    "Confidentialité du mot de passe : ne le partagez jamais.",
    "Déconnexion : cliquez sur « Déconnexion » quand vous quittez l’application.",
    "Casier personnel : utilisez votre propre compte. Ne prêtez pas votre session.",
    "Vérification avant validation : validez seulement après avoir confirmé la réception de la recette.",
    "Vérifiez les informations : relisez les champs avant enregistrement.",
    "Alertes : signalez immédiatement tout compte ou comportement suspect.",
]:
    add_bullet(doc, t)
add_picture(doc, "17-admin-profile.png", "Page de profil", 6.2)

add_logo(doc, 1.8)
add_title(doc, "NTL GESTION CAISSE", size=18)
add_sub(doc, "Guide utilisateur — NDAW TRANSPORTS LOGISTIQUE", size=11)
add_sub(doc, "Votre partenaire de confiance, sur la route comme en affaire.", size=11, italic=True)
doc.save(OUT2)
print("Guide Word :", OUT2)
