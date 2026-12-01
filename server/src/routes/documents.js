// Route : génération et exportation massive de documents (reçus, rapports).
// Traitement par lots en arrière-plan, suivi de progression, téléchargement.
const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const batch = require('../services/batch');

// Liste des jobs.
router.get('/jobs', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  res.json(batch.listJobs(50));
});

// Déclenche une génération massive de reçus de versement.
// POST /documents/batch  { format: 'xlsx'|'pdf'|'zip', filters: {date, dateFrom, dateTo, driverId, vehicleId, cashierId, unitId, method, status} }
router.post('/batch', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), requireRole('administrateur', 'direction', 'financier', 'responsable_unite', 'caissier'), (req, res) => {
  const { format, filters } = req.body || {};
  if (!['xlsx', 'pdf', 'zip'].includes(format)) {
    return res.status(400).json({ error: 'Format invalide (xlsx, pdf ou zip)' });
  }
  const job = batch.createJob({ jobType: 'recus', format, filters: filters || {}, user: req.user });
  batch.launchJob(job.id);
  res.status(202).json({ id: job.id, total: job.total, status: job.status, message: 'Génération lancée en arrière-plan' });
});

// Suivi d'un job.
router.get('/jobs/:id', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  const job = batch.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job introuvable' });
  res.json(job);
});

// Téléchargement du fichier généré.
router.get('/jobs/:id/download', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  const job = batch.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job introuvable' });
  if (job.status !== 'termine' || !job.file_path) {
    return res.status(404).json({ error: 'Fichier non disponible (job ' + job.status + ')' });
  }
  if (!fs.existsSync(job.file_path)) return res.status(404).json({ error: 'Fichier introuvable' });
  res.download(job.file_path, job.file_name || path.basename(job.file_path));
});

module.exports = router;
