// Route : génération et exportation massive de documents (reçus, rapports).
// Traitement par lots en arrière-plan, suivi de progression, téléchargement.
const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const batch = require('../services/batch');
const { scopeProfile } = require('../services/scoping');

function jobVisibleTo(job,user) {
  if(!job || job.created_by!==user.id) return false;
  const profile=scopeProfile(user);
  if(profile.global)return true;
  let filters;try{filters=JSON.parse(job.filters||'{}')}catch(_){return false}
  if(user.role_code==='caissier')return Number(filters.cashierId)===user.id;
  if(user.role_code==='responsable_unite' && profile.unitId!=null)return Number(filters.unitId)===profile.unitId;
  return false;
}

// Liste des jobs.
router.get('/jobs', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  res.json(batch.listJobs(req.user.id,50).filter(job=>jobVisibleTo(job,req.user)));
});

// Déclenche une génération massive de reçus de versement.
// POST /documents/batch  { format: 'xlsx'|'pdf'|'zip', filters: {date, dateFrom, dateTo, driverId, vehicleId, cashierId, unitId, method, status} }
router.post('/batch', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), requireRole('administrateur', 'direction', 'financier', 'responsable_unite', 'caissier'), (req, res) => {
  const { format, filters } = req.body || {};
  if (!['xlsx', 'pdf', 'zip'].includes(format)) {
    return res.status(400).json({ error: 'Format invalide (xlsx, pdf ou zip)' });
  }
  let job;
  try { job = batch.createJob({ jobType: 'recus', format, filters: filters || {}, user: req.user }); }
  catch(e){if(e.code==='SCOPE_DENIED')return res.status(403).json({error:e.message});throw e;}
  batch.launchJob(job.id);
  res.status(202).json({ id: job.id, total: job.total, status: job.status, message: 'Génération lancée en arrière-plan' });
});

// Suivi d'un job.
router.get('/jobs/:id', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  const job = batch.getJob(req.params.id);
  if (!jobVisibleTo(job,req.user)) return res.status(404).json({ error: 'Job introuvable' });
  res.json(job);
});

// Téléchargement du fichier généré.
router.get('/jobs/:id/download', authenticate, require('../middleware/auth').blockReadOnly, require('../services/userPermissions').routePermissions('documents'), (req, res) => {
  const job = batch.getJob(req.params.id);
  if (!jobVisibleTo(job,req.user)) return res.status(404).json({ error: 'Job introuvable' });
  if (job.status !== 'termine' || !job.file_path) {
    return res.status(404).json({ error: 'Fichier non disponible (job ' + job.status + ')' });
  }
  // Les anciens fichiers pouvaient avoir été écrasés par un autre job créé à
  // la même seconde : même leur propriétaire ne peut plus les télécharger sans
  // régénération, car leur contenu ne peut pas être attribué avec certitude.
  const tag=new RegExp(`-job-${job.id}-[0-9a-f-]{36}\\.(xlsx|pdf|zip)$`,'i');
  if (!job.file_name || !tag.test(job.file_name) || path.basename(job.file_name)!==job.file_name ||
      path.resolve(job.file_path)!==path.resolve(batch.EXPORT_DIR,job.file_name)) {
    return res.status(409).json({error:'Ancien export non vérifiable : régénérez ce document'});
  }
  if (!fs.existsSync(job.file_path)) return res.status(404).json({ error: 'Fichier introuvable' });
  res.download(job.file_path, job.file_name);
});

module.exports = router;
