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
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: {
    Title: `${config.appName} — ${config.company}`,
    Author: config.developer,
    Creator: 'SYAPTECH',
  }});
  const logo = ensureLogo();
  if (logo) {
    doc.image(logo, 48, 40, { width: 110, height: 64 });
  }
  // En-tête : logo (gauche) + identité NTL (droite) + devise sous le séparateur.
  doc.fontSize(16).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text(config.company, 190, 44, { align: 'right', width: 164 });
  doc.fontSize(12).font('Helvetica').fillColor('#555')
    .text(`${config.appName} — Système de gestion financière`, 190, 66, { align: 'right', width: 164 });
  // Séparateur
  doc.moveTo(48, 90).lineTo(547, 90).strokeColor('#0f2e4c').lineWidth(1.5).stroke();
  // Devise officielle sous l'en-tête
  doc.fontSize(9).fillColor('#555').font('Helvetica-Oblique')
    .text(config.devise, 48, 96, { width: 499 });
  return doc;
}

function footer(doc) {
  doc.moveTo(48, 790).lineTo(547, 790).strokeColor('#cccccc').lineWidth(0.5).stroke();
  // Pied de page identité NTL : adresse + contact + mention.
  doc.fontSize(8).fillColor('#888').font('Helvetica')
    .text(`${config.address} — CONTACT : ${config.phone}`, 48, 795, { align: 'left', width: 300 });
  doc.fontSize(8).fillColor('#888').font('Helvetica')
    .text(`Document généré par ${config.developer} — ${config.appName}. Toute modification des écritures financières est tracée.`, 48, 795, { align: 'right', width: 199 });
}

// Reçu de versement.
function receiptPdf(payment, driver, vehicle, cashier) {
  const doc = baseDocument();
  doc.fontSize(13).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('REÇU DE VERSEMENT', 48, 105, { align: 'center', width: 499 });
  doc.moveDown(0.5);
  const rows = [
    ['Numéro de reçu', payment.receipt_number],
    ['Date', `${payment.payment_date} ${payment.payment_time}`],
    ['Chauffeur', `${driver.last_name} ${driver.first_name} (${driver.matricule})`],
    ['Véhicule', vehicle ? `${vehicle.brand} ${vehicle.model} — ${vehicle.registration}` : '—'],
    ['Unité', payment.unit_name || '—'],
    ['Montant', `${payment.amount.toLocaleString('fr-FR')} ${config.currency}`],
    ['Moyen de paiement', payment.payment_method.toUpperCase()],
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
    doc.fontSize(10).fillColor('#333').font('Helvetica-Bold').text(`${k} :`, 48, doc.y + 2, { width: 150 });
    doc.font('Helvetica').text(String(v), 200, doc.y - 10, { width: 349 });
    doc.y += 20;
  }
  doc.moveTo(48, doc.y + 6).lineTo(547, doc.y + 6).strokeColor('#cccccc').stroke();
  doc.moveDown(0.6);
  doc.fontSize(9).fillColor('#555').font('Helvetica')
    .text(`Note du caissier : ${payment.note || '—'}`);
  if (payment.note) doc.moveDown(0.3);
  doc.moveDown(1.5);
  doc.fontSize(9).fillColor('#888').font('Helvetica').text('Visa du caissier : _________________________          Date : ____________________');
  doc.moveDown(1);
  doc.fontSize(8).fillColor('#999').text(`Signature ${config.developer} — ${config.appName}`);
  footer(doc);
  return doc;
}

// Rapport générique (tableaux).
function reportPdf(title, columns, rows, meta) {
  const doc = baseDocument();
  doc.fontSize(14).fillColor('#0f2e4c').font('Helvetica-Bold').text(title, 48, 105, { width: 499 });
  if (meta) {
    doc.fontSize(9).fillColor('#555').font('Helvetica').text(meta, { align: 'right' });
    doc.y = 125;
  }
  doc.moveDown(0.5);
  const xs = [48];
  const widths = columns.map((c, i) => (i === 0 ? 150 : Math.min(110, 499 / columns.length)));
  for (let i = 1; i < columns.length; i++) xs.push(xs[i - 1] + widths[i - 1]);

  // En-tête du tableau
  doc.fontSize(8).fillColor('#fff').font('Helvetica-Bold');
  columns.forEach((c, i) => doc.text(c, xs[i] + 3, doc.y, { width: widths[i] - 6 }));
  doc.moveTo(48, doc.y + 12).lineTo(547, doc.y + 12).fillColor('#0f2e4c').stroke();
  doc.y += 16;
  doc.font('Helvetica').fillColor('#222');
  for (const row of rows) {
    if (doc.y > 760) { doc.addPage(); }
    columns.forEach((c, i) => doc.text(String(row[c] ?? ''), xs[i] + 3, doc.y, { width: widths[i] - 6 }));
    doc.y += 14;
  }
  footer(doc);
  return doc;
}

// PDF consolidé : plusieurs reçus dans un seul document (génération massive).
function recusConsolidePdf(payments) {
  const doc = baseDocument();
  doc.fontSize(14).fillColor('#0f2e4c').font('Helvetica-Bold')
    .text('REÇUS DE VERSEMENT — GÉNÉRATION PAR LOTS', 48, 105, { align: 'center', width: 499 });
  doc.moveDown(0.4);
  doc.fontSize(9).fillColor('#555').font('Helvetica')
    .text(`${payments.length} reçu(s) généré(s) le ${new Date().toLocaleString('fr-FR')}`, { align: 'center' });
  doc.moveDown(1);

  const statusLabel = (s) => ({
    valide: 'VALIDÉ DÉFINITIVEMENT', en_attente_validation: 'EN ATTENTE DU RESPONSABLE FINANCIER',
    valide_caissier: 'PREMIERE VALIDATION — EN ATTENTE', rejete: 'REJETÉ',
    annule: 'ANNULÉ', enregistre: 'ENREGISTRÉ',
  })[s] || s;

  const startY = 130;
  payments.forEach((p, idx) => {
    if (idx > 0) { doc.addPage(); }
    doc.fontSize(12).fillColor('#0f2e4c').font('Helvetica-Bold')
      .text(`REÇU N° ${p.receipt_number}`, 48, 105, { align: 'center', width: 499 });
    doc.moveDown(0.5);
    const rows = [
      ['Date', `${p.payment_date} ${p.payment_time}`],
      ['Chauffeur', p.driver_name || `${p.driver_last_name || ''} ${p.driver_first_name || ''}${p.driver_matricule ? ` (${p.driver_matricule})` : ''}` || '—'],
      ['Véhicule', p.vehicle_registration ? `${p.vehicle_brand || ''} ${p.vehicle_model || ''} — ${p.vehicle_registration}` : '—'],
      ['Unité', p.unit_name || '—'],
      ['Montant', `${Number(p.amount).toLocaleString('fr-FR')} ${config.currency}`],
      ['Moyen de paiement', (p.payment_method || '').toUpperCase()],
      ['Caissier', p.cashier_name || '—'],
      ['Référence', p.transaction_ref || '—'],
      ['Statut', statusLabel(p.status)],
    ];
    for (const [k, v] of rows) {
      doc.fontSize(10).fillColor('#333').font('Helvetica-Bold').text(`${k} :`, 48, doc.y + 2, { width: 150 });
      doc.font('Helvetica').text(String(v), 200, doc.y - 10, { width: 349 });
      doc.y += 20;
    }
    doc.moveDown(1.5);
    doc.fontSize(8).fillColor('#999').font('Helvetica').text(`Signature ${config.developer} — ${config.appName}`);
    footer(doc);
  });
  // Le consommateur doit appeler doc.end() après le pipe.
  return doc;
}

module.exports = { receiptPdf, reportPdf, ensureLogo, recusConsolidePdf };
