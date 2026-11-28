function notFound(req, res) {
  res.status(404).json({ error: 'Ressource introuvable' });
}

function errorHandler(err, req, res, next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Corps de requête invalide' });
  }
  if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: 'Doublon détecté : un enregistrement identique existe déjà' });
  }
  if (err && err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(400).json({ error: 'Contrainte d’intégrité violée (référence invalide)' });
  }
  if (err && err.code === 'SQLITE_CONSTRAINT_CHECK') {
    return res.status(400).json({ error: 'Valeur non conforme aux règles métier' });
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'Erreur serveur' });
}

module.exports = { notFound, errorHandler };
