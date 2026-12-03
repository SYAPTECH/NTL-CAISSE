const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const LOGO_CANDIDATES = [
  path.join(__dirname, '..', '..', '..', 'uploads', 'LOGO NTL.jpg'),
  path.join(__dirname, '..', '..', '..', 'data', 'assets', 'ntl-logo.jpg'),
  // Logo embarqué dans le build client (copié par Vite depuis client/public).
  path.join(__dirname, '..', '..', '..', 'client', 'dist', 'ntl-logo.jpg'),
  path.join(__dirname, '..', '..', '..', 'client', 'public', 'ntl-logo.jpg'),
];

function logoPath() {
  for (const p of LOGO_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Ensure le logo NTL est disponible pour les documents générés.
function ensureLogo() {
  const src = logoPath();
  if (!src) return null;
  const destDir = path.join(__dirname, '..', '..', '..', 'data', 'assets');
  const dest = path.join(destDir, 'ntl-logo.jpg');
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, dest);
  }
  return dest;
}

function baseDocument() {
  const doc = new PDFDocument({ size: 'A4', margin: 45, info: {
    Title: `${config.appName} — ${config.company}`,
    Author: config.developer,
    Creator: 'SYAPTECH',
  }});
  const margin = 45;
  const W = doc.page.width - margin * 2;
  const logo = ensureLogo();
  if (logo) {
    doc.image(logo, margin, 32, { width: 92, height: 54 });
  }
  // Bloc identité :
  //  - Ligne du haut : titre « NTL GESTION CAISSE » à droite (ne chevauche pas le logo).
  //  - « NDAW TRANSPORTS LOGISTIQUE » juste à côté du logo, sur la ligne suivante
  //    (en dessous de la ligne du haut), aligné à gauche — pas de chevauchement.
  doc.fontSize(13).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text(config.appName, margin + W - 185, 32, { align: 'right', width: 185 });
  doc.fontSize(11).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text(config.company, margin + 100, 60, { align: 'left', width: W - 285 });
  // Séparateur horizontal sous l'en-tête.
  doc.moveTo(margin, 96).lineTo(margin + W, 96).strokeColor('#0f2e4c').lineWidth(1.2).stroke();
  // Devise officielle sous le séparateur, centrée.
  doc.fontSize(9).fillColor('#555').font('Helvetica-Oblique')
    .text(config.devise, margin, 102, { align: 'center', width: W });
  doc.y = 118;
  return doc;
}

// Affichage lisible de la méthode de versement (code de base → libellé).
function fmtMethod(m) {
  const map = {
    especes: 'Espèces',
    wave: 'Wave',
    orange_money: 'Orange Money',
    autre_mobile: 'Autre Mobile Money',
  };
  return map[m] || String(m || '—').replace('_', ' ');
}

// Format de date lisible (JJ/MM/AAAA) — date réelle du document.
function fmtDocDate(d) {
  if (!d) return '—';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(d);
}

function footer(doc) {
  const margin = 45;
  const W = doc.page.width - margin * 2;
  // Position du footer dans la marge inférieure (bien avant la limite de page).
  const fy = doc.page.height - margin - 26;
  doc.moveTo(margin, fy - 10).lineTo(margin + W, fy - 10).strokeColor('#cccccc').lineWidth(0.5).stroke();
  // Pied de page identité NTL : ligne 1 = adresse + contact, ligne 2 = mention à droite.
  doc.fontSize(7).fillColor('#888').font('Helvetica')
    .text(`${config.address} — CONTACT : ${config.phone}`, margin, fy, { width: W, lineBreak: false });
  doc.fontSize(7).fillColor('#888').font('Helvetica')
    .text(`${config.appName} — généré par ${config.developer}`, margin, fy + 8, { align: 'right', width: W, lineBreak: false });
}

// Reçu de versement (compact — toujours sur une seule page).
// options : { cashierName, financierName, cashierValidated, financierValidated }
// Les signatures apparaissent automatiquement après chaque validation correspondante.
function receiptPdf(payment, driver, vehicle, cashier, options = {}) {
  const doc = baseDocument();
  const margin = 45;
  const W = doc.page.width - margin * 2;
  const cashierName = options.cashierName || (cashier && cashier.full_name) || payment.cashier_name || '—';
  const financierName = options.financierName || null;
  const financierValidated = !!(options.financierValidated ?? (payment.status === 'valide'));
  // Position locale explicite (pdfkit avance doc.y lui-même — on ne l'utilise pas).
  let y = 128;
  doc.fontSize(14).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('REÇU DE VERSEMENT', margin, y, { align: 'center', width: W });
  y += 24;
  const rows = [
    ['Numéro de reçu', payment.receipt_number],
    ['Date', `${payment.payment_date} ${payment.payment_time}`],
    ['Chauffeur', `${driver.last_name} ${driver.first_name} (${driver.matricule})`],
    ['Véhicule', vehicle ? `${vehicle.brand} ${vehicle.model} — ${vehicle.registration}` : '—'],
    ['Unité', payment.unit_name || '—'],
    ['Montant déclaré', `${Number(payment.amount).toLocaleString('fr-FR')} ${config.currency}`],
    ['Mouvements enregistrés', payment.recorded_cash_total == null ? 'À VÉRIFIER' : `${Number(payment.recorded_cash_total).toLocaleString('fr-FR')} ${config.currency}`],
    ['Méthode de versement', fmtMethod(payment.payment_method)],
    ['Caissier', cashier ? cashier.full_name : payment.cashier_name || '—'],
    ['Référence de transaction', payment.transaction_ref || '—'],
    ['Statut de validation', ({
      valide: 'VALIDÉ DÉFINITIVEMENT',
      en_attente_validation: 'EN ATTENTE DU RESPONSABLE FINANCIER',
      valide_caissier: 'PREMIERE VALIDATION — EN ATTENTE',
      rejete: 'REJETÉ',
      annule: 'ANNULÉ',
      enregistre: 'ENREGISTRÉ',
    })[payment.status] || payment.status],
  ];
  for (const [k, v] of rows) {
    doc.fontSize(10).fillColor('#333').font('Helvetica-Bold').text(`${k} :`, margin, y, { width: 150 });
    doc.font('Helvetica').fillColor('#1a1a1a').text(String(v), margin + 155, y, { width: W - 155 });
    y += 19;
  }
  doc.moveTo(margin, y + 4).lineTo(margin + W, y + 4).strokeColor('#cccccc').stroke();
  y += 12;
  doc.fontSize(9).fillColor('#555').font('Helvetica')
    .text(`Note du caissier : ${payment.note || '—'}`, margin, y, { width: W });
  y += 20;
  // Zones de signature :
  //  - Visa du caissier : nom et prénom du caissier + date/heure réelles de
  //    validation (jamais la date d'impression).
  //  - Zone distincte pour le responsable financier avec date/heure réelle.
  // Aucune mention « Signature <développeur> » : seuls les espaces réservés aux
  // personnes responsables sont conservés.
  const cashierDate = options.cashierValidated && options.cashierValidatedAt ? fmtDocDate(options.cashierValidatedAt) : '____________';
  doc.fontSize(9).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text(`Visa du caissier : ${cashierName}     Date : ${cashierDate}`, margin, y, { width: W });
  y += 15;
  const financierDate = options.financierValidatedAt ? fmtDocDate(options.financierValidatedAt) : '____________';
  doc.fontSize(9).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text(`Signature du responsable financier : ${'_'.repeat(30)}     Date : ${financierValidated ? financierDate : '____________'}`, margin, y, { width: W });
  y += 15;
  if (financierValidated && financierName) {
    doc.fontSize(9).fillColor('#1a1a1a').font('Helvetica-Bold')
      .text(`Nom du responsable financier : ${financierName}`, margin, y, { width: W });
    y += 16;
  }
  doc.y = y + 8;
  footer(doc);
  return doc;
}

// Rapport générique (tableaux).
function reportPdf(title, columns, rows, meta) {
  const doc = baseDocument();
  const margin = 45;
  const W = doc.page.width - margin * 2;
  doc.fontSize(14).fillColor('#0f2e4c').font('Helvetica-Bold').text(title, margin, doc.y, { width: W });
  doc.y += 16;
  if (meta) {
    doc.fontSize(9).fillColor('#555').font('Helvetica').text(meta, { align: 'right', width: W });
    doc.y += 8;
  }
  doc.y += 4;

  // Identifie les colonnes de montant (header contenant « FCFA » ou key « amount »).
  const amountIdx = new Set();
  columns.forEach((c, i) => {
    if ((c.header || '').includes('FCFA') || c.key === 'amount') amountIdx.add(i);
  });

  // Calcul des largeurs : chaque colonne reçoit une largeur de base, puis on
  // normalise pour que la somme fasse exactement W (pas de débordement ni de
  // coupe de texte). Les colonnes de montant reçoivent une largeur minimale
  // suffisante pour afficher les montants élevés en FCFA.
  const base = columns.map((c, i) => {
    if (i === 0) return 140;                 // colonne étiquette / reçu
    if (amountIdx.has(i)) return 130;        // colonne montant FCFA
    if (c.key === 'method') return 110;      // colonne méthode (libellé long)
    return 88;                               // colonne standard
  });
  let total = base.reduce((a, b) => a + b, 0);
  if (total > W) {
    const scale = W / total;
    base.forEach((w, i) => { base[i] = Math.max(46, w * scale); });
    total = base.reduce((a, b) => a + b, 0);
  }
  // Ajuste la dernière colonne pour utiliser exactement W (évite l'espace mort).
  base[base.length - 1] += W - total;
  const widths = base;

  const xs = [margin];
  for (let i = 1; i < columns.length; i++) xs.push(xs[i - 1] + widths[i - 1]);

  // En-tête du tableau (fond bleu, texte blanc) — hauteur suffisante pour les
  // libellés longs qui reviennent à la ligne (pas de chevauchement avec les lignes).
  const headerY = doc.y;
  doc.rect(margin, headerY, W, 30).fillColor('#0f2e4c').fill();
  doc.fontSize(8).fillColor('#fff').font('Helvetica-Bold');
  columns.forEach((c, i) => doc.text(c.header, xs[i] + 3, headerY + 4, { width: widths[i] - 6, lineBreak: true }));
  doc.y = headerY + 32;
  doc.font('Helvetica').fillColor('#222');
  for (const row of rows) {
    if (doc.y > doc.page.height - 70) { doc.addPage(); }
    columns.forEach((c, i) => {
      let val = row[c.key];
      // Méthode de versement : libellé lisible de la méthode enregistrée.
      if (c.key === 'method') val = fmtMethod(val);
      if (amountIdx.has(i)) {
        const num = Number(val);
        val = (Number.isFinite(num) ? num.toLocaleString('fr-FR') : val) + ' ' + config.currency;
      }
      doc.text(String(val ?? ''), xs[i] + 3, doc.y, { width: widths[i] - 6 });
    });
    doc.y += 13;
  }
  footer(doc);
  return doc;
}
// PDF consolidé : plusieurs reçus dans un seul document (génération massive).
function recusConsolidePdf(payments) {
  const doc = baseDocument();
  const margin = 45;
  const W = doc.page.width - margin * 2;
  doc.fontSize(14).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('REÇUS DE VERSEMENT — GÉNÉRATION PAR LOTS', margin, doc.y, { align: 'center', width: W });
  doc.y += 16;
  doc.fontSize(9).fillColor('#555').font('Helvetica')
    .text(`${payments.length} reçu(s) généré(s) le ${new Date().toLocaleString('fr-FR')}`, { align: 'center', width: W });
  doc.y += 10;

  const statusLabel = (s) => ({
    valide: 'VALIDÉ DÉFINITIVEMENT', en_attente_validation: 'EN ATTENTE DU RESPONSABLE FINANCIER',
    valide_caissier: 'PREMIERE VALIDATION — EN ATTENTE', rejete: 'REJETÉ',
    annule: 'ANNULÉ', enregistre: 'ENREGISTRÉ',
  })[s] || s;

  payments.forEach((p, idx) => {
    if (idx > 0) { doc.addPage(); }
    doc.fontSize(12).fillColor('#0f2e4c').font('Helvetica-Bold')
      .text(`REÇU N° ${p.receipt_number}`, margin, doc.y, { align: 'center', width: W });
    doc.y += 18;
    const rows = [
      ['Date', `${p.payment_date} ${p.payment_time}`],
      ['Chauffeur', p.driver_name || `${p.driver_last_name || ''} ${p.driver_first_name || ''}${p.driver_matricule ? ` (${p.driver_matricule})` : ''}` || '—'],
      ['Véhicule', p.vehicle_registration ? `${p.vehicle_brand || ''} ${p.vehicle_model || ''} — ${p.vehicle_registration}` : '—'],
      ['Unité', p.unit_name || '—'],
      ['Montant déclaré', `${Number(p.amount).toLocaleString('fr-FR')} ${config.currency}`],
      ['Mouvements enregistrés', p.recorded_cash_total == null ? 'À VÉRIFIER' : `${Number(p.recorded_cash_total).toLocaleString('fr-FR')} ${config.currency}`],
      ['Méthode de versement', fmtMethod(p.payment_method)],
      ['Caissier', p.cashier_name || '—'],
      ['Référence', p.transaction_ref || '—'],
      ['Statut', statusLabel(p.status)],
    ];
    for (const [k, v] of rows) {
      doc.fontSize(10).fillColor('#333').font('Helvetica-Bold').text(`${k} :`, margin, doc.y, { width: 150 });
      doc.font('Helvetica').fillColor('#1a1a1a').text(String(v), margin + 155, doc.y, { width: W - 155 });
      doc.y += 19;
    }
    doc.y += 8;
    // Zones de signature : nom du caissier + date du document automatiques,
    // zone distincte pour le responsable financier. Pas de mention développeur.
    doc.fontSize(8).fillColor('#0f2e4c').font('Helvetica-Bold')
      .text(`Visa du caissier : ${p.cashier_name || '—'}     Date : ${fmtDocDate(p.payment_date)}`, margin, doc.y, { width: W });
    doc.y += 14;
    doc.fontSize(8).fillColor('#0f2e4c').font('Helvetica-Bold')
      .text(`Signature du responsable financier : ${'_'.repeat(30)}     Date : ${fmtDocDate(p.payment_date)}`, margin, doc.y, { width: W });
    doc.y += 8;
    footer(doc);
  });
  // Le consommateur doit appeler doc.end() après le pipe.
  return doc;
}


// ============================================================
// Arret de caisse journalier
// Document officiel recapitulif d'une session de caisse :
//  - montant compte, totaux par metode de versement, charges,
//    solde net, ecart theorique/reel
//  - identite du caissier + horodatage
//  - espace visa caissier + visa responsable financier
// ============================================================
function arretCaissePdf(data = {}) {
  const doc = baseDocument();
  const margin = 45;
  const W = doc.page.width - margin * 2;
  const date = data.session_date || new Date().toISOString().slice(0, 10);

  doc.fontSize(16).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('ARRETE DE CAISSE JOURNALIER', margin, doc.y, { align: 'center', width: W });
  doc.y += 16;
  doc.fontSize(10).fillColor('#555').font('Helvetica-Oblique')
    .text('Session du ' + fmtDocDate(date) + ' — ' + config.devise, { align: 'center', width: W });
  doc.y += 8;

  const rows = [
    ['Caisse', data.cashier_name || '—'],
    ['Ouverture', data.opened_at ? (fmtDocDate(date) + ' ' + data.opened_at) : fmtDocDate(date)],
    ['Cloture', data.closed_at ? (fmtDocDate(date) + ' ' + data.closed_at) : 'En cours'],
    ['Montant compte', Number(data.counted_cash || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Especes theoriques', Number(data.expected_cash || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Especes comptees', Number(data.counted_cash || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Ecart theorique/reel', Number(data.difference || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Total versements brut', Number(data.total_declared || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Charges actuelles (non figées)', Number(data.total_charges || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Solde net', Number(data.net_balance || 0).toLocaleString('fr-FR') + ' ' + config.currency],
    ['Statut', data.closure_status === 'cloturee' ? 'CLOTUREE SANS ECART'
      : data.closure_status === 'ecarte' ? 'CLOTUREE AVEC ECART'
      : data.closure_status === 'regularise' ? 'REGULARISEE' : 'EN COURS'],
  ];
  for (const [k, v] of rows) {
    doc.fontSize(10).fillColor('#333').font('Helvetica-Bold').text(k + ' :', margin, doc.y, { width: 170 });
    doc.font('Helvetica').fillColor('#1a1a1a').text(String(v), margin + 175, doc.y, { width: W - 175 });
    doc.y += 18;
  }

  // Totaux par méthode de versement.
  doc.y += 4;
  doc.fontSize(11).fillColor('#0f2e4c').font('Helvetica-Bold').text('Totaux par méthode', margin, doc.y, { width: W });
  doc.y += 6;
  const methodRows = data.byMethod || [];
  if (methodRows.length === 0) {
    doc.fontSize(9).fillColor('#888').font('Helvetica').text('Aucun versement enregistré pour cette session.', margin, doc.y, { width: W });
    doc.y += 14;
  } else {
    const headerY = doc.y;
    doc.rect(margin, headerY, W, 22).fillColor('#0f2e4c').fill();
    doc.fontSize(8).fillColor('#fff').font('Helvetica-Bold');
    doc.text('Méthode', margin + 3, headerY + 4, { width: W * 0.55 });
    doc.text('Montant', margin + W * 0.6, headerY + 4, { width: W * 0.4, align: 'right' });
    doc.y = headerY + 24;
    doc.font('Helvetica').fillColor('#222');
    for (const m of methodRows) {
      if (doc.y > doc.page.height - 90) { doc.addPage(); }
      doc.text(fmtMethod(m.method), margin + 3, doc.y, { width: W * 0.55 });
      doc.text(Number(m.amount).toLocaleString('fr-FR') + ' ' + config.currency, margin + W * 0.6, doc.y, { width: W * 0.4, align: 'right' });
      doc.y += 13;
    }
  }

  // Visa caissier + espace responsable financier.
  doc.y += 16;
  doc.moveTo(margin, doc.y).lineTo(margin + W, doc.y).strokeColor('#cccccc').lineWidth(0.5).stroke();
  doc.y += 10;
  doc.fontSize(10).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('Visa du caissier : ' + (data.cashier_name || '—') + '     Date : ' + fmtDocDate(date) + '     Heure : ' + (data.closed_at || '—'), margin, doc.y, { width: W });
  doc.y += 22;
  doc.fontSize(10).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('Signature du responsable financier : ' + '_'.repeat(30) + '     Date : ____________', margin, doc.y, { width: W });
  doc.y += 16;

  footer(doc);
  return doc;
}

module.exports = { receiptPdf, reportPdf, ensureLogo, recusConsolidePdf, arretCaissePdf };
