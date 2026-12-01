/**
 * NTL GESTION CAISSE — Routes des marques et modèles personnalisés (option « Autre »).
 *
 * Permet de saisir et persister des marques/modèles non prévus dans la liste
 * de base, pour l'option « Autre » lors de la création d'un véhicule.
 */
const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);

// Liste des marques personnalisées.
router.get('/marques', (req, res) => {
  const db = getDb();
  res.json({ marques: db.prepare('SELECT * FROM custom_brands ORDER BY name').all() });
});

// Liste des modèles personnalisés.
router.get('/modeles', (req, res) => {
  const db = getDb();
  res.json({ modeles: db.prepare('SELECT * FROM custom_models ORDER BY name').all() });
});

// Ajout d'une marque personnalisée.
router.post('/marques', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Le nom de la marque est obligatoire' });
  const db = getDb();
  try {
    const info = db.prepare('INSERT INTO custom_brands (name) VALUES (?)').run(name.trim());
    audit(req.user, 'ajout_marque_personnalisee', 'custom_brand', info.lastInsertRowid, { name });
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), name: name.trim() });
  } catch (e) {
    res.status(409).json({ error: 'Cette marque existe déjà' });
  }
});

// Ajout d'un modèle personnalisé.
router.post('/modeles', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Le nom du modèle est obligatoire' });
  const db = getDb();
  try {
    const info = db.prepare('INSERT INTO custom_models (name) VALUES (?)').run(name.trim());
    audit(req.user, 'ajout_modele_personnalisee', 'custom_model', info.lastInsertRowid, { name });
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), name: name.trim() });
  } catch (e) {
    res.status(409).json({ error: 'Ce modèle existe déjà' });
  }
});

// Suppression d'une marque personnalisée (uniquement si non utilisée).
router.delete('/marques/:id', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const m = db.prepare('SELECT * FROM custom_brands WHERE id=?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Marque introuvable' });
  const used = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE brand=?').get(m.name).c;
  if (used > 0) return res.status(409).json({ error: 'Marque utilisée par des véhicules — suppression impossible' });
  db.prepare('DELETE FROM custom_brands WHERE id=?').run(req.params.id);
  audit(req.user, 'suppression_marque_personnalisee', 'custom_brand', req.params.id, {});
  res.json({ ok: true });
});

// Suppression d'un modèle personnalisé (uniquement si non utilisé).
router.delete('/modeles/:id', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const m = db.prepare('SELECT * FROM custom_models WHERE id=?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Modèle introuvable' });
  const used = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE model=?').get(m.name).c;
  if (used > 0) return res.status(409).json({ error: 'Modèle utilisé par des véhicules — suppression impossible' });
  db.prepare('DELETE FROM custom_models WHERE id=?').run(req.params.id);
  audit(req.user, 'suppression_modele_personnalisee', 'custom_model', req.params.id, {});
  res.json({ ok: true });
});

module.exports = router;
