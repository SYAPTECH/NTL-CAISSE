const ExcelJS = require('exceljs');
const config = require('../config');

// Génère un fichier Excel à partir d'un tableau de colonnes + lignes.
async function buildWorkbook(title, columns, rows) {
  const wb = new ExcelJS.Workbook();
  wb.creator = config.developer;
  wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 28));
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 18 }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2E4C' } };
  for (const row of rows) {
    ws.addRow(row);
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return wb;
}

async function workbookBuffer(wb) {
  return wb.xlsx.writeBuffer();
}

module.exports = { buildWorkbook, workbookBuffer };
