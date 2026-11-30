// Génère NTL_PRESENTATION_GENERALE.pdf — présentation générale (captures réelles + explication sur chaque capture).
import { newDoc, header, footer, sectionTitle, subTitle, para, bullets, callout, box, arrow, picture, pictures2, explain, config, NAVY, NAVY_SOFT, ACCENT, GRAY, LGRAY, BG } from './docs-lib.mjs';
import fs from 'fs';
import path from 'path';

const OUT = path.join(process.cwd(), 'NTL_PRESENTATION_GENERALE.pdf');
const doc = newDoc('NTL GESTION CAISSE — Présentation générale');

// ---------------- 1. Couverture ----------------
{
  const margin = 48;
  const W = doc.page.width - margin * 2;
  doc.fillColor(NAVY).rect(0, 0, doc.page.width, 18).fill();
  doc.fillColor(ACCENT).rect(0, 18, doc.page.width, 3).fill();
  if (doc._ntl.logo) doc.image(doc._ntl.logo, doc.page.width / 2 - 100, 130, { width: 200, height: 114 });
  doc.fillColor(NAVY).fontSize(28).font('Helvetica-Bold')
    .text("NTL GESTION CAISSE", margin, 270, { align: 'center', width: W });
  doc.y += 12;
  doc.fillColor(ACCENT).fontSize(15).font('Helvetica-Bold')
    .text("Présentation générale", margin, doc.y, { align: 'center', width: W });
  doc.y += 12;
  doc.fillColor(GRAY).fontSize(11.5).font('Helvetica-Oblique')
    .text(config.devise, margin, doc.y, { align: 'center', width: W });
  doc.y += 30;
  const cx = doc.page.width / 2;
  doc.moveTo(cx - 80, doc.y).lineTo(cx + 80, doc.y).strokeColor(ACCENT).lineWidth(1.5).stroke();
  doc.y += 34;
  doc.fillColor('#222').fontSize(11.5).font('Helvetica')
    .text("Gestion numérique des recettes — versements, caisses, validations et rapports", margin, doc.y, { align: 'center', width: W });
  doc.y += 60;
  doc.fillColor(LGRAY).fontSize(10).font('Helvetica')
    .text("NDAW TRANSPORTS LOGISTIQUE", margin, doc.y, { align: 'center', width: W });
  doc.y += 10;
  doc.fillColor(LGRAY).fontSize(10).font('Helvetica')
    .text(`${config.address}  ·  CONTACT : ${config.phone}`, margin, doc.y, { align: 'center', width: W });
  doc.y += 10;
  doc.fillColor(LGRAY).fontSize(9).font('Helvetica')
    .text(`${config.developer}  ·  ${new Date().getFullYear()}`, margin, doc.y, { align: 'center', width: W });
  footer(doc);
}

// ---------------- 2. En bref + tableau de bord ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '01', "NTL GESTION CAISSE en bref");
para(doc, "NTL GESTION CAISSE est l'application web de NDAW TRANSPORTS LOGISTIQUE pour la gestion numérique de toutes les recettes. Elle remplace les registres papier et les calculs manuels par un système fiable, rapide et sécurisé, accessible simultanément par tous les collaborateurs concernés.");
para(doc, "Sa mission est triple : simplifier le quotidien des caissiers, garantir la traçabilité et la fiabilité des opérations financières, et donner à la direction une visibilité en temps réel sur les recettes de l'entreprise.");
subTitle(doc, "Les avantages");
bullets(doc, [
  "**Fiabilité** — chaque versement est numérisé, numéroté automatiquement, impossible à perdre ou dupliquer.",
  "**Rapidité** — saisie en quelques clics, avec recherche par nom, matricule ou référence.",
  "**Traçabilité** — historique complet et journal d'audit inmodifiable de chaque opération.",
  "**Contrôle** — double validation (caissier puis responsable financier) avant validation finale.",
  "**Visibilité** — tableaux de bord, statistiques et rapports disponibles en temps réel.",
]);
callout(doc, "En résumé : enregistrer, valider, suivre et rendre compte de chaque versement — sans perte, sans doublon et sans erreur.", 'info');
picture(doc, '02-admin-dashboard.png', "Capture réelle — tableau de bord d'ensemble", { ratio: 0.42 });
explain(doc, "Le tableau de bord résume l'ensemble de l'activité : caisse en cours, versements, validations en attente et indicateurs de recettes. C'est la vue d'ensemble qui permet de s'orienter rapidement dans l'application.");

// ---------------- 3. Profils ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '02', "Les profils utilisateurs");
para(doc, "L'application distingue plusieurs profils, chacun avec des permissions précises. Aucun utilisateur ne voit ou ne modifie ce qui ne lui est pas autorisé : les menus et actions disponibles dépendent automatiquement du profil connecté.");
const profiles = [
  ["Administrateur", "Gestion complète : utilisateurs, rôles, chauffeurs, véhicules, unités, caisses, rapports, sauvegardes et paramètres."],
  ["Caissier", "Enregistre les versements de sa caisse, ouvre et clôture sa caisse, consulte son historique."],
  ["Responsable financier", "Valide les versements, suit les caisses, génère et exporte les rapports."],
  ["Responsable d'unité", "Consulte et valide les opérations de son unité, suit l'activité de son équipe."],
  ["Direction", "Consulte les tableaux de bord, les statistiques et les rapports de synthèse."],
  ["PDG", "Vue de synthèse en lecture seule sur l'ensemble des recettes et indicateurs."],
];
let baseY = doc.y;
for (let i = 0; i < profiles.length; i++) {
  const col = i % 2, row = Math.floor(i / 2);
  const bx = 48 + col * (doc.page.width - 96) / 2 + 6;
  const bw = (doc.page.width - 96) / 2 - 12;
  const by = baseY + row * 84;
  doc.save();
  doc.fillColor(NAVY).rect(bx, by, 4, 74).fill();
  doc.fillColor(BG).rect(bx + 4, by, bw - 4, 74).fill();
  doc.restore();
  doc.fillColor(NAVY).fontSize(10).font('Helvetica-Bold').text(profiles[i][0], bx + 12, by + 8, { width: bw - 20 });
  doc.fillColor('#333').fontSize(8.5).font('Helvetica')
    .text(profiles[i][1], bx + 12, by + 22, { width: bw - 20 });
}
doc.y = baseY + 3 * 84 + 14;
picture(doc, '17-admin-profile.png', "Capture réelle — page de profil de l'utilisateur", { ratio: 0.42 });
explain(doc, "La page de profil récapitule le compte de l'utilisateur — nom, rôle et permissions — et permet de gérer les informations de connexion. Chaque profil dispose ainsi d'un espace adapté à ses droits.");

// ---------------- 4. Gestion chauffeurs, véhicules, unités ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '03', "Chauffeurs, véhicules et unités");
para(doc, "La base de données centralise les chauffeurs, les véhicules et les unités de l'entreprise. Chaque versement est relié à un véhicule (par matricule) ou à un chauffeur (par nom), puis à l'unité concernée.");
bullets(doc, [
  "**Chauffeurs** — ajoutez, modifiez ou consultez les chauffeurs avec leur matricule et leur unité.",
  "**Véhicules** — gérez les véhicules et leurs affectations ; recherche par nom, matricule ou référence.",
  "**Unités** — organisez les équipes et leurs responsables, avec réaffectation possible.",
  "**Affectations** — les affectations lient chauffeurs, véhicules et unités.",
]);
pictures2(doc,
  '04-admin-drivers.png', "Capture réelle — liste des chauffeurs",
  '05-admin-vehicles.png', "Capture réelle — liste des véhicules", { ratio: 0.6 });
explain(doc, "Les listes des chauffeurs et des véhicules centralisent toutes les données. Chaque liste offre une recherche par nom, matricule ou référence, et permet de consulter, ajouter ou modifier un enregistrement selon les permissions du profil.");

// ---------------- 5. Versements et paiements ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '04', "Versements et moyens de paiement");
para(doc, "Le versement est l'opération centrale : il déclare une recette en la reliant à un véhicule ou à un chauffeur, avec le moyen de paiement et le montant. Trois moyens de paiement sont pris en charge : espèces, Wave et Orange Money.");
subTitle(doc, "Comment enregistrer un versement");
bullets(doc, [
  "**1.** Accédez à la section des versements et cliquez sur « Ajouter ».",
  "**2.** Saisissez le matricule du véhicule ou le nom du chauffeur — la liste se filtre automatiquement.",
  "**3.** Choisissez le moyen de paiement : espèces, Wave ou Orange Money.",
  "**4.** Saisissez le montant et la référence éventuelle, puis confirmez l'enregistrement.",
  "**5.** Le versement apparaît en liste avec le statut « enregistré », en attente de validation.",
]);
picture(doc, '25-caissier-payments.png', "Capture réelle — versements du caissier et moyens de paiement", { ratio: 0.46 });
explain(doc, "La liste des versements du caissier reprend chaque recette avec son montant, son moyen de paiement et son statut. Le sélecteur de paiement propose Espèces, Wave ou Orange Money ; pour les paiements électroniques, une vérification confirme la réception de la recette.");

// ---------------- 6. Double validation ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '05', "La double validation");
para(doc, "Pour garantir la fiabilité des recettes, chaque versement passe par une double validation : le caissier confirme l'enregistrement, puis le responsable financier donne la validation finale. Un versement non validé reste en attente.");
const fy2 = doc.y + 6;
const c1 = box(doc, 48, fy2, 150, 44, "CAISSIER", NAVY, '#fff');
const c2 = box(doc, doc.page.width - 198, fy2, 150, 44, "RESPONSABLE FINANCIER", NAVY_SOFT, '#fff');
arrow(doc, c1.x + 60, c1.y, c2.x - 60, c2.y);
doc.fillColor(LGRAY).fontSize(8).font('Helvetica-Oblique').text("1re validation", c1.x - 75, fy2 + 48, { align: 'center', width: 150 });
doc.fillColor(LGRAY).fontSize(8).font('Helvetica-Oblique').text("validation finale", c2.x - 75, fy2 + 48, { align: 'center', width: 150 });
doc.y = fy2 + 70;
bullets(doc, [
  "Le caissier effectue la première validation après enregistrement du versement.",
  "Le responsable financier effectue la validation finale, confirmant la recette.",
  "Un versement non validé reste en statut « en attente » jusqu'à confirmation.",
  "Le statut évolue automatiquement : ENREGISTRÉ → PREMIÈRE VALIDATION → VALIDÉ.",
]);
picture(doc, '28-financier-payments.png', "Capture réelle — validation des versements par le responsable financier", { ratio: 0.4 });
explain(doc, "Le responsable financier consulte la liste des versements en attente, vérifie chaque recette puis donne la validation finale. C'est cet acte qui comptabilise définitivement le versement en recette.");

// ---------------- 7. Caisses, rapports, statistiques ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '06', "Caisses, rapports et statistiques");
bullets(doc, [
  "**Caisses** — ouverture et clôture quotidiennes, avec contrôle du solde de la session.",
  "**Clôture** — la clôture arrête la caisse, contrôle le solde et génère le rapport journalier ; tout écart est consigné.",
  "**Rapports journaliers** — consolident tous les versements validés du jour, générés automatiquement.",
  "**Statistiques** — recettes par moyen de paiement, par unité, par chauffeur et tendances.",
  "**Tableaux de bord** — indicateurs clés en temps réel pour la direction et les responsables.",
]);
pictures2(doc,
  '08-admin-cash.png', "Capture réelle — gestion des caisses",
  '31-dex-dashboard.png', "Capture réelle — tableau de bord de direction", { ratio: 0.6 });
explain(doc, "La gestion des caisses permet d'ouvrir une caisse, d'y suivre les opérations en cours et de la clôturer pour générer le rapport journalier. Le tableau de bord de direction synthétise ensuite l'activité en temps réel.");

// ---------------- 8. Sécurité, sauvegarde et documents ----------------
doc.addPage();
header(doc);
sectionTitle(doc, '07', "Sécurité, sauvegarde et documents");
bullets(doc, [
  "**Sécurité des accès** — permissions précises par profil ; le PDG est en lecture seule.",
  "**Journal d'audit** — registre inmodifiable retraçant les connexions, créations, validations et clôtures.",
  "**Sauvegardes automatiques** — la base est sauvegardée régulièrement sur le serveur, avec rotation des copies.",
  "**Sauvegarde indépendante** — la sauvegarde centrale est archivée sur un stockage séparé, indépendant des sauvegardes locales.",
  "**Synchronisation** — plusieurs appareils synchronisés en temps réel, sans doublon ni conflit.",
  "**Documents** — reçus en PDF et Excel, rapports en PDF (impression) et Excel (traitement), génération massive.",
]);
picture(doc, '13-admin-audit.png', "Capture réelle — journal d'audit des actions", { ratio: 0.42 });
explain(doc, "Le journal d'audit conserve la trace inmodifiable des actions sensibles — connexions, créations, validations, clôtures et corrections. Avec les sauvegardes automatiques, les données sont protégées et traçables à tout moment.");
doc.y += 10;
if (doc._ntl.logo) doc.image(doc._ntl.logo, doc.page.width / 2 - 90, doc.page.height - 130, { width: 180, height: 103 });
doc.fillColor(NAVY).fontSize(13).font('Helvetica-Bold')
  .text("NTL GESTION CAISSE", 48, doc.page.height - 108, { align: 'center', width: doc.page.width - 96 });
doc.fillColor(LGRAY).fontSize(9).font('Helvetica')
  .text(`${config.address}  ·  CONTACT : ${config.phone}`, 48, doc.page.height - 92, { align: 'center', width: doc.page.width - 96 });

doc.pipe(fs.createWriteStream(OUT));
doc.on('finish', () => console.log('Présentation générée :', OUT, fs.statSync(OUT).size, 'octets'));
doc.end();
