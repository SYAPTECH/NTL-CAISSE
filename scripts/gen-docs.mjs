// Générateur des 2 PDFs professionnels : catalogue de présentation + manuel d'utilisation.
// Utilise Playwright (Chromium) pour rendu HTML -> PDF. Images locales intégrées.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOT = 'screenshots/';
const OUT = path.join(ROOT, 'docs');

// CSS professionnel commun
const CSS = `
@page { size: A4; margin: 16mm 14mm 18mm 14mm; }
* { box-sizing: border-box; }
body { font-family: 'DejaVu Sans', 'Helvetica Neue', Arial, sans-serif; color:#1c2733; font-size:10.5pt; line-height:1.55; margin:0; }
h1 { color:#0b3d62; font-size:20pt; margin:0 0 4px 0; }
h2 { color:#0b3d62; font-size:14pt; border-bottom:2px solid #0b3d62; padding-bottom:5px; margin:26px 0 12px; }
h3 { color:#14507a; font-size:12pt; margin:16px 0 6px; }
h4 { color:#1c2733; font-size:10.5pt; margin:12px 0 4px; }
p { margin:6px 0; }
ul, ol { margin:6px 0 6px 18px; padding:0; }
li { margin:3px 0; }
.page-break { page-break-before: always; }
.cover { page-break-after: always; height:100%; display:flex; flex-direction:column; justify-content:center; }
.cover .band { background:linear-gradient(135deg,#0b3d62,#14507a 60%,#1c6ea4); color:#fff; padding:34px 30px; border-radius:10px; box-shadow:0 6px 20px rgba(11,61,98,.25); }
.cover .brand { font-size:11pt; letter-spacing:3px; text-transform:uppercase; opacity:.9; }
.cover h1 { color:#fff; font-size:26pt; margin:10px 0 6px; }
.cover .sub { font-size:12pt; opacity:.95; margin-bottom:14px; }
.cover .meta { color:#dbe6f0; font-size:10pt; }
.cover .footer { margin-top:24px; color:#5b6b7a; font-size:9pt; }
.badge { display:inline-block; background:#e8f1f8; color:#0b3d62; border:1px solid #b9d3e6; border-radius:20px; padding:1px 10px; font-size:8.5pt; margin:2px 3px 2px 0; }
.card { border:1px solid #dbe3ea; border-radius:8px; padding:10px 12px; margin:8px 0; page-break-inside:avoid; background:#fbfcfe; }
.grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.fig { margin:10px 0; page-break-inside:avoid; text-align:center; }
.fig img { max-width:100%; border:1px solid #dbe3ea; border-radius:6px; }
.fig .cap { color:#5b6b7a; font-size:8.5pt; margin-top:3px; font-style:italic; }
table { width:100%; border-collapse:collapse; margin:8px 0; page-break-inside:avoid; }
th, td { border:1px solid #dbe3ea; padding:6px 8px; text-align:left; font-size:9.5pt; }
th { background:#0b3d62; color:#fff; }
tr:nth-child(even) td { background:#f4f8fb; }
.toc a { color:#14507a; text-decoration:none; }
.toc li { margin:5px 0; }
.k { font-family:'DejaVu Sans Mono',monospace; background:#eef3f8; padding:1px 5px; border-radius:4px; font-size:9pt; color:#0b3d62; }
.note { background:#fff8e6; border:1px solid #f0d98a; border-radius:6px; padding:8px 12px; font-size:9.5pt; margin:10px 0; page-break-inside:avoid; }
.step { margin:6px 0 6px 0; page-break-inside:avoid; }
.step b { color:#0b3d62; }
.sig { margin-top:22px; border-top:1px solid #dbe3ea; padding-top:8px; color:#5b6b7a; font-size:9pt; }
`;

// Helper : redimensionne une image en base64 pour l'intégrer (évite les chemins relatifs)
function img(name) {
  const b = readFileSync(path.join(ROOT, 'docs', SHOT, name));
  return `data:image/png;base64,${b.toString('base64')}`;
}
function fig(name, cap) {
  return `<figure class="fig"><img src="${img(name)}" alt="${cap}"/><div class="cap">${cap}</div></figure>`;
}

// ------------------------------------------------------------------ CATALOGUE
const catalogue = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="cover">
  <div class="band">
    <div class="brand">NDAW TRANSPORTS LOGISTIQUE</div>
    <h1>NTL GESTION CAISSE</h1>
    <div class="sub">Plateforme de gestion intégrée des recettes, versements et caisses</div>
    <div class="meta">Catalogue de présentation · Version 1.0 · Développé par SYAPTECH</div>
  </div>
  <div class="footer">Document professionnel de présentation — hébergement cloud sécurisé (HTTPS).<br/>https://ntl-caisse.onrender.com</div>
</div>

<h2>Sommaire</h2>
<ul class="toc">
  <li>1. Présentation de la solution</li>
  <li>2. Avantages clés</li>
  <li>3. Fonctionnalités par module</li>
  <li>4. Profils et rôles</li>
  <li>5. Documents et automatisation</li>
  <li>6. Captures d'écran réelles</li>
  <li>7. Conditions techniques</li>
</ul>

<h2>1. Présentation de la solution</h2>
<p><b>NTL GESTION CAISSE</b> est une application web complète, sécurisée et responsive, conçue pour la gestion opérationnelle et financière de l'activité de transport et de logistique de <b>NDAW TRANSPORTS LOGISTIQUE</b>. Elle centralise la <b>gestion des recettes</b>, l'<b>enregistrement des versements</b>, le suivi des <b>chauffeurs, véhicules et unités</b>, ainsi que la <b>comptabilité</b> et la <b>supervision stratégique</b>.</p>
<p>L'application est déployée en ligne (HTTPS) et accessible sur <b>ordinateur, tablette et téléphone</b>. Elle respecte une <b>organisation par rôles</b> stricte, garantissant que chaque utilisateur accède uniquement aux données et opérations relevant de ses responsabilités.</p>
<div class="badge">Recettes & versements</div><div class="badge">Caisses</div><div class="badge">Chauffeurs / Véhicules</div><div class="badge">Double validation</div><div class="badge">Reçus PDF & Excel</div><div class="badge">Responsive</div>

<h2>2. Avantages clés</h2>
<div class="grid">
  <div class="card"><b>🚀 Fluidité et ergonomie</b><br/>Navigation simplifiée, opérations accélérées, interface professionnelle claire sur tous les appareils.</div>
  <div class="card"><b>🔒 Sécurité par rôle</b><br/>Chaque profil a des droits précis. Le PDG est en lecture seule (verrouillé côté serveur).</div>
  <div class="card"><b>✅ Double validation</b><br/>Un versement enregistré par un caissier doit être validé par le comptable avant d'être définitif.</div>
  <div class="card"><b>📄 Reçus automatiques</b><br/>Chaque versement génère un reçu <b>PDF téléchargeable et imprimable</b> + export Excel.</div>
  <div class="card"><b>🔁 Synchronisation</b><br/>Listes (chauffeurs, véhicules) actualisées automatiquement dans toute l'application.</div>
  <div class="card"><b>📊 Rapports complets</b><br/>12 rapports financiers et opérationnels, exportables en PDF et Excel.</div>
</div>

<h2>3. Fonctionnalités par module</h2>
<h3>Gestion utilisateurs & rôles</h3>
<ul>
  <li>Création, modification, <b>désactivation</b> et <b>suppression</b> des comptes utilisateurs.</li>
  <li>Rôles dynamiques et configuration fine des <b>permissions</b>.</li>
  <li>Réinitialisation obligatoire du mot de passe à la première connexion.</li>
  <li>Nombre de caisse attribué par l'administrateur.</li>
</ul>

<h3>Chauffeurs, véhicules & unités</h3>
<ul>
  <li>Ajout, modification et suppression des <b>chauffeurs</b> et des <b>véhicules</b>.</li>
  <li>Association chauffeur ↔ véhicule ↔ unité.</li>
  <li>Catalogue marques/modèles (SUZUKI SPRESSO, TOYOTA VITZ, SUZUKI DZIRE, SUZUKI CELERIO) + saisie libre.</li>
  <li>Types de véhicules : Camion, Pick-up, Berline, Camionnette.</li>
  <li>Chaque responsable consulte <b>uniquement sa propre unité</b> (filtrage serveur).</li>
</ul>

<h3>Versements & caisses</h3>
<ul>
  <li><b>Saisie directe</b> du matricule du véhicule ou du nom du chauffeur, avec <b>recherche et suggestions</b> (liste déroulante conservée).</li>
  <li>Enregistrement des recettes par caissier, suivi des <b>caisses</b> ouvertes/clôturées.</li>
  <li><b>Double validation</b> : caissier → financier.</li>
  <li>Historique complet des opérations (enregistrées / validées / en attente / rejetées).</li>
</ul>

<h3>Comptabilité & rapports</h3>
<ul>
  <li>12 rapports : journalier général, recettes par chauffeur, par véhicule, par unité, etc.</li>
  <li>Export des rapports en <b>PDF</b> et <b>Excel</b>.</li>
  <li>Tableau de bord financier avec indicateurs et évolutions.</li>
</ul>

<h3>Supervision (PDG / DEX)</h3>
<ul>
  <li>Vue globale temps réel, indicateurs et graphiques interactifs.</li>
  <li>Comparaisons caisses / chauffeurs / véhicules / unités.</li>
  <li><b>Lecture seule absolue</b> pour le PDG (blocage des mutations côté serveur).</li>
</ul>

<h2 class="page-break">4. Profils et rôles</h2>
<table>
  <tr><th>Profil</th><th>Rôle principal</th><th>Accès</th></tr>
  <tr><td>Administrateur</td><td>Gestion complète</td><td>Toutes les fonctions</td></tr>
  <tr><td>PDG</td><td>Supervision stratégique</td><td>Lecture seule globale</td></tr>
  <tr><td>DEX</td><td>Directeur d'Exploitation</td><td>Supervision exploitation</td></tr>
  <tr><td>Comptable</td><td>Comptabilité</td><td>Consultation + validation financière</td></tr>
  <tr><td>Caissier</td><td>Recettes</td><td>Enregistrement recettes + sa caisse</td></tr>
  <tr><td>Responsable unité</td><td>Suivi opérationnel</td><td>Son unité uniquement</td></tr>
  <tr><td>Chauffeur</td><td>Déclaration recettes</td><td>Sa déclaration + consultation</td></tr>
</table>

<h2>5. Documents et automatisation</h2>
<ul>
  <li><b>Reçus automatiques</b> générés pour chaque versement — <b>PDF</b> téléchargeable et imprimable.</li>
  <li><b>Export Excel des versements</b> (filtres date / statut / unité).</li>
  <li>Logo NTL et mention <b>NDAW TRANSPORTS LOGISTIQUE</b> sur tous les documents.</li>
  <li>Présentation uniforme, exactitude des montants, dates et références.</li>
</ul>

<h2 class="page-break">6. Captures d'écran réelles</h2>
<h3>Tableau de bord — PDG (lecture seule)</h3>
${fig('pdg-dashboard.png', 'Tableau de bord du PDG — supervision globale, lecture seule.')}
<h3>Tableau de bord — DEX</h3>
${fig('dex-dashboard.png', 'Tableau de bord du Directeur d\'Exploitation.')}
<h3>Tableau de bord — Responsable unité</h3>
${fig('resp-dashboard.png', 'Tableau de bord du responsable, filtre sur sa unité.')}
<h3>Saisie de versement — Autocomplete (caissier)</h3>
${fig('caissier-payment-autocomplete.png', 'Saisie directe du matricule / nom avec suggestions.')}
<h3>Versements enregistrés (caissier)</h3>
${fig('caissier-payment-saved.png', 'Versements enregistrés par le caissier.')}
<h2 class="page-break">Captures — gestion & validation</h2>
<h3>Gestion des chauffeurs</h3>
${fig('admin-drivers.png', 'Gestion des chauffeurs — création, modification, suppression.')}
<h3>Gestion des véhicules</h3>
${fig('admin-vehicles.png', 'Gestion des véhicules — catalogue marques/modèles.')}
<h3>Gestion des utilisateurs</h3>
${fig('admin-users.png', 'Gestion des utilisateurs et des rôles.')}
<h3>Validation financière (comptable)</h3>
${fig('financier-payments.png', 'Vue comptable — validation des versements en attente.')}
<h3>Versements — PDG lecture seule</h3>
${fig('pdg-payments.png', 'Vue des versements en lecture seule (PDG).')}
<h3>Rapports</h3>
${fig('dex-reports.png', 'Génération des rapports en PDF et Excel.')}

<h2>7. Conditions techniques</h2>
<table>
  <tr><th>Élément</th><th>Détail</th></tr>
  <tr><td>Hébergement</td><td>Render — plan gratuit, HTTPS, sans achat de domaine</td></tr>
  <tr><td>Technologie</td><td>Node.js / Express (API) + React (interface) + SQLite</td></tr>
  <tr><td>Accès</td><td>https://ntl-caisse.onrender.com</td></tr>
  <tr><td>Compatibilité</td><td>Ordinateur, tablette, téléphone (responsive)</td></tr>
  <tr><td>Disponibilité</td><td>Keep-alive actif (UptimeRobot, vérification 5 min)</td></tr>
</table>
<div class="sig">Document réalisé par SYAPTECH — catalogue de présentation de NTL GESTION CAISSE.</div>
</body></html>`;

// ------------------------------------------------------------------ MANUAL
const manual = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="cover">
  <div class="band">
    <div class="brand">NDAW TRANSPORTS LOGISTIQUE</div>
    <h1>NTL GESTION CAISSE</h1>
    <div class="sub">Manuel complet d'utilisation</div>
    <div class="meta">Guide par profil · Étapes pas à pas · Version 1.0 · SYAPTECH</div>
  </div>
  <div class="footer">https://ntl-caisse.onrender.com</div>
</div>

<h2>Sommaire</h2>
<ul class="toc">
  <li>1. Accès et connexion</li>
  <li>2. Administrateur</li>
  <li>3. Caissier</li>
  <li>4. Responsable d'unité</li>
  <li>5. Comptable / validation financière</li>
  <li>6. PDG et DEX (supervision)</li>
  <li>7. Rapports et exports</li>
  <li>8. Reçus & documents</li>
  <li>9. Sécurité et bonnes pratiques</li>
</ul>

<h2>1. Accès et connexion</h2>
<ol class="step">
  <li>Ouvrez l'adresse <span class="k">https://ntl-caisse.onrender.com</span> dans votre navigateur.</li>
  <li>Saisissez votre <b>identifiant</b> et votre <b>mot de passe</b>.</li>
  <li>Cliquez sur l'icône <b>👁️ (œil)</b> à droite du champ mot de passe pour afficher / masquer le texte.</li>
  <li>Cliquez sur <b>« Se connecter »</b>.</li>
  <li>À la première connexion, vous devez <b>changer votre mot de passe provisoire</b> (obligatoire).</li>
</ol>
<div class="note"><b>Note :</b> chaque utilisateur a un profil et des permissions précis. L'interface s'adapte automatiquement selon votre rôle.</div>
${fig('responsive-mobile.png', 'Interface responsive — adaptation sur téléphone.')}

<h2 class="page-break">2. Administrateur</h2>
<h3>2.1 Créer un utilisateur</h3>
<ol class="step">
  <li>Allez dans <b>Utilisateurs</b>.</li>
  <li>Cliquez sur <b>« + Ajouter »</b>.</li>
  <li>Remplissez le nom complet, l'identifiant, attribuez un <b>numéro de caisse</b> et le <b>rôle</b>.</li>
  <li>Cliquez sur <b>« Enregistrer »</b>. Le compte est créé.</li>
</ol>
${fig('admin-users-created.png', "Création d'un compte utilisateur.")}
<h3>2.2 Modifier / désactiver / supprimer</h3>
<ul>
  <li><b>Modifier :</b> cliquez sur la ligne, ajustez les informations, enregistrez.</li>
  <li><b>Désactiver :</b> désactivez le compte pour bloquer l'accès sans supprimer les données.</li>
  <li><b>Supprimer :</b> cliquez sur <b>« Supprimer »</b>, confirmez dans la fenêtre. La suppression est définitive mais ne casse pas les données historisées (soft delete).</li>
</ul>
${fig('admin-users.png', 'Gestion des utilisateurs — modification, désactivation, suppression.')}
<h3>2.3 Rôles et permissions</h3>
<p>Dans <b>Rôles & permissions</b>, l'administrateur peut créer des rôles et accorder / retirer des permissions (lecture, création, modification, suppression) pour chaque module.</p>
<h3>2.4 Chauffeurs & véhicules</h3>
<ol class="step">
  <li>Allez dans <b>Chauffeurs</b> ou <b>Véhicules</b>.</li>
  <li>Cliquez sur <b>« + Ajouter »</b>, remplissez les champs (marque/modèle via catalogue ou libre).</li>
  <li>Affectez l'unité et/ou le véhicule. Les listes sont actualisées automatiquement dans toute l'application.</li>
  <li>Pour supprimer, cliquez sur <b>« Supprimer »</b> et confirmez.</li>
</ol>
${fig('admin-drivers.png', 'Gestion des chauffeurs.')}
${fig('admin-vehicles.png', 'Gestion des véhicules.')}

<h2 class="page-break">3. Caissier</h2>
<h3>3.1 Enregistrer un versement</h3>
<ol class="step">
  <li>Allez dans <b>Versements</b>.</li>
  <li>Cliquez sur <b>« + Enregistrer »</b>.</li>
  <li>Saisissez le <b>matricule du véhicule</b> ou le <b>nom du chauffeur</b> : des <b>suggestions</b> apparaissent, sélectionnez la bonne entrée (ou utilisez la liste déroulante).</li>
  <li>Saisissez le montant, la méthode de paiement, la date et les éventuels commentaires.</li>
  <li>Cliquez sur <b>« Enregistrer »</b>. Le versement est enregistré avec le statut <b>en attente de validation</b>.</li>
</ol>
${fig('caissier-payment-autocomplete.png', 'Saisie directe avec suggestions (matricule / nom).')}
${fig('caissier-payment-saved.png', 'Versement enregistré par le caissier.')}
${fig('caissier-payments.png', 'Liste des versements enregistrés.')}
<div class="note"><b>Double validation :</b> le versement enregistré par le caissier n'est pas définitif. Il doit être <b>validé par le comptable</b> pour atteindre le statut <b>valide</b>.</div>

<h2 class="page-break">4. Responsable d'unité</h2>
<p>Le responsable d'unité accède à la vue et aux opérations relatives <b>uniquement à sa propre unité</b> (filtre appliqué côté serveur).</p>
<ol class="step">
  <li>Connectez-vous avec votre compte responsable.</li>
  <li>Le <b>tableau de bord</b> affiche les indicateurs de votre unité (chauffeurs actifs, véhicules, recettes, retards).</li>
  <li>Consultez <b>Chauffeurs</b>, <b>Véhicules</b>, <b>Versements</b> et <b>Recettes & échéances</b> de votre unité.</li>
  <li>Ajoutez / modifiez / supprimez chauffeurs et véhicules de votre unité.</li>
</ol>
${fig('resp-dashboard.png', "Tableau de bord du responsable d'unité.")}
${fig('resp-drivers.png', "Chauffeurs de l'unité.")}
${fig('resp-vehicles.png', "Véhicules de l'unité.")}

<h2 class="page-break">5. Comptable / validation financière</h2>
<h3>5.1 Valider un versement (2ème validation)</h3>
<ol class="step">
  <li>Connectez-vous avec le compte <b>financier</b>.</li>
  <li>Allez dans <b>Versements</b> — les versements <b>en attente de validation</b> sont listés.</li>
  <li>Ouvre le versement, vérifiez les informations.</li>
  <li>Cliquez sur <b>« Valider »</b>. Le versement passe au statut <b>valide</b> et devient définitif.</li>
</ol>
${fig('financier-payments.png', 'Validation financière des versements.')}
<h3>5.2 Générer un reçu</h3>
<ol class="step">
  <li>Ouvrez le versement <b>valide</b>.</li>
  <li>Cliquez sur <b>« Reçu PDF »</b> (ou Excel).</li>
  <li>Le fichier se <b>télécharge</b> automatiquement (PDF imprimable ou Excel).</li>
</ol>

<h2 class="page-break">6. PDG et DEX (supervision)</h2>
<p>Le <b>PDG</b> et le <b>DEX</b> disposent d'une vue globale de supervision.</p>
<ul>
  <li><b>PDG :</b> accès à toutes les informations en <b>lecture seule</b>. Aucun bouton de modification/édition n'est proposé, et le serveur bloque toute tentative de modification (sécurité renforcée).</li>
  <li><b>DEX :</b> supervision de l'exploitation, tableau de bord opérationnel, rapports.</li>
</ul>
${fig('pdg-dashboard.png', 'Tableau de bord PDG — lecture seule.')}
${fig('dex-dashboard.png', 'Tableau de bord DEX.')}
${fig('pdg-payments.png', 'Versements en lecture seule (PDG).')}

<h2 class="page-break">7. Rapports et exports</h2>
<ol class="step">
  <li>Allez dans <b>Rapports</b>.</li>
  <li>Choisissez un rapport parmi les 12 disponibles (journalier général, recettes par chauffeur, par véhicule, par unité, évolutions, etc.).</li>
  <li>Sélectionnez la période / la date.</li>
  <li>Cliquez sur <b>Export PDF</b> ou <b>Export Excel</b>. Le fichier se télécharge.</li>
</ol>
${fig('dex-reports.png', 'Génération des rapports en PDF et Excel.')}
<h3>Export Excel des versements</h3>
<ol class="step">
  <li>Sur la page <b>Versements</b>, choisissez vos filtres (date, statut, unité).</li>
  <li>Cliquez sur <b>« 📊 Export Excel »</b>.</li>
  <li>Le fichier <b>versements-&lt;date&gt;.xlsx</b> se télécharge avec tous les versements correspondants.</li>
</ol>

<h2>8. Reçus & documents</h2>
<ul>
  <li><b>PDF :</b> chaque versement génère un reçu PDF professionnel, téléchargeable et imprimable, avec le logo NTL et la mention NDAW TRANSPORTS LOGISTIQUE.</li>
  <li><b>Excel :</b> reçu Excel détaillé (libellés + valeurs), ainsi que les exports de versements et de rapports.</li>
  <li>Tous les documents respectent une <b>présentation uniforme</b> (montant, date, référence, coordonnées).</li>
</ul>

<h2 class="page-break">9. Sécurité et bonnes pratiques</h2>
<div class="card">
  <b>🔑 Mots de passe</b><br/>
  Changez toujours votre mot de passe à la première connexion. Utilisez un mot de passe robuste et confidentiel. L'icône <b>👁️</b> permet d'afficher ce que vous saisissez.
</div>
<div class="card">
  <b>🔒 Rôles et permissions</b><br/>
  Utilisez uniquement votre compte. Les droits sont contrôlés côté serveur : un responsable ne voit que son unité, le PDG est en lecture seule.
</div>
<div class="card">
  <b>✅ Double validation</b><br/>
  Ne considérez un versement comme définitif qu'après sa validation par le comptable. Cette double validation est une garantie de fiabilité.
</div>
<div class="card">
  <b>💾 Sauvegarde des données</b><br/>
  Aucune donnée n'est supprimée de façon irrémédiable lors des opérations de gestion standard. Effectuez régulièrement des sauvegardes via l'module <b>Sauvegardes</b>.
</div>
<div class="sig">Manuel réalisé par SYAPTECH — NTL GESTION CAISSE, version 1.0.</div>
</body></html>`;

async function render(html, outFile) {
  writeFileSync(path.join(OUT, outFile + '.html'), html, 'utf8');
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.pdf({ path: path.join(OUT, outFile + '.pdf'), format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' } });
  await browser.close();
  console.log('✓ généré :', outFile + '.pdf');
}

mkdirSync(OUT, { recursive: true });
await render(catalogue, 'NTL-Catalogue-Presentation');
await render(manual, 'NTL-Manuel-Utilisation');
console.log('OK — 2 PDF générés dans docs/');
