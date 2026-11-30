-- ============================================================
-- NTL GESTION CAISSE — Migration 009
-- Charges sur versements + autorisations de versement exceptionnel
-- + réouverture explicite de caisse + historique détaillé
-- ============================================================

-- ----------------------------------------------------------------
-- 1) Charges sur versements
-- Une charge est attachée à un versement (payment_id). Plusieurs charges
-- possibles par versement. Catégories : carburant, peage, police,
-- lavage, reparation, autre.
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  observation TEXT,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_payment_charges_payment ON payment_charges(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_charges_category ON payment_charges(category);

-- ----------------------------------------------------------------
-- 2) Autorisations de versement exceptionnel auprès d'un caissier d'une
-- autre unité. Le versement reste rattaché à l'unité/véhicule d'origine.
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_exception_authorizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id INTEGER NOT NULL,
  vehicle_id INTEGER,
  origin_unit_id INTEGER NOT NULL,
  origin_cashier_id INTEGER,
  replacement_cashier_id INTEGER NOT NULL,
  replacement_unit_id INTEGER,
  authorized_by INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  authorized_at TEXT DEFAULT (datetime('now')),
  used_payment_id INTEGER,
  used_at TEXT,
  FOREIGN KEY (driver_id) REFERENCES drivers(id),
  FOREIGN KEY (origin_unit_id) REFERENCES units(id),
  FOREIGN KEY (authorized_by) REFERENCES users(id),
  FOREIGN KEY (replacement_cashier_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_exception_auth_driver ON payment_exception_authorizations(driver_id);

-- ----------------------------------------------------------------
-- 3) Réouvertures de caisse (historique explicite des réouvertures).
-- La clôture initiale est conservée dans cash_closures ; chaque
-- réouverture est tracée ici, et une nouvelle clôture peut être
-- effectuée après les opérations supplémentaires.
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cash_reopenings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cash_session_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reopened_by INTEGER NOT NULL,
  reopened_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cash_session_id) REFERENCES cash_sessions(id),
  FOREIGN KEY (reopened_by) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_cash_reopenings_session ON cash_reopenings(cash_session_id);

-- ----------------------------------------------------------------
-- 4) Historique détaillé des interventions administrateur sur les
-- versements (régularisation / modification / suppression).
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_admin_interventions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL,
  old_value REAL,
  new_value REAL,
  reason TEXT,
  performed_by INTEGER,
  performed_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_admin_interventions_payment ON payment_admin_interventions(payment_id);

-- ----------------------------------------------------------------
-- 5) Marques et modèles personnalisés (pour l'option « Autre »).
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS custom_brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS custom_models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);
