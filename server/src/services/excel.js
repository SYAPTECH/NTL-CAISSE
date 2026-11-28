const ExcelJS = require('exceljs');
const config = require('../config');

// Génère un fichier Excel à partir d'un tableau de colonnes + lignes.
async function buildWorkbook(title, columns, rows) {
  const wb = new ExcelJS.Workbook();
  wb.creator = config.developer;
  wb.created = new Date();
  wb.creator = `${config.developer} — ${config.appName}`;
  wb.company = config.company;
  const ws = wb.addWorksheet(title.slice(0, 28));
  // En-tête d'identité (entreprise + document).
  ws.mergeCells('A1:' + String.fromCharCode(64 + columns.length) + '1');
  const hdr = ws.getRow(1);
  hdr.font = { bold: true, size: 13, color: { argb: 'FF0F2E4C' } };
  hdr.alignment = { horizontal: 'center' };
  hdr.values = [`${config.company} — ${config.appName} : ${title}`];
  ws.getRow(2).values = [`Document généré par ${config.developer} — ${new Date().toLocaleDateString('fr-FR')}`];
  ws.getRow(2).font = { italic: true, size: 9, color: { argb: 'FF777777' } };
  const colStart = 3; // colonnes de données commencent à la colonne C
  const cols = columns.map((c, i) => ({ header: c.header, key: c.key, width: c.width || 18 }));
  // Assigner les colonnes à partir de la colonne C (index 3).
  for (let i = 0; i < cols.length; i++) {
    ws.getColumn(colStart + i).header = cols[i].header;
    ws.getColumn(colStart + i).width = cols[i].width;
  }
  for (const row of rows) {
    const r = ws.getRow(ws.actualRowCount + 1);
    for (let i = 0; i < cols.length; i++) r.getCell(colStart + i).value = row[cols[i].key];
  }
  ws.autoFilter = { from: { row: 3, column: colStart }, to: { row: 3, column: colStart + columns.length - 1 } };
  return wb;
}

async function workbookBuffer(wb) {
  return wb.xlsx.writeBuffer();
}

// Reçu de versement en Excel (logo/identité via buildWorkbook).
async function receiptExcel(payment, driver, vehicle, cashier) {
  const config = require('../config');
  const wb = new ExcelJS.Workbook();
  wb.creator = `${config.developer} — ${config.appName}`;
  wb.company = config.company;
  const ws = wb.addWorksheet('Reçu de versement');
  const statusLabel = ({
    valide: 'VALIDÉ DÉFINITIVEMENT', en_attente_validation: 'EN ATTENTE DU RESPONSABLE FINANCIER',
    valide_caissier: 'PREMIÈRE VALIDATION — EN ATTENTE', rejete: 'REJETÉ',
    annule: 'ANNULÉ', enregistre: 'ENREGISTRÉ',
  })[payment.status] || payment.status;
  const rows = [
    ['REÇU DE VERSEMENT'],
    [''],
    ['Numéro de reçu', payment.receipt_number],
    ['Date', `${payment.payment_date} ${payment.payment_time}`],
    ['Chauffeur', `${driver.last_name} ${driver.first_name} (${driver.matricule})`],
    ['Véhicule', vehicle ? `${vehicle.brand} ${vehicle.model} — ${vehicle.registration}` : '—'],
    ['Unité', payment.unit_name || '—'],
    ['Montant', `${Number(payment.amount).toLocaleString('fr-FR')} ${config.currency}`],
    ['Moyen de paiement', (payment.payment_method || '').toUpperCase()],
    ['Caissier', cashier ? cashier.full_name : payment.cashier_name || '—'],
    ['Référence de transaction', payment.transaction_ref || '—'],
    ['Statut de validation', statusLabel],
    ['Note du caissier', payment.note || '—'],
  ];
  rows.forEach((r, i) => {
    const row = ws.getRow(i + 1);
    if (i === 0) { row.font = { bold: true, size: 14, color: { argb: 'FF0F2E4C' } }; row.alignment = { horizontal: 'center' }; }
    if (r.length === 2) {
      row.getCell(1).value = r[0];
      row.getCell(1).font = { bold: true };
      row.getCell(2).value = r[1];
    }
    row.getCell(1).alignment = { vertical: 'middle' };
    row.getCell(2).alignment = { vertical: 'middle' };
  });
  ws.getColumn(1).width = 26;
  ws.getColumn(2).width = 46;
  return wb;
}

module.exports = { buildWorkbook, workbookBuffer, receiptExcel };
