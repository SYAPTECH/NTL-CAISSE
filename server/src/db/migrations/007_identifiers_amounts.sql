-- Migration 007 : Gestion centralisée des identifiants, remplacements et montants de versement.
-- Concept : l'identifiant (V001, CH001, UN1) est une ressource indépendante de son
-- titulaire. Il peut être libéré (lors d'un remplacement) puis réutilisé, sans mélanger
-- l'historique comptable de l'ancien titulaire et les nouvelles opérations.

-- ---------------------------------------------------------------- 1. Pool d'identifiants
-- Une ligne = un identifiant émis, avec son état actuel (actif / disponible).
-- Le même identifiant n'est jamais attribué simultanément à deux entités actives.
CREATE TABLE IF NOT EXISTS identifier_pool (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT NOT NULL CHECK (type IN ('vehicle','driver','unit')),
  identifier    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'actif' CHECK (status IN ('actif','disponible')),
  -- Entité actuellement titulaire de l'identifiant (null si libéré).
  entity_id     INTEGER,
  entity_label  TEXT,
  issued_at     TEXT NOT NULL DEFAULT (datetime('now')),
  released_at   TEXT,
  released_by   TEXT,
  UNIQUE (type, identifier)
);
CREATE INDEX IF NOT EXISTS idx_pool_type_status ON identifier_pool(type, status);
CREATE INDEX IF NOT EXISTS idx_pool_type_entity ON identifier_pool(type, entity_id);

-- ---------------------------------------------------------------- 2. Historique des attributions
-- Conserve chaque attribution d'un identifiant à une entité, avec la date.
-- Permet de retrouver qui a porté un identifiant, sans perte d'historique.
CREATE TABLE IF NOT EXISTS identifier_assignment_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pool_id       INTEGER NOT NULL REFERENCES identifier_pool(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  identifier    TEXT NOT NULL,
  entity_id     INTEGER NOT NULL,
  entity_label  TEXT,
  assigned_at   TEXT NOT NULL DEFAULT (datetime('now')),
  assigned_by   TEXT
);
CREATE INDEX IF NOT EXISTS idx_ahist_pool ON identifier_assignment_history(pool_id);
CREATE INDEX IF NOT EXISTS idx_ahist_entity ON identifier_assignment_history(entity_id);

-- ---------------------------------------------------------------- 3. Remplacements
-- Remplacement d'un véhicule ou d'un chauffeur : motif, date, ancien titulaire,
-- nouveau titulaire, libération/réattribution de l'identifiant.
CREATE TABLE IF NOT EXISTS replacement_records (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT NOT NULL CHECK (type IN ('vehicle','driver')),
  old_entity_id INTEGER NOT NULL,
  old_label     TEXT,
  old_identifier TEXT,
  new_entity_id INTEGER,
  new_label     TEXT,
  new_identifier TEXT,
  -- Choix de l'administrateur : nouveau numéro ou reprise du numéro ancien.
  reuse_identifier INTEGER NOT NULL DEFAULT 0,
  motif         TEXT,
  date_remplacement TEXT NOT NULL DEFAULT (datetime('now')),
  done_by       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_repl_type ON replacement_records(type);
CREATE INDEX IF NOT EXISTS idx_repl_old ON replacement_records(old_entity_id);

-- ---------------------------------------------------------------- 4. Montant de versement centralisé
-- Montant officiel journalier (FCFA), appliqué à tous les chauffeurs/véhicules actifs.
CREATE TABLE IF NOT EXISTS payment_amount_settings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  amount        REAL NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'FCFA',
  is_active     INTEGER NOT NULL DEFAULT 1,
  effective_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by    TEXT,
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------- 5. Historique des changements de montant
-- Toute modification est enregistrée : ancien, nouveau, date, auteur.
CREATE TABLE IF NOT EXISTS payment_amount_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  old_amount    REAL,
  new_amount    REAL NOT NULL,
  changed_at    TEXT NOT NULL DEFAULT (datetime('now')),
  changed_by    TEXT,
  note          TEXT
);
CREATE INDEX IF NOT EXISTS idx_pah_changed_at ON payment_amount_history(changed_at);
