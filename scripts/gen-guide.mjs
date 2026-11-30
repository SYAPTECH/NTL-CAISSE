// Génère NTL_GUIDE_UTILISATEUR.pdf — mode d'emploi (captures réelles + explication sur chaque capture).
import { newDoc, header, footer, sectionTitle, subTitle, para, bullets, callout, box, arrow, picture, pictures2, explain, config, NAVY, NAVY_SOFT, ACCENT, GRAY, LGRAY } from './docs-lib.mjs';
import fs from 'fs';
import path from 'path';

const OUT = path.join(process.cwd(), 'NTL_GUIDE_UTILISATEUR.pdf');
const doc = newDoc("NTL GESTION CAISSE — Mode d'emploi");

// ---------------- 1. Couverture + sommaire ----------------
{
  const margin = 48;
  const W = doc.page.width - margin * 2;
  doc.fillColor(NAVY).rect(0, 0, doc.page.width, 18).fill();
  doc.fillColor(ACCENT).rect(0, 18, doc.page.width, 3).fill();
  if (doc._ntl.logo) doc.image(doc._ntl.logo, doc.page.width / 2 - 100, 100, { width: 200, height: 114 });
  doc.fillColor(NAVY).fontSize(28).font('Helvetica-Bold')
    .text("NTL GESTION CAISSE", margin, 232, { align: 'center', width: W });
  doc.y += 10;
  doc.fillColor(ACCENT).fontSize(16).font('Helvetica-Bold')
    .text("Mode d'emploi", margin, doc.y, { align: 'center', width: W });
  doc.y += 10;
  doc.fillColor(GRAY).fontSize(11.5).font('Helvetica-Oblique')
    .text(config.devise, margin, doc.y, { align: 'center', width: W });
  doc.y += 26;
  const cx = doc.page.width / 2;
  doc.moveTo(cx - 80, doc.y).lineTo(cx + 80, doc.y).strokeColor(ACCENT).lineWidth(1.5).stroke();
  doc.y += 30;
  doc.fillColor(NAVY).fontSize(10).font('Helvetica-Bold').text("Sommaire", 48, doc.y, { width: W });
  doc.y += 6;
  const sommaire = [
    "1. Connexion et mot de passe", "2. Le tableau de bord",
    "3. Enregistrer un versement", "4. Choisir le moyen de paiement",
    "5. Valider un versement", "6. Caisse et historique",
    "7. Rechercher et gérer les données", "8. Rapports et exports",
    "9. Sauvegarde et bonnes pratiques",
  ];
  const colW = (W - 20) / 2;
  const baseY = doc.y;
  for (let i = 0; i < sommaire.length; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 48 + col * (colW + 20);
    const y = baseY + row * 15;
    doc.fillColor(ACCENT).fontSize(9.5).font('Helvetica-Bold').text(String(i + 1).padStart(2, '0'), x, y, { width: 22 });
    doc.fillColor('#222').fontSize(9.5).font('Helvetica').text(sommaire[i], x + 24, y, { width: colW - 24 });
  }
  doc.y = baseY + Math.ceil(sommaire.length / 2) * 15 + 26;
  doc.fillColor(LGRAY).fontSize(10).font('Helvetica')
    .text("NDAW TRANSPORTS LOGISTIQUE", margin, doc.y, { align: 'center', width: W });
  doc.y += 10;
  doc.fillColor(LGRAY).fontSize(10).font('Helvetica')
    .text(`${config.address}  ·  CONTACT : ${config.phone}`, margin, doc.y, { align: 'center', width: W });
  footer(doc);
}

// ---------------- 2. Connexion ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '01', "Connexion et mot de passe");
para(doc, "Pour accéder à l'application, ouvrez-la dans votre navigateur et connectez-vous avec vos identifiants. En cas d'oubli, le mot de passe peut être récupéré.");
bullets(doc, [
  "**1.** Ouvrez NTL GESTION CAISSE dans votre navigateur.",
  "**2.** Saisissez votre courriel (ou nom d'utilisateur) et votre mot de passe.",
  "**3.** Cliquez sur le bouton de connexion pour entrer dans l'application.",
  "**4.** Si vous avez oublié votre mot de passe, utilisez l'option de récupération et suivez la procédure de réinitialisation.",
  "**5.** Après une première connexion, changez votre mot de passe si l'application vous le demande.",
]);
picture(doc, '01-login.png', "Capture réelle — écran de connexion", { ratio: 0.5 });
explain(doc, "L'écran de connexion comporte deux champs — identifiant et mot de passe — un bouton de connexion, et une option de récupération du mot de passe en cas d'oubli. En cas de message d'erreur, vérifiez la saisie puis redemandez une récupération.");
callout(doc, "Conservez vos identifiants dans un endroit sûr et ne les partagez avec personne.", 'warn');

// ---------------- 3. Tableau de bord ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '02', "Le tableau de bord");
para(doc, "Une fois connecté, le tableau de bord s'affiche. Il résume l'activité de votre profil : caisse en cours, versements, validations en attente et indicateurs de recettes. C'est la page de départ de l'application.");
bullets(doc, [
  "**1.** Au démarrage, le tableau de bord affiche les éléments essentiels de votre profil.",
  "**2.** Utilisez la navigation principale pour accéder aux fonctions : versements, caisses, chauffeurs, rapports, etc.",
  "**3.** Les indicateurs en haut donnent un aperçu rapide de l'activité.",
  "**4.** Les actions principales — enregistrer, valider, clôturer — sont accessibles en un clic.",
  "**5.** Les indicateurs se mettent à jour automatiquement au fil des opérations enregistrées.",
]);
picture(doc, '24-caissier-dashboard.png', "Capture réelle — tableau de bord du caissier", { ratio: 0.5 });
explain(doc, "Le tableau de bord est la page de départ : il donne une vue d'ensemble rapide et donne accès, par le menu principal, à toutes les fonctions de l'application, quelle que soit la page ouverte.");

// ---------------- 4. Enregistrer un versement ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '03', "Enregistrer un versement");
para(doc, "Le versement déclare une recette en la reliant à un véhicule (par matricule) ou à un chauffeur (par nom), avec le moyen de paiement et le montant. Il est ensuite validé.");
bullets(doc, [
  "**1.** Accédez à la section des versements et cliquez sur « Ajouter ».",
  "**2.** Saisissez le matricule du véhicule ou le nom du chauffeur : la liste se filtre automatiquement.",
  "**3.** Sélectionnez le chauffeur ou le véhicule correspondant.",
  "**4.** Choisissez le moyen de paiement et saisissez le montant, avec la référence éventuelle.",
  "**5.** Confirmez l'enregistrement : le versement apparaît en liste avec le statut « enregistré ».",
  "**6.** Le versement reste en attente de validation jusqu'à la validation finale.",
]);
pictures2(doc,
  '20-modal-versement-autocomplete.png', "Capture réelle — recherche du chauffeur ou du véhicule",
  '21-modal-versement-selection.png', "Capture réelle — sélection dans la liste", { ratio: 0.58 });
explain(doc, "La recherche par matricule ou nom est immédiate : la liste déroulante filtre au fur et à mesure de la saisie. On sélectionne ensuite le chauffeur ou le véhicule dans la liste proposée, avant de poursuivre le versement.");

// ---------------- 5. Choisir le moyen de paiement ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '04', "Choisir le moyen de paiement");
para(doc, "Trois moyens de paiement sont pris en charge. Au moment du versement, indiquez celui qui correspond à la recette reçue : espèces, Wave ou Orange Money.");
bullets(doc, [
  "**1.** Au moment du versement, ouvrez le sélecteur du moyen de paiement.",
  "**2.** Cochez **Espèces**, **Wave** ou **Orange Money** selon la recette.",
  "**3.** Confirmez le choix, puis saisissez le montant correspondant.",
  "**4.** Pour Wave et Orange Money, vérifiez que la recette est bien reçue avant de valider.",
]);
picture(doc, '22-modal-versement-montant.png', "Capture réelle — saisie du montant et du moyen de paiement", { ratio: 0.48 });
explain(doc, "Dans le formulaire de versement, le sélecteur de paiement propose les trois moyens. Le choix détermine la saisie du montant et la vérification à effectuer : pour les paiements électroniques, une alerte rappelle de confirmer la réception de la recette.");

// ---------------- 6. Valider un versement ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '05', "Valider un versement");
para(doc, "Chaque versement passe par une double validation : le caissier confirme l'enregistrement, puis le responsable financier donne la validation finale. Un versement non validé reste en attente.");
bullets(doc, [
  "**1.** Après l'enregistrement, le caissier confirme le versement (première validation).",
  "**2.** Le versement passe au statut « en attente de validation ».",
  "**3.** Le responsable financier consulte la liste des versements en attente.",
  "**4.** Il vérifie la recette (montant, paiement, chauffeur) et donne la validation finale.",
  "**5.** Le statut évolue automatiquement : ENREGISTRÉ → PREMIÈRE VALIDATION → VALIDÉ.",
]);
picture(doc, '28-financier-payments.png', "Capture réelle — validation par le responsable financier", { ratio: 0.48 });
explain(doc, "Le responsable financier consulte la liste des versements en attente, vérifie chaque recette puis donne la validation finale. C'est cet acte qui comptabilise définitivement le versement en recette.");

// ---------------- 7. Caisse et historique ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '06', "Caisse et historique");
para(doc, "Chaque caissier gère sa caisse : il l'ouvre au début de sa session, y enregistre les versements, et la clôture à la fin. L'historique retrace ensuite toutes les opérations.");
bullets(doc, [
  "**1.** Accédez à la gestion des caisses, puis ouvrez votre caisse pour commencer.",
  "**2.** Enregistrez les versements durant la session : ils s'ajoutent à la caisse ouverte.",
  "**3.** À la fin, clôturez la caisse : le solde est contrôlé et le rapport journalier généré.",
  "**4.** La clôture consigne tout écart constaté dans le rapport.",
  "**5.** Consultez l'historique pour retrouver l'ensemble des opérations par période, chauffeur ou véhicule.",
]);
pictures2(doc,
  '26-caissier-cash.png', "Capture réelle — gestion de la caisse",
  '34-liste-versements.png', "Capture réelle — historique des versements", { ratio: 0.58 });
explain(doc, "La gestion de caisse permet d'ouvrir sa caisse, d'y enregistrer les versements durant la session et de la clôturer à la fin pour générer le rapport journalier. L'historique retrace ensuite toutes les opérations, filtrables par période, chauffeur ou véhicule.");

// ---------------- 8. Rechercher et gérer les données ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '07', "Rechercher et gérer les données");
para(doc, "La recherche est intégrée aux listes déroulantes. Les profils autorisés gèrent les chauffeurs, les véhicules et les unités dans des sections dédiées.");
bullets(doc, [
  "**1.** Dans un champ de saisie (versement, affectation), commencez à taper un nom, un matricule ou une référence.",
  "**2.** La liste se filtre automatiquement : sélectionnez le chauffeur ou le véhicule correspondant.",
  "**3.** Accédez aux sections dédiées pour gérer les chauffeurs et les véhicules (réservées aux profils autorisés).",
  "**4.** Ajoutez, modifiez ou supprimez un enregistrement selon vos permissions.",
  "**5.** Les unités et leurs affectations se gèrent de la même manière.",
]);
pictures2(doc,
  '18-modal-ajout-chauffeur.png', "Capture réelle — ajout d'un chauffeur",
  '19-modal-ajout-vehicule.png', "Capture réelle — ajout d'un véhicule", { ratio: 0.58 });
explain(doc, "La recherche par nom, matricule ou référence filtre les listes en temps réel. Les sections de gestion permettent d'ajouter, modifier ou supprimer un enregistrement selon les permissions ; si aucune correspondance n'est trouvée, la saisie libre reste possible.");

// ---------------- 9. Rapports et exports ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '08', "Rapports et exports");
para(doc, "Les rapports s'affichent directement dans l'application et se téléchargent en PDF (impression) ou Excel (traitement). Les reçus se génèrent individuellement ou en masse.");
bullets(doc, [
  "**1.** Accédez à la section des rapports et choisissez la période souhaitée.",
  "**2.** Filtrez par unité, chauffeur, véhicule, caissier ou moyen de paiement si nécessaire.",
  "**3.** Téléchargez le rapport en **PDF** (impression et partage) ou en **Excel** (recalculs et traitement).",
  "**4.** Pour un reçu, ouvrez le versement concerné et générez le reçu PDF.",
  "**5.** La génération massive produit plusieurs reçus en PDF, Excel ou ZIP en arrière-plan.",
]);
pictures2(doc,
  '09-admin-reports.png', "Capture réelle — rapports et statistiques",
  '35-recu-pdf.png', "Capture réelle — reçu de versement en PDF", { ratio: 0.6 });
explain(doc, "Les rapports s'affichent avec les filtres choisis et se téléchargent en PDF ou Excel. Le reçu de versement, généré en PDF, porte l'identité NTL complète — logo, devise, adresse et contact — et convient à l'impression ou au partage.");

// ---------------- 10. Sauvegarde et bonnes pratiques ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '09', "Sauvegarde, synchronisation et bonnes pratiques");
para(doc, "Les données sont sauvegardées automatiquement sur le serveur. Une sauvegarde manuelle et une restauration sont possibles pour un profil autorisé. Plusieurs appareils peuvent être utilisés simultanément.");
bullets(doc, [
  "**1.** Les sauvegardes automatiques du serveur sont activées — aucune action manuelle n'est nécessaire.",
  "**2.** Un profil autorisé peut lancer une sauvegarde manuelle pour une archive ponctuelle.",
  "**3.** La sauvegarde centrale reste indépendante : elle ne dépend jamais des sauvegardes locales.",
  "**4.** La synchronisation maintient les données cohérentes sur tous les appareils connectés.",
  "**5.** En cas d'incident, une restauration à partir d'une sauvegarde est possible.",
]);
picture(doc, '14-admin-backups.png', "Capture réelle — sauvegardes et restauration", { ratio: 0.46 });
explain(doc, "La page des sauvegardes affiche les copies automatiques du serveur, permet un lancement manuel et la restauration de la base. La sauvegarde centrale reste indépendante : une sauvegarde locale ne remplace jamais la sauvegarde du serveur.");
callout(doc, "Bonnes pratiques : travaillez avec une connexion stable, déconnectez-vous à la fin de la session, et signalez tout incident à l'administrateur.", 'warn');
doc.y += 8;
if (doc._ntl.logo) doc.image(doc._ntl.logo, doc.page.width / 2 - 90, doc.page.height - 120, { width: 170, height: 97 });
doc.fillColor(NAVY).fontSize(12.5).font('Helvetica-Bold')
  .text("NTL GESTION CAISSE — Mode d'emploi", 48, doc.page.height - 100, { align: 'center', width: doc.page.width - 96 });
doc.fillColor(LGRAY).fontSize(9).font('Helvetica')
  .text(`${config.address}  ·  CONTACT : ${config.phone}`, 48, doc.page.height - 86, { align: 'center', width: doc.page.width - 96 });

doc.pipe(fs.createWriteStream(OUT));
doc.on('finish', () => console.log('Guide généré :', OUT, fs.statSync(OUT).size, 'octets'));
doc.end();
