const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const config = require('../config');

// Logo officiel NTL en couleur (§18) — chemins candidats (identique à pdf.js).
const LOGO_CANDIDATES = [
  path.join(__dirname, '..', '..', '..', 'uploads', 'LOGO NTL.jpg'),
  path.join(__dirname, '..', '..', '..', 'data', 'assets', 'ntl-logo.jpg'),
  path.join(__dirname, '..', '..', '..', 'client', 'dist', 'ntl-logo.jpg'),
  path.join(__dirname, '..', '..', '..', 'client', 'public', 'ntl-logo.jpg'),
];
function logoPath() {
  for (const p of LOGO_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}
// Renvoi le logo NTL en couleur (buffer) pour insertion dans un classeur Excel.
function logoBuffer() {
  const src = logoPath();
  if (!src) return null;
  try { return fs.readFileSync(src); } catch (e) { return null; }
}

// Insère le logo officiel NTL en couleur dans une feuille (§18 — identité visuelle).
// Position : à droite du titre/en-tête, sans chevauchement. Renvoie l'image insérée.
function insertLogo(wb, ws, col, row = 0, width = 92, height = 54) {
  const buf = logoBuffer();
  if (!buf) return null;
  const imageId = wb.addImage({ buffer: buf, extension: 'jpeg' });
  ws.addImage(imageId, { tl: { col, row }, ext: { width, height } });
  return imageId;
}

// Affichage lisible de la méthode de versement (code → libellé).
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
  ws.getRow(2).values = [`${config.devise} — Document généré par ${config.developer} — ${new Date().toLocaleDateString('fr-FR')}`];
  ws.getRow(2).font = { italic: true, size: 9, color: { argb: 'FF777777' } };
  // Pied de page identité NTL : adresse + contact.
  ws.headerFooter = {
    evenFooter: `&L${config.address} &RCONTACT : ${config.phone}&C&8${config.appName}`,
    oddFooter: `&L${config.address} &RCONTACT : ${config.phone}&C&8${config.appName}`,
  };
  const colStart = 1;
  // Détecte les colonnes de montant (header contenant « FCFA » ou key « amount »).
  const isAmount = (c) => (c.header || '').includes('FCFA') || c.key === 'amount';
  const cols = columns.map((c) => {
    const amount = isAmount(c);
    return {
      header: c.header,
      key: c.key,
      // Largeur suffisante pour afficher les montants élevés en FCFA sans coupe.
      width: amount ? Math.max(c.width || 15, 20) : (c.width || 18),
      amount,
    };
  });
  cols.forEach((c, i) => {
    ws.getColumn(colStart + i).width = c.width;
    ws.getColumn(colStart + i).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    ws.getColumn(colStart + i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2E4C' } };
    ws.getColumn(colStart + i).alignment = { horizontal: 'center', vertical: 'middle' };
    // Format de nombre pour les montants : pas de notation scientifique, séparateur FR.
    if (c.amount) {
      ws.getColumn(colStart + i).numFmt = '#,##0';
    }
  });
  const headerRowNum = 3;
  ws.getRow(headerRowNum).height = 18;
  for (let i = 0; i < cols.length; i++) {
    ws.getCell(headerRowNum, colStart + i).value = cols[i].header;
  }
  let r = headerRowNum;
  for (const row of rows) {
    r++;
    const xr = ws.getRow(r);
    xr.height = 15;
    for (let i = 0; i < cols.length; i++) {
      const cell = xr.getCell(colStart + i);
      const val = row[cols[i].key];
      cell.value = val;
      cell.font = { size: 10 };
      cell.alignment = { vertical: 'middle' };
      // Format nombre pour les montants (conserver la valeur numérique).
      if (cols[i].amount && val !== null && val !== undefined && val !== '') {
        cell.numFmt = '#,##0';
      }
    }
  }
  ws.autoFilter = { from: { row: headerRowNum, column: colStart }, to: { row: headerRowNum, column: colStart + columns.length - 1 } };
  ws.views = [{ state: 'frozen', ySplit: headerRowNum }];
  // Identité visuelle NTL — logo officiel en couleur à droite de l'en-tête (§18).
  insertLogo(wb, ws, colStart + columns.length + 1, 0, 92, 54);
  return wb;
}

async function workbookBuffer(wb) {
  return wb.xlsx.writeBuffer();
}

// Reçu de versement en Excel (logo/identité via buildWorkbook).
// options : { cashierName, financierName, cashierValidated, financierValidated }
async function receiptExcel(payment, driver, vehicle, cashier, options = {}) {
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
  const cashierName = options.cashierName || (cashier && cashier.full_name) || payment.cashier_name || '—';
  const financierName = options.financierName || null;
  const financierValidated = !!(options.financierValidated ?? (payment.status === 'valide'));
  // Dates/heures réelles de validation (jamais la date d'impression).
  const cashierDate = options.cashierValidated && options.cashierValidatedAt ? fmtDocDate(options.cashierValidatedAt) : '____________';
  const financierDate = options.financierValidatedAt ? fmtDocDate(options.financierValidatedAt) : '____________';
  const rows = [
    ['REÇU DE VERSEMENT'],
    [config.devise],
    [''],
    ['Numéro de reçu', payment.receipt_number],
    ['Date', `${payment.payment_date} ${payment.payment_time}`],
    ['Chauffeur', `${driver.last_name} ${driver.first_name} (${driver.matricule})`],
    ['Véhicule', vehicle ? `${vehicle.brand} ${vehicle.model} — ${vehicle.registration}` : '—'],
    ['Unité', payment.unit_name || '—'],
    ['Montant déclaré', `${Number(payment.amount).toLocaleString('fr-FR')} ${config.currency}`],
    ['Mouvements enregistrés', payment.recorded_cash_total == null ? 'À VÉRIFIER' : `${Number(payment.recorded_cash_total).toLocaleString('fr-FR')} ${config.currency}`],
    ['Méthode de versement', fmtMethod(payment.payment_method)],
    ['Caissier', cashierName],
    ['Référence de transaction', payment.transaction_ref || '—'],
    ['Statut de validation', statusLabel],
    ['Note du caissier', payment.note || '—'],
    [''],
    ['Visa du caissier : ' + cashierName + '     Date : ' + cashierDate],
  ];
  rows.push(['Signature du responsable financier : ' + '_'.repeat(30) + '     Date : ' + (financierValidated ? financierDate : '____________')]);
  if (financierValidated && financierName) rows.push(['Nom du responsable financier : ' + financierName]);
  rows.forEach((r, i) => {
    const row = ws.getRow(i + 1);
    if (i === 0) { row.font = { bold: true, size: 14, color: { argb: 'FF0F2E4C' } }; row.alignment = { horizontal: 'center' }; }
    if (r.length === 2) {
      row.getCell(1).value = r[0];
      row.getCell(1).font = { bold: true };
      row.getCell(2).value = r[1];
    } else if (r.length === 1) {
      // Lignes à une case (titre, devise, signatures, noms) : écrite en colonne 1.
      row.getCell(1).value = r[0];
    }
    row.getCell(1).alignment = { vertical: 'middle' };
    row.getCell(2).alignment = { vertical: 'middle' };
  });
  ws.getColumn(1).width = 26;
  ws.getColumn(2).width = 46;
  // Identité visuelle NTL — logo officiel en couleur à droite de l'en-tête (§18).
  insertLogo(wb, ws, 4, 0, 92, 54);
  // Pied de page identité NTL : adresse + contact.
  ws.headerFooter = {
    evenFooter: `&L${config.address} &RCONTACT : ${config.phone}&C&8${config.appName}`,
    oddFooter: `&L${config.address} &RCONTACT : ${config.phone}&C&8${config.appName}`,
  };
  return wb;
}

// Excel consolidé : tous les reçus dans un seul fichier (génération massive).
async function recusConsolideExcel(payments) {
  const cols = [
    { header: 'Reçu', key: 'receipt_number', width: 18 },
    { header: 'Date', key: 'payment_date', width: 12 },
    { header: 'Heure', key: 'payment_time', width: 10 },
    { header: 'Chauffeur', key: 'driver_name', width: 24 },
    { header: 'Matricule', key: 'driver_matricule', width: 12 },
    { header: 'Véhicule', key: 'vehicle_registration', width: 16 },
    { header: 'Unité', key: 'unit_name', width: 18 },
    { header: 'Montant déclaré (FCFA)', key: 'amount', width: 20 },
    { header: 'Mouvements enregistrés (FCFA)', key: 'recorded_cash_total', width: 25 },
    { header: 'Méthode de versement', key: 'payment_method', width: 20 },
    { header: 'Caissier', key: 'cashier_name', width: 18 },
    { header: 'Référence', key: 'transaction_ref', width: 18 },
    { header: 'Statut', key: 'status', width: 20 },
  ];
  const rows = payments.map((p) => ({
    receipt_number: p.receipt_number,
    payment_date: p.payment_date,
    payment_time: p.payment_time,
    driver_name: p.driver_name || `${p.driver_last_name || ''} ${p.driver_first_name || ''}`.trim() || '—',
    driver_matricule: p.driver_matricule || '—',
    vehicle_registration: p.vehicle_registration || '—',
    unit_name: p.unit_name || '—',
    amount: Number(p.amount),
    recorded_cash_total: p.recorded_cash_total == null ? 'À VÉRIFIER' : Number(p.recorded_cash_total),
    payment_method: fmtMethod(p.payment_method),
    cashier_name: p.cashier_name || '—',
    transaction_ref: p.transaction_ref || '—',
    status: p.status,
  }));
  return buildWorkbook(`Reçus de versement (${rows.length})`, cols, rows);
}


// Arret de caisse journalier en Excel.
async function arretCaisseExcel(data = {}) {
  const config = require('../config');
  const wb = new ExcelJS.Workbook();
  wb.creator = config.developer + ' — ' + config.appName;
  wb.company = config.company;
  const ws = wb.addWorksheet('Arret de caisse');
  const date = data.session_date || new Date().toISOString().slice(0, 10);
  ws.mergeCells('A1:B1');
  ws.getRow(1).values = ['ARRESTE DE CAISSE JOURNALIER'];
  ws.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF0F2E4C' } };
  ws.getRow(1).alignment = { horizontal: 'center' };
  ws.getRow(2).values = ['Session du ' + fmtDocDate(date) + ' — ' + config.devise];
  ws.getRow(2).font = { italic: true, size: 9, color: { argb: 'FF777777' } };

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
    [''],
    ['Totaux par méthode'],
  ];
  for (const [index, [k, v]] of rows.entries()) {
    const r = ws.getRow(index + 4);
    r.getCell(1).value = k;
    r.getCell(1).font = { bold: true };
    if (v !== undefined) r.getCell(2).value = v;
    r.getCell(1).alignment = { vertical: 'middle' };
    r.getCell(2).alignment = { vertical: 'middle' };
  }
  let r = rows.length + 5;
  for (const m of data.byMethod || []) {
    ws.getRow(r).getCell(1).value = fmtMethod(m.method);
    ws.getRow(r).getCell(2).value = Number(m.amount);
    ws.getRow(r).getCell(2).numFmt = '#,##0';
    r++;
  }
  r += 1;
  ws.getRow(r).getCell(1).value = 'Visa du caissier : ' + (data.cashier_name || '—') + '     Date : ' + fmtDocDate(date);
  ws.getRow(r).getCell(1).font = { bold: true };
  r += 1;
  ws.getRow(r).getCell(1).value = 'Signature du responsable financier : ' + '_'.repeat(30) + '     Date : ____________';
  ws.getRow(r).getCell(1).font = { bold: true };

  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 46;
  // Identité visuelle NTL — logo officiel en couleur à droite de l'en-tête (§18).
  insertLogo(wb, ws, 4, 0, 92, 54);
  ws.headerFooter = {
    evenFooter: '&L' + config.address + ' &RCONTACT : ' + config.phone + '&C&8' + config.appName,
    oddFooter: '&L' + config.address + ' &RCONTACT : ' + config.phone + '&C&8' + config.appName,
  };
  return wb;
}

module.exports = { buildWorkbook, workbookBuffer, receiptExcel, recusConsolideExcel, arretCaisseExcel };
