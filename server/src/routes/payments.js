const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit, nextReceiptNumber, refreshCollectionStatus, generateDailyCollections } = require('../services/businessRules');
const { alertPendingValidation, alertElectronicVerification, alertRejet } = require('../services/alerts');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('payments'));

// Stockage sécurisé des justificatifs (captures de paiement électronique).
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(config.uploadDir, { recursive: true });
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `justificatif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname)}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/|^application\/pdf$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Type de fichier non autorisé'));
  },
});

// ---------------------------------------------------------------- liste / filtres
router.get('/', (req, res) => {
  const db = getDb();
  const { date, driverId, vehicleId, unitId, status, method, cashierId } = req.query;
  const where = ['(1=1)'];
  const args = [];
  if (date) { where.push('p.payment_date = ?'); args.push(date); }
  if (driverId) { where.push('p.driver_id = ?'); args.push(driverId); }
  if (vehicleId) { where.push('p.vehicle_id = ?'); args.push(vehicleId); }
  if (unitId) { where.push('p.unit_id = ?'); args.push(unitId); }
  if (status) { where.push('p.status = ?'); args.push(status); }
  if (method) { where.push('p.payment_method = ?'); args.push(method); }
  if (cashierId) { where.push('p.cashier_id = ?'); args.push(cashierId); }
  // Isolation des caissiers : un caissier ne voit que ses propres opérations.
  if (req.user.role_code === 'caissier') {
    where.push('p.cashier_id = ?');
    args.push(req.user.id);
  } else if (req.user.role_code === 'responsable_unite') {
    where.push('p.unit_id = ?');
    args.push(req.user.unit_id);
  }
  const rows = db.prepare(
    `SELECT p.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule AS driver_matricule,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model,
            u.name AS unit_name, c.full_name AS cashier_name
     FROM payments p
     JOIN drivers d ON d.id = p.driver_id
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     LEFT JOIN units u ON u.id = p.unit_id
     JOIN users c ON c.id = p.cashier_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.payment_date DESC, p.payment_time DESC, p.id DESC
     LIMIT 500`
  ).all(...args);
  res.json(rows);
});

router.get('/stats', (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const scope = req.user.role_code === 'caissier'
    ? `AND p.cashier_id = ${req.user.id}`
    : req.user.role_code === 'responsable_unite'
      ? `AND p.unit_id = ${req.user.unit_id}`
      : '';
  const row = db.prepare(
    `SELECT
      COALESCE(SUM(CASE WHEN status='valide' THEN amount END),0) AS valide,
      COALESCE(SUM(CASE WHEN status IN ('enregistre','valide_caissier','en_attente_validation','hors_ligne') THEN amount END),0) AS encaissee,
      COALESCE(SUM(CASE WHEN status='rejete' THEN amount END),0) AS rejete,
      COALESCE(SUM(CASE WHEN status='annule' THEN amount END),0) AS annule,
      COALESCE(SUM(CASE WHEN payment_method='especes' AND status='valide' THEN amount END),0) AS especes,
      COALESCE(SUM(CASE WHEN payment_method='wave' AND status='valide' THEN amount END),0) AS wave,
      COALESCE(SUM(CASE WHEN payment_method='orange_money' AND status='valide' THEN amount END),0) AS orange,
      COALESCE(SUM(CASE WHEN payment_method='autre_mobile' AND status='valide' THEN amount END),0) AS autre_mobile,
      COUNT(*) AS nb
     FROM payments p WHERE p.payment_date=? ${scope}`
  ).get(date);
  res.json({ date, ...row });
});

// ---------------------------------------------------------------- export Excel des versements
// Export de la liste filtrée (mêmes filtres que la liste) en Excel professionnel.
router.get('/export/xlsx', async (req, res) => {
  const db = getDb();
  const { date, driverId, vehicleId, unitId, status, method, cashierId } = req.query;
  const where = ['(1=1)'];
  const args = [];
  if (date) { where.push('p.payment_date = ?'); args.push(date); }
  if (driverId) { where.push('p.driver_id = ?'); args.push(driverId); }
  if (vehicleId) { where.push('p.vehicle_id = ?'); args.push(vehicleId); }
  if (unitId) { where.push('p.unit_id = ?'); args.push(unitId); }
  if (status) { where.push('p.status = ?'); args.push(status); }
  if (method) { where.push('p.payment_method = ?'); args.push(method); }
  if (cashierId) { where.push('p.cashier_id = ?'); args.push(cashierId); }
  if (req.user.role_code === 'caissier') {
    where.push('p.cashier_id = ?'); args.push(req.user.id);
  } else if (req.user.role_code === 'responsable_unite') {
    where.push('p.unit_id = ?'); args.push(req.user.unit_id);
  }
  const rows = db.prepare(
    `SELECT p.receipt_number, p.payment_date, p.payment_time,
            d.matricule, d.last_name AS driver_last_name, d.first_name AS driver_first_name,
            v.registration, v.brand AS vehicle_brand, v.model AS vehicle_model,
            u.name AS unit_name, c.full_name AS cashier_name,
            p.amount, p.payment_method, p.status, p.transaction_ref
     FROM payments p
     JOIN drivers d ON d.id = p.driver_id
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     LEFT JOIN units u ON u.id = p.unit_id
     JOIN users c ON c.id = p.cashier_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.payment_date DESC, p.payment_time DESC, p.id DESC
     LIMIT 500`
  ).all(...args);
  const enriched = rows.map((r) => ({
    ...r,
    driver: `${r.driver_last_name} ${r.driver_first_name} (${r.matricule})`,
    vehicle: r.registration ? `${r.registration} — ${r.vehicle_brand} ${r.vehicle_model}` : '—',
  }));
  const { buildWorkbook, workbookBuffer } = require('../services/excel');
  const wb = await buildWorkbook('Versements des recettes', [
    { key: 'receipt_number', header: 'Reçu', width: 18 },
    { key: 'payment_date', header: 'Date', width: 12 },
    { key: 'payment_time', header: 'Heure', width: 10 },
    { key: 'driver', header: 'Chauffeur', width: 24 },
    { key: 'vehicle', header: 'Véhicule', width: 22 },
    { key: 'unit_name', header: 'Unité', width: 14 },
    { key: 'cashier_name', header: 'Caissier', width: 18 },
    { key: 'amount', header: 'Montant (FCFA)', width: 16 },
    { key: 'payment_method', header: "Méthode de versement", width: 20 },
    { key: 'status', header: 'Statut', width: 20 },
    { key: 'transaction_ref', header: 'Réf. transaction', width: 20 },
  ], enriched);
  const buf = await workbookBuffer(wb);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="versements.xlsx"');
  res.send(Buffer.from(buf));
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const p = db.prepare(
    `SELECT p.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule AS driver_matricule,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model,
            u.name AS unit_name, c.full_name AS cashier_name
     FROM payments p
     JOIN drivers d ON d.id = p.driver_id
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     LEFT JOIN units u ON u.id = p.unit_id
     JOIN users c ON c.id = p.cashier_id
     WHERE p.id=?`
  ).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (req.user.role_code === 'caissier' && p.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  if (req.user.role_code === 'responsable_unite' && p.unit_id !== req.user.unit_id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  const validations = db.prepare(
    `SELECT v.step, v.action, v.note, v.validated_at, u.full_name AS validated_by_name
     FROM payment_validations v LEFT JOIN users u ON u.id=v.validated_by
     WHERE v.payment_id=? ORDER BY v.id`
  ).all(p.id);
  res.json({ ...p, validations });
});


// ---------------------------------------------------------------- enregistrement d'un versement
function createPayment(req, res) {
  const b = req.body || {};
  const { driverId, vehicleId, amount, paymentMethod, transactionRef, note, paymentDate, paymentTime, clientRef } = b;
  const db = getDb();
  if (!driverId || !amount || !paymentMethod) {
    return res.status(400).json({ error: 'Chauffeur, montant et mode de paiement obligatoires' });
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || !(amt > 0)) return res.status(400).json({ error: 'Le montant doit être strictement positif' });
  // Normalisation du mode de paiement : le client peut envoyer 'autre_mobile_money'.
  const paymentMethodNorm = paymentMethod === 'autre_mobile_money' ? 'autre_mobile' : paymentMethod;
  if (!['especes', 'wave', 'orange_money', 'autre_mobile'].includes(paymentMethodNorm)) {
    return res.status(400).json({ error: 'Mode de paiement invalide' });
  }
  if (req.user.role_code === 'caissier' && req.user.unit_id == null) return res.status(403).json({ error: 'Aucune unité attribuée à ce caissier' });
  const driver = db.prepare(`SELECT * FROM drivers WHERE id=?`).get(driverId);
  if (!driver) return res.status(400).json({ error: 'Chauffeur introuvable' });
  // Isolement : un caissier ne peut enregistrer un versement que pour un
  // chauffeur de sa propre caisse (sa unité de rattachement).
  // Isolement : un caissier ne peut enregistrer un versement que pour un
  // chauffeur de sa propre caisse — SAUF s'il existe une autorisation
  // exceptionnelle active (versement auprès d'un caissier d'une autre unité).
  let exceptionAuth = null;
  if (req.user.role_code === 'caissier' && req.user.unit_id != null && driver.unit_id !== req.user.unit_id) {
    exceptionAuth = db.prepare(
      `SELECT * FROM payment_exception_authorizations
       WHERE driver_id=? AND status='active' AND replacement_cashier_id=?`
    ).get(driverId, req.user.id);
    if (!exceptionAuth) {
      return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre caisse (autorisation exceptionnelle requise)' });
    }
  }
  const vehicle = vehicleId ? db.prepare('SELECT * FROM vehicles WHERE id=?').get(vehicleId) : null;
  if (vehicleId && !vehicle) return res.status(400).json({ error: 'Véhicule introuvable' });
  // Isolement : un caissier ne peut associer un véhicule hors de sa caisse.
  // Isolement : un caissier ne peut associer un véhicule hors de sa caisse
  // — SAUF avec une autorisation exceptionnelle active.
  if (req.user.role_code === 'caissier' && req.user.unit_id != null && vehicle && vehicle.unit_id !== req.user.unit_id) {
    const vehAuth = db.prepare(
      `SELECT * FROM payment_exception_authorizations
       WHERE vehicle_id=? AND status='active' AND replacement_cashier_id=?`
    ).get(vehicleId, req.user.id);
    if (!vehAuth && !exceptionAuth) {
      return res.status(403).json({ error: 'Accès refusé — ce véhicule n\'appartient pas à votre caisse' });
    }
  }

  const pDate = paymentDate || new Date().toISOString().slice(0, 10);
  const pTime = paymentTime || new Date().toTimeString().slice(0, 8);

  const tx = db.transaction(() => {
    // Recontrôler les autorisations dans la transaction d'écriture : une
    // exception consommée en parallèle ne peut servir à un second paiement.
    if (req.user.role_code === 'caissier' && driver.unit_id !== req.user.unit_id) {
      const active = db.prepare(`SELECT id FROM payment_exception_authorizations WHERE driver_id=? AND status='active' AND replacement_cashier_id=?`).get(driverId, req.user.id);
      if (!active || !exceptionAuth || active.id !== exceptionAuth.id) throw Object.assign(new Error('Autorisation exceptionnelle déjà utilisée ou retirée'), { code: 'AUTH_EXPIRED' });
    }
    if (req.user.role_code === 'caissier' && vehicle && vehicle.unit_id !== req.user.unit_id && !exceptionAuth) {
      const active = db.prepare(`SELECT id FROM payment_exception_authorizations WHERE vehicle_id=? AND status='active' AND replacement_cashier_id=?`).get(vehicleId, req.user.id);
      if (!active) throw Object.assign(new Error('Autorisation exceptionnelle du véhicule retirée'), { code: 'AUTH_EXPIRED' });
    }
    // Protection contre les doubles soumissions : client_ref unique.
    if (clientRef) {
      const dup = db.prepare('SELECT id FROM payments WHERE client_ref=?').get(clientRef);
      if (dup) throw Object.assign(new Error('Duplicate de soumission détecté (client_ref déjà utilisé)'), { code: 'DUP' });
    }
    // Caisse : la session ouverte du jour est requise ; on la crée automatiquement si
    // le caissier ne l'a pas encore ouverte (solde initial 0, règle de gestion).
    const register = db.prepare(
      `SELECT cr.id FROM cash_registers cr WHERE cr.cashier_id=? AND cr.is_active=1`
    ).get(req.user.id);
    let registerId = register ? register.id : null;
    if (!registerId) {
      const rInfo = db.prepare(`INSERT INTO cash_registers (cashier_id, label) VALUES (?, 'Caisse principale')`)
        .run(req.user.id);
      registerId = rInfo.lastInsertRowid;
    }
    let session = db.prepare(
      `SELECT * FROM cash_sessions WHERE cash_register_id=? AND session_date=? AND status='ouverte'`
    ).get(registerId, pDate);
    if (!session) {
      // L'enregistrement d'un paiement ne doit pas contourner un retrait du
      // droit d'ouvrir une caisse, même lorsque l'ouverture est automatique.
      if (!require('../services/userPermissions').allowed(req.user, 'cash.open', db)) {
        throw Object.assign(new Error('Ouverture de caisse non autorisée pour ce compte'), { code: 'CASH_OPEN_FORBIDDEN' });
      }
      // Une session du jour existe déjà mais est clôturée : on la rouvre pour
      // accepter le versement (historique de clôture conservé en base).
      const existing = db.prepare(
        `SELECT * FROM cash_sessions WHERE cash_register_id=? AND session_date=?`
      ).get(registerId, pDate);
      if (existing) {
        db.prepare(`UPDATE cash_sessions SET status='ouverte', closed_at=NULL, closed_by=NULL WHERE id=?`)
          .run(existing.id);
        audit(req.user, 'reouverture_caisse', 'cash_session', existing.id, { date: pDate, motif: 'versement enregistré après clôture' });
        session = existing;
      } else {
        const sInfo = db.prepare(
          `INSERT INTO cash_sessions (cash_register_id, session_date, opened_by, opening_balance)
           VALUES (?,?,?,0)`
        ).run(registerId, pDate, req.user.id);
        session = db.prepare('SELECT * FROM cash_sessions WHERE id=?').get(sInfo.lastInsertRowid);
        audit(req.user, 'ouverture_caisse', 'cash_session', session.id, { date: pDate, opening_balance: 0 });
      }
    }

    // Atomicité : génération du reçu + versement + mouvement de caisse.
    const receiptNumber = nextReceiptNumber(db, pDate);
    // payment_ref unique : combinaison horodatage + suffixe aléatoire (anti-collision
    // en conditions multi-utilisateurs simultanés dans la même milliseconde).
    const ref = `PAY-${pDate.replace(/-/g, '')}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const info = db.prepare(
      `INSERT INTO payments (payment_ref, receipt_number, payment_date, payment_time, driver_id, vehicle_id,
        unit_id, amount, payment_method, cashier_id, transaction_ref, note, receipt_path, status, cash_session_id, client_ref)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'enregistre', ?, ?)`
    ).run(ref, receiptNumber, pDate, pTime, driverId, vehicleId || null,
      driver.unit_id || null, amt, paymentMethodNorm, req.user.id,
      transactionRef || null, note || null, req.file ? req.file.filename : null,
      session.id, clientRef || null);
    const paymentId = info.lastInsertRowid;
    if (req.offlineCapture) {
      db.prepare(`UPDATE payments SET synced_at=datetime('now') WHERE id=?`).run(paymentId);
      audit(req.user, 'sync_hors_ligne', 'payment', paymentId, { client_ref: clientRef, captured_at: req.offlineCapture });
    }

    db.prepare(
      `INSERT INTO cash_movements (cash_session_id, payment_id, type, amount, payment_method, created_by)
       VALUES (?,?,'encaissement',?,?,?)`
    ).run(session.id, paymentId, amt, paymentMethodNorm, req.user.id);

    // Reçu généré (métadonnées + contenu texte).
    db.prepare(
      `INSERT INTO receipts (payment_id, receipt_number, content) VALUES (?,?,?)`
    ).run(paymentId, receiptNumber, JSON.stringify({
      driver: `${driver.last_name} ${driver.first_name}`, amount: amt,
      method: paymentMethodNorm, date: pDate, time: pTime,
    }));

    audit(req.user, 'enregistrement_versement', 'payment', paymentId,
      { receiptNumber, amount: amt, method: paymentMethodNorm, driverId, vehicleId });
    // Si versement exceptionnel : marquer l'autorisation comme utilisée (anti-doubles encaissements).
    if (exceptionAuth) {
      db.prepare(`UPDATE payment_exception_authorizations SET status='utilisee', used_payment_id=?, used_at=datetime('now') WHERE id=?`)
        .run(paymentId, exceptionAuth.id);
      audit(req.user, 'utilisation_autorisation_exceptionnelle', 'payment_exception_authorization', exceptionAuth.id, { paymentId });
    }

    // Mise à jour de l'échéance du chauffeur (versement partiel/complet/excédent).
    // Génération garantie de la ligne d'échéance du jour avant recalcul.
    generateDailyCollections(db, pDate);

    // Alertes : versement en attente (4) + électronique à vérifier (8, aucune vérification automatique n'est fabriquée).
    const pendingRow = {
      id: paymentId, receipt_number: receiptNumber, amount: amt,
      payment_method: paymentMethodNorm,
      unit_id: driver.unit_id, driver_name: `${driver.last_name} ${driver.first_name}`,
    };
    const financier = db.prepare(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='financier' AND u.is_active=1 LIMIT 1`).get();
    alertPendingValidation(db, pendingRow, financier ? financier.id : null);
    if (paymentMethodNorm !== 'especes') {
      alertElectronicVerification(db, pendingRow, financier ? financier.id : null);
    }
    return paymentId;
  });

  try {
    const id = tx.immediate();
    res.status(201).json({ id, receiptNumber: db.prepare('SELECT receipt_number FROM payments WHERE id=?').get(id).receipt_number });
  } catch (e) {
    if (e.code === 'CASH_OPEN_FORBIDDEN') return res.status(403).json({ error: e.message });
    if (e.code === 'DUP' || e.code === 'AUTH_EXPIRED') return res.status(409).json({ error: e.message });
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Doublon détecté : ce versement est déjà enregistré' });
    throw e;
  }
}
router.post('/', requireRole('caissier', 'administrateur', 'direction', 'financier'), upload.single('justificatif'), createPayment);

// ---------------------------------------------------------------- DOUBLE VALIDATION
// Première validation : le caissier confirme la réception.
router.post('/:id/first-validation', authenticate, (req, res) => {
  const { note } = req.body || {};
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (p.status !== 'enregistre') return res.status(409).json({ error: `Statut actuel : ${p.status} (validation déjà effectuée ou opération rejetée)` });
  if (p.cashier_id !== req.user.id && req.user.role_code !== 'administrateur') {
    return res.status(403).json({ error: 'Seul le caissier ayant enregistré peut confirmer la première validation' });
  }
  const tx = db.transaction(() => {
    db.prepare(`UPDATE payments SET status='valide_caissier', updated_at=datetime('now') WHERE id=?`).run(p.id);
    db.prepare(
      `INSERT INTO payment_validations (payment_id, step, action, validated_by, note) VALUES (?,'premiere','accepte',?,?)`
    ).run(p.id, req.user.id, note || null);
    db.prepare(`UPDATE payments SET status='en_attente_validation' WHERE id=?`).run(p.id);
    audit(req.user, 'premiere_validation', 'payment', p.id, { receiptNumber: p.receipt_number });
  });
  tx();
  res.json({ ok: true, status: 'en_attente_validation' });
});

// Deuxième validation : le responsable financier valide définitivement.
router.post('/:id/final-validation', authenticate, (req, res) => {
  const { note } = req.body || {};
  const db = getDb();
  if (!['financier', 'administrateur'].includes(req.user.role_code)) {
    return res.status(403).json({ error: 'La validation définitive est réservée au responsable financier' });
  }
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (p.status !== 'en_attente_validation') return res.status(409).json({ error: `Statut actuel : ${p.status} — seul un versement en attente peut être validé définitivement` });
  // Règle de sécurité : un même utilisateur ne peut valider les deux étapes.
  const first = db.prepare(
    `SELECT validated_by FROM payment_validations WHERE payment_id=? AND step='premiere'`
  ).get(p.id);
  if (!first) return res.status(409).json({ error: 'Première validation manquante : validation définitive impossible' });
  if (first.validated_by === req.user.id) {
    return res.status(403).json({ error: 'Sécurité : vous avez déjà validé la première étape de cette opération' });
  }
  const tx = db.transaction(() => {
    db.prepare(`UPDATE payments SET status='valide', updated_at=datetime('now') WHERE id=?`).run(p.id);
    db.prepare(
      `INSERT INTO payment_validations (payment_id, step, action, validated_by, note) VALUES (?,'deuxieme','accepte',?,?)`
    ).run(p.id, req.user.id, note || null);
    audit(req.user, 'deuxieme_validation', 'payment', p.id, { receiptNumber: p.receipt_number });
    // Marquer l'alerte traitée.
    db.prepare(`UPDATE notifications SET status='traitee', read_at=datetime('now') WHERE type='versement_attente_validation' AND entity_type='payment' AND entity_id=?`).run(p.id);
    refreshCollectionStatus(db, p.payment_date);
  });
  tx();
  res.json({ ok: true, status: 'valide' });
});

// Rejet : motif obligatoire, l'opération est conservée, le caissier est informé.
router.post('/:id/reject', authenticate, (req, res) => {
  const { reason } = req.body || {};
  if (!reason || !reason.trim()) return res.status(400).json({ error: 'Le motif de rejet est obligatoire' });
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (!['financier', 'administrateur'].includes(req.user.role_code)) {
    return res.status(403).json({ error: 'Le rejet est réservé au responsable financier' });
  }
  if (p.status === 'valide') return res.status(409).json({ error: 'Un versement définitivement validé ne peut être rejeté (régularisation via annulation/correction)' });
  if (p.status === 'annule') return res.status(409).json({ error: 'Opération annulée' });
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE payments SET status='rejete', reject_reason=?, rejected_by=?, rejected_at=datetime('now'), updated_at=datetime('now') WHERE id=?`
    ).run(reason, req.user.id, p.id);
    db.prepare(
      `INSERT INTO payment_validations (payment_id, step, action, validated_by, note) VALUES (?,'deuxieme','rejete',?,?)`
    ).run(p.id, req.user.id, reason);
    audit(req.user, 'rejet_versement', 'payment', p.id, { reason, receiptNumber: p.receipt_number });
  });
  tx();
  // Notification immédiate au caissier : le versement a été rejeté, avec motif.
  try {
    alertRejet(db, p, reason, p.cashier_id);
  } catch (e) { /* alerte non critique */ }
  res.json({ ok: true, status: 'rejete' });
});

// Correction d'un versement rejeté : relance le circuit complet de validation.
router.put('/:id/correct', authenticate, (req, res) => {
  const { amount, transactionRef, note } = req.body || {};
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (p.status !== 'rejete') return res.status(409).json({ error: 'Seul un versement rejeté peut être corrigé' });
  if (!['caissier', 'administrateur'].includes(req.user.role_code)) {
    return res.status(403).json({ error: 'La correction est réservée au caissier' });
  }
  if (p.cashier_id !== req.user.id && req.user.role_code !== 'administrateur') {
    return res.status(403).json({ error: 'Seul le caissier propriétaire peut corriger cette opération' });
  }
  const newAmount = amount !== undefined ? parseFloat(amount) : p.amount;
  if (!(newAmount > 0)) return res.status(400).json({ error: 'Montant invalide' });
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE payments SET amount=?, transaction_ref=?, note=?, status='enregistre',
        reject_reason=NULL, rejected_by=NULL, rejected_at=NULL, expected_amount=NULL, variance=NULL, updated_at=datetime('now')
       WHERE id=?`
    ).run(newAmount, transactionRef !== undefined ? transactionRef : p.transaction_ref,
      note !== undefined ? note : p.note, p.id);
    db.prepare(
      `INSERT INTO payment_validations (payment_id, step, action, validated_by, note) VALUES (?,'deuxieme','corriger',?,'Correction du caissier après rejet')`
    ).run(p.id, req.user.id);
    audit(req.user, 'correction_versement', 'payment', p.id, { newAmount });
  });
  tx();
  res.json({ ok: true, status: 'enregistre' });
});

// Annulation (régularisation) — jamais de suppression ; historique conservé.
router.post('/:id/cancel', authenticate, (req, res) => {
  const { reason } = req.body || {};
  if (!reason) return res.status(400).json({ error: 'Le motif d\'annulation est obligatoire' });
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (p.status === 'valide') return res.status(409).json({ error: 'Une opération validée définitivement ne peut être annulée sans régularisation tracée (utiliser la régularisation)' });
  if (!['administrateur', 'financier', 'direction'].includes(req.user.role_code)) {
    return res.status(403).json({ error: 'L\'annulation nécessite un droit administratif' });
  }
  db.prepare(`UPDATE payments SET status='annule', note=?, updated_at=datetime('now') WHERE id=?`)
    .run(`[ANNULÉ] ${reason}`, p.id);
  audit(req.user, 'annulation_versement', 'payment', p.id, { reason });
  res.json({ ok: true, status: 'annule' });
});

// Régularisation d'un versement valide (traçabilité obligatoire).
router.post('/:id/regularize', authenticate, (req, res) => {
  const { reason, correctedAmount } = req.body || {};
  if (!reason) return res.status(400).json({ error: 'Le motif de régularisation est obligatoire' });
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (!['administrateur', 'financier'].includes(req.user.role_code)) {
    return res.status(403).json({ error: 'La régularisation est réservée au responsable financier' });
  }
  const newAmount = correctedAmount !== undefined ? parseFloat(correctedAmount) : p.amount;
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE payments SET amount=?, expected_amount=?, variance=?, note=?, updated_at=datetime('now') WHERE id=?`
    ).run(newAmount, p.amount, newAmount - p.amount, `[RÉGULARISÉ] ${reason}`, p.id);
    db.prepare(
      `INSERT INTO payment_validations (payment_id, step, action, validated_by, note) VALUES (?,'deuxieme','corriger',?,?)`
    ).run(p.id, req.user.id, `Régularisation : ${reason}`);
    audit(req.user, 'regularisation_versement', 'payment', p.id, { reason, newAmount });
    refreshCollectionStatus(db, p.payment_date);
  });
  tx();
  res.json({ ok: true });
});

// Marquer un paiement électronique comme vérifié (intervention humaine ; aucune vérification automatique n'est fabriquée).
router.post('/:id/mark-verified', authenticate, (req, res) => {
  const db = getDb();
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  if (p.payment_method === 'especes') return res.status(400).json({ error: 'Cette alerte concerne uniquement les paiements électroniques' });
  db.prepare(`UPDATE notifications SET status='traitee', read_at=datetime('now') WHERE type='paiement_electronique_verification' AND entity_type='payment' AND entity_id=?`).run(p.id);
  audit(req.user, 'verification_paiement_electronique', 'payment', p.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- synchronisation hors ligne
router.post('/sync', requireRole('caissier'), (req, res) => {
  const items = req.body && req.body.items;
  if (req.body?.owner_user_id !== req.user.id) return res.status(403).json({ error: 'La file ne correspond pas à la session connectée' });
  if (!Array.isArray(items) || !items.length || items.length > 100) return res.status(400).json({ error: 'Entre 1 et 100 opérations sont requises' });
  const db = getDb();
  const results = [];
  for (const item of items) {
    const ref = typeof item?.client_ref === 'string' ? item.client_ref : '';
    if (!/^OFF-[A-Za-z0-9-]{8,120}$/.test(ref)) {
      results.push({ client_ref: ref, ok: false, error: 'Référence hors ligne invalide' }); continue;
    }
    const body = {
      clientRef: ref, driverId: Number(item.driver_id), vehicleId: item.vehicle_id ? Number(item.vehicle_id) : null,
      amount: Number(item.amount), paymentMethod: item.payment_method, paymentDate: item.payment_date,
      paymentTime: item.payment_time, transactionRef: item.transactionRef || null, note: item.note || null,
    };
    const date = body.paymentDate;
    const dateValid = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
    if (!Number.isSafeInteger(body.driverId) || body.driverId <= 0 || (body.vehicleId !== null && (!Number.isSafeInteger(body.vehicleId) || body.vehicleId <= 0)) ||
        !Number.isFinite(body.amount) || body.amount <= 0 || !dateValid ||
        (body.paymentTime && !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(body.paymentTime))) {
      results.push({ client_ref: ref, ok: false, error: 'Données de versement invalides' }); continue;
    }
    // Un acquittement perdu peut être redemandé, uniquement par le propriétaire
    // et uniquement pour le même versement ; jamais créer une seconde opération.
    const duplicate = () => {
      const p = db.prepare('SELECT * FROM payments WHERE client_ref=?').get(ref);
      if (!p) return null;
      const method = body.paymentMethod === 'autre_mobile_money' ? 'autre_mobile' : body.paymentMethod;
      if (p.cashier_id !== req.user.id || p.driver_id !== body.driverId || (p.vehicle_id || null) !== body.vehicleId ||
          p.amount !== body.amount || p.payment_method !== method || p.payment_date !== date ||
          (p.transaction_ref || null) !== body.transactionRef || (p.note || null) !== body.note) {
        return { client_ref: ref, ok: false, error: 'Référence déjà utilisée ou données différentes' };
      }
      return { client_ref: ref, ok: true, alreadySynced: true, paymentId: p.id, receiptNumber: p.receipt_number };
    };
    const prior = duplicate();
    if (prior) { results.push(prior); continue; }
    // Exécuter exactement le même chemin métier que la saisie en ligne :
    // unité, exceptions, caisse, mouvement, reçu, alertes et validation.
    let response, status = 200;
    const reply = { status(n) { status = n; return this; }, json(value) { response = value; return this; } };
    try {
      createPayment({ user: req.user, body, file: null, offlineCapture: String(item.created_at || 'inconnue').slice(0, 64) }, reply);
      if (status === 201) results.push({ client_ref: ref, ok: true, paymentId: response.id, receiptNumber: response.receiptNumber });
      else if (status === 409 && duplicate()?.ok) results.push(duplicate());
      else results.push({ client_ref: ref, ok: false, error: response?.error || 'Enregistrement refusé' });
    } catch (e) {
      const after = duplicate();
      if (after?.ok) results.push(after);
      else { console.error('[payments/sync] opération refusée:', e.message); results.push({ client_ref: ref, ok: false, error: 'Échec de synchronisation ; opération conservée localement' }); }
    }
  }
  res.set('Cache-Control', 'no-store');
  res.json({ results });
});

// ---------------------------------------------------------------- reçu PDF / Excel
router.get('/:id/receipt', async (req, res) => {
  const db = getDb();
  const p = db.prepare(
    `SELECT p.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule,
            v.brand AS vehicle_brand, v.model AS vehicle_model, v.registration AS vehicle_registration,
            u.name AS unit_name, c.full_name AS cashier_name
     FROM payments p
     JOIN drivers d ON d.id = p.driver_id
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     LEFT JOIN units u ON u.id = p.unit_id
     JOIN users c ON c.id = p.cashier_id
     WHERE p.id=?`
  ).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Versement introuvable' });
  // Isolation des caissiers
  if (req.user.role_code === 'caissier' && p.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  if (req.user.role_code === 'responsable_unite' && p.unit_id !== req.user.unit_id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  const driver = { last_name: p.driver_last_name, first_name: p.driver_first_name, matricule: p.matricule };
  const vehicle = p.vehicle_registration ? { brand: p.vehicle_brand, model: p.vehicle_model, registration: p.vehicle_registration } : null;
  const cashier = { full_name: p.cashier_name };

  // Récupération des validations (noms des valideurs) pour les signatures de la facture.
  const validations = db.prepare(
    `SELECT v.step, v.validated_at, u.full_name AS validated_by_name
     FROM payment_validations v LEFT JOIN users u ON u.id=v.validated_by
     WHERE v.payment_id=? ORDER BY v.id`
  ).all(p.id);
  const firstValid = validations.find((v) => v.step === 'premiere');
  const secondValid = validations.find((v) => v.step === 'deuxieme');
  // Dates/heures réelles de validation (jamais la date d'impression).
  const cashierValidatedAt = firstValid ? firstValid.validated_at : null;
  const financierValidatedAt = secondValid ? secondValid.validated_at : null;
  const signatureOptions = {
    cashierName: p.cashier_name || cashier.full_name,
    financierName: secondValid && secondValid.validated_by_name ? secondValid.validated_by_name : null,
    cashierValidated: !!firstValid || p.status === 'valide' || p.status === 'valide_caissier' || p.status === 'en_attente_validation',
    financierValidated: p.status === 'valide',
    // Dates/heures réelles de validation pour les visas du reçu.
    cashierValidatedAt,
    financierValidatedAt,
  };

  // Format Excel (reçu professionnel avec identité NTL / NDAW TRANSPORTS LOGISTIQUE).
  if (req.query.format === 'xlsx') {
    const { receiptExcel, workbookBuffer } = require('../services/excel');
    const wb = await receiptExcel(p, driver, vehicle, cashier, signatureOptions);
    const buf = await workbookBuffer(wb);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `inline; filename="recu-${p.receipt_number}.xlsx"`);
    return res.send(Buffer.from(buf));
  }

  // Format PDF par défaut.
  const { receiptPdf } = require('../services/pdf');
  const doc = receiptPdf(p, driver, vehicle, cashier, signatureOptions);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="recu-${p.receipt_number}.pdf"`);
  doc.pipe(res);
  doc.end();
});

module.exports = router;
