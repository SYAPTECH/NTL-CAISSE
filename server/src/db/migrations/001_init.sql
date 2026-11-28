-- NTL CAISSE — Schéma initial version 1 (SYAPTECH)
-- Base relationnelle : clés étrangères, contraintes, index, identifiants uniques.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- roles
CREATE TABLE IF NOT EXISTS roles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  description   TEXT
);

-- ---------------------------------------------------------------- permissions
CREATE TABLE IF NOT EXISTS permissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  module      TEXT NOT NULL DEFAULT 'general'
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- ---------------------------------------------------------------- utilisateurs
CREATE TABLE IF NOT EXISTS users (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  username           TEXT NOT NULL UNIQUE,
  password_hash      TEXT NOT NULL,
  full_name          TEXT NOT NULL,
  email              TEXT,
  role_id            INTEGER NOT NULL REFERENCES roles(id),
  unit_id            INTEGER REFERENCES units(id) ON DELETE SET NULL,
  is_active          INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  last_login_at      TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_unit ON users(unit_id);

-- ---------------------------------------------------------------- refresh tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,
  revoked     INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);

-- ---------------------------------------------------------------- unités
CREATE TABLE IF NOT EXISTS units (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------- chauffeurs
CREATE TABLE IF NOT EXISTS drivers (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  matricule           TEXT NOT NULL UNIQUE,
  last_name           TEXT NOT NULL,
  first_name          TEXT NOT NULL,
  phone               TEXT,
  unit_id             INTEGER REFERENCES units(id) ON DELETE SET NULL,
  vehicle_id          INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  entry_date          TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'actif'
                      CHECK (status IN ('actif','inactif','suspendu','demissionne')),
  daily_target_amount REAL NOT NULL DEFAULT 0,
  observations        TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_drivers_unit ON drivers(unit_id);
CREATE INDEX IF NOT EXISTS idx_drivers_status ON drivers(status);
CREATE INDEX IF NOT EXISTS idx_drivers_vehicle ON drivers(vehicle_id);

-- ---------------------------------------------------------------- véhicules
CREATE TABLE IF NOT EXISTS vehicles (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_identifier  TEXT NOT NULL UNIQUE,
  registration        TEXT NOT NULL UNIQUE,
  brand               TEXT NOT NULL,
  model               TEXT NOT NULL,
  type                TEXT NOT NULL DEFAULT 'camion',
  unit_id             INTEGER REFERENCES units(id) ON DELETE SET NULL,
  status              TEXT NOT NULL DEFAULT 'en_service'
                      CHECK (status IN ('en_service','immobilise','maintenance','hors_service')),
  current_driver_id   INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  daily_target_amount REAL NOT NULL DEFAULT 0,
  observations        TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_vehicles_unit ON vehicles(unit_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);

-- ---------------------------------------------------------------- affectations véhicule/chauffeur
CREATE TABLE IF NOT EXISTS vehicle_assignments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id  INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  driver_id   INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  start_at    TEXT NOT NULL,
  end_at      TEXT,
  done_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (end_at IS NULL OR end_at >= start_at)
);
CREATE INDEX IF NOT EXISTS idx_assign_vehicle ON vehicle_assignments(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_assign_driver ON vehicle_assignments(driver_id);

-- ---------------------------------------------------------------- jours de repos
CREATE TABLE IF NOT EXISTS driver_rest_days (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id    INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  rest_date    TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'prevu'
               CHECK (kind IN ('prevu','demande','approuve','refuse','modifie')),
  status       TEXT NOT NULL DEFAULT 'prevu'
               CHECK (status IN ('prevu','en_attente','approuve','refuse','modifie')),
  justification TEXT,
  requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (driver_id, rest_date)
);
CREATE INDEX IF NOT EXISTS idx_rest_driver ON driver_rest_days(driver_id);
CREATE INDEX IF NOT EXISTS idx_rest_date ON driver_rest_days(rest_date);

-- ---------------------------------------------------------------- demandes d'absence
CREATE TABLE IF NOT EXISTS absence_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id   INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  absence_date TEXT NOT NULL,
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'en_attente'
              CHECK (status IN ('en_attente','accepte','refuse')),
  handled_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at  TEXT,
  rejection_reason TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_absence_driver ON absence_requests(driver_id);

-- ---------------------------------------------------------------- objectifs de recette journalière
CREATE TABLE IF NOT EXISTS daily_targets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  scope_type     TEXT NOT NULL CHECK (scope_type IN ('driver','vehicle','global')),
  scope_id       INTEGER,
  amount         REAL NOT NULL CHECK (amount >= 0),
  effective_date TEXT NOT NULL,
  end_date       TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((scope_type = 'global' AND scope_id IS NULL)
      OR (scope_type IN ('driver','vehicle') AND scope_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_targets_scope ON daily_targets(scope_type, scope_id);

-- ---------------------------------------------------------------- échéances journalières (recette attendue/générée)
CREATE TABLE IF NOT EXISTS daily_collections (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  collection_date TEXT NOT NULL,
  driver_id      INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  vehicle_id     INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  unit_id        INTEGER REFERENCES units(id) ON DELETE SET NULL,
  target_amount  REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'attendu'
                 CHECK (status IN ('attendu','encaisse','partiel','excedent','retard','inactif')),
  collected_amount REAL NOT NULL DEFAULT 0,
  generated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_daily_collection ON daily_collections(collection_date, driver_id);
CREATE INDEX IF NOT EXISTS idx_collection_date ON daily_collections(collection_date);

-- ---------------------------------------------------------------- versements (paiements)
CREATE TABLE IF NOT EXISTS payments (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_ref      TEXT NOT NULL UNIQUE,
  receipt_number   TEXT NOT NULL UNIQUE,
  payment_date     TEXT NOT NULL,
  payment_time     TEXT NOT NULL,
  driver_id        INTEGER NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  vehicle_id       INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  unit_id          INTEGER REFERENCES units(id) ON DELETE SET NULL,
  amount           REAL NOT NULL CHECK (amount > 0),
  payment_method   TEXT NOT NULL CHECK (payment_method IN ('especes','wave','orange_money','autre_mobile')),
  cashier_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  transaction_ref  TEXT,
  note             TEXT,
  receipt_path     TEXT,
  status           TEXT NOT NULL DEFAULT 'enregistre'
                   CHECK (status IN ('enregistre','valide_caissier','en_attente_validation','valide','rejete','annule','hors_ligne')),
  expected_amount  REAL,
  variance         REAL,
  client_ref       TEXT UNIQUE,
  reject_reason    TEXT,
  rejected_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rejected_at      TEXT,
  cash_session_id  INTEGER REFERENCES cash_sessions(id) ON DELETE SET NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_payments_driver ON payments(driver_id, payment_date);
CREATE INDEX IF NOT EXISTS idx_payments_vehicle ON payments(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_cashier ON payments(cashier_id);

-- ---------------------------------------------------------------- validations (double validation obligatoire)
CREATE TABLE IF NOT EXISTS payment_validations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id  INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  step        TEXT NOT NULL CHECK (step IN ('premiere','deuxieme')),
  action      TEXT NOT NULL CHECK (action IN ('accepte','rejete','corriger')),
  validated_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  validated_at TEXT NOT NULL DEFAULT (datetime('now')),
  note        TEXT
);
CREATE INDEX IF NOT EXISTS idx_validations_payment ON payment_validations(payment_id);

-- ---------------------------------------------------------------- caisses
CREATE TABLE IF NOT EXISTS cash_registers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cashier_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cashier_id, label)
);

-- ---------------------------------------------------------------- sessions de caisse (cycle quotidien)
CREATE TABLE IF NOT EXISTS cash_sessions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_register_id INTEGER NOT NULL REFERENCES cash_registers(id) ON DELETE CASCADE,
  session_date   TEXT NOT NULL,
  opened_by      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  opened_at      TEXT NOT NULL DEFAULT (datetime('now')),
  opening_balance REAL NOT NULL DEFAULT 0 CHECK (opening_balance = 0),
  status         TEXT NOT NULL DEFAULT 'ouverte'
                 CHECK (status IN ('ouverte','cloturee','annulee')),
  closed_at      TEXT,
  closed_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cash_register_id, session_date)
);
CREATE INDEX IF NOT EXISTS idx_session_register ON cash_sessions(cash_register_id);

-- ---------------------------------------------------------------- mouvements de caisse
CREATE TABLE IF NOT EXISTS cash_movements (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
  payment_id      INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  type            TEXT NOT NULL DEFAULT 'encaissement'
                  CHECK (type IN ('encaissement','ajustement','regularisation')),
  amount          REAL NOT NULL,
  payment_method  TEXT CHECK (payment_method IN ('especes','wave','orange_money','autre_mobile')),
  note            TEXT,
  created_by      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_movements_session ON cash_movements(cash_session_id);

-- ---------------------------------------------------------------- clôtures de caisse
CREATE TABLE IF NOT EXISTS cash_closures (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_session_id INTEGER NOT NULL UNIQUE REFERENCES cash_sessions(id) ON DELETE CASCADE,
  expected_cash   REAL NOT NULL DEFAULT 0,
  counted_cash    REAL,
  electronic_total REAL NOT NULL DEFAULT 0,
  total_declared  REAL NOT NULL DEFAULT 0,
  difference      REAL NOT NULL DEFAULT 0,
  note            TEXT,
  closure_status  TEXT NOT NULL DEFAULT 'cloturee'
                  CHECK (closure_status IN ('cloturee','ecarte','regularise')),
  closed_by       INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  closed_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------- reçus
CREATE TABLE IF NOT EXISTS receipts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id      INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  receipt_number  TEXT NOT NULL UNIQUE,
  content         TEXT NOT NULL,
  pdf_path        TEXT,
  generated_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  generated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------- notifications / alertes
CREATE TABLE IF NOT EXISTS notifications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  type         TEXT NOT NULL,
  title        TEXT NOT NULL,
  message      TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    INTEGER,
  unit_id      INTEGER REFERENCES units(id) ON DELETE SET NULL,
  priority     TEXT NOT NULL DEFAULT 'normal'
               CHECK (priority IN ('faible','normal','eleve','critique')),
  status       TEXT NOT NULL DEFAULT 'nouvelle'
               CHECK (status IN ('nouvelle','consultee','traitee')),
  assigned_to  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  read_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_notif_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notif_assigned ON notifications(assigned_to);

-- ---------------------------------------------------------------- journal d'audit
CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username    TEXT,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   INTEGER,
  details     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);

-- ---------------------------------------------------------------- paramètres
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
