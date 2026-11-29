/**
 * NTL GESTION CAISSE — Gestion centralisée des identifiants.
 *
 * Concept : l'identifiant (V001, CH001, UN1) est une ressource gérée dans
 * le pool `identifier_pool`. Il est attribué à une entité, peut être libéré
 * lors d'un remplacement, puis réutilisé. Le même identifiant n'est jamais
 * attribué simultanément à deux entités actives.
 *
 * Préfixes :
 *  - véhicule  : V001, V002, ...
 *  - chauffeur : CH001, CH002, ...
 *  - unité     : UN1, UN2, ...
 */
const { getDb } = require('../db/database');

/** Formate un numéro avec padding. */
function formatPrefix(prefix, num, pad) {
  return `${prefix}${String(num).padStart(pad, '0')}`;
}

/** Préfixe et padding par type. */
const PREFIX = {
  vehicle: { p: 'V', pad: 3 },
  driver: { cfg: 'CH', pad: 3 },
  unit: { p: 'UN', pad: 1 },
};

function cfg(type) {
  if (type === 'vehicle') return { p: 'V', pad: 3 };
  if (type === 'driver') return { p: 'CH', pad: 3 };
  if (type === 'unit') return { p: 'UN', pad: 1 };
  throw new Error('Type invalide : ' + type);
}

/**
 * Crée un identifiant dans le pool (statut actif) et l'attribue à une entité.
 * Transaccional : garantie d'unicité même en créations simultanées.
 *
 * @param {object} [db] base
 * @param {string} type vehicle | driver | unit
 * @param {number} entityId identifiant de l'entité titulaire
 * @param {string} entityLabel libellé lisible
 * @param {string} [identifier] identifiant spécifique (réutilisation) ; sinon auto
 * @returns {string} l'identifiant attribué
 */
function attribuerIdentifiant(db, type, entityId, entityLabel, identifier) {
  const database = db || getDb();
  const c = cfg(type);
  let idFinal = identifier && String(identifier).trim() ? String(identifier).trim() : null;

  const tx = database.transaction(() => {
    // Si l'entité a déjà un identifiant actif (ex : numéro auto attribué lors
    // de la création, avant réattribution), libère-le d'abord. Garantit qu'une
    // entité n'a jamais deux identifiants actifs simultanément.
    const existing = database.prepare(
      `SELECT identifier FROM identifier_pool WHERE type=? AND entity_id=? AND status='actif'`
    ).get(type, entityId);
    if (existing && existing.identifier !== idFinal) {
      database.prepare(
        `UPDATE identifier_pool SET status='disponible', released_at=datetime('now'), released_by='system' WHERE type=? AND entity_id=? AND status='actif'`
      ).run(type, entityId);
    }
    if (idFinal) {
      // Vérifier que l'identifiant est disponible (non actif) et du bon type.
      const row = database.prepare(
        `SELECT * FROM identifier_pool WHERE type=? AND identifier=?`
      ).get(type, idFinal);
      if (row && row.status === 'actif' && row.entity_id !== entityId) {
        throw Object.assign(new Error(`Identifiant ${idFinal} déjà attribué à une entité active`), { code: 'INUSE' });
      }
      // Réutiliser ou créer la ligne du pool.
      if (row) {
        database.prepare(
          `UPDATE identifier_pool SET status='actif', entity_id=?, entity_label=?, released_at=NULL, released_by=NULL WHERE id=?`
        ).run(entityId, entityLabel, row.id);
      } else {
        database.prepare(
          `INSERT INTO identifier_pool (type, identifier, status, entity_id, entity_label) VALUES (?,?,'actif',?,?)`
        ).run(type, idFinal, entityId, entityLabel);
      }
      database.prepare(
        `INSERT INTO identifier_assignment_history (pool_id, type, identifier, entity_id, entity_label, assigned_by)
         SELECT id, ?, ?, ?, ?, ? FROM identifier_pool WHERE type=? AND identifier=?`
      ).run(type, idFinal, entityId, entityLabel, null, type, idFinal);
      return idFinal;
    }

    // Auto-numérotation : prochain numéro disponible (actif ou libéré).
    const row = database.prepare(
      `SELECT identifier FROM identifier_pool WHERE type=? ORDER BY CAST(SUBSTR(identifier, ?) AS INTEGER) DESC LIMIT 1`
    ).get(type, c.p.length + 1);
    let base = 0;
    if (row && row.identifier) {
      const num = parseInt(String(row.identifier).replace(/^\D+/, ''), 10);
      if (!Number.isNaN(num)) base = num;
    }
    for (let i = base + 1; i < 99999; i++) {
      const candidate = formatPrefix(c.p, i, c.pad);
      const exists = database.prepare('SELECT 1 FROM identifier_pool WHERE type=? AND identifier=?').get(type, candidate);
      if (!exists) {
        const poolId = database.prepare(
          `INSERT INTO identifier_pool (type, identifier, status, entity_id, entity_label) VALUES (?,?,'actif',?,?)`
        ).run(type, candidate, entityId, entityLabel).lastInsertRowid;
        database.prepare(
          `INSERT INTO identifier_assignment_history (pool_id, type, identifier, entity_id, entity_label, assigned_by)
           VALUES (?,?,?,?,?,?)`
        ).run(poolId, type, candidate, entityId, entityLabel, null);
        return candidate;
      }
    }
    return formatPrefix(c.p, Date.now(), c.pad);
  });
  return tx();
}

/**
 * Libère un identifiant (statut disponible) lors d'un remplacement / désactivation.
 */
function libererIdentifiant(db, type, entityId, motif, by) {
  const database = db || getDb();
  const tx = database.transaction(() => {
    const row = database.prepare(
      `SELECT * FROM identifier_pool WHERE type=? AND entity_id=? AND status='actif'`
    ).get(type, entityId);
    if (!row) return null;
    database.prepare(
      `UPDATE identifier_pool SET status='disponible', released_at=datetime('now'), released_by=? WHERE id=?`
    ).run(by || null, row.id);
    return row.identifier;
  });
  return tx();
}

/**
 * Libère l'identifiant lié à une entité (avant attribution à un nouveau titulaire).
 * Idempotent : si l'identifiant est déjà libéré, ne fait rien.
 */
function libererIdentifiantParEntite(db, type, entityId, by) {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT * FROM identifier_pool WHERE type=? AND entity_id=? AND status='actif'`
  ).get(type, entityId);
  if (!row) return null;
  return libererIdentifiant(database, type, entityId, null, by);
}

/**
 * Récupère l'identifiant actif d'une entité (si attribué).
 */
function identifierDeEntite(db, type, entityId) {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT identifier FROM identifier_pool WHERE type=? AND entity_id=? AND status='actif'`
  ).get(type, entityId);
  return row ? row.identifier : null;
}

/**
 * Liste les identifiants du pool avec leur statut (admin).
 */
function listerPool(db, type) {
  const database = db || getDb();
  const rows = database.prepare(
    `SELECT * FROM identifier_pool ${type ? 'WHERE type=?' : ''} ORDER BY type, CAST(SUBSTR(identifier, 1) AS TEXT), CAST(SUBSTR(identifier, 2) AS INTEGER)`
  ).all(...(type ? [type] : []));
  return rows;
}

/**
 * Liste les identifiants disponibles (pour réattribution).
 */
function identifiersDisponibles(db, type) {
  const database = db || getDb();
  return database.prepare(
    `SELECT * FROM identifier_pool WHERE status='disponible' AND ${type ? 'type=?' : '1=1'} ORDER BY type, identifier`
  ).all(...(type ? [type] : []));
}

module.exports = {
  attribuerIdentifiant,
  libererIdentifiant,
  libererIdentifiantParEntite,
  identifierDeEntite,
  listerPool,
  identifiersDisponibles,
  cfg,
};
