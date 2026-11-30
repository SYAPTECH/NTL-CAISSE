// Bibliothèque d'aide pour la génération des documents PDF NTL GESTION CAISSE.
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

export const config = {
  company: 'NDAW TRANSPORTS LOGISTIQUE',
  appName: 'NTL GESTION CAISSE',
  devise: 'Votre partenaire de confiance, sur la route comme en affaire.',
  address: 'KEUR MASSAR, ZONE MTOA',
  phone: '78 485 03 03',
  developer: 'SYAPTECH',
};

export const NAVY = '#0f2e4c';
export const NAVY_SOFT = '#1c4a75';
export const ACCENT = '#c8a24a';
export const GRAY = '#555555';
export const LGRAY = '#888888';
export const BG = '#eef3f8';
export const GREEN = '#1e7a46';
export const RED = '#b02a2a';

const ROOT = path.join(process.cwd());
const CAPT = path.join(ROOT, 'docs', 'captures-guide');

function logoPath() {
  for (const p of [
    path.join(ROOT, 'uploads', 'LOGO NTL.jpg'),
    path.join(ROOT, 'data', 'assets', 'ntl-logo.jpg'),
  ]) if (fs.existsSync(p)) return p;
  return null;
}

// Crée un document PDF avec identité NTL (logo, devise, pied).
export function newDoc(title) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: {
    Title: title, Author: config.developer, Creator: 'SYAPTECH — NTL GESTION CAISSE',
  } });
  doc._ntl = { logo: logoPath() };
  return doc;
}

// En-tête de page (logo + identité + devise + séparateur). Retourne y après l'en-tête.
export function header(doc, opts = {}) {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  if (doc._ntl.logo) {
    doc.image(doc._ntl.logo, margin, 30, { width: 88, height: 50 });
  }
  // Identité à droite : une seule ligne par bloc (pas de wrap → pas de chevauchement).
  doc.fontSize(9.5).font('Helvetica-Bold').fillColor(NAVY)
    .text(config.company, margin + W - 195, 36, { align: 'right', width: 195, lineBreak: false });
  doc.fontSize(8.5).font('Helvetica').fillColor(GRAY)
    .text(config.appName, margin + W - 195, 52, { align: 'right', width: 195, lineBreak: false });
  doc.moveTo(margin, 92).lineTo(margin + W, 92).strokeColor(NAVY).lineWidth(1.2).stroke();
  doc.fontSize(8.5).fillColor(LGRAY).font('Helvetica-Oblique')
    .text(config.devise, margin, 98, { align: 'center', width: W });
  doc.y = 116;
  return doc.y;
}

// Pied de page (adresse + contact + page). Écrit dans la marge sans déclencher de page.
export function footer(doc) {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const fy = doc.page.height - 72;
  doc.save();
  doc.moveTo(margin, fy - 8).lineTo(margin + W, fy - 8).strokeColor('#cccccc').lineWidth(0.5).stroke();
  const left = `${config.address} — CONTACT : ${config.phone}`;
  const right = `${config.appName} — ${config.developer}`;
  doc.fontSize(7.5).fillColor(LGRAY).font('Helvetica');
  const lw = doc.widthOfString(left);
  const rw = doc.widthOfString(right);
  doc.text(left, margin, fy, { width: lw, lineBreak: false });
  doc.text(right, margin + W - rw, fy, { width: rw, lineBreak: false, align: 'right' });
  doc.fontSize(7).fillColor('#aaa').font('Helvetica')
    .text(`Page ${doc.page.number || ''}`, margin, fy + 8, { align: 'right', width: W, lineBreak: false });
  doc.restore();
  doc.y = fy + 18;
}

// S'assurer qu'il reste de la place, sinon page nouvelle.
export function ensureSpace(doc, needed = 120) {
  if (doc.y + needed > doc.page.height - 80) { doc.addPage(); header(doc); }
}

// ---- Utilitaires de texte riche (**gras**) et de mesure ----

function stripMark(t) {
  return String(t).replace(/\*\*/g, '');
}

// Convertit "**gras** normal" en runs [{text, options:{bold}}].
function toRuns(text) {
  const out = [];
  let bold = false, i = 0;
  const s = String(text);
  while (i < s.length) {
    if (s.startsWith('**', i)) { bold = !bold; i += 2; continue; }
    const j = s.indexOf('**', i);
    const end = j === -1 ? s.length : j;
    const seg = s.slice(i, end);
    if (seg) out.push({ text: seg, options: { bold } });
    i = end;
  }
  return out.length ? out : [{ text: s, options: {} }];
}

// Écriture des runs compatible PDFKit 0.21 : chaque run est émis séparément
// (le premier avec x/y, les suivants en continuation de ligne). Évite les
// "[object Object]" que produit l'énumération d'objets sur les anciennes versions.
function writeRuns(doc, runs, x, y, opts) {
  let cur = null;
  runs.forEach((r, i) => {
    const fontName = (r.options && r.options.bold) ? 'Helvetica-Bold' : 'Helvetica';
    if (fontName !== cur) { doc.font(fontName); cur = fontName; }
    if (i === 0) doc.text(r.text, x, y, opts);
    else doc.text(r.text, opts);
  });
}

// Titre de section.
export function sectionTitle(doc, num, title) {
  ensureSpace(doc, 60);
  const margin = 48;
  const W = doc.page.width - margin * 2;
  doc.fillColor(ACCENT).fontSize(12).font('Helvetica-Bold').text(num, margin, doc.y, { width: 30 });
  doc.fillColor(NAVY).fontSize(15).font('Helvetica-Bold')
    .text(title, margin + 30, doc.y, { width: W - 30 });
  doc.y += 8;
  doc.moveTo(margin, doc.y).lineTo(margin + W, doc.y).strokeColor(ACCENT).lineWidth(1).stroke();
  doc.y += 12;
}

// Sous-titre.
export function subTitle(doc, text) {
  ensureSpace(doc, 40);
  const margin = 48;
  const W = doc.page.width - margin * 2;
  doc.fillColor(NAVY_SOFT).fontSize(11).font('Helvetica-Bold')
    .text(stripMark(text), margin, doc.y, { width: W });
  doc.y += 4;
}

// Paragraphe justifié (supporte **gras**).
export function para(doc, text, opts = {}) {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  ensureSpace(doc, 40);
  const size = opts.size || 10;
  doc.fontSize(size).fillColor(opts.color || '#222').font('Helvetica');
  writeRuns(doc, toRuns(text), margin, doc.y, { width: W, align: 'justify' });
  doc.y += (opts.gap != null ? opts.gap : 6);
}

// Liste à puces (supporte **gras**). La puce est en retrait, le texte ne la recouvre pas.
export function bullets(doc, items, opts = {}) {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const size = opts.size || 10;
  for (const it of items) {
    ensureSpace(doc, 22);
    const y = doc.y;
    doc.fontSize(size).fillColor(ACCENT).font('Helvetica-Bold')
      .text('•', margin, y, { width: 14 });
    doc.fontSize(size).fillColor('#222').font('Helvetica');
    writeRuns(doc, toRuns(it), margin + 16, y, { width: W - 16, align: 'justify' });
    doc.y += (opts.gap != null ? opts.gap : 5);
  }
  doc.y += 4;
}

// Résolution d'une capture : JPEG prioritaire (flux fiable dans le PDF), PNG en secours.
function resolveImg(file) {
  const jpg = path.join(CAPT, file.replace(/\.png$/, '.jpg'));
  if (fs.existsSync(jpg)) return jpg;
  const direct = path.join(CAPT, file);
  if (fs.existsSync(direct)) return direct;
  return null;
}
// Image avec cadre et légende.
export function picture(doc, file, caption, opts = {}) {
  ensureSpace(doc, 120);
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const p = resolveImg(file);
  if (!p) { console.warn('capture absente:', file); return; }
  const imgW = opts.width || W;
  const ratio = opts.ratio || 0.62;
  const imgH = imgW * ratio;
  if (doc.y + imgH + 24 > doc.page.height - 70) { doc.addPage(); header(doc); }
  // Cadre.
  doc.save();
  doc.strokeColor('#d0d8e0').lineWidth(0.8).rect(margin, doc.y, imgW, imgH).stroke();
  doc.restore();
  doc.image(p, margin, doc.y, { width: imgW, height: imgH, fit: [imgW, imgH], align: 'center' });
  doc.y += imgH + 6;
  if (caption) {
    doc.fontSize(8).fillColor(LGRAY).font('Helvetica-Oblique')
      .text(caption, margin, doc.y, { align: 'center', width: W });
    doc.y += 14;
  }
}

// Bloc d'explication courte et claire (remplace une capture).
export function explain(doc, text) {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const plain = stripMark(text);
  const size = 9.5;
  const avail = W - 24;
  doc.font('Helvetica-Bold').fontSize(size);
  const th = doc.heightOfString(plain, { width: avail });
  const h = th + 22;
  ensureSpace(doc, h + 10);
  doc.save();
  doc.fillColor('#fff').rect(margin, doc.y, W, h).fill();
  doc.strokeColor('#d0d8e0').lineWidth(0.8).rect(margin, doc.y, W, h).stroke();
  doc.fillColor(ACCENT).rect(margin, doc.y, 4, h).fill();
  doc.restore();
  doc.fillColor(NAVY).fontSize(8.5).font('Helvetica-Bold')
    .text('EXPLICATION', margin + 12, doc.y + 6, { width: avail });
  doc.fillColor('#333').fontSize(size).font('Helvetica')
    .text(plain, margin + 12, doc.y + 18, { width: avail });
  doc.y += h + 10;
}

// Encadré d'info (avantage / note). Hauteur exacte calculée via heightOfString.
export function callout(doc, text, type = 'info') {
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const colors = { info: [BG, NAVY], tip: ['#f0f7ee', GREEN], warn: ['#fbf0f0', RED] };
  const [bg, fg] = colors[type] || colors.info;
  const plain = stripMark(text);
  const size = 9.5;
  const avail = W - 24;
  // Hauteur exacte du texte (mesure réelle de pdfkit, police gras comme au rendu).
  doc.font('Helvetica-Bold').fontSize(size);
  const th = doc.heightOfString(plain, { width: avail });
  const h = th + 12;
  ensureSpace(doc, h + 10);
  doc.save();
  doc.fillColor(bg).rect(margin, doc.y, W, h).fill();
  doc.restore();
  doc.fillColor(fg).fontSize(size).font('Helvetica-Bold')
    .text(plain, margin + 12, doc.y + 6, { width: avail });
  doc.y += h + 10;
}

// Schéma simple : flèches entre blocs.
export function arrow(doc, x1, y1, x2, y2, color = NAVY) {
  doc.save();
  doc.strokeColor(color).lineWidth(1.2);
  doc.moveTo(x1, y1).lineTo(x2, y2).stroke();
  // flèche
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const ah = 5;
  doc.fillColor(color);
  doc.moveTo(x2, y2)
    .lineTo(x2 - ah * Math.cos(ang - Math.PI / 6), y2 - ah * Math.sin(ang - Math.PI / 6))
    .lineTo(x2 - ah * Math.cos(ang + Math.PI / 6), y2 - ah * Math.sin(ang + Math.PI / 6))
    .closePath().fill();
  doc.restore();
}

// Blob texte dans un rectangle (pour schémas).
export function box(doc, x, y, w, h, text, fill, fg) {
  doc.save();
  doc.fillColor(fill).rect(x, y, w, h).fill();
  doc.fillColor(fg).fontSize(9).font('Helvetica-Bold')
    .text(text, x + 4, y + h / 2 - 6, { width: w - 8, align: 'center' });
  doc.restore();
  return { x: x + w / 2, y: y + h / 2 };
}

// Badge numéroté (cercle) pour annoter les captures / étapes.
export function stepBadge(doc, n, x, y, color = ACCENT) {
  const r = 9;
  doc.save();
  doc.fillColor(color).circle(x + r, y + r, r).fill();
  doc.fillColor('#fff').fontSize(10).font('Helvetica-Bold')
    .text(String(n), x, y - 1, { width: r * 2, align: 'center' });
  doc.restore();
}

// Deux captures côte à côte avec légendes (gain de place).
export function pictures2(doc, f1, cap1, f2, cap2, opts = {}) {
  ensureSpace(doc, 140);
  const margin = 48;
  const W = doc.page.width - margin * 2;
  const gap = 12;
  const cw = (W - gap) / 2;
  const ratio = opts.ratio || 0.66;
  const ch = cw * ratio;
  if (doc.y + ch + 30 > doc.page.height - 70) { doc.addPage(); header(doc); }
  const y0 = doc.y;
  const cells = [[f1, cap1, margin], [f2, cap2, margin + cw + gap]];
  for (const [file, caption, x0] of cells) {
    const p = resolveImg(file);
    if (!p) { console.warn('capture absente:', file); continue; }
    doc.save();
    doc.strokeColor('#d0d8e0').lineWidth(0.8).rect(x0, y0, cw, ch).stroke();
    doc.restore();
    doc.image(p, x0, y0, { width: cw, height: ch, fit: [cw, ch], align: 'center' });
    if (caption) {
      doc.fontSize(7.5).fillColor(LGRAY).font('Helvetica-Oblique')
        .text(caption, x0, y0 + ch + 5, { width: cw, align: 'center' });
    }
  }
  doc.y = y0 + ch + 18;
}

export { CAPT, ROOT };
